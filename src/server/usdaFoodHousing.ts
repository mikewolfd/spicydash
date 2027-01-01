/** Pure parsing, privacy-suppression and aggregation helpers for USDA rural housing exits and livestock concentration. */
import { asOptionalNumber as optNum, asString as s, isPlaceholderEntityKey } from '../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../utils/displayNormalization.ts';
import { NOT_REPORTED } from './reportedText.ts';
import { stateAbbrFromFips } from './usdaFarmFood.ts';

export const RD_EXITS_TABLE = 'usda_rd_mfh_program_exits';
export const RD_ACTIVE_TABLE = 'usda_rd_mfh_active_projects';
export const RD_TENANTS_TABLE = 'usda_rd_mfh_tenant_summary';
export const COA_LIVESTOCK_TABLE = 'usda_coa_livestock_concentration';

export const RD_EXITS_COLS = [
  'county_fips', 'project_mfis_id', 'snapshot_date', 'state_fips', 'state_abbr', 'program_type',
  'profit_type_code', 'total_units', 'rental_assistance_units', 'estimated_exit_year',
  'exit_cohort', 'has_stacked_lihtc', 'is_unstacked_profit_motivated_expiring',
];
export const RD_ACTIVE_COLS = [
  'county_fips', 'project_mfis_id', 'snapshot_date', 'state_abbr', 'county_name', 'city',
  'project_name', 'borrower_name', 'borrower_is_organization', 'management_agent_name',
  'management_agent_redacted_pii', 'program_type', 'profit_type_code', 'total_units',
  'rental_assistance_units', 'has_stacked_lihtc', 'is_unstacked_profit_motivated',
];
export const RD_TENANTS_COLS = [
  'project_mfis_id', 'state_abbr', 'household_count', 'is_k_suppressed', 'suppression_threshold',
  'over_30pct_income_count', 'elderly_count', 'disabled_count', 'avg_annual_income_usd',
];
export const COA_LIVESTOCK_COLS = [
  'county_geo_key', 'census_year', 'nass_geo_grain', 'state_fips', 'county_name', 'species',
  'metric_code', 'large_tier_threshold_desc', 'unit_desc', 'value_num', 'value_sentinel',
  'is_suppressed', 'bounds_lb', 'bounds_ub', 'is_derived_bound',
];

export const TENANT_SUPPRESSED_LABEL = 'Withheld (<11 households)';
export const HOUSING_K_THRESHOLD = 11;
export const COHORT_ORDER = ['2026_2030', '2031_2035', '2036_plus'] as const;

const COHORT_LABELS: Readonly<Record<string, string>> = {
  '2026_2030': '2026–2030', '2031_2035': '2031–2035', '2036_plus': '2036+', pre_2026_or_unknown: 'Pre-2026 or undated',
};
const SPECIES_LABELS: Readonly<Record<string, string>> = {
  cattle_all: 'All cattle and calves', cattle_beef_cows: 'Beef cows', cattle_milk_cows: 'Milk cows',
  cattle_on_feed: 'Cattle on feed', hogs_pigs: 'Hogs and pigs', broilers: 'Broiler chickens',
  layers: 'Egg-laying hens', turkeys: 'Turkeys',
};

export function labelExitCohort(raw: unknown): string {
  return COHORT_LABELS[s(raw)] ?? (s(raw) || NOT_REPORTED);
}

export function labelLivestockSpecies(raw: unknown): string {
  const key = s(raw).toLowerCase();
  return SPECIES_LABELS[key] ?? (key ? normalizeDisplayName(key.replace(/_/g, ' ')) : NOT_REPORTED);
}

export function formatRdProgram(raw: unknown): string {
  const code = s(raw);
  return code === '515' || code === '514' || code === '516' ? `Section ${code}` : code || NOT_REPORTED;
}

/** Returns only verified corporate borrower or non-redacted corporate manager names; never personal names or phones. */
export function extractCorporateHousingOrg(row: Record<string, unknown> | undefined): string {
  if (!row) return '';
  const borrower = row.borrower_is_organization === true ? s(row.borrower_name) : '';
  if (borrower && !isPlaceholderEntityKey(borrower)) return normalizeDisplayName(borrower);
  const manager = row.management_agent_redacted_pii === false ? s(row.management_agent_name) : '';
  if (manager && !isPlaceholderEntityKey(manager)) return normalizeDisplayName(manager);
  return '';
}

