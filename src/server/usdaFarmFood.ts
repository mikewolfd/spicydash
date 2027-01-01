/** Pure parsing and aggregation helpers for USDA crop insurance, SNAP food aid and county farming profiles. */
import type { CivicDestination } from '../types/navigation.ts';
import { asOptionalNumber as optNum, asString as s } from '../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../utils/displayNormalization.ts';
import { US_STATE_BY_ABBR } from '../utils/districtParser.ts';
import { formatUsdCompact } from '../utils/formatters.ts';
import type { ExtendedManifestView } from './core/parquetSlice.ts';
import { postalAreaName } from './placeNames.ts';
import { NOT_REPORTED } from './reportedText.ts';

export const RMA_SUMMARY_TABLE = 'usda_rma_county_year_summary';
export const SNAP_MONTHLY_TABLE = 'usda_fns_snap_state_monthly';
export const SNAP_RETAILERS_TABLE = 'usda_fns_snap_retailers';
export const COA_SUPPRESSION_TABLE = 'usda_coa_suppression_ledger';
export const COA_COUNTY_CORE_TABLE = 'usda_coa_county_core';

export const RMA_SUMMARY_COLS = [
  'county_fips', 'commodity_year', 'state_abbr', 'county_name', 'is_residual_all_other_county',
  'insured_acres', 'subsidy_amount_usd', 'indemnity_amount_usd', 'loss_ratio_5yr_rolling', 'top_cause_of_loss_desc',
];
export const SNAP_MONTHLY_COLS = [
  'state_fips', 'state_abbr', 'state_name', 'fiscal_year', 'calendar_year', 'calendar_month',
  'report_month_date', 'program_status', 'persons_participating', 'benefits_cost_usd', 'cost_per_person_usd', 'agency_slug',
];
export const SNAP_RETAILERS_COLS = ['store_type_group'];
export const COA_SUPPRESSION_COLS = [
  'state_fips', 'census_year', 'commodity_group', 'counties_reporting_ops', 'counties_suppressed_d', 'suppressed_county_share',
];
export const COA_COUNTY_CORE_COLS = [
  'county_geo_key', 'census_year', 'nass_geo_grain', 'state_fips', 'county_name',
  'metric_code', 'unit_desc', 'value_num', 'value_sentinel', 'is_suppressed',
];

export const USDA_FARM_FOOD_NOTES = {
  acres: 'Insured acres include only policies measured in acres; policies measured in clams, trees, vines or colonies leave insured acres blank.',
  residual: 'County code 999 ("All Other Counties") is included in state totals and excluded from county rankings.',
  snapPolicy: 'The ERS SNAP Policy Database ends in December 2020 and is not projected into later years.',
  nap: 'Puerto Rico, American Samoa and the Northern Mariana Islands run separate NAP block grants rather than monthly SNAP.',
  fnaRename: 'USDA renamed the Food and Nutrition Service (FNS) to the Food and Nutrition Administration (FNA) on June 24, 2026.',
};

const STORE_GROUPS: Readonly<Record<string, string>> = {
  convenience: 'Convenience stores', dollar_combo_other: 'Dollar and combo stores', grocery: 'Grocery stores',
  super_store: 'Superstores', supermarket: 'Supermarkets', farmers_market: 'Farmers markets', specialty_other: 'Specialty and other stores',
};
const STATE_ABBR_BY_FIPS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(US_STATE_BY_ABBR).map(([abbr, info]) => [info.fips, abbr])
);

/** Linear maximum avoiding V8 argument-spread stack overflows on 100k+ row tables. */
export function maxNumber<T>(rows: readonly T[], get: (row: T) => number | null): number {
  let best = 0;
  for (const row of rows) {
    const val = get(row);
    if (val !== null && val > best) best = val;
  }
  return best;
}

export function stateAbbrFromFips(fips: unknown): string {
  return STATE_ABBR_BY_FIPS[s(fips).padStart(2, '0')] ?? '';
}

