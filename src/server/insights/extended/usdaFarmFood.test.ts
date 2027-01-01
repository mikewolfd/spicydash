import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_CATALOG } from '../../../data/dashboardCatalog.ts';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../../data/dashboardDirectory.ts';
import { checkDashboardRows, findRowProblems } from '../../../../scripts/checkIaPart3.ts';
import { runTruthCase } from '../../../../scripts/check-data.ts';
import { TRUTH_CASES } from '../../../../scripts/dataTruthCases.ts';
import { DashboardSources, measuredCounts, withCardFigures } from '../../dashboardSources.ts';
import type { ExtendedManifestView } from '../../core/parquetSlice.ts';
import {
  loadUsdaFarmFoodExplorer,
  transformCoaCountyExplorerRows,
  transformRmaSubsidyExplorerRows,
  transformSnapMonthlyExplorerRows,
} from '../../explorers/datasets/usdaFarmFoodExplorer.ts';
import { assembleAllDashboards, assembleDashboard } from '../../liveInsightsService.ts';
import { countDegradedReads } from '../../logger.ts';
import type { CatalogManifestCache } from '../../manifestService.ts';
import { maxNumber, rmaDisplayPeriod, RMA_SUMMARY_COLS, summarizeCoaSuppression, summarizeRmaSubsidies, summarizeSnapMonthly } from '../../usdaFarmFood.ts';
import { getRequiredLegacyIdsForSlug } from '../mergedInsights.ts';
import { buildExtendedLiveInsight } from './registry.ts';
import { buildUsdaFarmFoodInsight, transformUsdaFarmFood } from './usdaFarmFood.ts';

const base = DASHBOARD_DIRECTORY_BY_ID.get('insight-usda-farm-food')!;
const housingBase = DASHBOARD_DIRECTORY_BY_ID.get('insight-usda-food-housing')!;

const EMPTY_MANIFEST: ExtendedManifestView = {
  releaseId: 'rel-empty',
  releaseShortId: 'rel-empty',
  updatedDate: 'Jan 01, 2027',
  byTableName: {},
  tableRowCounts: {},
};

