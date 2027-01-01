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
  'county_fips', 'commodity_year', 'state_fips', 'state_abbr', 'county_name', 'county_geo_vintage',
  'is_residual_all_other_county', 'insured_acres', 'subsidy_amount_usd', 'producer_paid_premium_usd',
  'indemnity_amount_usd', 'net_farmer_benefit_usd', 'loss_ratio_5yr_rolling', 'top_cause_of_loss_desc',
];
export const SNAP_MONTHLY_COLS = [
  'state_fips', 'state_abbr', 'state_name', 'fiscal_year', 'calendar_year', 'calendar_month',
  'report_month_date', 'program_status', 'households_participating', 'persons_participating',
  'benefits_cost_usd', 'cost_per_person_usd', 'agency_slug',
];
export const SNAP_RETAILERS_COLS = ['state_abbr', 'store_type_group'];
export const COA_SUPPRESSION_COLS = [
  'state_fips', 'census_year', 'state_abbr', 'commodity_group', 'metric_code',
  'counties_reporting_ops', 'counties_suppressed_d', 'suppressed_county_share', 'suppressed_farm_share',
];
export const COA_COUNTY_CORE_COLS = [
  'county_geo_key', 'census_year', 'nass_geo_grain', 'state_fips', 'county_name',
  'coa_methodology_era', 'metric_code', 'unit_desc', 'value_num', 'value_sentinel', 'is_suppressed',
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
  byState: RmaStateSummary[];
  topCounties: RmaCountyRank[];
}

export function summarizeRmaSubsidies(rows: readonly Record<string, unknown>[]): RmaAggregate | null {
  const years = rows.map((r) => optNum(r.commodity_year)).filter((y): y is number => y !== null && y > 0);
  if (years.length === 0) return null;
  const latestYear = Math.max(...years);
  const windowStartYear = latestYear - 4;
  let latestSubsidyUsd = 0;
  let latestInsuredAcres = 0;
  let residualCountLatestYear = 0;
  const states = new Map<string, RmaStateSummary>();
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
    counties.push({
      countyFips: s(r.county_fips), countyName: normalizeDisplayName(s(r.county_name)) || s(r.county_fips),
      stateAbbr, commodityYear: yr, subsidyUsd: subsidy, insuredAcres: acres,
      lossRatio5yr: optNum(r.loss_ratio_5yr_rolling), topCause: normalizeDisplayName(s(r.top_cause_of_loss_desc)) || NOT_REPORTED,
    });
  }
  return {
    latestYear, windowStartYear, latestSubsidyUsd, latestInsuredAcres, residualCountLatestYear,
    byState: [...states.values()].sort((a, b) => b.subsidy5yrUsd - a.subsidy5yrUsd || a.stateAbbr.localeCompare(b.stateAbbr)),
    topCounties: counties.sort((a, b) => b.subsidyUsd - a.subsidyUsd || a.countyFips.localeCompare(b.countyFips)),
  };
}

export interface SnapAggregate {
  latestFy: number;
  monthsReported: number;
  annualizedBenefitsUsd: number;
  avgMonthlyPersons: number;
  byStateLatestFyUsd: Record<string, number>;
  napTerritories: string[];
  hasFnaRename: boolean;
}

export function summarizeSnapMonthly(rows: readonly Record<string, unknown>[]): SnapAggregate | null {
  const stateRows = rows.filter((r) => s(r.state_fips) !== '00');
  const active = stateRows.filter((r) => s(r.program_status) === 'snap_active');
  if (active.length === 0) return null;
  const latestFy = Math.max(...active.map((r) => optNum(r.fiscal_year) ?? 0));
  const fyRows = active.filter((r) => optNum(r.fiscal_year) === latestFy);
  const byMonth = new Map<string, { benefits: number; persons: number }>();
  const byState = new Map<string, number>();

  for (const r of fyRows) {
    const key = `${optNum(r.calendar_year) ?? 0}-${String(optNum(r.calendar_month) ?? 0).padStart(2, '0')}`;
    const cur = byMonth.get(key) ?? { benefits: 0, persons: 0 };
    const ben = optNum(r.benefits_cost_usd) ?? 0;
    cur.benefits += ben;
    cur.persons += optNum(r.persons_participating) ?? 0;
    byMonth.set(key, cur);
    const abbr = s(r.state_abbr).toUpperCase();
    if (abbr) byState.set(abbr, (byState.get(abbr) ?? 0) + ben);
  }
  const months = [...byMonth.values()];
  const totalBen = months.reduce((sum, m) => sum + m.benefits, 0);
  const napTerritories = [...new Set(
    stateRows.filter((r) => s(r.program_status) === 'not_applicable_nap_block_grant').map((r) => s(r.state_abbr).toUpperCase()).filter(Boolean)
  )].sort();
  return {
    latestFy, monthsReported: months.length,
    annualizedBenefitsUsd: months.length > 0 ? (totalBen / months.length) * 12 : 0,
    avgMonthlyPersons: months.length > 0 ? months.reduce((sum, m) => sum + m.persons, 0) / months.length : 0,
    byStateLatestFyUsd: Object.fromEntries(byState), napTerritories,
    hasFnaRename: fyRows.some((r) => s(r.agency_slug).toLowerCase() === 'fna'),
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
}

export function summarizeCoaSuppression(rows: readonly Record<string, unknown>[]): CoaSuppressionAggregate | null {
  const years = rows.map((r) => optNum(r.census_year)).filter((y): y is number => y !== null && y > 0);
  if (years.length === 0) return null;
  const censusYear = Math.max(...years);
  const yearRows = rows.filter((r) => optNum(r.census_year) === censusYear);
  const preferred = yearRows.filter((r) => /^(?:sales_total|all_farms)$/i.test(s(r.commodity_group)));
  const pool = preferred.length > 0 ? preferred : yearRows;
  const national = pool.find((r) => s(r.state_fips) === '00');
  if (national) {
    const share = optNum(national.suppressed_county_share);
    return { censusYear, suppressedCountySharePct: share === null ? null : share <= 1 ? share * 100 : share };
  }
  const rep = pool.reduce((sum, r) => sum + (optNum(r.counties_reporting_ops) ?? 0), 0);
  const sup = pool.reduce((sum, r) => sum + (optNum(r.counties_suppressed_d) ?? 0), 0);
  return { censusYear, suppressedCountySharePct: rep > 0 ? (sup / rep) * 100 : null };
}
