import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
  formatIsoDate,
  formatUtcShortDate,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { optionalSortValue } from '../../dashboardSources.ts';
import { countStat, rankedBars } from '../insightStats.ts';
import {
  makeBars,
  readableSpan,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

function reportPeriod(row: Record<string, unknown>): string {
  return readableSpan([formatIsoDate(row.period_begin_date), formatIsoDate(row.period_end_date)]);
}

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
      org: normalizeDisplayName(str(r.organization_name)) || 'Name not reported',
      period: reportPeriod(r),
      form: str(r.form_id_number),
      receipts:
        r.total_sched_a == null
          ? 'Not reported'
          : formatUsdCompact(num(r.total_sched_a)),
      spending: formatUsdCompact(num(r.total_sched_b)),
    },
    cellDestinations: /^\d{9}$/.test(str(r.ein).replace(/\D/g, ''))
      ? { org: { kind: 'archetype', archetype: 'nonprofit-527', key: str(r.ein) } }
      : undefined,
    sortValues: {
      spending: num(r.total_sched_b),
      ...optionalSortValue('receipts', r.total_sched_a),
    },
  }));

  const reports = inYear.length.toLocaleString('en-US');
  const through = formatUtcShortDate(latest);
  const subtitle = `Spending in each original report for a period ending in ${year}, through ${through}. An organization can appear once for each report. Corrected reports are left out.`;
  const top = rows[0];
  const headline = top
    ? `${top.cells.org} reported ${top.cells.spending} in spending for ${top.cells.period}, the most in any original report by a tax-exempt political group for ${year}`
    : `${orgs.toLocaleString('en-US')} tax-exempt political groups filed ${reports} reports for ${year}`;

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}. ${orgs.toLocaleString('en-US')} groups filed ${reports} reports for periods ending in ${year}.`,
    takeaways: [
      `${orgs.toLocaleString('en-US')} tax-exempt political groups filed ${reports} reports for periods ending in ${year}, including ${amendments.toLocaleString('en-US')} corrections.`,
    ],
    stats: [
      countStat({
        key: 'irs-reports',
        label: `${year} reports`,
        value: inYear.length,
        periodLabel: year,
        plainNote: `IRS reports by political groups for periods ending through ${through}`,
        stafferNote: 'irs527_form8872 · reports in the year',
        targetSectionId: 'irs-reports',
      }),
      countStat({
        key: 'irs-organizations',
        label: 'Organizations',
        value: orgs,
        periodLabel: year,
        plainNote: `Different groups that filed for ${year}`,
        stafferNote: 'irs527_form8872 · distinct tax IDs',
      }),
      countStat({
        key: 'irs-amendments',
        label: 'Corrected reports',
        value: amendments,
        periodLabel: year,
        plainNote: `Part of the ${year} reports, but not in the ranking`,
        stafferNote: 'irs527_form8872 · amended reports',
      }),
      countStat({
        key: 'irs-all-reports',
        label: 'All reporting years',
        value: filings.totalRows,
        plainNote: 'Reports in the archive for every year',
        stafferNote: 'irs527_form8872 · rows',
      }),
    ],
    comparisonChart: {
      id: 'irs-spending',
      title: `Largest spending reports by political groups in ${year}`,
      subtitle,
      sourceTable: 'irs527_form8872',
      primarySeriesName: 'Reported spending',
      unit: 'usd',
      points: makeBars(
        rows.map((r) => ({
          label: r.cells.org,
          meta: r.cells.period,
          value: Number(r.sortValues!.spending),
          valueLabel: r.cells.spending,
        }))
      ),
    },
    tables: [
      {
        id: 'irs-reports',
        title: 'Money raised and spent, by report',
        subtitle:
          'Original reports ranked by spending. Periods vary in length and may overlap, so do not add the rows together.',
        sourceTable: 'irs527_form8872',
        columns: [
          { key: 'org', label: 'Organization' },
          { key: 'period', label: 'Period' },
          { key: 'form', label: 'Report ID', mono: true },
          { key: 'receipts', label: 'Raised', align: 'right', mono: true },
          { key: 'spending', label: 'Spent', align: 'right', mono: true },
        ],
        rows,
        visual: rankedBars(
          'Reported spending',
          rows.slice(0, 8).map((r) => ({
            id: r.id,
            label: r.cells.org,
            sublabel: r.cells.period,
            value: Number(r.sortValues!.spending),
            valueLabel: r.cells.spending,
          }))
        ),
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
