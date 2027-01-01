/** Pure parsing, privacy-suppression and aggregation helpers for USDA rural housing exits and livestock concentration. */
import { asOptionalNumber as optNum, asString as s, formatIsoDate, isPlaceholderEntityKey } from '../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../utils/displayNormalization.ts';
import { postalAreaName } from './placeNames.ts';
import { NOT_REPORTED } from './reportedText.ts';
import { maxNumber, stateAbbrFromFips } from './usdaFarmFood.ts';

export const RD_EXITS_TABLE = 'usda_rd_mfh_program_exits';
export const RD_ACTIVE_TABLE = 'usda_rd_mfh_active_projects';
export const RD_TENANTS_TABLE = 'usda_rd_mfh_tenant_summary';
export const COA_LIVESTOCK_TABLE = 'usda_coa_livestock_concentration';

export const RD_EXITS_COLS = [
  'project_mfis_id', 'snapshot_date', 'state_abbr', 'program_type', 'profit_type_code',
  'total_units', 'estimated_exit_year', 'exit_cohort', 'has_stacked_lihtc', 'is_unstacked_profit_motivated_expiring',
];
export const RD_ACTIVE_COLS = [
  'project_mfis_id', 'snapshot_date', 'state_abbr', 'county_name', 'city', 'project_name',
  'borrower_name', 'borrower_is_organization', 'management_agent_name', 'management_agent_redacted_pii',
  'program_type', 'profit_type_code', 'total_units', 'rental_assistance_units', 'has_stacked_lihtc', 'is_unstacked_profit_motivated',
];
export const RD_TENANTS_COLS = ['project_mfis_id', 'snapshot_date', 'household_count', 'is_k_suppressed'];
export const COA_LIVESTOCK_COLS = [
  'county_geo_key', 'census_year', 'state_fips', 'county_name', 'species', 'metric_code',
  'large_tier_threshold_desc', 'value_num', 'value_sentinel', 'is_suppressed', 'bounds_lb', 'bounds_ub',
];
export const LIVESTOCK_METRICS = new Set(['inventory_head', 'sales_head', 'large_tier_head_share_pct']);
export const TENANT_SUPPRESSED_LABEL = 'Withheld (<11 households)';
export const HOUSING_K_THRESHOLD = 11;
export const COHORT_ORDER = ['2026_2030', '2031_2035', '2036_plus'] as const;

const COHORT_LABELS: Readonly<Record<string, string>> = {
  '2026_2030': '2026–2030', '2031_2035': '2031–2035', '2036_plus': '2036+', pre_2026_or_unknown: 'Pre-2026 or undated',
};
const SPECIES_LABELS: Readonly<Record<string, string>> = {
  cattle_all: 'All cattle and calves', cattle_beef_cows: 'Beef cows', cattle_milk_cows: 'Milk cows',
  cattle_on_feed: 'Cattle on feed', hogs_pigs: 'Hogs and pigs', broilers: 'Broiler chickens', layers: 'Egg-laying hens', turkeys: 'Turkeys',
};

export const labelExitCohort = (raw: unknown): string => COHORT_LABELS[s(raw)] ?? (s(raw) || NOT_REPORTED);
export const labelLivestockSpecies = (raw: unknown): string => {
  const key = s(raw).toLowerCase();
  return SPECIES_LABELS[key] ?? (key ? normalizeDisplayName(key.replace(/_/g, ' ')) : NOT_REPORTED);
};
export const formatRdProgram = (raw: unknown): string => {
  const code = s(raw);
  return code === '515' || code === '514' || code === '516' ? `Section ${code}` : code || NOT_REPORTED;
};

/** Keeps only the latest snapshot_date across an RD table and deduplicates by project_mfis_id. */
export function latestRdSnapshotRows(rows: readonly Record<string, unknown>[]): Record<string, unknown>[] {
  let maxSnap = '';
  for (const r of rows) {
    const snap = formatIsoDate(r.snapshot_date);
    if (snap > maxSnap) maxSnap = snap;
  }
  const seen = new Set<string>();
  const out: Record<string, unknown>[] = [];
  for (const r of rows) {
    if (maxSnap && formatIsoDate(r.snapshot_date) !== maxSnap) continue;
    const id = s(r.project_mfis_id);
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    out.push(r);
  }
  return out;
}

/** Returns verified corporate borrower and distinct non-redacted corporate manager; never personal names or phones. */
export function extractCorporateHousingOrgs(row: Record<string, unknown> | undefined): { primary: string; manager: string } {
  if (!row) return { primary: '', manager: '' };
  const rawBorrower = row.borrower_is_organization === true ? s(row.borrower_name) : '';
  const borrower = rawBorrower && !isPlaceholderEntityKey(rawBorrower) ? normalizeDisplayName(rawBorrower) : '';
  const rawManager = row.management_agent_redacted_pii === false ? s(row.management_agent_name) : '';
  const manager = rawManager && !isPlaceholderEntityKey(rawManager) ? normalizeDisplayName(rawManager) : '';
  if (borrower) return { primary: borrower, manager: manager.toLowerCase() === borrower.toLowerCase() ? '' : manager };
  return { primary: manager, manager: '' };
}
export const extractCorporateHousingOrg = (row: Record<string, unknown> | undefined): string => extractCorporateHousingOrgs(row).primary;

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

