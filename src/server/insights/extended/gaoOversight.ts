import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asString as str,
  formatIsoDate,
  formatUtcShortDate,
} from '../../../utils/civicPrimitives.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import { reportedYes } from '../../dashboardSources.ts';
import { openGaoFilter } from '../../tableFilterNames.ts';
import { countStat, shareOf } from '../insightStats.ts';
import {
  formatDateOrFallback,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

const NO_AGENCY = 'Agency not reported';

/** These recipients are outside the executive branch and remain in the evidence table. */
const OTHER_OFFICES = new Set([
  NO_AGENCY, 'Administrative Office of the United States Courts', 'Judicial Conference of the United States',
  'Washington Metropolitan Area Transit Authority',
]);

export function gaoBacklog(open: Record<string, unknown>[], asOf: string) {
  const groups = new Map<string, { open: number; days: number[]; older: number }>();
  const cutoff = String(Number(asOf.slice(0, 4)) - 5) + asOf.slice(4);
  for (const row of open) {
    const agency = str(row.agency, NO_AGENCY);
    // Many older congressional matters have no recommendation_kind.
    const name = /^Congress$/i.test(agency) || row.recommendation_kind === 'matter' ? 'Congress' : agency;
    const group = groups.get(name) ?? { open: 0, days: [], older: 0 };
    group.open++;
    const date = formatIsoDate(row.publication_date);
    const days = (Date.parse(asOf) - Date.parse(date)) / 86_400_000;
    if (Number.isFinite(days) && days >= 0) {
      group.days.push(days);
      if (date < cutoff) group.older++;
    }
    groups.set(name, group);
  }
  return Array.from(groups, ([agency, { open, days, older }]) => {
    days.sort((a, b) => a - b);
    const mid = Math.floor(days.length / 2);
    const median = days.length ? (days[mid] + days[Math.floor((days.length - 1) / 2)]) / 2 : null;
    return {
      agency, open, dated: days.length, median, olderShare: shareOf(older, days.length),
      congress: agency === 'Congress', executive: agency !== 'Congress' && !OTHER_OFFICES.has(agency),
    };
  }).sort((a, b) => Number(b.congress) - Number(a.congress) ||
    (b.median ?? -1) - (a.median ?? -1) || (b.olderShare ?? -1) - (a.olderShare ?? -1) || a.agency.localeCompare(b.agency));
}

const years = (days: number) => `${(days / 365.2425).toFixed(2)} years`;

export function transformGaoOversight(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  recs: ExtendedTableSlice,
  reportsTotal: number
): InsightDashboard {
  const openRecs = recs.rows.filter((r) => r.listed_open === true);
  const priorityOpenRecs = openRecs.filter((r) => reportedYes(r.priority));
  const openAgencySet = new Set(
    openRecs.map((r) => str(r.agency)).filter(Boolean)
  );
  const openReportSet = new Set(
    openRecs.map((r) => str(r.publication_number)).filter(Boolean)
  );
  const recentOpen = [...openRecs]
    .sort((a, b) =>
      formatIsoDate(b.publication_date).localeCompare(
        formatIsoDate(a.publication_date)
      )
    )
    .slice(0, 15);

  const rows: DataTableRow[] = recentOpen.map((r, idx) => {
    const pubNum = str(r.publication_number, 'Not reported');
    const gaoLink = composeOfficialSourceLink(pubNum, 'gaoReport');
    const cellHrefs: NonNullable<DataTableRow['cellHrefs']> = {};
    if (gaoLink) {
      cellHrefs.reportNum = { url: gaoLink.url, label: gaoLink.label };
      cellHrefs.title = { url: gaoLink.url, label: gaoLink.label };
    }
    return {
      id: `gao-${pubNum}-${idx}`,
      cells: {
        reportNum: pubNum,
        title: str(r.publication_title, 'GAO report'),
        recommendation: str(r.recommendation, 'Text not reported'),
        agency: str(r.agency, 'Not reported'),
        status: str(r.status, 'Open'),
        published: formatDateOrFallback(r.publication_date),
      },
      cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
      sortValues: { published: formatIsoDate(r.publication_date) },
    };
  });

  const snapshot = openRecs.reduce((latest, r) => {
    const seen = formatIsoDate(r.last_seen);
    return seen > latest ? seen : latest;
  }, '') || formatIsoDate(updatedDate);
  const asOf = snapshot ? ` on ${formatUtcShortDate(snapshot)}` : '';
  const dropped = recs.rows.length - openRecs.length;
  const open = openRecs.length.toLocaleString('en-US');
  const groups = gaoBacklog(openRecs, snapshot);
  const congress = groups.find((group) => group.congress);
  const executive = groups.filter((group) => group.executive && group.dated);
  const large = executive.filter((group) => group.dated >= 25);
  const charted = [...(congress ? [congress] : []), ...(large.length ? large : executive).slice(0, 7)];
  const points = charted.flatMap((group) => {
    const { agency, median, olderShare, open, dated, congress } = group;
    if (median == null || olderShare == null) return [];
    return [{
      label: agency, primaryValue: median, primaryLabel: years(median),
      backlog: { congress, olderShare, open, dated },
      tableFilter: { filter: openGaoFilter(agency) },
    }];
  });
  const headline = congress?.median != null
    ? `Congress has ${congress.open} open matters from GAO. Their median age is ${years(congress.median)}`
    : `GAO listed ${open} open recommendations${asOf}`;

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}. GAO lists ${open} open items from ${openReportSet.size.toLocaleString('en-US')} reports${asOf}.`,
    takeaways: [
      'This data holds only recommendations that are or were recently open, so it cannot show how often agencies follow GAO advice.',
    ],
    stats: [
      countStat({
        key: 'open',
        label: 'Open matters and recommendations',
        value: openRecs.length,
        asOfDate: snapshot || undefined,
        plainNote: `From ${openReportSet.size.toLocaleString('en-US')} reports, to ${openAgencySet.size.toLocaleString('en-US')} agencies and offices`,
        scopeNote: `On GAO's open list${asOf}. Closed ones are not in this data.`,
        stafferNote: 'gao_recommendations · listed_open',
        targetSectionId: 'gao-open-recommendations-table',
      }),
      countStat({
        key: 'priority',
        label: 'Priority open items',
        value: priorityOpenRecs.length,
        plainNote: 'The ones GAO says matter most',
        stafferNote: 'gao_recommendations · listed_open and priority',
      }),
      ...(dropped > 0
        ? [
            countStat({
              key: 'dropped',
              label: 'Recently left the open list',
              value: dropped,
              plainNote: `Seen as open earlier, but no longer on GAO's open list${asOf}`,
              scopeNote: 'The data does not say how they were settled',
              stafferNote: 'gao_recommendations · no longer listed_open',
            }),
          ]
        : []),
      countStat({
        key: 'reports',
        label: 'Published GAO reports',
        value: reportsTotal,
        plainNote: 'All reports in the separate GAO archive',
        stafferNote: 'gao_reports · rows',
      }),
    ],
    comparisonChart: points.length ? {
      id: 'gao-open-by-agency',
      title: 'How long have GAO findings been open?',
      subtitle: `Age since publication${asOf}. Executive agencies are ranked by median age, then by the share over five years.${large.length ? ' The chart includes agencies with at least 25 dated items.' : ''}`,
      variant: 'gao-backlog',
      sourceTable: 'gao_recommendations',
      primarySeriesName: 'Median open age',
      unit: 'days',
      points,
    } : {
      id: 'gao-open-count', title: 'Open GAO findings', subtitle: 'No dated open items are available for an age comparison.',
      sourceTable: 'gao_recommendations', primarySeriesName: 'Open items', unit: 'count',
      points: [{ label: 'Open items', primaryLabel: open, primaryValue: openRecs.length }],
    },
    tables: [
      {
        id: 'gao-age',
        title: 'Open GAO findings by recipient',
        subtitle: 'Only dated items enter the median age and the share over five years. Each row shows the number with dates.',
        sourceTable: 'gao_recommendations',
        columns: [
          { key: 'agency', label: 'Recipient' }, { key: 'type', label: 'Group' },
          { key: 'open', label: 'Open' }, { key: 'dated', label: 'Dated' },
          { key: 'median', label: 'Median age' }, { key: 'share', label: 'Over 5 years' },
        ],
        rows: groups.map(({ agency, executive, congress, open, dated, median, olderShare }) => ({
          id: agency,
          cells: {
            agency, type: congress ? 'Matters for Congressional Consideration' : executive ? 'Executive agency' : 'Other',
            open: String(open), dated: String(dated), median: median == null ? 'Unknown' : years(median),
            share: olderShare == null ? 'Unknown' : `${olderShare.toFixed(1)}%`,
          },
          sortValues: { open, dated, ...(median == null || olderShare == null ? {} : { median, share: olderShare }) },
        })),
      },
      {
        id: 'gao-open-recommendations-table',
        title: 'Newest open matters and recommendations',
        subtitle: `The ${rows.length} newest of ${open} open items, linked to GAO.gov.`,
        totalMatches: openRecs.length,
        sourceTable: 'gao_recommendations',
        columns: [
          { key: 'reportNum', label: 'GAO report number', mono: true, officialIdType: 'gao' },
          { key: 'published', label: 'Published', mono: true },
          { key: 'agency', label: 'Agency' },
          { key: 'status', label: 'Status' },
          { key: 'title', label: 'Report title', fullWidth: true },
          { key: 'recommendation', label: 'Recommended action', fullWidth: true },
        ],
        rows,
      },
    ],
  };
}

export async function buildGaoOversightInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const reports = ctx.count('gao_reports');
  const recs = await ctx.read(
    'gao_recommendations',
    [
      'publication_number',
      'publication_title',
      'recommendation',
      'recommendation_kind',
      'publication_date',
      'agency',
      'status',
      'listed_open',
      'priority',
      'last_seen',
    ],
    10_000
  );
  return transformGaoOversight(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    recs,
    reports.totalRows
  );
}
