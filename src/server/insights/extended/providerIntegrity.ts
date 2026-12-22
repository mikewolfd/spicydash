import type { InsightDashboard } from '../../../types/entities.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { readFilteredReleaseTable } from '../../core/parquetSlice.ts';
import { openPaymentsTotals } from '../../publishedSummaries.ts';
import { countStat, usdStat } from '../insightStats.ts';
import { makeBars, type ExtendedInsightContext } from './extendedHelpers.ts';
import { postalAreaName } from '../../placeNames.ts';

const PAYMENT_NOTES: Readonly<Record<string, string>> = {
  General: 'Meals, travel, speaking and consulting fees, and other payments that are not for research',
  Research: 'Payments for studies and clinical trials',
};

export function transformProviderIntegrity(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  rows: Record<string, unknown>[]
): { dashboard: InsightDashboard; year: number } {
  const table = 'cms_open_payments_summaries';
  const { year, general, research, states } = openPaymentsTotals(rows);
  const scope = 'Covers doctors and other clinicians. Payments to teaching hospitals are not included.';
  const top = states[0];
  const stats = [general, research].flatMap(({ category, amount, payments }) => [
    usdStat({
      key: `${category.toLowerCase()}-amount`,
      label: `${category} payments`,
      value: amount,
      periodLabel: String(year),
      plainNote: PAYMENT_NOTES[category] ?? scope,
      scopeNote: scope,
      stafferNote: 'cms_open_payments_summaries · national amount',
    }),
    countStat({
      key: `${category.toLowerCase()}-count`,
      label: `${category} payment count`,
      value: payments,
      periodLabel: String(year),
      plainNote: `One clinician can receive many payments in ${year}`,
      stafferNote: 'cms_open_payments_summaries · national count',
    }),
  ]);
  const headline = `Drug and device makers reported paying clinicians ${formatUsdCompact(general.amount)} in ${year}, not counting research`;

  const dashboard: InsightDashboard = {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    stats,
    cardHeadline: headline,
    cardSummary: `${headline}. Clinicians in ${postalAreaName(top.state)} received the most, ${formatUsdCompact(top.amount)}. ${scope}`,
    plainSummary: scope,
    comparisonChart: {
      id: 'general-payments-by-state',
      sourceTable: table,
      unit: 'usd',
      title: `States where clinicians received the most in ${year}`,
      subtitle: `Meals, travel, speaking fees and other payments that are not for research. ${scope}`,
      primarySeriesName: 'General payments',
      points: makeBars(
        states.map(({ state, amount, payments }) => ({
          label: postalAreaName(state),
          value: amount,
          valueLabel: formatUsdCompact(amount),
          meta: `${payments.toLocaleString('en-US')} payments`,
        }))
      ),
    },
    tables: [
      {
        id: 'provider-open-payments-table',
        sourceTable: table,
        title: `Payments to clinicians by state in ${year}`,
        subtitle:
          'States, territories and military mail areas, largest amount first. Payments for research or to clinicians outside the U.S. are not included.',
        columns: [
          { key: 'state', label: 'Location' },
          { key: 'payments', label: 'Payments', align: 'right' },
          { key: 'amount', label: 'General payments', align: 'right' },
        ],
        rows: states.map(({ state, payments, amount }) => ({
          id: state,
          cells: {
            state: postalAreaName(state),
            payments: payments.toLocaleString('en-US'),
            amount: amount.toLocaleString('en-US', {
              style: 'currency',
              currency: 'USD',
            }),
          },
          sortValues: { payments, amount },
        })),
      },
    ],
  };

  return { dashboard, year };
}

export async function buildProviderIntegrityInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const table = 'cms_open_payments_summaries';
  // Let Parquet prune irrelevant row groups. Position and file order do not determine coverage.
  const rows = await readFilteredReleaseTable(
    ctx.manifest,
    table,
    [
      'aggregation_level',
      'program_year',
      'recipient_type',
      'state',
      'country_code',
      'payment_category',
      'category_amount_usd',
      'category_payment_count',
    ],
    { aggregation_level: { $in: ['national', 'states'] } }
  );
  const { dashboard, year } = transformProviderIntegrity(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    rows
  );
  ctx.sources.add(
    table,
    `National and state summaries for ${year}. Individual recipient rows are excluded.`
  );
  return dashboard;
}