export function isTenantRowSuppressed(row: Record<string, unknown> | undefined): boolean {
  if (!row) return false;
  const hh = optNum(row.household_count);
  return row.is_k_suppressed === true || hh === null || hh < HOUSING_K_THRESHOLD;
}

export function formatTenantHouseholdsCell(row: Record<string, unknown> | undefined): string {
  if (!row) return NOT_REPORTED;
  if (isTenantRowSuppressed(row)) return TENANT_SUPPRESSED_LABEL;
  const hh = optNum(row.household_count);
  return hh === null ? TENANT_SUPPRESSED_LABEL : `${Math.round(hh).toLocaleString('en-US')} households`;
}

export function describeExitRiskStatus(row: Record<string, unknown>): string {
  if (row.is_unstacked_profit_motivated_expiring === true) return 'Unstacked profit-motivated';
  if (row.has_stacked_lihtc === true) return 'Stacked with tax credits';
  const profit = s(row.profit_type_code);
  return profit ? normalizeDisplayName(profit) : NOT_REPORTED;
}

export function formatLivestockValueAndBounds(row: Record<string, unknown>): { value: string; bounds: string } {
  const suppressed = row.is_suppressed === true || s(row.value_sentinel).toLowerCase() === 'd';
  const lb = optNum(row.bounds_lb);
  const ub = optNum(row.bounds_ub);
  const bounds = suppressed && lb !== null && ub !== null && ub >= lb
    ? `[${Math.round(lb).toLocaleString('en-US')}, ${Math.round(ub).toLocaleString('en-US')}]`
    : suppressed ? 'Bounds unavailable' : 'Published';
  if (suppressed) return { value: 'Withheld for privacy (D)', bounds };
  const num = optNum(row.value_num);
  if (num === null) return { value: NOT_REPORTED, bounds };
  const isPct = /pct|%|percent/.test(s(row.unit_desc).toLowerCase()) || s(row.metric_code).endsWith('_pct');
  return { value: isPct ? `${num.toFixed(1)}%` : Math.round(num).toLocaleString('en-US'), bounds };
}

export interface ExitCohortBucket {
  cohortKey: string;
  label: string;
  properties: number;
  totalUnits: number;
  unstackedProfitUnits: number;
  stackedOrNonprofitUnits: number;
}
export interface ExpiringPropertyHighlight {
  projectId: string;
  propertyName: string;
  stateAbbr: string;
  program: string;
  corporateOrg: string;
  exitYear: number | null;
  units: number;
  riskStatus: string;
  tenantsCell: string;
}
export interface HousingExitAggregate {
  cohorts: ExitCohortBucket[];
  exits2026to2030Units: number;
  exits2026to2030Properties: number;
  exits2031to2035Units: number;
  exits2031to2035Properties: number;
  unstackedProfitExpiringUnits: number;
  farmworkerProperties: number;
  farmworkerUnits: number;
  suppressedTenantProperties: number;
  topExpiring: ExpiringPropertyHighlight[];
}

