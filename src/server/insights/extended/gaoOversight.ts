import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import { reportedYes } from '../../dashboardSources.ts';
import {
  formatDateOrFallback,
  makeBars,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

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
  const byAgency = topCounts(openRecs, 'agency', 'Unspecified agency').slice(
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
    const pubNum = str(r.publication_number, 'GAO');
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
        agency: str(r.agency, 'Recipient unavailable'),
        status: str(r.status, 'Open'),
        published: formatDateOrFallback(r.publication_date),
      },
      cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
    };
  });

  const recsScope = `of ${recs.totalRows.toLocaleString('en-US')} tracked recommendations`;

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${openRecs.length.toLocaleString('en-US')} open GAO recommendations across ${openAgencySet.size.toLocaleString('en-US')} recipients`,
    cardSummary: `${openRecs.length.toLocaleString('en-US')} recommendations are listed as open across ${openReportSet.size.toLocaleString('en-US')} reports. Review the actions GAO recommended and who received them.`,
    whyItMatters: `Recommendations listed as open track unresolved GAO audit items separately from the full historical GAO report archive.`,
    takeaways: [
      `${openRecs.length.toLocaleString('en-US')} ${recsScope} are listed as open across ${openAgencySet.size.toLocaleString('en-US')} recipients and ${openReportSet.size.toLocaleString('en-US')} reports (${priorityOpenRecs.length.toLocaleString('en-US')} priority).`,
      `${byAgency[0]?.key ?? 'Leading agency'} has the highest open count (${(byAgency[0]?.count ?? 0).toLocaleString('en-US')} open recommendations).`,
      `The separate GAO reports archive holds ${reportsTotal.toLocaleString('en-US')} published audit reports.`,
    ],
    stats: [
      {
        label: 'Open recommendations',
        value: openRecs.length.toLocaleString('en-US'),
        plainNote: `${openAgencySet.size.toLocaleString('en-US')} recipients · ${openReportSet.size.toLocaleString('en-US')} reports`,
        scopeNote: 'Items listed as open by GAO',
        stafferNote: 'Rows where listed_open === true in gao_recommendations',
      },
      {
        label: 'Priority open items',
        value: priorityOpenRecs.length.toLocaleString('en-US'),
        plainNote: 'High-priority open GAO items',
        stafferNote:
          'listed_open=true and priority flagged in gao_recommendations',
      },
      {
        label: 'Tracked recommendations',
        value: recs.totalRows.toLocaleString('en-US'),
        plainNote: 'All tracked GAO recommendations',
        stafferNote: 'Total rows in gao_recommendations',
      },
      {
        label: 'Published GAO reports',
        value: reportsTotal.toLocaleString('en-US'),
        plainNote: 'Separate GAO report archive',
        stafferNote: 'Total rows in gao_reports',
      },
    ],
    comparisonChart: {
      id: 'gao-open-by-agency',
      title: 'Recipients with the most open GAO recommendations',
      subtitle: `Recommendations listed as open (${openRecs.length.toLocaleString('en-US')} open across ${openAgencySet.size.toLocaleString('en-US')} recipients and ${openReportSet.size.toLocaleString('en-US')} reports).`,
      sourceTable: 'gao_recommendations',
      primarySeriesName: 'Open recommendations',
      unit: 'count',
      points: makeBars(
        byAgency.map((a) => ({
          label: a.key,
          value: a.count,
          valueLabel: `${a.count.toLocaleString('en-US')} open`,
        }))
      ),
    },
    tables: [
      {
        id: 'gao-open-recommendations-table',
        title: 'Recent open GAO recommendations',
        subtitle: `Recommendations listed as open (${openRecs.length.toLocaleString('en-US')} across ${openReportSet.size.toLocaleString('en-US')} reports), linked to GAO.gov.`,
        sourceTable: 'gao_recommendations',
        columns: [
          { key: 'reportNum', label: 'GAO report number', mono: true, officialIdType: 'gao' },
          { key: 'published', label: 'Published', mono: true },
          { key: 'agency', label: 'Recipient' },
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
  const [recs, reports] = await Promise.all([
    ctx.read(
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
      ],
      10_000
    ),
    ctx.count('gao_reports'),
  ]);
  return transformGaoOversight(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    recs,
    reports.totalRows
  );
}
