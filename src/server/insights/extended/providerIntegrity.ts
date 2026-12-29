import type { InsightDashboard } from '../../../types/entities.ts';
import { asNumber, asOptionalNumber, asString, median } from '../../../utils/civicPrimitives.ts';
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
type StateCounts = {
  active: number;
  paid: number | null;
  matchedAmountUsd: number | null;
  /** The middle yearly total among clinicians who were paid. A few huge payments can't move it. */
  medianPaidUsd: number | null;
};
const MIN_RANKED_CLINICIANS = 100;
const MIN_CELL = 11;
const smallCell = (n: number) => n > 0 && n < MIN_CELL;

/** Count each individual provider once, in their Medicare practice state, in the payment year. */
export class ClinicianCohort {
  private stateByNpi = new Map<string, string>();
  private centsByNpi = new Map<string, number>();
  private payments = new Map<string, { paid: number; cents: number; incomplete: boolean }>();
  private hasPaymentData = false;
  excludedMultiState = 0;

  constructor(readonly year: number) {}

  providers(rows: Row[]) {
    for (const row of rows) {
      if (Number(row.benefit_year) !== this.year || row.entity_type !== 'I' || asNumber(row.services) <= 0) continue;
      const npi = asString(row.npi);
      const state = asString(row.state).toUpperCase();
      if (!/^\d{10}$/.test(npi) || !state) continue;
      const known = this.stateByNpi.get(npi);
      // An ambiguous practice state must not put one clinician in two denominators.
      if (known === undefined) this.stateByNpi.set(npi, state);
      else if (known && known !== state) {
        this.stateByNpi.set(npi, '');
        this.excludedMultiState++;
      }
    }
  }

  recipients(rows: Row[]) {
    for (const row of rows) {
      if (Number(row.program_year) !== this.year || row.aggregation_level !== 'recipients') continue;
      const npi = asString(row.npi);
      if (!/^\d{10}$/.test(npi)) continue;
      const amount = asOptionalNumber(row.general_amount_usd);
      if (amount != null && amount >= 0) this.hasPaymentData = true;
      const state = this.stateByNpi.get(npi);
      if (!state) continue;
      const totals = this.payments.get(state) ?? { paid: 0, cents: 0, incomplete: false };
      this.payments.set(state, totals);
      // Each recipient row is an annual summary. Count repeats once, never pick a conflicting amount.
      const cents = amount == null ? null : Math.round(amount * 100);
      const known = this.centsByNpi.get(npi);
      if (cents == null || cents < 0 || !Number.isSafeInteger(cents) || (known != null && known !== cents)) {
        totals.incomplete = true;
      } else if (known == null) {
        this.centsByNpi.set(npi, cents);
        totals.cents += cents;
        if (cents > 0) totals.paid++;
      }
    }
  }

  private medianCentsPaid(): Map<string, number> {
    const paidByState = new Map<string, number[]>();
    for (const [npi, cents] of this.centsByNpi) {
      const state = this.stateByNpi.get(npi);
      if (!state || cents <= 0) continue;
      const paid = paidByState.get(state);
      if (paid) paid.push(cents);
      else paidByState.set(state, [cents]);
    }
    return new Map([...paidByState].map(([state, paid]) => [state, median(paid.sort((a, b) => a - b))]));
  }

  counts(): Map<string, StateCounts> {
    const counts = new Map<string, StateCounts>();
    const medians = this.medianCentsPaid();
    for (const state of this.stateByNpi.values()) {
      if (!state) continue;
      let row = counts.get(state);
      if (!row) {
        const totals = this.payments.get(state);
        const available = this.hasPaymentData && !totals?.incomplete;
        row = { active: 0, paid: available ? totals?.paid ?? 0 : null,
          matchedAmountUsd: available ? (totals?.cents ?? 0) / 100 : null,
          medianPaidUsd: available && medians.has(state) ? medians.get(state)! / 100 : null };
        counts.set(state, row);
      }
      row.active++;
    }
    return counts;
  }
}