test('transformUsdaFarmFood enforces Acres-only insured acres, excludes county 999, keeps monthly state food aid separate, and discloses SNAP/NAP/FNA/2020 limits', () => {
  const out = transformUsdaFarmFood(base, 'rel-usda', 'Jan 01, 2027', {
    rmaRows: [
      {
        county_fips: '19163', commodity_year: 2025, state_abbr: 'IA', county_name: 'SCOTT',
        is_residual_all_other_county: false, insured_acres: 220_000, subsidy_amount_usd: 15_000_000,
        indemnity_amount_usd: 9_000_000, loss_ratio_5yr_rolling: 0.72, top_cause_of_loss_desc: 'DROUGHT',
      },
      {
        county_fips: '12075', commodity_year: 2025, state_abbr: 'FL', county_name: 'LEVY',
        is_residual_all_other_county: false, insured_acres: null, subsidy_amount_usd: 4_000_000,
        indemnity_amount_usd: 1_500_000, loss_ratio_5yr_rolling: 0.41, top_cause_of_loss_desc: 'HURRICANE',
      },
      {
        county_fips: '19999', commodity_year: 2025, state_abbr: 'IA', county_name: 'ALL OTHER COUNTIES',
        is_residual_all_other_county: true, insured_acres: 50_000, subsidy_amount_usd: 30_000_000,
        indemnity_amount_usd: 12_000_000, loss_ratio_5yr_rolling: 0.55, top_cause_of_loss_desc: 'HAIL',
      },
      {
        // State with ONLY a residual 999 row must NOT get a tableFilter (would open empty subsidies tab).
        county_fips: '02999', commodity_year: 2025, state_abbr: 'AK', county_name: 'ALL OTHER COUNTIES',
        is_residual_all_other_county: true, insured_acres: null, subsidy_amount_usd: 1_000_000,
      },
    ],
    snapRows: [
      { state_fips: '00', state_abbr: 'US', state_name: 'United States', fiscal_year: 2026, calendar_year: 2026, calendar_month: 7, program_status: 'snap_active', persons_participating: 38_000_000, benefits_cost_usd: 7_000_000_000, agency_slug: 'fna' },
      { state_fips: '19', state_abbr: 'IA', state_name: 'Iowa', fiscal_year: 2026, calendar_year: 2026, calendar_month: 7, program_status: 'snap_active', persons_participating: 270_000, benefits_cost_usd: 48_000_000, agency_slug: 'fna' },
      { state_fips: '12', state_abbr: 'FL', state_name: 'Florida', fiscal_year: 2026, calendar_year: 2026, calendar_month: 7, program_status: 'snap_active', persons_participating: 2_800_000, benefits_cost_usd: 500_000_000, agency_slug: 'fna' },
      // Preliminary trailing month with only 1 of 2 states (50% < 80%) must be excluded from means.
      { state_fips: '19', state_abbr: 'IA', state_name: 'Iowa', fiscal_year: 2026, calendar_year: 2026, calendar_month: 8, program_status: 'snap_active', persons_participating: 100_000, benefits_cost_usd: 10_000_000, agency_slug: 'fna' },
      { state_fips: '72', state_abbr: 'PR', state_name: 'Puerto Rico', fiscal_year: 2026, calendar_year: 2026, calendar_month: 7, program_status: 'not_applicable_nap_block_grant', persons_participating: null, benefits_cost_usd: null, agency_slug: 'fna' },
      // Older fiscal year NAP territory must NOT leak into latestFy napTerritories.
      { state_fips: '60', state_abbr: 'AS', state_name: 'American Samoa', fiscal_year: 2025, calendar_year: 2025, calendar_month: 6, program_status: 'not_applicable_nap_block_grant', persons_participating: null, benefits_cost_usd: null, agency_slug: 'fns' },
    ],
    retailerRows: [
      { store_type_group: 'convenience' },
      { store_type_group: 'convenience' },
      { store_type_group: 'supermarket' },
    ],
    suppressionRows: [
      { state_fips: '00', census_year: 2022, commodity_group: 'sales_total', counties_reporting_ops: 3000, counties_suppressed_d: 360, suppressed_county_share: 0.12 },
    ],
  });

  assert.equal(out.dataSource, 'live');
  assert.equal(out.stats.length, 4);
  assert.equal(out.stats[0].numericValue, 50_000_000);
  assert.match(out.stats[0].plainNote, /270,000 insured acres/);
  // July has both states. Do not annualize or include the partial August return.
  assert.equal(out.stats[1].numericValue, 548_000_000);
  assert.match(out.stats[1].plainNote, /1 reporting month/);
  assert.match(out.stats[1].scopeNote ?? '', /PR use NAP block grants/);
  assert.doesNotMatch(out.stats[1].scopeNote ?? '', /\bAS\b/);
  assert.match(out.stats[1].scopeNote ?? '', /FNA/);
  assert.equal(out.stats[2].numericValue, 3);
  assert.equal(out.stats[3].value, '12%');
  assert.match(out.comparisonChart.title, /2025.*preliminary/);
  assert.equal(out.comparisonChart.secondarySeriesName, undefined);
  assert.equal(out.supportingCharts?.[0].sourceTable, 'usda_fns_snap_state_monthly');
  assert.match(out.supportingCharts?.[0].subtitle ?? '', /1 reporting month/);
  assert.equal(out.supportingCharts?.[0].points.find((p) => p.label === 'IA')?.primaryValue, 48_000_000);
  const iaBar = out.comparisonChart.points.find((p) => p.label === 'Iowa');
  assert.equal(iaBar?.primaryValue, 45_000_000);
  assert.equal(iaBar?.secondaryValue, undefined);
  assert.equal(out.tables[0].rows[0].cells.lossRatio, 'Not reported');
  assert.deepEqual(iaBar?.tableFilter, { tab: 'subsidies', filter: 'IA' });
  const akBar = out.comparisonChart.points.find((p) => p.label === 'Alaska');
  assert.equal(akBar?.tableFilter, undefined);
  assert.equal(out.tables[0].rows.length, 2);
  assert.equal(out.tables[0].rows[1].cells.acres, 'Not measured in acres');
  assert.ok(out.takeaways.some((t) => /December 2020/.test(t)));
  assert.ok(out.takeaways.some((t) => /June 24, 2026/.test(t)));
});