export function statePlaceDestination(rawAbbr: unknown): CivicDestination | undefined {
  const abbr = s(rawAbbr).toUpperCase();
  return US_STATE_BY_ABBR[abbr] ? { kind: 'archetype', archetype: 'place-district', key: abbr } : undefined;
}

export function hasManifestTable(manifest: Pick<ExtendedManifestView, 'byTableName' | 'tableRowCounts'>, table: string): boolean {
  return Boolean(manifest.byTableName[table]?.url && Number.isSafeInteger(manifest.tableRowCounts[table]));
}

export function numericCoaValue(row: Record<string, unknown> | undefined): number | null {
  if (!row || row.is_suppressed === true || s(row.value_sentinel).toLowerCase() === 'd') return null;
  return optNum(row.value_num);
}

export function formatCoaMetricCell(row: Record<string, unknown> | undefined, currency = false): string {
  if (!row) return NOT_REPORTED;
  const sentinel = s(row.value_sentinel).toLowerCase();
  if (row.is_suppressed === true || sentinel === 'd') return 'Withheld for privacy (D)';
  if (sentinel === 'z') return 'Less than half unit (Z)';
  if (sentinel === 'blank_zero') return '0';
  if (sentinel === 'lower_bound_ge_2000') return '2,000+';
  const num = optNum(row.value_num);
  if (num === null) return NOT_REPORTED;
  const unit = s(row.unit_desc).toLowerCase();
  if (currency || /\$|usd|dollar/.test(unit)) return formatUsdCompact(/1,?000|thousand/.test(unit) ? num * 1_000 : num);
  return Math.round(num).toLocaleString('en-US');
}

export function labelStoreTypeGroup(raw: unknown): string {
  const key = s(raw).toLowerCase();
  return STORE_GROUPS[key] ?? (key ? normalizeDisplayName(key.replace(/_/g, ' ')) : NOT_REPORTED);
}

export interface RmaStateSummary {
  stateAbbr: string;
  stateName: string;
  subsidy5yrUsd: number;
  indemnity5yrUsd: number;
  latestYearSubsidyUsd: number;
}
export interface RmaCountyRank {
  countyFips: string;
  countyName: string;
  stateAbbr: string;
  commodityYear: number;
  subsidyUsd: number;
  insuredAcres: number | null;
  lossRatio5yr: number | null;
  topCause: string;
}
export interface RmaAggregate {
  latestYear: number;
  windowStartYear: number;
  latestSubsidyUsd: number;
  latestInsuredAcres: number;
  residualCountLatestYear: number;
  statesWithNamedLatestCounties: ReadonlySet<string>;
  byState: RmaStateSummary[];
  topCounties: RmaCountyRank[];
}

