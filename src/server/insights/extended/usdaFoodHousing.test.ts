import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../../data/dashboardDirectory.ts';
import { USDA_LIMITS } from '../../../data/sources/usdaSources.ts';
import { filterSortPaginateExplorerRows } from '../../../utils/explorerRows.ts';
import { findRowProblems } from '../../../../scripts/checkIaPart3.ts';
import { DashboardSources, withCardFigures } from '../../dashboardSources.ts';
import type { ExtendedManifestView } from '../../core/parquetSlice.ts';
import {
  loadUsdaFoodHousingExplorer,
  transformFarmworkerHousingExplorerRows,
  transformHousingExitExplorerRows,
  transformLivestockExplorerRows,
} from '../../explorers/datasets/usdaFoodHousingExplorer.ts';
import type { CatalogManifestCache } from '../../manifestService.ts';
import { TENANT_SUPPRESSED_LABEL } from '../../usdaFoodHousing.ts';
import { buildUsdaFoodHousingInsight, transformUsdaFoodHousing } from './usdaFoodHousing.ts';

const base = DASHBOARD_DIRECTORY_BY_ID.get('insight-usda-food-housing')!;

const EMPTY_MANIFEST: ExtendedManifestView = {
  releaseId: 'rel-empty',
  releaseShortId: 'rel-empty',
  updatedDate: 'Jan 01, 2027',
  byTableName: {},
  tableRowCounts: {},
};

const SAMPLE_EXITS = [
  // Older snapshot row MUST be filtered out so units and IDs are never double-counted.
  {
    project_mfis_id: '1001', snapshot_date: '2025-12-01', state_abbr: 'IA', program_type: '515', profit_type_code: 'Limited Profit',
    total_units: 48, estimated_exit_year: 2028, exit_cohort: '2026_2030', has_stacked_lihtc: false, is_unstacked_profit_motivated_expiring: true,
  },
  {
    project_mfis_id: '1001', snapshot_date: '2026-03-01', state_abbr: 'IA', program_type: '515', profit_type_code: 'Limited Profit',
    total_units: 48, estimated_exit_year: 2028, exit_cohort: '2026_2030', has_stacked_lihtc: false, is_unstacked_profit_motivated_expiring: true,
  },
  {
    project_mfis_id: '1002', snapshot_date: '2026-03-01', state_abbr: 'CA', program_type: '514', profit_type_code: 'Non-Profit',
    total_units: 60, estimated_exit_year: 2033, exit_cohort: '2031_2035', has_stacked_lihtc: true, is_unstacked_profit_motivated_expiring: false,
  },
  // 2036+ unstacked profit-motivated property: expiring flag is false (outside 2026-2035), active flag is true.
  {
    project_mfis_id: '1003', snapshot_date: '2026-03-01', state_abbr: 'OH', program_type: '515', profit_type_code: 'Limited Profit',
    total_units: 32, estimated_exit_year: 2040, exit_cohort: '2036_plus', has_stacked_lihtc: false, is_unstacked_profit_motivated_expiring: false,
  },
];