test('summarizeCoaSuppression prefers sales_total over all_farms and excludes state 00 from state-sum fallback', () => {
  const agg = summarizeCoaSuppression([
    { state_fips: '19', census_year: 2022, commodity_group: 'sales_total', counties_reporting_ops: 100, counties_suppressed_d: 10, suppressed_county_share: 0.1 },
    { state_fips: '19', census_year: 2022, commodity_group: 'all_farms', counties_reporting_ops: 100, counties_suppressed_d: 50, suppressed_county_share: 0.5 },
    { state_fips: '12', census_year: 2022, commodity_group: 'sales_total', counties_reporting_ops: 100, counties_suppressed_d: 30, suppressed_county_share: 0.3 },
    { state_fips: '00', census_year: 2022, commodity_group: 'sales_total', counties_reporting_ops: 3000, counties_suppressed_d: 900, suppressed_county_share: null },
  ]);
  assert.equal(agg?.suppressedCountySharePct, null);
  const noNational = summarizeCoaSuppression([
    { state_fips: '19', census_year: 2022, commodity_group: 'sales_total', counties_reporting_ops: 100, counties_suppressed_d: 10, suppressed_county_share: 0.1 },
    { state_fips: '19', census_year: 2022, commodity_group: 'all_farms', counties_reporting_ops: 100, counties_suppressed_d: 50, suppressed_county_share: 0.5 },
    { state_fips: '12', census_year: 2022, commodity_group: 'sales_total', counties_reporting_ops: 100, counties_suppressed_d: 30, suppressed_county_share: 0.3 },
  ]);
  assert.equal(noNational?.suppressedCountySharePct, 20);
  // Partial-publish safety: suppression-only manifest produces non-empty stats & chart points.
  const partial = transformUsdaFarmFood(base, 'rel-partial', 'Jan 01, 2027', {
    rmaRows: [], snapRows: [], retailerRows: [],
    suppressionRows: [
      { state_fips: '19', census_year: 2022, commodity_group: 'sales_total', counties_reporting_ops: 100, counties_suppressed_d: 10, suppressed_county_share: 0.1 },
      { state_fips: '12', census_year: 2022, commodity_group: 'sales_total', counties_reporting_ops: 100, counties_suppressed_d: 30, suppressed_county_share: 0.3 },
    ],
  });
  assert.equal(partial.dataSource, 'live');
  assert.ok(partial.stats.length > 0 && partial.comparisonChart.points.length >= 2);
  assert.doesNotThrow(() => withCardFigures(partial));
});

test('maxNumber and summarizeRmaSubsidies handle 150,000 rows without V8 argument-spread overflow', () => {
  const big = Array.from({ length: 150_000 }, (_, i) => ({
    county_fips: String(10001 + (i % 900)), commodity_year: i === 149_999 ? 2025 : 2024,
    state_abbr: 'IA', county_name: 'SCOTT', is_residual_all_other_county: false,
    insured_acres: 10, subsidy_amount_usd: 100,
  }));
  assert.equal(maxNumber(big, (r) => r.commodity_year), 2025);
  const summary = summarizeRmaSubsidies(big);
  assert.equal(summary?.latestYear, 2024);
  assert.equal(summary?.latestSubsidyUsd, 149_999 * 100);
  assert.equal(summarizeSnapMonthly([]), null);
});

test('the county explorer pairs the difference with liability, premiums and the actuarial ratio only for settled years', () => {
  const settled = {
    county_fips: '19163', commodity_year: 2024, state_abbr: 'IA', county_name: 'SCOTT',
    liability_amount_usd: 750, indemnity_amount_usd: 30, producer_paid_premium_usd: 20, total_premium_usd: 50,
  };
  const open = { ...settled, commodity_year: 2026 };
  assert.ok(RMA_SUMMARY_COLS.includes('liability_amount_usd'));
  assert.equal(rmaDisplayPeriod([open], rmaDisplayPeriod([settled])).year, 2024);
  assert.equal(rmaDisplayPeriod([settled], rmaDisplayPeriod([open])).year, 2024);
  const [row] = transformRmaSubsidyExplorerRows([open, settled]);
  assert.equal(row.cells.year, '2024');
  assert.equal(row.cells.settlement, 'Settled');
  assert.equal(row.sortValues?.liability, 750);
  assert.equal(row.sortValues?.producerPremium, 20);
  assert.equal(row.sortValues?.lossRatio, 0.6);
  assert.equal(row.sortValues?.indemnity_minus_producer_premium, 10);
  for (const incomplete of [open, { ...settled, total_premium_usd: 0 }, { ...settled, liability_amount_usd: null }]) {
    const [hidden] = transformRmaSubsidyExplorerRows([incomplete]);
    assert.equal(hidden.cells.indemnity_minus_producer_premium, 'Not reported');
    assert.equal(hidden.sortValues?.indemnity_minus_producer_premium, undefined);
  }
});