export function summarizeRmaSubsidies(rows: readonly Record<string, unknown>[]): RmaAggregate | null {
  const latestYear = maxNumber(rows, (r) => optNum(r.commodity_year));
  if (latestYear <= 0) return null;
  const windowStartYear = latestYear - 4;
  let latestSubsidyUsd = 0;
  let latestInsuredAcres = 0;
  let residualCountLatestYear = 0;
  const states = new Map<string, RmaStateSummary>();
  const statesWithNamedLatestCounties = new Set<string>();
  const counties: RmaCountyRank[] = [];

  for (const r of rows) {
    const yr = optNum(r.commodity_year);
    if (yr === null || yr < windowStartYear) continue;
    const stateAbbr = s(r.state_abbr).toUpperCase();
    const subsidy = optNum(r.subsidy_amount_usd) ?? 0;
    const indemnity = optNum(r.indemnity_amount_usd) ?? 0;
    const acres = optNum(r.insured_acres);
    const isResidual = r.is_residual_all_other_county === true || s(r.county_fips).endsWith('999');
    if (stateAbbr) {
      const cur = states.get(stateAbbr) ?? { stateAbbr, stateName: postalAreaName(stateAbbr), subsidy5yrUsd: 0, indemnity5yrUsd: 0, latestYearSubsidyUsd: 0 };
      cur.subsidy5yrUsd += subsidy;
      cur.indemnity5yrUsd += indemnity;
      if (yr === latestYear) cur.latestYearSubsidyUsd += subsidy;
      states.set(stateAbbr, cur);
    }
    if (yr !== latestYear) continue;
    latestSubsidyUsd += subsidy;
    if (acres !== null) latestInsuredAcres += acres;
    if (isResidual) { residualCountLatestYear += 1; continue; }
    if (stateAbbr) statesWithNamedLatestCounties.add(stateAbbr);
    counties.push({
      countyFips: s(r.county_fips), countyName: normalizeDisplayName(s(r.county_name)) || s(r.county_fips),
      stateAbbr, commodityYear: yr, subsidyUsd: subsidy, insuredAcres: acres,
      lossRatio5yr: optNum(r.loss_ratio_5yr_rolling), topCause: normalizeDisplayName(s(r.top_cause_of_loss_desc)) || NOT_REPORTED,
    });
  }
  return {
    latestYear, windowStartYear, latestSubsidyUsd, latestInsuredAcres, residualCountLatestYear, statesWithNamedLatestCounties,
    byState: [...states.values()].sort((a, b) => b.latestYearSubsidyUsd - a.latestYearSubsidyUsd || b.subsidy5yrUsd - a.subsidy5yrUsd || a.stateAbbr.localeCompare(b.stateAbbr)),
    topCounties: counties.sort((a, b) => b.subsidyUsd - a.subsidyUsd || a.countyFips.localeCompare(b.countyFips)),
  };
}

export interface SnapAggregate {
  latestFy: number;
  monthsReported: number;
  annualizedBenefitsUsd: number;
  avgMonthlyPersons: number;
  byStateAnnualizedUsd: Record<string, number>;
  napTerritories: string[];
  hasFnaRename: boolean;
}

export function summarizeSnapMonthly(rows: readonly Record<string, unknown>[]): SnapAggregate | null {
  const stateRows = rows.filter((r) => s(r.state_fips) !== '00');
  const active = stateRows.filter((r) => s(r.program_status) === 'snap_active');
  const latestFy = maxNumber(active, (r) => optNum(r.fiscal_year));
  if (latestFy <= 0) return null;
  const fyRows = active.filter((r) => optNum(r.fiscal_year) === latestFy);
  const byMonth = new Map<string, { benefits: number; persons: number; states: Set<string> }>();
  for (const r of fyRows) {
    const key = `${optNum(r.calendar_year) ?? 0}-${String(optNum(r.calendar_month) ?? 0).padStart(2, '0')}`;
    const cur = byMonth.get(key) ?? { benefits: 0, persons: 0, states: new Set<string>() };
    cur.benefits += optNum(r.benefits_cost_usd) ?? 0;
    cur.persons += optNum(r.persons_participating) ?? 0;
    const abbr = s(r.state_abbr).toUpperCase();
    if (abbr) cur.states.add(abbr);
    byMonth.set(key, cur);
  }
  const peakStates = maxNumber([...byMonth.values()], (m) => m.states.size);
  const minStates = Math.ceil(peakStates * 0.8);
  const completeKeys = new Set([...byMonth.entries()].filter(([, m]) => peakStates === 0 || m.states.size >= minStates).map(([k]) => k));
  const completeMonths = [...completeKeys].map((k) => byMonth.get(k)!);
  const byState = new Map<string, { sum: number; months: number }>();
  for (const r of fyRows) {
    const key = `${optNum(r.calendar_year) ?? 0}-${String(optNum(r.calendar_month) ?? 0).padStart(2, '0')}`;
    const abbr = s(r.state_abbr).toUpperCase();
    if (!completeKeys.has(key) || !abbr) continue;
    const st = byState.get(abbr) ?? { sum: 0, months: 0 };
    st.sum += optNum(r.benefits_cost_usd) ?? 0;
    st.months += 1;
    byState.set(abbr, st);
  }
  const totalBen = completeMonths.reduce((sum, m) => sum + m.benefits, 0);
  const napTerritories = [...new Set(
    stateRows.filter((r) => optNum(r.fiscal_year) === latestFy && s(r.program_status) === 'not_applicable_nap_block_grant')
      .map((r) => s(r.state_abbr).toUpperCase()).filter(Boolean)
  )].sort();
  return {
    latestFy, monthsReported: completeMonths.length,
    annualizedBenefitsUsd: completeMonths.length > 0 ? (totalBen / completeMonths.length) * 12 : 0,
    avgMonthlyPersons: completeMonths.length > 0 ? completeMonths.reduce((sum, m) => sum + m.persons, 0) / completeMonths.length : 0,
    byStateAnnualizedUsd: Object.fromEntries([...byState.entries()].map(([k, v]) => [k, v.months > 0 ? (v.sum / v.months) * 12 : 0])),
    napTerritories, hasFnaRename: fyRows.some((r) => s(r.agency_slug).toLowerCase() === 'fna'),
  };
}

