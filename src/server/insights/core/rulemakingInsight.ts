import type { CivicDestination } from '../../../types/navigation.ts';
import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import type { AgencyLookupCandidate } from '../../../utils/federalAgencyMatching.ts';
import { asNumber, formatIsoDate, isPlaceholderEntityKey } from '../../../utils/civicPrimitives.ts';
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
import type { KeyedStat } from '../insightStats.ts';
import {
  type AgencyLifecycleStatRow,
  type CoreInsightLoaderContext,
  type LiveBuildContext,
  type OiraMeetingRow,
  type OiraReviewRow,
} from './coreTypes.ts';

export function buildRulemakingInsight(
  base: InsightDashboard,
  oiraReviews: OiraReviewRow[],
  oiraMeetings: OiraMeetingRow[],
  lifecycleStats: AgencyLifecycleStatRow[],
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

  const underReview = oiraReviews.filter(
    (r) => String(r.review_status ?? '').toLowerCase() === 'under review'
  );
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
  const agencyDays = new Map<
    string,
    { office: ReturnType<typeof officeOf>; sumDays: number; count: number; majorCount: number }
  >();
  const allRecentDays: number[] = [];

  for (const r of oiraReviews) {
    if (String(r.review_status ?? '').toLowerCase() !== 'concluded') continue;
    const days =
      r.review_days == null || !String(r.review_days).trim()
        ? NaN
        : Number(r.review_days);
    const recDate = formatIsoDate(r.received_date);
    if (!Number.isFinite(days) || days < 0 || !recDate || recDate < '2024-01-01') {
      continue;
    }
    allRecentDays.push(days);
    const office = officeOf(r);
    if (!office.code) continue;
    const key = `${office.code}|${office.label}`;
    const cur = agencyDays.get(key) ?? { office, sumDays: 0, count: 0, majorCount: 0 };
    cur.sumDays += days;
    cur.count += 1;
    if (reportedYes(r.economically_significant) || reportedYes(r.major)) {
      cur.majorCount += 1;
    }
    agencyDays.set(key, cur);
  }

  allRecentDays.sort((a, b) => a - b);
  const medianOiraDays =
    allRecentDays.length > 0
      ? (allRecentDays[Math.floor((allRecentDays.length - 1) / 2)] +
          allRecentDays[Math.floor(allRecentDays.length / 2)]) /
        2
      : null;

  const overallStat = lifecycleStats.find(
    (s) => !s.agency_code && String(s.stratum ?? '').toLowerCase() === 'all'
  );
  // Only a finished rule has a proposal-to-final time, so unfinished ones are not the base.
  const proposedRules = Math.round(asNumber(overallStat?.rules));
  const finishedRules = Math.round(asNumber(overallStat?.finals));
  const overallMedianDays =
    overallStat?.median_days == null ? null : Number(overallStat.median_days);

  const ranked = [...agencyDays.values()]
    .filter((v) => v.count >= 25)
    .map((v) => ({ mean: v.sumDays / v.count, ...v }))
    .sort((a, b) => b.mean - a.mean || a.office.label.localeCompare(b.office.label))
    .slice(0, 6);
  if (!ranked.length || medianOiraDays == null) return base;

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
          ...(isPlaceholderEntityKey(r.rin) ? {} : { rule: { kind: 'archetype' as const, archetype: 'federal-rule' as const, key: String(r.rin) } }),
        },
        sortValues: { received },
      };
    });

  const count = underReview.length.toLocaleString('en-US');
  const period = 'received since January 2024';
  const slowest = ranked[0].office.label;
  const headline = `${count} federal rules and notices are under White House review. Half of the finished reviews received since January 2024 took more than ${medianOiraDays} days`;
  const summary = `The White House regulatory office (OIRA) lists ${count} rules and notices under review. Half of the finished reviews ${period} took more than ${medianOiraDays} days. ${slowest} rules waited longest, ${Math.round(ranked[0].mean)} days on average.${openDockets.length > 0 ? ` You can comment on at least ${openDockets.length.toLocaleString('en-US')} rules and notices now.` : ''}`;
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
    {
      key: 'review-median',
      label: 'Concluded review median',
      value: `${medianOiraDays} days`,
      numericValue: medianOiraDays,
      plainNote: `Across ${allRecentDays.length.toLocaleString('en-US')} finished reviews ${period} with a recorded length`,
      stafferNote: 'oira_reviews · Concluded',
    },
    ...(finishedRules > 0 && overallMedianDays != null
      ? [
          {
            key: 'proposal-to-final-median',
            label: 'Proposal-to-final median',
            value: `${overallMedianDays} days`,
            numericValue: overallMedianDays,
            plainNote: `Half of ${finishedRules.toLocaleString('en-US')} finished rules took longer than this from proposal to final rule.`,
            scopeNote:
              proposedRules > finishedRules
                ? `${(proposedRules - finishedRules).toLocaleString('en-US')} rules without a final version are not counted. White House review is only one part of this time.`
                : 'White House review is only one part of this time.',
            stafferNote: 'agency_lifecycle_stats · all',
          },
        ]
      : []),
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
    comparisonChart: {
      id: 'oira-avg-days-live',
      title: 'Offices whose rules wait longest for White House review',
      subtitle: `Offices with at least 25 concluded reviews ${period}, ranked by mean calendar days. The overall median above includes smaller offices.`,
      primarySeriesName: 'Average days',
      unit: 'days',
      sourceTable: 'oira_reviews',
      points: ranked.map(({ office, mean, count: reviewCount, majorCount }) => ({
        label: office.label,
        destination: linkTo(office),
        primaryValue: Math.round(mean),
        primaryLabel: `${Math.round(mean)} days`,
        meta: `${reviewCount} reviews · ${majorCount} marked major or economically significant`,
      })),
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
  const [oiraReviews, oiraMeetings, lifecycleStats, agencies, openDockets] =
    await Promise.all([
      loaderCtx.read<OiraReviewRow>('oira_reviews', [
        'rin',
        'agency_code',
        'agency_name',
        'title',
        'stage',
        'review_status',
        'received_date',
        'review_days',
        'economically_significant',
        'major',
      ]),
      loaderCtx.read<OiraMeetingRow>('oira_meetings', [
        'meeting_status',
        'meeting_date',
      ]),
      loaderCtx.read<AgencyLifecycleStatRow>('agency_lifecycle_stats', [
        'agency_code',
        'stratum',
        'rules',
        'finals',
        'median_days',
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
    lifecycleStats,
    loaderCtx.ctx,
    agencies,
    openDockets,
    today
  );
}