test('producer settlement flags override the cutoff in both directions across batches', async () => {
  const older = {
    commodity_year: 2024, county_fips: '19163', state_abbr: 'IA', is_settled_crop_year: false,
    subsidy_amount_usd: 30, liability_amount_usd: 750, indemnity_amount_usd: 30,
    producer_paid_premium_usd: 20, total_premium_usd: 50,
  };
  const settled = { ...older, commodity_year: 2025, is_settled_crop_year: true, subsidy_amount_usd: 45 };
  const open = { ...older, commodity_year: 2026, is_settled_crop_year: null };
  const rows = [older, settled, open];
  assert.deepEqual(rmaDisplayPeriod([open], rmaDisplayPeriod([settled])), { year: 2025, settled: true });
  assert.deepEqual(rmaDisplayPeriod([open], rmaDisplayPeriod([older])), { year: 2026, settled: false });
  const summary = summarizeRmaSubsidies(rows);
  assert.equal(summary?.latestYear, 2025);
  assert.equal(summary?.preliminary, false);
  assert.equal(summary?.topCounties[0].lossRatio, 0.6);
  assert.equal(summarizeRmaSubsidies([older])?.preliminary, true);
  const [reported] = transformRmaSubsidyExplorerRows(rows);
  assert.equal(reported.cells.settlement, 'Settled');
  assert.equal(reported.sortValues?.indemnity_minus_producer_premium, 10);
  const [withheld] = transformRmaSubsidyExplorerRows([older]);
  assert.equal(withheld.cells.settlement, 'Preliminary');
  assert.equal(withheld.sortValues?.lossRatio, undefined);
  assert.equal(withheld.sortValues?.indemnity_minus_producer_premium, undefined);
  const check = TRUTH_CASES.find((tc) => tc.covers === 'farm-subsidies-and-food-access');
  assert.ok(check);
  assert.equal(await check.truth({
    rows: async (_table, columns) => {
      assert.ok(columns.includes('is_settled_crop_year'));
      return rows;
    },
    select: async () => [],
  }), 45);
});

test('explorer transforms link states, enforce value_sentinel (D) across all sortValues, and pass IA-11/IA-13d checks', () => {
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

  const countyRows = transformCoaCountyExplorerRows([
    { county_geo_key: 'ak_ag:02020', census_year: 2022, nass_geo_grain: 'nass_ak_ag_area', state_fips: '02', county_name: 'ANCHORAGE AREA', metric_code: 'farm_operations_count', unit_desc: 'OPERATIONS', value_num: 340, value_sentinel: 'D', is_suppressed: false },
    { county_geo_key: 'ak_ag:02020', census_year: 2022, nass_geo_grain: 'nass_ak_ag_area', state_fips: '02', county_name: 'ANCHORAGE AREA', metric_code: 'market_value_sold_total_usd', unit_desc: '$', value_num: null, value_sentinel: 'D', is_suppressed: true },
    { county_geo_key: 'pr_ag:72001', census_year: 2022, nass_geo_grain: 'nass_pr_ag_region', state_fips: '72', county_name: 'UTUADO REGION', metric_code: 'macdonald_midpoint_acres', unit_desc: 'ACRES', value_num: 2000, value_sentinel: 'lower_bound_ge_2000', is_suppressed: false },
  ]);
  const ak = countyRows.find((r) => r.id.includes('ak_ag:02020'))!;
  assert.match(ak.cells.county, /\(Alaska ag area\)$/);
  assert.equal(ak.cells.farms, 'Withheld for privacy (D)');
  assert.equal(ak.sortValues?.farms, undefined);
  const capped = countyRows.find((r) => r.id.includes('pr_ag:72001'));
  assert.equal(capped?.cells.midpoint, '2,000+');
  assert.equal(capped?.sortValues?.midpoint, undefined);
});

