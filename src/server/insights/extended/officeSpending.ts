import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { asNumber as num } from '../../../utils/civicPrimitives.ts';
import { formatReadableDate } from '../../../utils/homepageFormatting.ts';
import { committeeReports, REPORT_COLUMNS } from '../../committeeReports.ts';
import {
  makeBars,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { partOf, takeawayList } from '../findings.ts';

export function transformOfficeSpending(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  allowancePages: ExtendedTableSlice,
  activityReports: ExtendedTableSlice,
  houseDisclosureCount: number
): InsightDashboard {
  const parsedPages = allowancePages.rows.filter(
    (row) => row.page_status === 'allowance_summary_read'
  );
  const byYear = topCounts(allowancePages.rows, 'report_year', 'Undated')
    .sort((a, b) => b.key.localeCompare(a.key))
    .slice(0, 7);
  const totalExtractedRecords = parsedPages.reduce(
    (s, r) => s + num(r.record_count),
    0
  );
  const reports = committeeReports(activityReports.rows);
  const unreadablePages = allowancePages.totalRows - parsedPages.length;
  const latestReport = reports[0];
  const differing = reports.filter((report) => report.differingCounts).length;
  const rows: DataTableRow[] = reports.map(
    ({ packageId, meta, committee, rawTitle, date, bills }) => ({
      id: packageId,
      cells: {
        report: meta.reportCitation || packageId,
        committee:
          [meta.chamber, committee || rawTitle].filter(Boolean).join(' ') ||
          'Name unavailable',
        congress: meta.periodLabel || 'Not stated',
        bills: bills || 'Not stated',
        issued: date || 'Undated',
      },
      cellHrefs: meta.govInfoUrl
        ? {
            report: {
              url: meta.govInfoUrl,
              label: `Read ${meta.reportCitation || packageId} on GovInfo`,
            },
          }
        : undefined,
    })
  );

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${allowancePages.totalRows.toLocaleString('en-US')} House allowance pages and ${reports.length} committee reports`,
    cardSummary: `${parsedPages.length.toLocaleString('en-US')} of ${allowancePages.totalRows.toLocaleString('en-US')} House allowance pages yielded ${totalExtractedRecords.toLocaleString('en-US')} entries. Browse ${reports.length} House and Senate committee reports by issue date.`,
    takeaways: takeawayList(
      unreadablePages > 0 &&
        `${partOf(unreadablePages, allowancePages.totalRows, 'allowance pages')} could not be read, so the entries are incomplete.`,
      latestReport?.date &&
        `The newest committee report is ${latestReport.meta.reportCitation || latestReport.packageId}, issued ${formatReadableDate(latestReport.date)}.`
    ),
    stats: [
      {
        label: 'Allowance pages',
        value: allowancePages.totalRows.toLocaleString('en-US'),
        plainNote: `${unreadablePages.toLocaleString('en-US')} pages could not be read`,
        stafferNote: 'Total rows in house_allowance_summary_pages',
      },
      {
        label: 'Allowance entries',
        value: totalExtractedRecords.toLocaleString('en-US'),
        plainNote: `From ${parsedPages.length.toLocaleString('en-US')} readable pages`,
        stafferNote: 'Sum of record_count across summary pages',
      },
      {
        label: 'Activity reports',
        value: String(reports.length),
        plainNote: `${reports.length} reports across ${activityReports.rows.length} text versions`,
        stafferNote: 'Distinct GovInfo package IDs',
      },
      {
        label: 'House disclosures',
        value: houseDisclosureCount.toLocaleString('en-US'),
        plainNote: 'House financial disclosure index entries across filing types',
        stafferNote: 'Total rows in house_disclosure_filings',
      },
    ],
    comparisonChart: {
      id: 'office-allowance-by-year',
      sourceTable: 'house_allowance_summary_pages',
      title: 'House allowance summary coverage by year',
      subtitle:
        'Pages in the seven latest reporting years, including pages without usable entries. The last year may be incomplete.',
      primarySeriesName: 'Summary pages',
      unit: 'count',
      points: makeBars(
        byYear.map((y) => ({
          label: `Year ${y.key}`,
          value: y.count,
          valueLabel: `${y.count.toLocaleString('en-US')} pages`,
          explorerFilter: { tab: 'allowances', filter: y.key },
        }))
      ),
    },
    tables: [
      {
        id: 'office-committee-activity',
        title: 'House and Senate committee reports',
        subtitle:
          'Each report appears once, newest first. A report can cover an earlier Congress than the one that issued it.',
        scopeNote: `Bill counts differ across text versions for ${differing} reports. Ranges show the lowest and highest counts of distinct bills cited.`,
        sourceTable: 'house_activity_reports',
        columns: [
          { key: 'report', label: 'Report' },
          { key: 'committee', label: 'Committee' },
          { key: 'congress', label: 'Period covered' },
          {
            key: 'bills',
            label: 'Bills cited',
            align: 'right',
            mono: true,
            sortable: false,
          },
          { key: 'issued', label: 'Date issued', mono: true },
        ],
        rows,
      },
    ],
  };
}

export async function buildOfficeSpendingInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [allowancePages, activityReports, houseDisclosures] = await Promise.all([
    ctx.read(
      'house_allowance_summary_pages',
      ['report_year', 'record_count', 'page_status'],
      5_000
    ),
    ctx.read('house_activity_reports', REPORT_COLUMNS, 1_000),
    ctx.count('house_disclosure_filings'),
  ]);
  return transformOfficeSpending(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    allowancePages,
    activityReports,
    houseDisclosures.totalRows
  );
}
