import type { CivicDestination } from '../../../types/navigation.ts';
import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import type { AgencyLookupCandidate } from '../../../utils/federalAgencyMatching.ts';
import { formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { findRecordPage } from '../../../utils/officialRecordLinks.ts';
import { reportedYes } from '../../dashboardSources.ts';
import { oiraAgencyLinker } from '../../oiraAgencies.ts';
import { warnEmpty } from '../../logger.ts';
import {
  loadOpenDockets,
  OPEN_COMMENT_SOURCES,
  openCommentStats,
  openCommentsTable,
  type OpenDocket,
} from '../../openCommentPeriods.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import { kaplanMeier, overdueReviews, reviewObservation, reviewStatus, ruleCohort, type Observation, type RuleHistory } from './ruleTiming.ts';
import type { KeyedStat } from '../insightStats.ts';
import {
  type CoreInsightLoaderContext,
  type LiveBuildContext,
  type OiraMeetingRow,
  type OiraReviewRow,
} from './coreTypes.ts';

export function buildRulemakingInsight(
  base: InsightDashboard,
  oiraReviews: OiraReviewRow[],
  oiraMeetings: OiraMeetingRow[],
  histories: RuleHistory[],
  ctx: LiveBuildContext,
  agencies: AgencyLookupCandidate[] = [],
  openDockets: OpenDocket[] = [],
  today: string = new Date().toISOString().slice(0, 10)
): InsightDashboard {
  // Two offices can share a code ("FSA"), so the published name on each row decides. A row
  // without a name gets the name of its code only when no other office uses that code.
  const namesByCode = new Map<string, Set<string>>();
  for (const { agency_code, agency_name } of oiraReviews) {
    const code = agency_code?.trim().toUpperCase();
    const name = agency_name?.trim();
    if (code && name) namesByCode.set(code, (namesByCode.get(code) ?? new Set()).add(name));
  }
  const linkAgency = oiraAgencyLinker(agencies);
  const officeOf = (r: OiraReviewRow) => {
    const code = String(r.agency_code ?? '').trim().toUpperCase();
    const names = namesByCode.get(code);
    const name = r.agency_name?.trim() || (names?.size === 1 ? [...names][0] : '');
    return { code, label: name || code || 'Not reported' };
  };
  const linkTo = ({ code, label }: { code: string; label: string }): CivicDestination =>
    linkAgency(code, label) ?? { kind: 'none' };

  const underReview = oiraReviews.filter((r) => reviewStatus(r) === 'pending');
  // A RIN can be used for several reviews. The log does not have a review-specific join key.
  const completedMeetings = oiraMeetings.filter(
    (r) => r.meeting_status === 'Completed'
  );
  const meetingDates = completedMeetings
    .map((r) => formatIsoDate(r.meeting_date))
    .filter(Boolean)
    .sort();
  const meetingPeriod = meetingDates.length
    ? `${meetingDates[0]} to ${meetingDates.at(-1)}`
    : 'Dates not reported';
  const releaseDate = formatIsoDate(ctx.updatedDate);
  const asOf = releaseDate && releaseDate < today ? releaseDate : today;
  // A newer catalog release can still point to an older log. Stop the clock at its last activity.
  const lastActivity = oiraReviews.reduce((latest, row) => {
    for (const date of [formatIsoDate(row.received_date), formatIsoDate(row.concluded_date)]) {
      if (date > latest && date <= asOf) latest = date;
    }
    return latest;
  }, '');
  const reviewDate = lastActivity || asOf;
  const agencyName = (code: string) => {
    const matches = agencies.filter((a) => a.regulations_gov_codes.includes(code));
    return matches.length === 1 ? matches[0].name : code;
  };
  const ruleTiming = {
    proposed: ruleCohort(histories, 'proposed', asOf, agencyName),
    advance_proposed: ruleCohort(histories, 'advance_proposed', asOf, agencyName),
    reviews: overdueReviews(oiraReviews, reviewDate),
  };
  const proposal = ruleTiming.proposed.federal;
  const offices = new Map<string, {
    office: ReturnType<typeof officeOf>; waits: Observation[]; major: number; withdrawn: number;
  }>();
  const waits: Observation[] = [];
  let withdrawn = 0;
  for (const review of oiraReviews) {
    if (formatIsoDate(review.received_date) < '2024-01-01') continue;
    const wait = reviewObservation(review, reviewDate);
    if (!wait) continue;
    waits.push(wait);
    if (wait.status === 'withdrawn') withdrawn++;
    const office = officeOf(review);
    if (!office.code) continue;
    const key = `${office.code}|${office.label}`;
    const group = offices.get(key) ?? { office, waits: [], major: 0, withdrawn: 0 };
    group.waits.push(wait);
    if (wait.status === 'withdrawn') group.withdrawn++;
    if (reportedYes(review.economically_significant) || reportedYes(review.major)) group.major++;
    offices.set(key, group);
  }
  const all = kaplanMeier(waits, -1);
  const ranked = [...offices.values()]
    .filter((group) => group.waits.length >= 25)
    .flatMap(({ office, waits, major, withdrawn }) => {
      const { median, q1, q3, p90, events } = kaplanMeier(waits, -1);
      return median == null ? [] : [{ office, median, q1, q3, p90, major, withdrawn, count: waits.length, pending: waits.length - events }];
    })
    .sort((a, b) => b.median - a.median || a.office.label.localeCompare(b.office.label))
    .slice(0, 6);

  const pendingRows = underReview
    .filter((r) => formatIsoDate(r.received_date))
    .sort(
      (a, b) =>
        formatIsoDate(a.received_date).localeCompare(formatIsoDate(b.received_date)) ||
        String(a.rin).localeCompare(String(b.rin))
    )
    .slice(0, 6)
    .map((r, idx): DataTableRow => {
      const office = officeOf(r);
      const received = formatIsoDate(r.received_date);
      const page = findRecordPage(r.rin ?? '');
      return {
        id: `live-oira-${idx}`,
        cells: {
          rule: String(r.title || 'Title not reported'),
          agency: office.label,
          rin: String(r.rin || 'Not reported'),
          stage: String(r.stage || 'Not reported'),
          received: received || '—',
        },
        cellDestinations: {
          agency: linkTo(office),
          ...(page?.archetype === 'federal-rule' ? { rule: page } : {}),
        },
        sortValues: { received },
      };
    });

  const count = underReview.length.toLocaleString('en-US');
  const period = 'received since January 2024';
  const headline = `${count} federal rules and notices are under White House review. ${ruleTiming.reviews.over90} have waited more than 90 days`;
  const summary = `The White House regulatory office (OIRA) lists ${count} pending reviews. ` +
    `The timing estimates include pending reviews through ${reviewDate}.` +
    (openDockets.length ? ` You can comment on at least ${openDockets.length.toLocaleString('en-US')} rules and notices now.` : '');
  const stats: KeyedStat[] = [
    ...openCommentStats(openDockets, today),
    {
      key: 'pending-reviews',
      label: 'Pending OIRA reviews',
      value: count,
      numericValue: underReview.length,
      unitKind: 'count',
      plainNote: 'Rules and notices now under review at the White House regulatory office',
      stafferNote: 'oira_reviews · Under Review',
    },
    ...(all.median == null ? [] : [{
      key: 'review-median',
      label: 'Estimated median review time',
      value: `${all.median} days`,
      numericValue: all.median,
      plainNote: `Across ${all.count.toLocaleString('en-US')} reviews ${period}, including ${withdrawn} withdrawn and ${all.count - all.events} still pending`,
      scopeNote: 'A withdrawal ends the review. Reviews without a known duration are excluded.',
      stafferNote: 'oira_reviews · Kaplan–Meier median',
    }]),
    ...(proposal.median == null ? [] : [{
      key: 'proposal-to-final-median',
      label: 'Proposal-to-final median',
      value: `${proposal.median} days`,
      numericValue: proposal.median,
      plainNote: `Estimated across ${proposal.count.toLocaleString('en-US')} proposed rules at least three years old, including unfinished rules`,
      scopeNote: 'White House review is only one part of this time.',
      stafferNote: 'rulemaking_lifecycles · proposed · Aalen–Johansen cumulative incidence through day 1,095',
    }]),
    {
      key: 'meetings',
      label: 'Completed meeting entries',
      value: completedMeetings.length.toLocaleString('en-US'),
      numericValue: completedMeetings.length,
      unitKind: 'count',
      plainNote: `Meetings outside groups held with White House reviewers, ${meetingPeriod}. The log can repeat an entry.`,
      scopeNote: `${oiraMeetings.length.toLocaleString('en-US')} meetings in the log, including cancelled ones.`,
      stafferNote: 'oira_meetings · Completed',
    },
  ];

  return {
    ...base,
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline: headline,
    cardSummary: summary,
    plainSummary: summary,
    stats,
    ruleTiming,
    comparisonChart: ranked.length ? {
      id: 'oira-median-days',
      title: 'Which offices wait longest for White House review?',
      subtitle: `Median time to close a review for offices with at least 25 reviews ${period}. Withdrawal ends a review. Pending reviews count until tracking ends. Offices without a median are unranked.`,
      primarySeriesName: 'Median days',
      unit: 'days',
      sourceTable: 'oira_reviews',
      points: ranked.map(({ office, median, q1, q3, p90, count, pending, withdrawn, major }) => ({
        label: office.label,
        destination: linkTo(office),
        primaryValue: median,
        primaryLabel: `${median} days`,
        meta: (q3 == null ? `25th percentile ${q1} days · 75th percentile not reached` : `Middle 50% from ${q1} to ${q3} days`) +
          ` · 90th percentile ${p90 == null ? 'not reached' : p90 + ' days'}`,
        note: `${count} reviews, ${pending} pending, ${withdrawn} withdrawn, ${major} marked major or economically significant`,
        quantiles: { median, q1, q3, p90 },
      })),
    } : {
      id: 'oira-coverage', title: 'Reviews with known wait times', unit: 'count', sourceTable: 'oira_reviews',
      subtitle: 'No office with at least 25 reviews has an estimated median yet.',
      primarySeriesName: 'Reviews since January 2024',
      points: [
        { label: 'Concluded', primaryValue: all.events - withdrawn, primaryLabel: String(all.events - withdrawn) },
        { label: 'Withdrawn', primaryValue: withdrawn, primaryLabel: String(withdrawn) },
        { label: 'Pending', primaryValue: all.count - all.events, primaryLabel: String(all.count - all.events) },
      ],
    },
    tables: [
      ...openCommentsTable(openDockets, agencies),
      {
        id: 'live-active-oira-rules',
        title: 'Oldest pending reviews by receipt date',
        subtitle:
          'The rules that have waited longest, by the date the White House received them.',
        sourceTable: 'oira_reviews',
        columns: [
          { key: 'rule', label: 'Rule title' },
          { key: 'agency', label: 'Office' },
          { key: 'rin', label: 'RIN', mono: true, officialIdType: 'rin' },
          { key: 'stage', label: 'Stage' },
          { key: 'received', label: 'Received', align: 'right', mono: true },
        ],
        rows: pendingRows,
      },
    ],
  };
}

export async function loadRulemakingInsight(
  loaderCtx: CoreInsightLoaderContext
): Promise<InsightDashboard> {
  const today = new Date().toISOString().slice(0, 10);
  const [oiraReviews, oiraMeetings, histories, agencies, openDockets] =
    await Promise.all([
      loaderCtx.read<OiraReviewRow>('oira_reviews', [
        'rin',
        'agency_code',
        'agency_name',
        'title',
        'stage',
        'review_status',
        'review_outcome',
        'received_date',
        'concluded_date',
        'review_days',
        'economically_significant',
        'major',
      ]),
      loaderCtx.read<OiraMeetingRow>('oira_meetings', [
        'meeting_status',
        'meeting_date',
      ]),
      loaderCtx.read<RuleHistory>('rulemaking_lifecycles', [
        'agency_code', 'proposal_form', 'proposal_date', 'final_date', 'withdrawal_date', 'outcome', 'censor_date',
      ]),
      getMultiCatalogData()
        .then((data) => data.agencies)
        .catch(warnEmpty('liveInsightsService', 'agencies')),
      loadOpenDockets(loaderCtx.manifest, today)
        .catch(warnEmpty('liveInsightsService', 'open comment periods')),
    ]);
  if (openDockets.length) {
    for (const { tableName, plainRole } of OPEN_COMMENT_SOURCES) loaderCtx.sources.add(tableName, plainRole);
  }
  if (agencies.length) {
    loaderCtx.sources.add(
      'refspec.agency-registry-organizations',
      'Agency names for review records'
    );
  }
  return buildRulemakingInsight(
    loaderCtx.base,
    oiraReviews,
    oiraMeetings,
    histories,
    loaderCtx.ctx,
    agencies,
    openDockets,
    today
  );
}