test('unpublished Wave 2B integration: buildExtendedLiveInsight + assembleAllDashboards succeed with 0 degraded reads while non-optional dashboards fail closed', async () => {
  const beforeDegraded = Object.values(countDegradedReads()).reduce((a, b) => a + b, 0);
  const [farmPending, housingPending] = await Promise.all([
    buildExtendedLiveInsight(base, EMPTY_MANIFEST, new DashboardSources()),
    buildExtendedLiveInsight(housingBase, EMPTY_MANIFEST, new DashboardSources()),
  ]);
  assert.equal(farmPending.pending, true);
  assert.equal(housingPending.pending, true);
  // Non-optional DashboardSources.describe & withCardFigures remain fail-closed.
  assert.throws(() => new DashboardSources().describe(farmPending), /No verified results/);
  assert.throws(() => withCardFigures(farmPending), /Missing dashboard measures/);

  // Assemble all 30 dashboards: 28 live + 2 staged optional pending -> zero failedIds, zero degraded reads.
  const parts = new Map([[base.id, farmPending], [housingBase.id, housingPending]]);
  for (const entry of DASHBOARD_CATALOG) {
    if (entry.optional) continue;
    for (const id of getRequiredLegacyIdsForSlug(entry.slug)) {
      const seed = DASHBOARD_DIRECTORY_BY_ID.get(id);
      if (!seed || parts.has(id)) continue;
      parts.set(id, { ...seed, ...measuredCounts('Count', 'Count', 'tbl', [['Count', 1, 'Live']]), dataSource: 'live' });
    }
  }
  const assembled = assembleAllDashboards(parts, (d) => d);
  assert.equal(assembled.failedIds.length, 0);
  assert.equal(assembled.insights.length, 30);
  assert.equal(Object.values(countDegradedReads()).reduce((a, b) => a + b, 0), beforeDegraded);

  // Verify pre-publish dataTruthDashboards cases pass when Wave 2B tables are absent.
  const usdaCases = TRUTH_CASES.filter((c) => c.covers === 'farm-subsidies-and-food-access' || c.covers === 'food-chain-and-rural-housing');
  assert.equal(usdaCases.length, 2);
  for (const tc of usdaCases) {
    const res = await runTruthCase(
      tc,
      {
        record: async () => null, connections: async () => null, allDashboards: async () => [],
        billSummary: async () => '', topicFigure: async () => null, recordTableTotal: async () => null,
        dashboard: async (slug) => (slug === 'farm-subsidies-and-food-access' ? farmPending : housingPending),
      },
      { hasTable: async () => false, rows: async () => [], select: async () => [] }
    );
    assert.equal(res.problem, null, `${res.label}: ${res.problem}`);
  }

  // Verify checkDashboardRows skips pending optional USDA explorers with 0 rows while still checking live ones.
  const iaFailures: Array<{ check: string; detail: string }> = [];
  await checkDashboardRows(async (url) => {
    const isUsda = url.includes('farm-subsidies-and-food-access') || url.includes('food-chain-and-rural-housing');
    if (isUsda) return { status: 200, body: { rows: [], totalRows: 0, activeTab: 'subsidies' } as never };
    if (url.includes('healthcare-provider-ownership')) {
      return {
        status: 200,
        body: {
          activeTab: 'strict', totalRows: 1,
          rows: [{ cells: { name: 'Clinic' }, providerLink: { grade: 'E1', assumedOpen: false }, cellDestinations: { name: { kind: 'archetype', archetype: 'healthcare-provider', key: '1' } } }],
        } as never,
      };
    }
    return { status: 200, body: { totalRows: 1, rows: [{ cells: { a: 'B' }, cellDestinations: { a: { kind: 'archetype', archetype: 'place-district', key: 'IA' } } }] } as never };
  }, iaFailures);
  assert.deepEqual(iaFailures, []);

  // Negative control: a NON-optional dashboard marked pending MUST fail closed (return null).
  const coreSeed = DASHBOARD_DIRECTORY_BY_ID.get('insight-gao-oversight')!;
  const badParts = new Map([[coreSeed.id, { ...coreSeed, dataSource: 'directory' as const, pending: true, stats: [], comparisonChart: { ...coreSeed.comparisonChart, points: [] } }]]);
  assert.equal(assembleDashboard('gao-recommendations', badParts), null);

  for (const tab of ['subsidies', 'snap', 'counties']) {
    const dataset = await loadUsdaFarmFoodExplorer({
      manifest: EMPTY_MANIFEST as CatalogManifestCache, tableCount: () => undefined, requestedTab: tab,
    });
    assert.deepEqual(dataset.rows, []);
    assert.match(dataset.scopeNote ?? '', /pending publication/i);
  }
  const direct = await buildUsdaFarmFoodInsight({
    base, manifest: EMPTY_MANIFEST, sources: new DashboardSources(), releaseId: 'rel-empty', updatedDate: 'Jan 01, 2027',
    count: () => ({ totalRows: 0 }), read: async () => { throw new Error('Should not read'); },
  });
  assert.equal(direct.pending, true);
});