const SAMPLE_ACTIVE = [
  {
    project_mfis_id: '1001', snapshot_date: '2025-12-01', state_abbr: 'IA', county_name: 'SCOTT', city: 'DAVENPORT',
    project_name: 'OAKRIDGE MANOR', borrower_name: 'HEARTLAND HOUSING PARTNERS LP', borrower_is_organization: true,
    management_agent_name: 'MIDWEST RURAL MANAGEMENT LLC', management_agent_redacted_pii: false, program_type: '515',
    profit_type_code: 'Limited Profit', total_units: 48, rental_assistance_units: 30, has_stacked_lihtc: false, is_unstacked_profit_motivated: true,
  },
  {
    project_mfis_id: '1001', snapshot_date: '2026-03-01', state_abbr: 'IA', county_name: 'SCOTT', city: 'DAVENPORT',
    project_name: 'OAKRIDGE MANOR', borrower_name: 'HEARTLAND HOUSING PARTNERS LP', borrower_is_organization: true,
    management_agent_name: 'MIDWEST RURAL MANAGEMENT LLC', management_agent_redacted_pii: false, program_type: '515',
    profit_type_code: 'Limited Profit', total_units: 48, rental_assistance_units: 30, has_stacked_lihtc: false, is_unstacked_profit_motivated: true,
  },
  {
    project_mfis_id: '1002', snapshot_date: '2026-03-01', state_abbr: 'CA', county_name: 'FRESNO', city: 'SELMA',
    project_name: 'VALLEY FARMWORKER HOMES', borrower_name: 'JANE DOE', borrower_is_organization: false,
    management_agent_name: 'SCHAIBLE, GARY L', management_agent_redacted_pii: true, program_type: '514',
    profit_type_code: 'Non-Profit', total_units: 60, rental_assistance_units: 45, has_stacked_lihtc: true, is_unstacked_profit_motivated: false,
  },
  {
    project_mfis_id: '1003', snapshot_date: '2026-03-01', state_abbr: 'OH', county_name: 'ATHENS', city: 'ATHENS',
    project_name: 'MAPLE CREEK APTS', borrower_name: 'BUCKEYE RURAL HOMES LLC', borrower_is_organization: true,
    management_agent_name: 'TONY PUETZ', management_agent_redacted_pii: true, program_type: '515',
    profit_type_code: 'Limited Profit', total_units: 32, rental_assistance_units: 20, has_stacked_lihtc: false, is_unstacked_profit_motivated: true,
  },
];

const SAMPLE_TENANTS = [
  { project_mfis_id: '1001', snapshot_date: '2025-12-01', household_count: 9, is_k_suppressed: true },
  // k < 11 MUST stay suppressed even if is_k_suppressed is false.
  { project_mfis_id: '1001', snapshot_date: '2026-03-01', household_count: 9, is_k_suppressed: false },
  { project_mfis_id: '1002', snapshot_date: '2026-03-01', household_count: 54, is_k_suppressed: false },
];

// Mirrors real usda_nass_census.py output: large_tier_head_share_pct is published only; (D) + Yi bounds live on inventory_head/sales_head.
const SAMPLE_LIVESTOCK = [
  {
    county_geo_key: '19167', census_year: 2022, state_fips: '19', county_name: 'SIOUX', species: 'hogs_pigs',
    metric_code: 'inventory_head', large_tier_threshold_desc: '1,000+ head', value_num: 1_240_000, value_sentinel: 'numeric',
    is_suppressed: false, bounds_lb: null, bounds_ub: null,
  },
  {
    county_geo_key: '19167', census_year: 2022, state_fips: '19', county_name: 'SIOUX', species: 'hogs_pigs',
    metric_code: 'large_tier_head_share_pct', large_tier_threshold_desc: '1,000+ head', value_num: 94.2, value_sentinel: 'numeric',
    is_suppressed: false, bounds_lb: null, bounds_ub: null,
  },
  {
    county_geo_key: '19163', census_year: 2022, state_fips: '19', county_name: 'SCOTT', species: 'broilers',
    metric_code: 'sales_head', large_tier_threshold_desc: '100,000+ broilers', value_num: null, value_sentinel: 'D',
    is_suppressed: true, is_derived_bound: true, bounds_lb: 45_000, bounds_ub: 88_000,
  },
];

const SAMPLE_SUPPRESSION = [
  { state_fips: '19', census_year: 2022, commodity_group: 'hogs_pigs', counties_reporting_ops: 99, counties_suppressed_d: 18, suppressed_county_share: 0.182 },
  { state_fips: '19', census_year: 2022, commodity_group: 'broilers', counties_reporting_ops: 40, counties_suppressed_d: 24, suppressed_county_share: 0.6 },
];

