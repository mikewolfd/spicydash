import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../../data/dashboardDirectory.ts';
import { findRowProblems } from '../../../../scripts/checkIaPart3.ts';
import { DashboardSources } from '../../dashboardSources.ts';
import type { ExtendedManifestView } from '../../core/parquetSlice.ts';
import {
  loadUsdaFarmFoodExplorer,
  transformCoaCountyExplorerRows,
  transformRmaSubsidyExplorerRows,
  transformSnapMonthlyExplorerRows,
} from '../../explorers/datasets/usdaFarmFoodExplorer.ts';
import type { CatalogManifestCache } from '../../manifestService.ts';
import { buildUsdaFarmFoodInsight, transformUsdaFarmFood } from './usdaFarmFood.ts';

const base = DASHBOARD_DIRECTORY_BY_ID.get('insight-usda-farm-food')!;

const EMPTY_MANIFEST: ExtendedManifestView = {
  releaseId: 'rel-empty',
  releaseShortId: 'rel-empty',
  updatedDate: 'Jan 01, 2027',
  byTableName: {},
  tableRowCounts: {},
};

test('transformUsdaFarmFood enforces Acres-only insured acres, excludes county 999 from rankings, and discloses SNAP/NAP/FNA/2020 limits', () => {
  const out = transformUsdaFarmFood(base, 'rel-usda', 'Jan 01, 2027', {
    rmaRows: [
      {
        county_fips: '19163', commodity_year: 2025, state_fips: '19', state_abbr: 'IA', county_name: 'SCOTT',
        is_residual_all_other_county: false, insured_acres: 220_000, subsidy_amount_usd: 15_000_000,
        indemnity_amount_usd: 9_000_000, loss_ratio_5yr_rolling: 0.72, top_cause_of_loss_desc: 'DROUGHT',
      },
      {
        // Clam/tree policy leaves insured_acres null and must never inflate acres.
        county_fips: '12075', commodity_year: 2025, state_fips: '12', state_abbr: 'FL', county_name: 'LEVY',
        is_residual_all_other_county: false, insured_acres: null, subsidy_amount_usd: 4_000_000,
        indemnity_amount_usd: 1_500_000, loss_ratio_5yr_rolling: 0.41, top_cause_of_loss_desc: 'HURRICANE',
      },
      {
        // Residual 999 row contributes to state total but MUST be excluded from county rankings.
        county_fips: '19999', commodity_year: 2025, state_fips: '19', state_abbr: 'IA', county_name: 'ALL OTHER COUNTIES',
        is_residual_all_other_county: true, insured_acres: 50_000, subsidy_amount_usd: 30_000_000,
        indemnity_amount_usd: 12_000_000, loss_ratio_5yr_rolling: 0.55, top_cause_of_loss_desc: 'HAIL',
      },
    ],
    snapRows: [
      // National 00 row must not be double-counted alongside state rows.
      { state_fips: '00', state_abbr: 'US', state_name: 'United States', fiscal_year: 2026, calendar_year: 2026, calendar_month: 7, program_status: 'snap_active', persons_participating: 38_000_000, benefits_cost_usd: 7_000_000_000, agency_slug: 'fna' },
      { state_fips: '19', state_abbr: 'IA', state_name: 'Iowa', fiscal_year: 2026, calendar_year: 2026, calendar_month: 7, program_status: 'snap_active', persons_participating: 270_000, benefits_cost_usd: 48_000_000, agency_slug: 'fna' },
      { state_fips: '72', state_abbr: 'PR', state_name: 'Puerto Rico', fiscal_year: 2026, calendar_year: 2026, calendar_month: 7, program_status: 'not_applicable_nap_block_grant', persons_participating: null, benefits_cost_usd: null, agency_slug: 'fna' },
    ],
    retailerRows: [
      { state_abbr: 'IA', store_type_group: 'convenience' },
      { state_abbr: 'IA', store_type_group: 'convenience' },
      { state_abbr: 'FL', store_type_group: 'supermarket' },
    ],
    suppressionRows: [
      { state_fips: '00', census_year: 2022, state_abbr: 'US', commodity_group: 'sales_total', metric_code: 'market_value_sold_total_usd', counties_reporting_ops: 3000, counties_suppressed_d: 360, suppressed_county_share: 0.12 },
    ],
  });

  assert.equal(out.dataSource, 'live');
  assert.equal(out.stats.length, 4);
  // State total includes county 999 ($49M total across IA + FL), while county table excludes 19999.
  assert.equal(out.stats[0].numericValue, 49_000_000);
  assert.match(out.stats[0].plainNote, /270,000 insured acres/);
  // SNAP counts only IA ($48M * 12 = $576M annualized), not the '00' US aggregate row.
  assert.equal(out.stats[1].numericValue, 576_000_000);
  assert.match(out.stats[1].scopeNote ?? '', /PR use NAP block grants/);
  assert.match(out.stats[1].scopeNote ?? '', /FNA/);
  assert.equal(out.stats[2].numericValue, 3);
  assert.equal(out.stats[3].value, '12%');
  assert.ok(out.comparisonChart.points.length >= 2);
  assert.equal(out.tables.length, 1);
  assert.equal(out.tables[0].rows.length, 2);
  assert.ok(out.tables[0].rows.every((r) => !r.cells.county.includes('All Other')));
  assert.equal(out.tables[0].rows[1].cells.acres, 'Not measured in acres');
  assert.ok(out.takeaways.some((t) => /December 2020/.test(t)));
  assert.ok(out.takeaways.some((t) => /June 24, 2026/.test(t)));
});

