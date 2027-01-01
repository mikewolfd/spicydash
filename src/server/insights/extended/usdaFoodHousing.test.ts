import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../../data/dashboardDirectory.ts';
import { findRowProblems } from '../../../../scripts/checkIaPart3.ts';
import { DashboardSources } from '../../dashboardSources.ts';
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
  {
    county_fips: '19163', project_mfis_id: '1001', state_abbr: 'IA', program_type: '515', profit_type_code: 'Limited Profit',
    total_units: 48, rental_assistance_units: 30, estimated_exit_year: 2028, exit_cohort: '2026_2030',
    has_stacked_lihtc: false, is_unstacked_profit_motivated_expiring: true,
  },
  {
    county_fips: '06019', project_mfis_id: '1002', state_abbr: 'CA', program_type: '514', profit_type_code: 'Non-Profit',
    total_units: 60, rental_assistance_units: 45, estimated_exit_year: 2033, exit_cohort: '2031_2035',
    has_stacked_lihtc: true, is_unstacked_profit_motivated_expiring: false,
  },
];

const SAMPLE_ACTIVE = [
  {
    county_fips: '19163', project_mfis_id: '1001', state_abbr: 'IA', county_name: 'SCOTT', city: 'DAVENPORT',
    project_name: 'OAKRIDGE MANOR', borrower_name: 'HEARTLAND HOUSING PARTNERS LP', borrower_is_organization: true,
    management_agent_name: 'TONY PUETZ', management_agent_redacted_pii: true, program_type: '515',
    profit_type_code: 'Limited Profit', total_units: 48, rental_assistance_units: 30,
    has_stacked_lihtc: false, is_unstacked_profit_motivated: true,
  },
  {
    county_fips: '06019', project_mfis_id: '1002', state_abbr: 'CA', county_name: 'FRESNO', city: 'SELMA',
    project_name: 'VALLEY FARMWORKER HOMES', borrower_name: 'JANE DOE', borrower_is_organization: false,
    management_agent_name: 'SCHAIBLE, GARY L', management_agent_redacted_pii: true, program_type: '514',
    profit_type_code: 'Non-Profit', total_units: 60, rental_assistance_units: 45,
    has_stacked_lihtc: true, is_unstacked_profit_motivated: false,
  },
];

const SAMPLE_TENANTS = [
  // k < 11 MUST stay suppressed even if is_k_suppressed were omitted.
  { project_mfis_id: '1001', state_abbr: 'IA', household_count: 9, is_k_suppressed: false, suppression_threshold: 11 },
  { project_mfis_id: '1002', state_abbr: 'CA', household_count: 54, is_k_suppressed: false, suppression_threshold: 11 },
];

const SAMPLE_LIVESTOCK = [
  {
    county_geo_key: '19167', census_year: 2022, nass_geo_grain: 'county_2020', state_fips: '19', county_name: 'SIOUX',
    species: 'hogs_pigs', metric_code: 'large_tier_head_share_pct', unit_desc: 'PCT',
    value_num: 94.2, value_sentinel: 'numeric', is_suppressed: false, bounds_lb: null, bounds_ub: null, is_derived_bound: false,
  },
  {
    county_geo_key: '19163', census_year: 2022, nass_geo_grain: 'county_2020', state_fips: '19', county_name: 'SCOTT',
    species: 'hogs_pigs', metric_code: 'large_tier_head_share_pct', unit_desc: 'PCT',
    value_num: null, value_sentinel: 'D', is_suppressed: true, bounds_lb: 45, bounds_ub: 88, is_derived_bound: true,
  },
];

const SAMPLE_SUPPRESSION = [
  { state_fips: '19', census_year: 2022, state_abbr: 'IA', commodity_group: 'hogs_pigs', metric_code: 'inventory_head', counties_reporting_ops: 99, counties_suppressed_d: 18, suppressed_county_share: 0.182 },
];