test('transformUsdaFoodHousing deduplicates multi-snapshot RD rows, classifies 2036+ unstacked units, strips PII, and pivots livestock bounds', () => {
  const out = transformUsdaFoodHousing(base, 'rel-usda', 'Jan 01, 2027', {
    exitRows: SAMPLE_EXITS, activeRows: SAMPLE_ACTIVE, tenantRows: SAMPLE_TENANTS,
    livestockRows: SAMPLE_LIVESTOCK, suppressionRows: SAMPLE_SUPPRESSION,
  });

  assert.equal(out.dataSource, 'live');
  // 2025-12-01 duplicate of 1001 MUST NOT double-count 48 -> 96!
  assert.equal(out.stats[0].numericValue, 48);
  assert.equal(out.stats[1].numericValue, 60);
  // KPI unstackedProfitExpiringUnits stays scoped to 2026-2035 (48), NOT 2036+ (32).
  assert.equal(out.stats[2].numericValue, 48);
  assert.equal(out.stats[3].numericValue, 60);
  assert.match(out.stats[3].scopeNote ?? '', /1 small properties \(<11 households\)/);

  // 2036+ cohort splits unstacked profit-motivated (32) cleanly into primaryValue instead of stacked/nonprofit!
  assert.deepEqual(out.comparisonChart.points.map((p) => p.label), ['2026–2030', '2031–2035', '2036+']);
  assert.equal(out.comparisonChart.points[2].primaryValue, 32);
  assert.equal(out.comparisonChart.points[2].secondaryValue, 0);
  // totalMatches equals exact ranked property count (3 distinct latest-snapshot properties).
  assert.equal(out.tables[0].totalMatches, 3);
  assert.equal(out.tables[0].rows.length, 3);

  const serialized = JSON.stringify(out);
  assert.doesNotMatch(serialized, /TONY PUETZ|JANE DOE|SCHAIBLE/i);
  assert.match(serialized, /Heartland Housing Partners/i);
  assert.equal(out.tables[0].rows.find((r) => r.id === 'rd-exit-1001')?.cells.tenants, TENANT_SUPPRESSED_LABEL);
  assert.equal(out.tables[0].rows.find((r) => r.id === 'rd-exit-1002')?.cells.tenants, '54 households');

  // Pivoted livestock table pairs published large_tier_head_share_pct with inventory_head & (D) headcount bounds.
  const sioux = out.tables[1].rows.find((r) => r.cells.county === 'Sioux');
  assert.equal(sioux?.cells.share, '94.2%');
  assert.equal(out.supportingCharts?.[0].id, 'usda-livestock-chart');
  assert.ok(out.takeaways.includes(USDA_LIMITS.housing));
  assert.ok(out.takeaways.includes(USDA_LIMITS.livestock));
  assert.match(USDA_LIMITS.livestock, /EPA.*CAFO.*Broiler.*sold.*turkeys.*census day/);
  assert.equal(sioux?.cells.basis, 'Inventory on census day');
  assert.equal(sioux?.cells.head, '1,240,000 head');
  assert.equal(sioux?.cells.threshold, '1,000+ head');
  const scott = out.tables[1].rows.find((r) => r.cells.county === 'Scott');
  assert.equal(scott?.cells.basis, 'Sold during year');
  assert.equal(scott?.cells.share, 'Withheld for privacy (D)');
  assert.equal(scott?.cells.head, 'Withheld for privacy (D)');
  assert.equal(scott?.cells.bounds, '[45,000, 88,000] head');
  assert.equal(scott?.cells.suppression, '60.0% of counties');
});

