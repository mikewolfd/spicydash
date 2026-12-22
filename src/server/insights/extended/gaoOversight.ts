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
import { countStat } from '../insightStats.ts';
import {
  formatDateOrFallback,
  makeBars,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

const NO_AGENCY = 'Agency not reported';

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
  const byAgency = topCounts(openRecs, 'agency', NO_AGENCY).slice(
    0,
    7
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
        recommendation: str(r.recommendation, 'Text unavailable'),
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
  }, '');
  const asOf = snapshot ? ` on ${formatUtcShortDate(snapshot)}` : '';
  const dropped = recs.rows.length - openRecs.length;
  const open = openRecs.length.toLocaleString('en-US');
  const top = byAgency[0];
  const headline = top
    ? `${top.key} has the most open GAO recommendations: ${top.count.toLocaleString('en-US')} of ${open}${asOf}`
    : 'No open GAO recommendations are on record';

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}. They come from ${openReportSet.size.toLocaleString('en-US')} reports and are addressed to ${openAgencySet.size.toLocaleString('en-US')} agencies and offices. Closed recommendations are not in this data.`,
    whyItMatters:
      'The Government Accountability Office (GAO) checks how agencies spend money and tells them what to fix. A recommendation stays open until GAO agrees it was carried out.',
    takeaways: [
      `${priorityOpenRecs.length.toLocaleString('en-US')} of the ${open} open recommendations are marked as a priority by GAO.`,
      'This data holds only recommendations that are or were recently open, so it cannot show how often agencies follow GAO advice.',
    ],
    stats: [
      countStat({
        key: 'open',
        label: 'Open recommendations',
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
    comparisonChart: {
      id: 'gao-open-by-agency',
      title: 'Who has the most open GAO recommendations',
      subtitle: `Recommendations on GAO's open list${asOf}, by the agency or office that must act.`,
      sourceTable: 'gao_recommendations',
      primarySeriesName: 'Open recommendations',
      unit: 'count',
      points: makeBars(
        byAgency.map((a) => ({
          label: a.key,
          value: a.count,
          valueLabel: `${a.count.toLocaleString('en-US')} open`,
          tableFilter: a.key === NO_AGENCY ? undefined : { filter: openGaoFilter(a.key) },
        }))
      ),
    },
    tables: [
      {
        id: 'gao-open-recommendations-table',
        title: 'Newest open GAO recommendations',
        subtitle: `The ${rows.length} newest of ${open} open recommendations, linked to GAO.gov.`,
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
