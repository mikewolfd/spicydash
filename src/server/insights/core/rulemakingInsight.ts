import type { CivicDestination } from '../../../types/navigation.ts';
import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  findAgencyRecord,
  type AgencyLookupCandidate,
} from '../../../utils/federalAgencyMatching.ts';
import { reportedYes } from '../../dashboardSources.ts';
import { warnEmpty } from '../../logger.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  toIsoDate,
  toNum,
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
  commentPeriodsRowCount: number,
  ctx: LiveBuildContext,
  agencies: AgencyLookupCandidate[] = []
): InsightDashboard {
  // OIRA office codes are local to the review file. Prefer the publisher's full
  // name and link only when a directory entry resolves without ambiguity.
  const officeNames = new Map<string, Set<string>>();
  function office(code: string) {
    const names = officeNames.get(code);
    const label = names?.size === 1 ? [...names][0] : code;
    const agency =
      names && names.size > 1
        ? undefined
        : findAgencyRecord(agencies, label) ?? findAgencyRecord(agencies, code);
    const destination: CivicDestination = agency
      ? {
          kind: 'archetype',
          archetype: 'federal-agency',
          key: agency.resource_iri,
        }
      : { kind: 'none' };
    return { label, destination };
  }

  const underReview = oiraReviews.filter(
    (r) => String(r.review_status ?? '').toLowerCase() === 'under review'
  );
  // A RIN can be used for several reviews. The log does not have a review-specific join key.
  const completedMeetings = oiraMeetings.filter(
    (r) => r.meeting_status === 'Completed'
  );
  const meetingDates = completedMeetings
    .map((r) => toIsoDate(r.meeting_date))
    .filter(Boolean)
    .sort();
  const meetingPeriod = meetingDates.length
    ? `${meetingDates[0]} to ${meetingDates.at(-1)}`
    : 'Dates unavailable';
  const agencyDays = new Map<
    string,
    { sumDays: number; count: number; majorCount: number }
  >();
  const allRecentDays: number[] = [];

  for (const r of oiraReviews) {
    const code = String(r.agency_code ?? '').trim().toUpperCase();
    const name = r.agency_name?.trim();
    if (name && code) {
      const existing = officeNames.get(code) ?? new Set<string>();
      existing.add(name);
      officeNames.set(code, existing);
    }
    if (String(r.review_status ?? '').toLowerCase() !== 'concluded') continue;
    const days =
      r.review_days == null || !String(r.review_days).trim()
        ? NaN
        : Number(r.review_days);
    const recDate = toIsoDate(r.received_date);
    if (!Number.isFinite(days) || days < 0 || !recDate || recDate < '2024-01-01') {
      continue;
    }
    allRecentDays.push(days);
    const ag = code;
    if (!ag) continue;
    const cur = agencyDays.get(ag) ?? { sumDays: 0, count: 0, majorCount: 0 };
    cur.sumDays += days;
    cur.count += 1;
    if (reportedYes(r.economically_significant) || reportedYes(r.major)) {
      cur.majorCount += 1;
    }
    agencyDays.set(ag, cur);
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
  const proposedRules = Math.round(toNum(overallStat?.rules));
  const finishedRules = Math.round(toNum(overallStat?.finals));
  const overallMedianDays =
    overallStat?.median_days == null ? null : Number(overallStat.median_days);

  const ranked = [...agencyDays.entries()]
    .filter(([, v]) => v.count >= 25)
    .map(([code, v]) => ({ code, mean: v.sumDays / v.count, ...v }))
    .sort((a, b) => b.mean - a.mean || a.code.localeCompare(b.code))
    .slice(0, 6);
  if (!ranked.length || medianOiraDays == null) return base;

  const pendingRows = underReview
    .filter((r) => toIsoDate(r.received_date))
    .sort(
      (a, b) =>
        toIsoDate(a.received_date).localeCompare(toIsoDate(b.received_date)) ||
        String(a.rin).localeCompare(String(b.rin))
    )
    .slice(0, 6)
    .map((r, idx): DataTableRow => {
      const agency = String(r.agency_code ?? '').trim().toUpperCase();
      const received = toIsoDate(r.received_date);
      return {
        id: `live-oira-${idx}`,
        cells: {
          rule: String(r.title || 'Title unavailable'),
          agency: agency ? office(agency).label : 'Not listed',
          rin: String(r.rin || 'Not listed'),
          stage: String(r.stage || 'Not listed'),
          received: received || '—',
        },
        cellDestinations: { agency: office(agency).destination },
        sortValues: { received },
      };
    });

  const count = underReview.length.toLocaleString('en-US');
  const period = 'received since January 2024';
  const slowest = office(ranked[0].code).label;
  const headline = `${count} federal rules are waiting for White House review, and half of the reviews received since January 2024 took more than ${medianOiraDays} days`;
  const summary = `The White House regulatory office (OIRA) lists ${count} rules under review. Half of the reviews ${period} took more than ${medianOiraDays} days. ${slowest} rules waited longest, ${Math.round(ranked[0].mean)} days on average.`;
  const stats: InsightDashboard['stats'] = [
    {
      label: 'Pending OIRA reviews',
      value: count,
      numericValue: underReview.length,
      unitKind: 'count',
      plainNote: 'Rules now under review at the White House regulatory office',
      stafferNote: 'oira_reviews · Under Review',
    },
    {
      label: 'Concluded review median',
      value: `${medianOiraDays} days`,
      numericValue: medianOiraDays,
      plainNote: `Across ${allRecentDays.length.toLocaleString('en-US')} finished reviews ${period} with a recorded length`,
      stafferNote: 'oira_reviews · Concluded',
    },
    ...(finishedRules > 0 && overallMedianDays != null
      ? [
          {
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
      label: 'Completed meeting entries',
      value: completedMeetings.length.toLocaleString('en-US'),
      numericValue: completedMeetings.length,
      unitKind: 'count',
      plainNote: `Meetings outside groups held with White House reviewers, ${meetingPeriod}. The log can repeat an entry.`,
      scopeNote: `${oiraMeetings.length.toLocaleString('en-US')} meetings in the log, including cancelled ones. The data also holds ${commentPeriodsRowCount.toLocaleString('en-US')} public comment periods.`,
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
      points: ranked.map(({ code, mean, count: reviewCount, majorCount }) => ({
        ...office(code),
        primaryValue: Math.round(mean),
        primaryLabel: `${Math.round(mean)} days`,
        meta: `${reviewCount} reviews · ${majorCount} marked major or economically significant`,
      })),
    },
    tables: [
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
  const [oiraReviews, oiraMeetings, lifecycleStats, agencies] =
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
    ]);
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
    loaderCtx.sources.count('comment_periods', loaderCtx.manifest.tableRowCounts),
    loaderCtx.ctx,
    agencies
  );
}