test('zero-property cohorts omit tableFilter and partial publishes never emit empty chart points', () => {
  const singleCohort = transformUsdaFoodHousing(base, 'rel-p1', 'Jan 01, 2027', {
    exitRows: [SAMPLE_EXITS[1]], activeRows: [SAMPLE_ACTIVE[1]], tenantRows: [], livestockRows: [], suppressionRows: [],
  });
  assert.deepEqual(singleCohort.comparisonChart.points[0].tableFilter, { tab: 'housing-exits', filter: '2026–2030' });
  assert.equal(singleCohort.comparisonChart.points[1].tableFilter, undefined);
  assert.equal(singleCohort.comparisonChart.points[2].tableFilter, undefined);

  const activeOnly = transformUsdaFoodHousing(base, 'rel-p2', 'Jan 01, 2027', {
    exitRows: [], activeRows: SAMPLE_ACTIVE, tenantRows: [], livestockRows: [], suppressionRows: [],
  });
  assert.equal(activeOnly.dataSource, 'live');
  assert.ok(!activeOnly.takeaways.includes(USDA_LIMITS.livestock));
  assert.deepEqual(activeOnly.stats.map((item) => item.key), ['farmworker-housing']);
  assert.ok(activeOnly.comparisonChart.points.length > 0);
  assert.doesNotThrow(() => withCardFigures(activeOnly));

  const suppressedOnlyLivestock = transformUsdaFoodHousing(base, 'rel-p3', 'Jan 01, 2027', {
    exitRows: [], activeRows: [], tenantRows: [], livestockRows: [SAMPLE_LIVESTOCK[2]], suppressionRows: SAMPLE_SUPPRESSION,
  });
  assert.equal(suppressedOnlyLivestock.dataSource, 'live');
  assert.deepEqual(suppressedOnlyLivestock.takeaways, [USDA_LIMITS.livestock]);
  assert.ok(suppressedOnlyLivestock.comparisonChart.points.length > 0);
  assert.doesNotThrow(() => withCardFigures(suppressedOnlyLivestock));
});

test('turkey shares and withheld ranges use census-day inventory even when a sales row exists', () => {
  const turkey = { ...SAMPLE_LIVESTOCK[2], species: 'turkeys', large_tier_threshold_desc: '10,000+ turkeys' };
  const [row] = transformLivestockExplorerRows([
    { ...turkey, metric_code: 'sales_head', is_suppressed: false, value_sentinel: 'numeric', value_num: 999 },
    { ...turkey, metric_code: 'inventory_head' },
    { ...turkey, metric_code: 'large_tier_head_share_pct', is_suppressed: false, value_sentinel: 'numeric', value_num: 67 },
  ], []);
  assert.equal(row.cells.basis, 'Inventory on census day');
  assert.equal(row.cells.head, 'Withheld for privacy (D)');
  assert.equal(row.cells.bounds, '[45,000, 88,000] head');
  assert.equal(row.sortValues?.share, 67);
  assert.equal(row.sortValues?.head, undefined);
});

