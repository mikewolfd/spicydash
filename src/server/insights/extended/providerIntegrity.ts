import type { InsightDashboard } from '../../../types/entities.ts';
import { asNumber, asOptionalNumber, asString } from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { readFilteredReleaseTable, scanReleaseTable } from '../../core/parquetSlice.ts';
import { openPaymentsTotals } from '../../publishedSummaries.ts';
import { countStat, shareOf, usdStat } from '../insightStats.ts';
import { makeBars, type ExtendedInsightContext } from './extendedHelpers.ts';
import { postalAreaName } from '../../placeNames.ts';

const PAYMENT_NOTES: Readonly<Record<string, string>> = {
  General: 'Meals, travel, speaking and consulting fees, and other payments that are not for research',
  Research: 'Payments for studies and clinical trials',
};

type Row = Record<string, unknown>;
type StateCounts = { active: number; paid: number | null };

/** Count each individual provider once, in their Medicare practice state, in the payment year. */
export class ClinicianCohort {
  private stateByNpi = new Map<string, string>();
  private paid = new Set<string>();
  private hasPaymentData = false;

  constructor(readonly year: number) {}

  providers(rows: Row[]) {
    for (const row of rows) {
      if (Number(row.benefit_year) !== this.year || row.entity_type !== 'I' || asNumber(row.services) <= 0) continue;
      const npi = asString(row.npi);
      const state = asString(row.state).toUpperCase();
      if (!/^\d{10}$/.test(npi) || !state) continue;
      const known = this.stateByNpi.get(npi);
      // An ambiguous practice state must not put one clinician in two denominators.
      this.stateByNpi.set(npi, known === undefined || known === state ? state : '');
    }
  }

  recipients(rows: Row[]) {
    for (const row of rows) {
      if (Number(row.program_year) !== this.year || row.aggregation_level !== 'recipients') continue;
      const npi = asString(row.npi);
      const amount = asOptionalNumber(row.general_amount_usd);
      if (!/^\d{10}$/.test(npi) || amount == null) continue;
      this.hasPaymentData = true;
      if (amount > 0) this.paid.add(npi);
    }
  }

  counts(): Map<string, StateCounts> {
    const counts = new Map<string, StateCounts>();
    for (const [npi, state] of this.stateByNpi) {
      if (!state) continue;
      const row = counts.get(state) ?? { active: 0, paid: this.hasPaymentData ? 0 : null };
      row.active++;
      if (row.paid != null && this.paid.has(npi)) row.paid++;
      counts.set(state, row);
    }
    return counts;
  }
}

const rateScope = 'State dollars cover all clinicians. We divide by individuals who billed Medicare that year. The paid share counts those same clinicians with a reported general payment, matched by provider number.';

export function statePaymentRates(amount: number, counts?: StateCounts) {
  const { active, paid } = counts ?? { active: 0, paid: null };
  return {
    active: active || null,
    perClinician: active > 0 ? amount / active : null,
    paidShare: paid == null ? null : shareOf(paid, active),
  };
}

export function transformProviderIntegrity(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  rows: Row[],
  cohort?: ClinicianCohort
): { dashboard: InsightDashboard; year: number } {
  const table = 'cms_open_payments_summaries';
  const { year, general, research, states } = openPaymentsTotals(rows);
  const scope = 'Covers doctors and other clinicians. Payments to teaching hospitals are not included.';
  const counts = cohort?.year === year ? cohort.counts() : undefined;
  const rates = states.map((row) => ({
    ...row, ...statePaymentRates(row.amount, counts?.get(row.state)),
  })).sort((a, b) => (b.perClinician ?? -1) - (a.perClinician ?? -1) || b.amount - a.amount);
  const bars = rates.flatMap(({ state, amount, perClinician, paidShare }) => perClinician == null ? [] : [{
    label: postalAreaName(state),
    value: perClinician,
    valueLabel: formatUsdCompact(perClinician),
    meta: `${formatUsdCompact(amount)} total · ${paidShare == null ? 'Paid share unavailable' : `${paidShare.toFixed(1)}% paid`}`,
  }]);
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
    cardSummary: `${headline}. ${scope}`,
    plainSummary: scope,
    comparisonChart: {
      id: 'general-payments-by-state',
      sourceTable: table,
      unit: 'usd',
      title: bars.length ? `General payments per active clinician in ${year}` : `General payments in ${year}`,
      subtitle: bars.length ? rateScope : 'No matching Medicare cohort for this year. Only raw totals are available.',
      primarySeriesName: bars.length ? 'Dollars per active clinician' : 'General payments',
      points: makeBars(bars.length ? bars : states.map(({ state, amount }) => ({
        label: postalAreaName(state), value: amount, valueLabel: formatUsdCompact(amount), meta: 'Total',
      }))),
    },
    tables: [
      {
        id: 'provider-open-payments-table',
        sourceTable: table,
        title: `Payments to clinicians by state in ${year}`,
        subtitle: `${rateScope} A missing denominator leaves the rate unknown. Includes territories and military mail areas.`,
        columns: [
          { key: 'state', label: 'Location' },
          { key: 'perClinician', label: 'Per active clinician', align: 'right' },
          { key: 'paidShare', label: 'Active clinicians paid', align: 'right' },
          { key: 'active', label: 'Active clinicians', align: 'right' },
          { key: 'payments', label: 'Payments', align: 'right' },
          { key: 'amount', label: 'General payments', align: 'right' },
        ],
        rows: rates.map(({ state, payments, amount, perClinician, active, paidShare }) => ({
          id: state,
          cells: {
            state: postalAreaName(state),
            perClinician: perClinician == null ? 'Unknown' : formatUsdCompact(perClinician),
            paidShare: paidShare == null ? 'Unknown' : `${paidShare.toFixed(1)}%`,
            active: active?.toLocaleString('en-US') ?? 'Unknown',
            payments: payments.toLocaleString('en-US'),
            amount: amount.toLocaleString('en-US', {
              style: 'currency',
              currency: 'USD',
            }),
          },
          sortValues: {
            payments, amount,
            ...(active == null || perClinician == null ? {} : { active, perClinician }),
            ...(paidShare == null ? {} : { paidShare }),
          },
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
  const { year } = openPaymentsTotals(rows);
  const cohort = new ClinicianCohort(year);
  const providers = 'cms_medicare_provider';
  await scanReleaseTable(ctx.manifest, providers, ['benefit_year', 'entity_type', 'services', 'state', 'npi'],
    (batch) => cohort.providers(batch));
  await scanReleaseTable(ctx.manifest, table, ['program_year', 'aggregation_level', 'npi', 'general_amount_usd'],
    (batch) => cohort.recipients(batch));
  ctx.sources.add(table, `National and state totals and individual recipients of general payments in ${year}`);
  ctx.sources.add(providers, `Individual clinicians with services in ${year}, by provider number and practice state`);
  return transformProviderIntegrity(ctx.base, ctx.releaseId, ctx.updatedDate, rows, cohort).dashboard;
}