export function summarizeHousingExits(
  exits: readonly Record<string, unknown>[],
  active: readonly Record<string, unknown>[],
  tenants: readonly Record<string, unknown>[]
): HousingExitAggregate | null {
  if (exits.length === 0 && active.length === 0 && tenants.length === 0) return null;
  const activeById = new Map<string, Record<string, unknown>>();
  let farmworkerProperties = 0;
  let farmworkerUnits = 0;
  for (const row of active) {
    const id = s(row.project_mfis_id);
    if (id) activeById.set(id, row);
    if (s(row.program_type) === '514') { farmworkerProperties += 1; farmworkerUnits += optNum(row.total_units) ?? 0; }
  }
  const tenantById = new Map<string, Record<string, unknown>>();
  let suppressedTenantProperties = 0;
  for (const row of tenants) {
    const id = s(row.project_mfis_id);
    if (id) tenantById.set(id, row);
    if (isTenantRowSuppressed(row)) suppressedTenantProperties += 1;
  }
  const buckets = new Map<string, ExitCohortBucket>(COHORT_ORDER.map((key) => [
    key, { cohortKey: key, label: labelExitCohort(key), properties: 0, totalUnits: 0, unstackedProfitUnits: 0, stackedOrNonprofitUnits: 0 },
  ]));
  const highlights: ExpiringPropertyHighlight[] = [];
  let unstackedProfitExpiringUnits = 0;

  for (const row of exits) {
    const units = optNum(row.total_units) ?? 0;
    const cohort = s(row.exit_cohort);
    const unstacked = row.is_unstacked_profit_motivated_expiring === true;
    const bucket = buckets.get(cohort);
    if (bucket) {
      bucket.properties += 1;
      bucket.totalUnits += units;
      if (unstacked) bucket.unstackedProfitUnits += units;
      else bucket.stackedOrNonprofitUnits += units;
    }
    if (unstacked && (cohort === '2026_2030' || cohort === '2031_2035')) unstackedProfitExpiringUnits += units;
    const id = s(row.project_mfis_id);
    const act = activeById.get(id);
    highlights.push({
      projectId: id, propertyName: normalizeDisplayName(s(act?.project_name)) || `Property ${id}`,
      stateAbbr: s(row.state_abbr || act?.state_abbr).toUpperCase(), program: formatRdProgram(row.program_type ?? act?.program_type),
      corporateOrg: extractCorporateHousingOrg(act), exitYear: optNum(row.estimated_exit_year), units,
      riskStatus: describeExitRiskStatus(row), tenantsCell: formatTenantHouseholdsCell(tenantById.get(id)),
    });
  }
  const [c1, c2] = [buckets.get('2026_2030')!, buckets.get('2031_2035')!];
  return {
    cohorts: COHORT_ORDER.map((k) => buckets.get(k)!),
    exits2026to2030Units: c1.totalUnits, exits2026to2030Properties: c1.properties,
    exits2031to2035Units: c2.totalUnits, exits2031to2035Properties: c2.properties,
    unstackedProfitExpiringUnits, farmworkerProperties, farmworkerUnits, suppressedTenantProperties,
    topExpiring: highlights
      .sort((a, b) => Number(b.riskStatus === 'Unstacked profit-motivated') - Number(a.riskStatus === 'Unstacked profit-motivated') || (a.exitYear ?? 9999) - (b.exitYear ?? 9999) || b.units - a.units)
      .slice(0, 12),
  };
}

export interface LivestockConcentrationSummary {
  county: string;
  stateAbbr: string;
  speciesLabel: string;
  value: string;
  bounds: string;
  suppressedCountyShare: string;
  sortValue: number;
}

export function buildSuppressionShareMap(suppressionRows: readonly Record<string, unknown>[]): Map<string, number> {
  const latestYear = Math.max(0, ...suppressionRows.map((r) => optNum(r.census_year) ?? 0));
  const out = new Map<string, number>();
  for (const r of suppressionRows) {
    if (latestYear > 0 && optNum(r.census_year) !== latestYear) continue;
    const share = optNum(r.suppressed_county_share);
    if (share === null) continue;
    const state = s(r.state_fips).padStart(2, '0');
    const group = s(r.commodity_group).toLowerCase();
    if (state && group) out.set(`${state}:${group}`, share <= 1 ? share * 100 : share);
  }
  return out;
}

export function summarizeLivestockConcentration(
  livestockRows: readonly Record<string, unknown>[],
  suppressionRows: readonly Record<string, unknown>[]
): LivestockConcentrationSummary[] {
  const shares = buildSuppressionShareMap(suppressionRows);
  const latestYear = Math.max(0, ...livestockRows.map((r) => optNum(r.census_year) ?? 0));
  const byYear = livestockRows.filter((r) => latestYear === 0 || optNum(r.census_year) === latestYear);
  const preferred = byYear.filter((r) => s(r.metric_code) === 'large_tier_head_share_pct');
  return (preferred.length > 0 ? preferred : byYear)
    .map((r): LivestockConcentrationSummary => {
      const fips = s(r.state_fips).padStart(2, '0');
      const species = s(r.species).toLowerCase();
      const supPct = shares.get(`${fips}:${species}`) ?? shares.get(`00:${species}`);
      const { value, bounds } = formatLivestockValueAndBounds(r);
      return {
        county: normalizeDisplayName(s(r.county_name)) || s(r.county_geo_key), stateAbbr: stateAbbrFromFips(fips),
        speciesLabel: labelLivestockSpecies(species), value, bounds,
        suppressedCountyShare: supPct === undefined ? NOT_REPORTED : `${supPct.toFixed(1)}% of counties`,
        sortValue: r.is_suppressed === true ? -1 : optNum(r.value_num) ?? -1,
      };
    })
    .sort((a, b) => b.sortValue - a.sortValue || a.county.localeCompare(b.county))
    .slice(0, 10);
}