test('explorer transforms link states to place-district, preserve (D) and AK/PR labels, and clear IA-11/IA-13d row checks', () => {
  const rmaRows = transformRmaSubsidyExplorerRows([
    { county_fips: '19163', commodity_year: 2025, state_abbr: 'IA', county_name: 'SCOTT', is_residual_all_other_county: false, insured_acres: 220_000, subsidy_amount_usd: 15_000_000, indemnity_amount_usd: 9_000_000, loss_ratio_5yr_rolling: 0.72, top_cause_of_loss_desc: 'DROUGHT' },
    { county_fips: '19999', commodity_year: 2025, state_abbr: 'IA', county_name: 'ALL OTHER COUNTIES', is_residual_all_other_county: true, insured_acres: null, subsidy_amount_usd: 30_000_000 },
  ]);
  assert.equal(rmaRows.length, 1);
  assert.deepEqual(rmaRows[0].cellDestinations?.state, { kind: 'archetype', archetype: 'place-district', key: 'IA' });
  assert.deepEqual(findRowProblems('farm-subsidies-and-food-access', rmaRows), []);

  const snapRows = transformSnapMonthlyExplorerRows([
    { state_fips: '00', state_abbr: 'US', fiscal_year: 2026, calendar_year: 2026, calendar_month: 7, program_status: 'snap_active', persons_participating: 38_000_000, benefits_cost_usd: 7_000_000_000 },
    { state_fips: '72', state_abbr: 'PR', fiscal_year: 2026, calendar_year: 2026, calendar_month: 7, program_status: 'not_applicable_nap_block_grant', persons_participating: null, benefits_cost_usd: null },
    { state_fips: '19', state_abbr: 'IA', fiscal_year: 2026, calendar_year: 2026, calendar_month: 7, program_status: 'snap_active', persons_participating: 270_000, benefits_cost_usd: 48_000_000, cost_per_person_usd: 177.78 },
  ]);
  assert.equal(snapRows.length, 2);
  assert.equal(snapRows.find((r) => r._filterVal === 'PR')?.cells.benefits, 'NAP block grant');
  assert.deepEqual(snapRows.find((r) => r._filterVal === 'IA')?.cellDestinations?.state, { kind: 'archetype', archetype: 'place-district', key: 'IA' });

  const countyRows = transformCoaCountyExplorerRows([
    { county_geo_key: 'ak_ag:02020', census_year: 2022, nass_geo_grain: 'nass_ak_ag_area', state_fips: '02', county_name: 'ANCHORAGE AREA', metric_code: 'farm_operations_count', unit_desc: 'OPERATIONS', value_num: 340, value_sentinel: 'numeric', is_suppressed: false },
    { county_geo_key: 'ak_ag:02020', census_year: 2022, nass_geo_grain: 'nass_ak_ag_area', state_fips: '02', county_name: 'ANCHORAGE AREA', metric_code: 'market_value_sold_total_usd', unit_desc: '$', value_num: null, value_sentinel: 'D', is_suppressed: true },
    { county_geo_key: 'pr_ag:72001', census_year: 2022, nass_geo_grain: 'nass_pr_ag_region', state_fips: '72', county_name: 'UTUADO REGION', metric_code: 'macdonald_midpoint_acres', unit_desc: 'ACRES', value_num: 2000, value_sentinel: 'lower_bound_ge_2000', is_suppressed: false },
  ]);
  assert.equal(countyRows.length, 2);
  const ak = countyRows.find((r) => r.id.includes('ak_ag:02020'))!;
  assert.match(ak.cells.county, /\(Alaska ag area\)$/);
  assert.equal(ak.cells.sales, 'Withheld for privacy (D)');
  const pr = countyRows.find((r) => r.id.includes('pr_ag:72001'))!;
  assert.match(pr.cells.county, /\(Puerto Rico ag region\)$/);
  assert.equal(pr.cells.midpoint, '2,000+');
});

test('buildUsdaFarmFoodInsight and loadUsdaFarmFoodExplorer degrade cleanly when Wave 2B tables are unpublished', async () => {
  const built = await buildUsdaFarmFoodInsight({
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

  for (const tab of ['subsidies', 'snap', 'counties']) {
    const dataset = await loadUsdaFarmFoodExplorer({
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