export function describeExitRiskStatus(row: Record<string, unknown>, active?: Record<string, unknown>): string {
  if (row.is_unstacked_profit_motivated_expiring === true || active?.is_unstacked_profit_motivated === true) return 'Unstacked profit-motivated';
  if (row.has_stacked_lihtc === true || active?.has_stacked_lihtc === true) return 'Stacked with tax credits';
  const profit = s(row.profit_type_code || active?.profit_type_code);
  return profit ? normalizeDisplayName(profit) : NOT_REPORTED;
}

export interface ExitCohortBucket {
  cohortKey: string; label: string; properties: number; totalUnits: number; unstackedProfitUnits: number; stackedOrNonprofitUnits: number;
}
export interface ExpiringPropertyHighlight {
  projectId: string; propertyName: string; stateAbbr: string; program: string;
  corporateOrg: string; exitYear: number | null; units: number; riskStatus: string; tenantsCell: string;
}
export interface HousingExitAggregate {
  cohorts: ExitCohortBucket[]; totalExitProperties: number;
  exits2026to2030Units: number; exits2026to2030Properties: number;
  exits2031to2035Units: number; exits2031to2035Properties: number;
  unstackedProfitExpiringUnits: number; farmworkerProperties: number; farmworkerUnits: number;
  suppressedTenantProperties: number; topExpiring: ExpiringPropertyHighlight[];
  activeByState: Array<{ stateAbbr: string; stateName: string; units: number }>;
}

export function summarizeHousingExits(
  exitsRaw: readonly Record<string, unknown>[],
  activeRaw: readonly Record<string, unknown>[],
  tenantsRaw: readonly Record<string, unknown>[]
): HousingExitAggregate | null {
  const [exits, active, tenants] = [latestRdSnapshotRows(exitsRaw), latestRdSnapshotRows(activeRaw), latestRdSnapshotRows(tenantsRaw)];
  if (exits.length === 0 && active.length === 0 && tenants.length === 0) return null;
  const activeById = new Map<string, Record<string, unknown>>();
  const stateUnits = new Map<string, number>();
  let farmworkerProperties = 0;
  let farmworkerUnits = 0;
  for (const row of active) {
    const id = s(row.project_mfis_id);
    if (id) activeById.set(id, row);
    const units = optNum(row.total_units) ?? 0;
    const abbr = s(row.state_abbr).toUpperCase();
    if (abbr && units > 0) stateUnits.set(abbr, (stateUnits.get(abbr) ?? 0) + units);
    if (s(row.program_type) === '514') { farmworkerProperties += 1; farmworkerUnits += units; }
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
    const id = s(row.project_mfis_id);
    const act = activeById.get(id);
    const units = optNum(row.total_units) ?? 0;
    const cohort = s(row.exit_cohort);
    const isUnstacked = row.is_unstacked_profit_motivated_expiring === true || act?.is_unstacked_profit_motivated === true;
    const bucket = buckets.get(cohort);
    if (bucket) {
      bucket.properties += 1;
      bucket.totalUnits += units;
      if (isUnstacked) bucket.unstackedProfitUnits += units;
      else bucket.stackedOrNonprofitUnits += units;
    }
    if (isUnstacked && (cohort === '2026_2030' || cohort === '2031_2035')) unstackedProfitExpiringUnits += units;
    highlights.push({
      projectId: id, propertyName: normalizeDisplayName(s(act?.project_name)) || `Property ${id}`,
      stateAbbr: s(row.state_abbr || act?.state_abbr).toUpperCase(), program: formatRdProgram(row.program_type ?? act?.program_type),
      corporateOrg: extractCorporateHousingOrg(act), exitYear: optNum(row.estimated_exit_year), units,
      riskStatus: describeExitRiskStatus(row, act), tenantsCell: formatTenantHouseholdsCell(tenantById.get(id)),
    });
  }
  const [c1, c2] = [buckets.get('2026_2030')!, buckets.get('2031_2035')!];
  return {
    cohorts: COHORT_ORDER.map((k) => buckets.get(k)!), totalExitProperties: highlights.length,
    exits2026to2030Units: c1.totalUnits, exits2026to2030Properties: c1.properties,
    exits2031to2035Units: c2.totalUnits, exits2031to2035Properties: c2.properties,
    unstackedProfitExpiringUnits, farmworkerProperties, farmworkerUnits, suppressedTenantProperties,
    activeByState: [...stateUnits.entries()].map(([stateAbbr, units]) => ({ stateAbbr, stateName: postalAreaName(stateAbbr), units }))
      .sort((a, b) => b.units - a.units || a.stateAbbr.localeCompare(b.stateAbbr)),
    topExpiring: highlights
      .sort((a, b) => Number(b.riskStatus === 'Unstacked profit-motivated') - Number(a.riskStatus === 'Unstacked profit-motivated') || (a.exitYear ?? 9999) - (b.exitYear ?? 9999) || b.units - a.units)
      .slice(0, 12),
  };
}

