import type { CivicDestination } from '../../../types/navigation.ts';
import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  findAgencyRecord,
  type AgencyLookupCandidate,
} from '../../../utils/federalAgencyMatching.ts';
import {
  formatHumanSourceTableName,
  formatReadableDate,
} from '../../../utils/homepageFormatting.ts';
import { asNumber, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { reportedYes } from '../../dashboardSources.ts';
import { warnNull } from '../../logger.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  type AgencyLifecycleStatRow,
  type CoreInsightLoaderContext,
  type LiveBuildContext,
  type OiraMeetingRow,
  type OiraReviewRow,
} from './coreTypes.ts';
import { takeawayList } from '../findings.ts';

const AGENCY_DIRECTORY_TABLE = 'refspec.agency-registry-organizations';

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
    return {
      label,
      destination,
      explorerFilter:
        names?.size === 1 ? { tab: 'reviews', filter: label } : { tab: 'reviews', query: code },
    };
  }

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
    const recDate = formatIsoDate(r.received_date);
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
  const overallRulesCount = overallStat
    ? Math.round(asNumber(overallStat.rules))
    : null;
  const overallMedianDays =
    overallStat?.median_days == null ? null : Number(overallStat.median_days);

  const ranked = [...agencyDays.entries()]
    .filter(([, v]) => v.count >= 25)
    .map(([code, v]) => ({ code, mean: v.sumDays / v.count, ...v }))
    .sort((a, b) => b.mean - a.mean || a.code.localeCompare(b.code))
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
      const agency = String(r.agency_code ?? '').trim();
      const received = formatIsoDate(r.received_date);
      return {
        id: `live-oira-${idx}`,
        cells: {
          rule: String(r.title || 'Title unavailable'),
          agency: agency || 'Unknown',
          rin: String(r.rin || 'Not listed'),
          stage: String(r.stage || 'Not listed'),
          received: received || '—',
        },
        cellDestinations: { agency: office(agency).destination },
        sortValues: { received },
      };
    });

  const oldestPending = pendingRows[0];
  const count = underReview.length.toLocaleString('en-US');
  const period = 'received since January 2024';
  const headline = `${count} reviews pending at OIRA · ${medianOiraDays} days median for concluded reviews`;
  const summary = `The Office of Information and Regulatory Affairs lists ${count} pending reviews. Completed reviews ${period} took a median of ${medianOiraDays} days.`;
  const stats: InsightDashboard['stats'] = [
    {
      label: 'Pending OIRA reviews',
      value: count,
      plainNote: 'Marked under review in our data',
      stafferNote: 'oira_reviews · Under Review',
    },
    {
      label: 'Concluded review median',
      value: `${medianOiraDays} days`,
      plainNote: `${allRecentDays.length.toLocaleString('en-US')} concluded reviews ${period} with a recorded duration`,
      stafferNote: 'oira_reviews · Concluded',
    },
    ...(overallRulesCount != null && overallMedianDays != null
      ? [
          {
            label: 'Proposal-to-final median',
            value: `${overallMedianDays} days`,
            plainNote: `Published estimate for ${overallRulesCount.toLocaleString('en-US')} rulemakings across agencies. This covers a different process from OIRA review.`,
            stafferNote: 'agency_lifecycle_stats · all',
          },
        ]
      : []),
    {
      label: 'Completed meeting entries',
      value: completedMeetings.length.toLocaleString('en-US'),
      plainNote: `${meetingPeriod}. The log covers a separate period and can contain repeated entries.`,
      scopeNote: `${oiraMeetings.length.toLocaleString('en-US')} log rows across all statuses. The comment archive has ${commentPeriodsRowCount.toLocaleString('en-US')} period records.`,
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
    takeaways: takeawayList(
      `Reviews from ${office(ranked[0].code).label} take the longest, averaging ${Math.round(ranked[0].mean).toLocaleString('en-US')} days across ${ranked[0].count.toLocaleString('en-US')} concluded reviews.`,
      oldestPending &&
        `The oldest pending review reached OIRA on ${formatReadableDate(String(oldestPending.cells.received))}: ${oldestPending.cells.rule}.`
    ),
    comparisonChart: {
      id: 'oira-avg-days-live',
      title: 'Longest average OIRA reviews by office',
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
          'The review log identifies pending rules. A rule number can recur across reviews, so it cannot identify which meetings belong to this review.',
        sourceTable: 'oira_reviews',
        columns: [
          { key: 'rule', label: 'Rule title' },
          { key: 'agency', label: 'Office', mono: true },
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
  const [oiraReviews, oiraMeetings, lifecycleStats, directory] =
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
      getMultiCatalogData().catch(warnNull('live-insights', AGENCY_DIRECTORY_TABLE)),
    ]);
  if (directory) {
    loaderCtx.sources.add(AGENCY_DIRECTORY_TABLE, 'Agency names for review records');
  }
  const dashboard = buildRulemakingInsight(
    loaderCtx.base,
    oiraReviews,
    oiraMeetings,
    lifecycleStats,
    loaderCtx.sources.count('comment_periods', loaderCtx.manifest.tableRowCounts),
    loaderCtx.ctx,
    directory?.agencies
  );
  return directory
    ? dashboard
    : { ...dashboard, missingSources: [formatHumanSourceTableName(AGENCY_DIRECTORY_TABLE)] };
}
