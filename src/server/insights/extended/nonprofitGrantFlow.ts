import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { optionalSortValue } from '../../dashboardSources.ts';
import {
  formatDateOrFallback,
  makeBars,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { takeawayList } from '../findings.ts';

export function transformNonprofitGrantFlow(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  filings: ExtendedTableSlice
): InsightDashboard {
  // An amendment can cover the same period as an earlier report. Never
  // sum these filings into an organization total without a replacement key.
  const latest = filings.rows.reduce((end, r) => {
    const date = formatIsoDate(r.period_end_date);
    return date > end ? date : end;
  }, '');
  if (!latest) throw new Error('Missing Form 8872 reporting periods');
  const year = latest.slice(0, 4);
  const inYear = filings.rows.filter((r) =>
    formatIsoDate(r.period_end_date).startsWith(year)
  );
  const amendments = inYear.filter(
    (r) => str(r.amended_report_indicator) === '1'
  ).length;
  const orgs = new Set(inYear.map((r) => str(r.ein)).filter(Boolean)).size;
  const ranked = inYear
    .filter(
      (r) =>
        str(r.amended_report_indicator) === '0' && r.total_sched_b != null
    )
    .sort(
      (a, b) =>
        num(b.total_sched_b) - num(a.total_sched_b) ||
        str(a.form_id_number).localeCompare(str(b.form_id_number))
    )
    .slice(0, 12);

  const rows: DataTableRow[] = ranked.map((r) => ({
    id: `form-${str(r.form_id_number)}`,
    cells: {
      org: normalizeDisplayName(str(r.organization_name, 'Name unavailable')),
      period: `${formatDateOrFallback(r.period_begin_date)} to ${formatDateOrFallback(r.period_end_date)}`,
      form: str(r.form_id_number),
      receipts:
        r.total_sched_a == null
          ? 'Not reported'
          : formatUsdCompact(num(r.total_sched_a)),
      spending: formatUsdCompact(num(r.total_sched_b)),
    },
    sortValues: {
      spending: num(r.total_sched_b),
      ...optionalSortValue('receipts', r.total_sched_a),
    },
  }));

  const topReport = rows[0];
  const reports = inYear.length.toLocaleString('en-US');
  const subtitle = `Reporting periods ending in ${year} through ${latest}. Each bar represents one original report. Amendments are excluded and later corrections may change the amounts.`;

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${reports} political organization reports for periods ending in ${year}`,
    cardSummary: `${orgs.toLocaleString('en-US')} organizations filed ${reports} IRS Form 8872 reports for periods ending in ${year}, including ${amendments.toLocaleString('en-US')} amendments. Compare receipts and spending by report.`,
    takeaways: takeawayList(
      topReport &&
        `${topReport.cells.org} reported the most spending on one original report: ${topReport.cells.spending} for ${topReport.cells.period}.`
    ),
    stats: [
      {
        label: `${year} reports`,
        value: reports,
        numericValue: inYear.length,
        unitKind: 'count',
        periodLabel: year,
        plainNote: `Periods ending through ${latest}`,
        stafferNote: 'period_end_date',
      },
      {
        label: 'Organizations',
        value: orgs.toLocaleString('en-US'),
        numericValue: orgs,
        unitKind: 'count',
        periodLabel: year,
        plainNote: 'Distinct employer identification numbers',
        stafferNote: 'Distinct EIN',
      },
      {
        label: 'Amendments',
        value: amendments.toLocaleString('en-US'),
        numericValue: amendments,
        unitKind: 'count',
        periodLabel: year,
        plainNote: 'Included in report count, excluded from ranking',
        stafferNote: 'amended_report_indicator',
      },
      {
        label: 'All reporting years',
        value: filings.totalRows.toLocaleString('en-US'),
        numericValue: filings.totalRows,
        unitKind: 'count',
        plainNote: 'Form 8872 reports in the archive',
        stafferNote: 'irs527_form8872',
      },
    ],
    comparisonChart: {
      id: 'irs-spending',
      title: 'Largest reported expenditures by filing',
      subtitle,
      sourceTable: 'irs527_form8872',
      primarySeriesName: 'Schedule B expenditures',
      unit: 'usd',
      points: makeBars(
        rows.map((r, idx) => ({
          label: r.cells.org,
          meta: `${r.cells.period} · ID ${r.cells.form}`,
          value: Number(r.sortValues!.spending),
          valueLabel: r.cells.spending,
          explorerFilter: str(ranked[idx].ein)
            ? { tab: 'orgs', query: str(ranked[idx].ein) }
            : undefined,
        }))
      ),
    },
    tables: [
      {
        id: 'irs-reports',
        title: 'Receipts and expenditures by reporting period',
        subtitle:
          'Original reports ranked by Schedule B expenditures. Reporting periods vary in length and may overlap. Adding the rows can double-count money.',
        sourceTable: 'irs527_form8872',
        columns: [
          { key: 'org', label: 'Organization' },
          { key: 'period', label: 'Period' },
          { key: 'form', label: 'Report ID', mono: true },
          { key: 'receipts', label: 'Receipts', align: 'right', mono: true },
          { key: 'spending', label: 'Expenditures', align: 'right', mono: true },
        ],
        rows,
      },
    ],
  };
}

export async function buildNonprofitGrantFlowInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const filings = await ctx.read(
    'irs527_form8872',
    [
      'form_id_number',
      'organization_name',
      'ein',
      'period_begin_date',
      'period_end_date',
      'total_sched_a',
      'total_sched_b',
      'amended_report_indicator',
    ],
    90_000
  );
  return transformNonprofitGrantFlow(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    filings
  );
}