export interface PivotedLivestockRow {
  geoKey: string; county: string; stateAbbr: string; species: string; speciesLabel: string; threshold: string;
  sharePct: number | null; shareCell: string; headCount: number | null; headCell: string;
  boundsCell: string; boundMidpoint: number | null; suppressedCountySharePct: number | null; suppressedCountyShare: string;
}

export function buildSuppressionShareMap(suppressionRows: readonly Record<string, unknown>[]): Map<string, number> {
  const latestYear = maxNumber(suppressionRows, (r) => optNum(r.census_year));
  const out = new Map<string, number>();
  for (const r of suppressionRows) {
    if (latestYear > 0 && optNum(r.census_year) !== latestYear) continue;
    const share = optNum(r.suppressed_county_share);
    const state = s(r.state_fips).padStart(2, '0');
    const group = s(r.commodity_group).toLowerCase();
    if (share !== null && state && group) out.set(`${state}:${group}`, share <= 1 ? share * 100 : share);
  }
  return out;
}

/** Pivots livestock rows by (county_geo_key, species) for latest census year, pairing published shares with headcount (D) bounds. */
export function pivotLivestockByCountySpecies(
  livestockRows: readonly Record<string, unknown>[],
  suppressionRows: readonly Record<string, unknown>[]
): PivotedLivestockRow[] {
  const shares = buildSuppressionShareMap(suppressionRows);
  const latestYear = maxNumber(livestockRows, (r) => optNum(r.census_year));
  const groups = new Map<string, { meta: Record<string, unknown>; shareRow?: Record<string, unknown>; headRow?: Record<string, unknown>; threshold: string }>();
  for (const r of livestockRows) {
    if (latestYear > 0 && optNum(r.census_year) !== latestYear) continue;
    const geoKey = s(r.county_geo_key);
    const species = s(r.species).toLowerCase();
    if (!geoKey || !species) continue;
    const g = groups.get(`${geoKey}::${species}`) ?? { meta: r, threshold: '' };
    const code = s(r.metric_code);
    if (code === 'large_tier_head_share_pct') g.shareRow = r;
    else if (code === 'inventory_head') g.headRow = r;
    else if (code === 'sales_head' && !g.headRow) g.headRow = r;
    if (!g.threshold && s(r.large_tier_threshold_desc)) g.threshold = s(r.large_tier_threshold_desc);
    groups.set(`${geoKey}::${species}`, g);
  }
  return [...groups.entries()].map(([key, { meta, shareRow, headRow, threshold }]): PivotedLivestockRow => {
    const [geoKey, species] = key.split('::');
    const fips = s(meta.state_fips).padStart(2, '0');
    const headSup = Boolean(headRow && (headRow.is_suppressed === true || s(headRow.value_sentinel).toLowerCase() === 'd'));
    const shareSup = Boolean(shareRow && (shareRow.is_suppressed === true || s(shareRow.value_sentinel).toLowerCase() === 'd'));
    const sharePct = shareRow && !shareSup ? optNum(shareRow.value_num) : null;
    const headCount = headRow && !headSup ? optNum(headRow.value_num) : null;
    const [lb, ub] = [optNum(headRow?.bounds_lb), optNum(headRow?.bounds_ub)];
    const hasBounds = headSup && lb !== null && ub !== null && ub >= lb;
    const supPct = shares.get(`${fips}:${species}`) ?? shares.get(`00:${species}`) ?? null;
    return {
      geoKey, county: normalizeDisplayName(s(meta.county_name)) || geoKey, stateAbbr: stateAbbrFromFips(fips),
      species, speciesLabel: labelLivestockSpecies(species), threshold: threshold || NOT_REPORTED,
      sharePct, shareCell: sharePct !== null ? `${sharePct.toFixed(1)}%` : headSup || shareSup ? 'Withheld for privacy (D)' : NOT_REPORTED,
      headCount, headCell: headSup ? 'Withheld for privacy (D)' : headCount !== null ? `${Math.round(headCount).toLocaleString('en-US')} head` : NOT_REPORTED,
      boundsCell: hasBounds ? `[${Math.round(lb).toLocaleString('en-US')}, ${Math.round(ub).toLocaleString('en-US')}] head` : headSup ? 'Bounds unavailable' : 'Published',
      boundMidpoint: hasBounds ? (lb + ub) / 2 : null,
      suppressedCountySharePct: supPct, suppressedCountyShare: supPct === null ? NOT_REPORTED : `${supPct.toFixed(1)}% of counties`,
    };
  }).sort((a, b) => (b.sharePct ?? -1) - (a.sharePct ?? -1) || (b.boundMidpoint ?? -1) - (a.boundMidpoint ?? -1) || a.county.localeCompare(b.county));
}

export const summarizeLivestockConcentration = (
  livestockRows: readonly Record<string, unknown>[],
  suppressionRows: readonly Record<string, unknown>[]
): PivotedLivestockRow[] => pivotLivestockByCountySpecies(livestockRows, suppressionRows).slice(0, 10);