export interface RetailersAggregate {
  totalStores: number;
  byGroup: Array<{ group: string; label: string; count: number }>;
}

export function summarizeSnapRetailers(rows: readonly Record<string, unknown>[]): RetailersAggregate | null {
  if (rows.length === 0) return null;
  const counts = new Map<string, number>();
  for (const r of rows) {
    const g = s(r.store_type_group).toLowerCase() || 'specialty_other';
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  return {
    totalStores: rows.length,
    byGroup: [...counts.entries()].map(([group, count]) => ({ group, label: labelStoreTypeGroup(group), count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
  };
}

export interface CoaSuppressionAggregate {
  censusYear: number;
  suppressedCountySharePct: number | null;
  byState: Array<{ stateAbbr: string; stateName: string; sharePct: number }>;
}

export function summarizeCoaSuppression(rows: readonly Record<string, unknown>[]): CoaSuppressionAggregate | null {
  const censusYear = maxNumber(rows, (r) => optNum(r.census_year));
  if (censusYear <= 0) return null;
  const yearRows = rows.filter((r) => optNum(r.census_year) === censusYear);
  const salesTotal = yearRows.filter((r) => s(r.commodity_group).toLowerCase() === 'sales_total');
  const allFarms = salesTotal.length > 0 ? salesTotal : yearRows.filter((r) => s(r.commodity_group).toLowerCase() === 'all_farms');
  const pool = allFarms.length > 0 ? allFarms : yearRows;
  const statePool = pool.filter((r) => s(r.state_fips) !== '00');
  const byState = statePool.flatMap((r) => {
    const share = optNum(r.suppressed_county_share);
    const abbr = stateAbbrFromFips(r.state_fips);
    return share !== null && abbr ? [{ stateAbbr: abbr, stateName: postalAreaName(abbr), sharePct: share <= 1 ? share * 100 : share }] : [];
  }).sort((a, b) => b.sharePct - a.sharePct || a.stateAbbr.localeCompare(b.stateAbbr));
  const national = pool.find((r) => s(r.state_fips) === '00');
  if (national) {
    const share = optNum(national.suppressed_county_share);
    return { censusYear, suppressedCountySharePct: share === null ? null : share <= 1 ? share * 100 : share, byState };
  }
  const rep = statePool.reduce((sum, r) => sum + (optNum(r.counties_reporting_ops) ?? 0), 0);
  const sup = statePool.reduce((sum, r) => sum + (optNum(r.counties_suppressed_d) ?? 0), 0);
  return { censusYear, suppressedCountySharePct: rep > 0 ? (sup / rep) * 100 : null, byState };
}