export function statePaymentRates(counts?: StateCounts) {
  const { active = 0, paid, matchedAmountUsd, medianPaidUsd = null } = counts ?? {};
  return {
    active: active || null,
    perClinician: active > 0 && matchedAmountUsd != null ? matchedAmountUsd / active : null,
    paidShare: paid == null ? null : shareOf(paid, active),
    medianPaid: medianPaidUsd,
  };
}

function publicPaymentRates(state?: StateCounts) {
  const rates = statePaymentRates(state && !smallCell(state.active) ? state : undefined);
  if (state?.paid != null) {
    if (smallCell(state.paid)) rates.perClinician = rates.medianPaid = null;
    if (smallCell(state.paid) || smallCell(state.active - state.paid)) rates.paidShare = null;
  }
  return rates;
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
  const matched = cohort?.year === year ? cohort : undefined;
  const counts = matched?.counts();
  const excluded = matched?.excludedMultiState ?? 0;
  const rateScope = 'We match general payments to Medicare clinicians by provider number. We divide the matched amount by all clinicians who billed Medicare in that state that year.' +
    (excluded > 0 ? ` We excluded ${smallCell(excluded) ? 'fewer than 11' : excluded.toLocaleString('en-US')} provider numbers with practices in more than one state.` : '');
  const rates = states.map(row => ({ ...row, ...publicPaymentRates(counts?.get(row.state)) }))
    .sort((a, b) => (b.perClinician ?? -1) - (a.perClinician ?? -1) || b.amount - a.amount);
  const bars = rates.flatMap(({ state, active, perClinician, paidShare, medianPaid }) =>
    perClinician == null || !active || active < MIN_RANKED_CLINICIANS ? [] : [{
    label: postalAreaName(state),
    value: perClinician,
    valueLabel: formatUsdCompact(perClinician),
    meta: `${active.toLocaleString('en-US')} clinicians · ${paidShare == null ? 'Paid share unavailable' : `${paidShare.toFixed(1)}% paid`}` +
      (medianPaid == null ? '' : ` · typical total for those paid: ${formatUsdCompact(medianPaid)}`),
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
      plainNote: `One clinician can have many payments`,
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
      title: `Average general payments per Medicare clinician in ${year}`,
      subtitle: `The highest averages. ${rateScope} Rankings require at least ${MIN_RANKED_CLINICIANS} active clinicians.` +
        (bars.length ? '' : ' No locations have a reportable rate at that size. See the totals below.'),
      primarySeriesName: 'Average per clinician, paid or not',
      points: makeBars(bars),
    },
    tables: [
      {
        id: 'provider-open-payments-table',
        sourceTable: table,
        title: `Payments to clinicians by state in ${year}`,
        subtitle: `${rateScope} Payment counts and totals cover all clinicians, including those outside Medicare. The table includes territories and military mail areas. We withhold rates for groups below ${MIN_CELL}. A few very large payments can raise a state’s average, so we also give the typical total: half of the clinicians who were paid got more in the year, and half got less.`,
        columns: [
          { key: 'state', label: 'Location' },
          { key: 'perClinician', label: 'Per active clinician', align: 'right' },
          { key: 'medianPaid', label: 'Typical total for those paid', align: 'right' },
          { key: 'paidShare', label: 'Active clinicians paid', align: 'right' },
          { key: 'active', label: 'Active clinicians', align: 'right' },
          { key: 'payments', label: 'Payments', align: 'right' },
          { key: 'amount', label: 'General payments', align: 'right' },
        ],
        rows: rates.map(({ state, payments, amount, perClinician, active, paidShare, medianPaid }) => ({
          id: state,
          cells: {
            state: postalAreaName(state),
            perClinician: perClinician == null ? 'Unknown' : formatUsdCompact(perClinician),
            medianPaid: medianPaid == null ? 'Unknown' : formatUsdCompact(medianPaid),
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
            ...(medianPaid == null ? {} : { medianPaid }),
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