test('transformUsdaFoodHousing splits exit cohorts, enforces k < 11 suppression, strips personal names, and pairs livestock bounds', () => {
  const out = transformUsdaFoodHousing(base, 'rel-usda', 'Jan 01, 2027', {
    exitRows: SAMPLE_EXITS,
    activeRows: SAMPLE_ACTIVE,
    tenantRows: SAMPLE_TENANTS,
    livestockRows: SAMPLE_LIVESTOCK,
    suppressionRows: SAMPLE_SUPPRESSION,
  });

  assert.equal(out.dataSource, 'live');
  assert.equal(out.stats[0].numericValue, 48);
  assert.equal(out.stats[1].numericValue, 60);
  assert.equal(out.stats[2].numericValue, 48);
  assert.equal(out.stats[3].numericValue, 60);
  assert.match(out.stats[3].scopeNote ?? '', /1 small properties \(<11 households\)/);

  // Comparison chart splits 2026-2030, 2031-2035, 2036+ into unstacked vs stacked/nonprofit.
  assert.deepEqual(out.comparisonChart.points.map((p) => p.label), ['2026–2030', '2031–2035', '2036+']);
  assert.equal(out.comparisonChart.points[0].primaryValue, 48);
  assert.equal(out.comparisonChart.points[0].secondaryValue, 0);
  assert.equal(out.comparisonChart.points[1].primaryValue, 0);
  assert.equal(out.comparisonChart.points[1].secondaryValue, 60);

  // Personal names NEVER appear anywhere in output!
  const serialized = JSON.stringify(out);
  assert.doesNotMatch(serialized, /TONY PUETZ|JANE DOE|SCHAIBLE/i);
  assert.match(serialized, /Heartland Housing Partners/i);
  assert.equal(out.tables[0].rows[0].cells.tenants, TENANT_SUPPRESSED_LABEL);
  assert.equal(out.tables[0].rows[1].cells.tenants, '54 households');

  // Livestock table preserves (D) with derived bounds and state suppression share.
  const suppressedLivestock = out.tables[1].rows.find((r) => r.cells.county === 'Scott');
  assert.equal(suppressedLivestock?.cells.value, 'Withheld for privacy (D)');
  assert.equal(suppressedLivestock?.cells.bounds, '[45, 88]');
  assert.equal(suppressedLivestock?.cells.suppression, '18.2% of counties');
});

test('explorer transforms link place-district and corporate-family, isolate Section 514, and pass IA-11/IA-13d row checks', () => {
  const mockLookup = {
    resolveCompany: (name: string) =>
      /heartland/i.test(name) ? { kind: 'archetype' as const, archetype: 'corporate-family' as const, key: 'org:1234567890abcdef' } : undefined,
  };
  const exitRows = transformHousingExitExplorerRows(SAMPLE_EXITS, SAMPLE_ACTIVE, SAMPLE_TENANTS, mockLookup);
  assert.equal(exitRows.length, 2);
  assert.deepEqual(exitRows[0].cellDestinations?.state, { kind: 'archetype', archetype: 'place-district', key: 'IA' });
  assert.deepEqual(exitRows[0].cellDestinations?.organization, { kind: 'archetype', archetype: 'corporate-family', key: 'org:1234567890abcdef' });
  assert.equal(exitRows[0].cells.tenants, TENANT_SUPPRESSED_LABEL);
  assert.equal(exitRows[1].cells.organization, 'Withheld or individual');
  assert.deepEqual(findRowProblems('food-chain-and-rural-housing', exitRows), []);

  const farmworkerRows = transformFarmworkerHousingExplorerRows(SAMPLE_ACTIVE, mockLookup);
  assert.equal(farmworkerRows.length, 1);
  assert.equal(farmworkerRows[0].cells.property, 'Valley Farmworker Homes');
  assert.equal(farmworkerRows[0].cells.organization, 'Withheld or individual');
  assert.deepEqual(farmworkerRows[0].cellDestinations?.state, { kind: 'archetype', archetype: 'place-district', key: 'CA' });

  const livestockRows = transformLivestockExplorerRows(SAMPLE_LIVESTOCK, SAMPLE_SUPPRESSION);
  assert.equal(livestockRows.length, 2);
  assert.deepEqual(livestockRows[0].cellDestinations?.state, { kind: 'archetype', archetype: 'place-district', key: 'IA' });
  assert.equal(livestockRows[1].cells.bounds, '[45, 88]');
});

test('buildUsdaFoodHousingInsight and loadUsdaFoodHousingExplorer degrade cleanly when Wave 2B tables are unpublished', async () => {
  const built = await buildUsdaFoodHousingInsight({
    base,
    manifest: EMPTY_MANIFEST,
    sources: new DashboardSources(),
    releaseId: 'rel-empty',
    updatedDate: 'Jan 01, 2027',
    count: () => ({ totalRows: 0 }),
    read: async () => {
      throw new Error('Should not read unpublished table');
    },
  });
  assert.equal(built.dataSource, 'directory');
  assert.match(built.cardHeadline, /pending publication/i);
  assert.deepEqual(built.stats, []);

  for (const tab of ['housing-exits', 'farmworker-housing', 'livestock']) {
    const dataset = await loadUsdaFoodHousingExplorer({
      manifest: EMPTY_MANIFEST as CatalogManifestCache,
      tableCount: () => undefined,
      requestedTab: tab,
    });
    assert.equal(dataset.activeTab, tab);
    assert.deepEqual(dataset.rows, []);
    assert.equal(dataset.tabs?.length, 3);
    assert.match(dataset.scopeNote ?? '', /pending publication/i);
  }
});
