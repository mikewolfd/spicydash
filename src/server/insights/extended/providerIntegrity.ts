import type { InsightDashboard } from '../../../types/entities.ts';
import { formatStateName } from '../../../utils/districtParser.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { readFilteredReleaseTable } from '../../core/parquetSlice.ts';
import { openPaymentsTotals } from '../../publishedSummaries.ts';
import { makeBars, type ExtendedInsightContext } from './extendedHelpers.ts';
import { takeawayList } from '../findings.ts';

export function transformProviderIntegrity(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  rows: Record<string, unknown>[]
): { dashboard: InsightDashboard; year: number } {
  const table = 'cms_open_payments_summaries';
  const { year, general, research, states } = openPaymentsTotals(rows);
  const scope = `${year} payments to physicians and non-physician practitioners. Teaching hospitals are excluded.`;
  const stats = [general, research].flatMap(({ category, amount, payments }) => [
    {
      label: `${category} payments`,
      value: formatUsdCompact(amount),
      plainNote: scope,
      stafferNote: 'National category_amount_usd',
    },
    {
      label: `${category} payment count`,
      value: payments.toLocaleString('en-US'),
      plainNote: `${year} national count. A recipient can receive multiple payments.`,
      stafferNote: 'National category_payment_count',
    },
  ]);

  const topState = states[0];

  const dashboard: InsightDashboard = {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    stats,
    takeaways: takeawayList(
      topState &&
        `Clinicians in ${formatStateName(topState.state)} received the most in general payments: ${formatUsdCompact(topState.amount)} across ${topState.payments.toLocaleString('en-US')} payments in ${year}.`,
      general.payments > 0 &&
        `The average general payment nationwide was ${formatUsdCompact(Math.round(general.amount / general.payments))}. A clinician can receive many.`
    ),
    cardHeadline: `${formatUsdCompact(general.amount)} in general payments to clinicians in ${year}`,
    cardSummary: `Compare general payments by recipient state with national totals for general and research payments in ${year}.`,
    plainSummary: scope,
    comparisonChart: {
      id: 'general-payments-by-state',
      sourceTable: table,
      unit: 'usd',
      title: `Largest general payment totals by recipient state in ${year}`,
      subtitle: `${scope} State totals come from U.S. geographic summaries. National totals are reported separately.`,
      primarySeriesName: 'General payments',
      points: makeBars(
        states.map(({ state, amount, payments }) => ({
          label: formatStateName(state),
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
        title: `General payments by recipient location in ${year}`,
        subtitle:
          'U.S. states, territories and military postal codes, ordered by reported amount. Payments to recipients outside the U.S. are excluded from this table.',
        columns: [
          { key: 'state', label: 'Location' },
          { key: 'payments', label: 'Payments', align: 'right' },
          { key: 'amount', label: 'General payments', align: 'right' },
        ],
        rows: states.map(({ state, payments, amount }) => ({
          id: state,
          cells: {
            state: formatStateName(state),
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