test('explorer transforms dedupe snapshots, index corporate managers for Appears-in search, separate %/head sorts, and pass IA checks', () => {
  const mockLookup = {
    resolveCompany: (name: string) =>
      /heartland/i.test(name) ? { kind: 'archetype' as const, archetype: 'corporate-family' as const, key: 'org:1234567890abcdef' } : undefined,
  };
  const exitRows = transformHousingExitExplorerRows(SAMPLE_EXITS, SAMPLE_ACTIVE, SAMPLE_TENANTS, mockLookup);
  // Deduplicated to 3 unique project IDs (no duplicate IDs across snapshots).
  assert.equal(exitRows.length, 3);
  assert.equal(new Set(exitRows.map((r) => r.id)).size, 3);
  assert.deepEqual(exitRows[0].cellDestinations?.state, { kind: 'archetype', archetype: 'place-district', key: 'IA' });
  assert.deepEqual(exitRows[0].cellDestinations?.organization, { kind: 'archetype', archetype: 'corporate-family', key: 'org:1234567890abcdef' });
  // Distinct corporate management agent is discoverable via explorer search (dossierAppearsIn landing).
  const managerSearch = filterSortPaginateExplorerRows(exitRows, { query: 'Midwest Rural Management' });
  assert.equal(managerSearch.totalRows, 1);
  assert.equal(managerSearch.matchingRows[0].id, 'rd-exit-exp-1001');
  assert.deepEqual(findRowProblems('food-chain-and-rural-housing', exitRows), []);

  const farmworkerRows = transformFarmworkerHousingExplorerRows(SAMPLE_ACTIVE, mockLookup);
  assert.equal(farmworkerRows.length, 1);
  assert.equal(farmworkerRows[0].cells.property, 'Valley Farmworker Homes');

  const livestockRows = transformLivestockExplorerRows(SAMPLE_LIVESTOCK, SAMPLE_SUPPRESSION);
  assert.equal(livestockRows.length, 2);
  const redacted = transformLivestockExplorerRows([
    { ...SAMPLE_LIVESTOCK[0], value_sentinel: '(D)' },
    { ...SAMPLE_LIVESTOCK[1], value_sentinel: '(Z)' },
  ], []);
  assert.equal(redacted[0].cells.head, 'Withheld for privacy (D)');
  assert.equal(redacted[0].sortValues?.share, undefined);
  const [poultry] = transformLivestockExplorerRows([
    { ...SAMPLE_LIVESTOCK[2], is_derived_bound: false },
    { ...SAMPLE_LIVESTOCK[2], metric_code: 'inventory_head', is_suppressed: false, value_sentinel: 'numeric', value_num: 45 },
  ], []);
  assert.equal(poultry.cells.basis, 'Sold during year');
  assert.equal(poultry.cells.head, 'Withheld for privacy (D)');
  assert.equal(poultry.cells.bounds, 'Bounds unavailable');
  assert.equal(livestockRows[0].sortValues?.share, 94.2);
  assert.equal(livestockRows[0].sortValues?.head, 1_240_000);
  assert.equal(livestockRows[1].sortValues?.share, undefined);
  assert.equal(livestockRows[1].cells.bounds, '[45,000, 88,000] head');
  assert.doesNotMatch(JSON.stringify(livestockRows), /large tier head share pct/i);

  // Regression: inventory_head (with Yi bounds) MUST win over a subsequent sales_head row (no bounds) in metric_code order.
  const hogPrecedence = transformLivestockExplorerRows([
    {
      county_geo_key: '19119', census_year: 2022, state_fips: '19', county_name: 'LYON', species: 'hogs_pigs',
      metric_code: 'inventory_head', large_tier_threshold_desc: '1,000+ head', value_num: null, value_sentinel: 'D',
      is_suppressed: true, is_derived_bound: true, bounds_lb: 120_000, bounds_ub: 240_000,
    },
    {
      county_geo_key: '19119', census_year: 2022, state_fips: '19', county_name: 'LYON', species: 'hogs_pigs',
      metric_code: 'sales_head', large_tier_threshold_desc: null, value_num: null, value_sentinel: 'D',
      is_suppressed: true, is_derived_bound: true, bounds_lb: null, bounds_ub: null,
    },
  ], SAMPLE_SUPPRESSION);
  assert.equal(hogPrecedence.length, 1);
  assert.equal(hogPrecedence[0].cells.head, 'Withheld for privacy (D)');
  assert.equal(hogPrecedence[0].cells.bounds, '[120,000, 240,000] head');
});

test('buildUsdaFoodHousingInsight and loadUsdaFoodHousingExplorer degrade cleanly when Wave 2B tables are unpublished', async () => {
  const built = await buildUsdaFoodHousingInsight({
    base, manifest: EMPTY_MANIFEST, sources: new DashboardSources(), releaseId: 'rel-empty', updatedDate: 'Jan 01, 2027',
    count: () => ({ totalRows: 0 }), read: async () => { throw new Error('Should not read unpublished table'); },
  });
  assert.equal(built.dataSource, 'directory');
  assert.equal(built.pending, true);
  assert.deepEqual(built.stats, []);

  for (const tab of ['housing-exits', 'farmworker-housing', 'livestock']) {
    const dataset = await loadUsdaFoodHousingExplorer({
      manifest: EMPTY_MANIFEST as CatalogManifestCache, tableCount: () => undefined, requestedTab: tab,
    });
    assert.equal(dataset.activeTab, tab);
    assert.deepEqual(dataset.rows, []);
    assert.match(dataset.scopeNote ?? '', /pending publication/i);
  }
});
