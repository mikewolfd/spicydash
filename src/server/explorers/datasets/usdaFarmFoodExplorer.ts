/** Tabbed explorer for USDA crop insurance subsidies, monthly SNAP food aid and county farm profiles. */
import { USDA_FARM_FOOD_NOTES, USDA_LIMITS } from '../../../data/sources/usdaSources.ts';
import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asOptionalNumber as optNum, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { scanReleaseTable } from '../../core/parquetSlice.ts';
import { postalAreaName } from '../../placeNames.ts';
import { fmtReportedCount, fmtReportedUsd, NOT_REPORTED } from '../../reportedText.ts';
import {
  COA_COUNTY_CORE_COLS, COA_COUNTY_CORE_TABLE, formatCoaMetricCell, hasManifestTable, maxNumber,
  LAST_SETTLED_CROP_YEAR, numericCoaValue, rmaDisplayYear, rmaLossRatio, RMA_SUMMARY_COLS, RMA_SUMMARY_TABLE, SNAP_MONTHLY_COLS, SNAP_MONTHLY_TABLE,
  stateAbbrFromFips, statePlaceDestination,
} from '../../usdaFarmFood.ts';
import {
  readExplorerSliceRows, reportedSortValues, topFilterOptions,
  type ExplorerDataset, type ExplorerLoaderContext, type ExplorerRow,
} from '../explorerCore.ts';

export const USDA_FARM_FOOD_TABS: DashboardExplorerTab[] = [
  { id: 'subsidies', label: 'Crop insurance by county', sourceTable: RMA_SUMMARY_TABLE },
  { id: 'snap', label: 'Monthly SNAP by state', sourceTable: SNAP_MONTHLY_TABLE },
  { id: 'counties', label: 'County farm profiles', sourceTable: COA_COUNTY_CORE_TABLE },
];

const TITLE = 'Federal crop insurance and food aid';
const COUNTY_METRICS = new Set([
  'farm_operations_count', 'land_in_farms_acres', 'macdonald_midpoint_acres', 'market_value_sold_total_usd',
]);

export function transformRmaSubsidyExplorerRows(raw: readonly Record<string, unknown>[]): ExplorerRow[] {
  const latestYear = rmaDisplayYear(raw);
  const recent = raw.filter((r) => optNum(r.commodity_year) === latestYear);
  return recent
    .filter((r) => r.is_residual_all_other_county !== true && !s(r.county_fips).endsWith('999'))
    .map((r): { row: ExplorerRow; subsidy: number } => {
      const stateAbbr = s(r.state_abbr).toUpperCase();
      const subsidy = optNum(r.subsidy_amount_usd) ?? 0;
      const indemnity = optNum(r.indemnity_amount_usd);
      const acres = optNum(r.insured_acres);
      const year = latestYear;
      const preliminary = year > LAST_SETTLED_CROP_YEAR;
      const liability = optNum(r.total_liability_usd);
      const producerPremium = optNum(r.producer_paid_premium_usd);
      const lossRatio = rmaLossRatio(r);
      const difference = liability !== null && producerPremium !== null && indemnity !== null && lossRatio !== null
        ? indemnity - producerPremium : null;
      const dest = statePlaceDestination(stateAbbr);
      return {
        subsidy,
        row: {
          id: `rma-exp-${s(r.county_fips)}-${year}`,
          _filterVal: stateAbbr || NOT_REPORTED,
          cells: {
            county: normalizeDisplayName(s(r.county_name)) || s(r.county_fips),
            state: stateAbbr ? postalAreaName(stateAbbr) : NOT_REPORTED,
            year: String(year), settlement: preliminary ? 'Preliminary' : 'Settled',
            subsidy: fmtReportedUsd(r.subsidy_amount_usd),
            indemnity: fmtReportedUsd(indemnity),
            liability: fmtReportedUsd(liability), producerPremium: fmtReportedUsd(producerPremium),
            indemnity_minus_producer_premium: fmtReportedUsd(difference),
            acres: acres === null ? 'Not measured in acres' : Math.round(acres).toLocaleString('en-US'),
            lossRatio: lossRatio === null ? NOT_REPORTED : lossRatio.toFixed(2),
            cause: preliminary ? 'Preliminary' : normalizeDisplayName(s(r.top_cause_of_loss_desc)) || NOT_REPORTED,
          },
          ...(dest ? { cellDestinations: { state: dest } } : {}),
          sortValues: reportedSortValues({ subsidy, indemnity, liability, producerPremium, indemnity_minus_producer_premium: difference, acres, lossRatio, year }),
        },
      };
    })
    .sort((a, b) => b.subsidy - a.subsidy || a.row.cells.county.localeCompare(b.row.cells.county))
    .map((x) => x.row);
}

export function transformSnapMonthlyExplorerRows(raw: readonly Record<string, unknown>[]): ExplorerRow[] {
  const stateRows = raw.filter((r) => s(r.state_fips) !== '00');
  const latestFy = maxNumber(stateRows, (r) => optNum(r.fiscal_year));
  const recent = latestFy > 0 ? stateRows.filter((r) => optNum(r.fiscal_year) === latestFy) : stateRows;
  return recent
    .map((r, idx): { row: ExplorerRow; period: string; benefits: number } => {
      const stateAbbr = s(r.state_abbr).toUpperCase();
      const status = s(r.program_status);
      const isNap = status === 'not_applicable_nap_block_grant';
      const period = optNum(r.calendar_year)
        ? `${optNum(r.calendar_year)}-${String(optNum(r.calendar_month) ?? 0).padStart(2, '0')}`
        : s(r.report_month_date).slice(0, 7) || NOT_REPORTED;
      const benefits = optNum(r.benefits_cost_usd) ?? -1;
      const persons = optNum(r.persons_participating);
      const dest = statePlaceDestination(stateAbbr);
      return {
        period, benefits,
        row: {
          id: `snap-exp-${stateAbbr}-${period}-${idx}`, _filterVal: stateAbbr || NOT_REPORTED,
          cells: {
            state: stateAbbr ? postalAreaName(stateAbbr) : normalizeDisplayName(s(r.state_name)) || NOT_REPORTED,
            period, status: isNap ? 'NAP block grant' : status === 'snap_active' ? 'SNAP' : NOT_REPORTED,
            persons: isNap ? 'NAP block grant' : fmtReportedCount(persons),
            benefits: isNap ? 'NAP block grant' : fmtReportedUsd(r.benefits_cost_usd),
            perPerson: isNap ? 'NAP block grant' : fmtReportedUsd(r.cost_per_person_usd),
          },
          ...(dest ? { cellDestinations: { state: dest } } : {}),
          sortValues: reportedSortValues({ period, persons, benefits: benefits >= 0 ? benefits : null }),
        },
      };
    })
    .sort((a, b) => b.period.localeCompare(a.period) || b.benefits - a.benefits)
    .map((x) => x.row);
}

export function transformCoaCountyExplorerRows(raw: readonly Record<string, unknown>[]): ExplorerRow[] {
  const filtered = raw.filter((r) => optNum(r.census_year) === 2022 && COUNTY_METRICS.has(s(r.metric_code)));
  const grouped = new Map<string, { meta: Record<string, unknown>; m: Record<string, Record<string, unknown>> }>();
  for (const r of filtered) {
    const key = s(r.county_geo_key);
    if (!key) continue;
    const entry = grouped.get(key) ?? { meta: r, m: {} };
    entry.m[s(r.metric_code)] = r;
    grouped.set(key, entry);
  }
  return [...grouped.entries()]
    .map(([geoKey, { meta, m }]): { row: ExplorerRow; salesNum: number } => {
      const stateAbbr = stateAbbrFromFips(meta.state_fips);
      const grain = s(meta.nass_geo_grain);
      const tag = grain === 'nass_ak_ag_area' ? ' (Alaska ag area)' : grain === 'nass_pr_ag_region' ? ' (Puerto Rico ag region)' : '';
      const sales = m.market_value_sold_total_usd;
      const salesNum = numericCoaValue(sales);
      const dest = statePlaceDestination(stateAbbr);
      return {
        salesNum: salesNum ?? -1,
        row: {
          id: `coa-county-${geoKey}`, _filterVal: stateAbbr || NOT_REPORTED,
          cells: {
            county: `${normalizeDisplayName(s(meta.county_name)) || geoKey}${tag}`,
            state: stateAbbr ? postalAreaName(stateAbbr) : NOT_REPORTED,
            farms: formatCoaMetricCell(m.farm_operations_count), acres: formatCoaMetricCell(m.land_in_farms_acres),
            midpoint: formatCoaMetricCell(m.macdonald_midpoint_acres), sales: formatCoaMetricCell(sales, true),
          },
          ...(dest ? { cellDestinations: { state: dest } } : {}),
          sortValues: reportedSortValues({
            farms: numericCoaValue(m.farm_operations_count), acres: numericCoaValue(m.land_in_farms_acres),
            midpoint: numericCoaValue(m.macdonald_midpoint_acres), sales: salesNum,
          }),
        },
      };
    })
    .sort((a, b) => b.salesNum - a.salesNum || a.row.cells.county.localeCompare(b.row.cells.county))
    .map((x) => x.row);
}

export async function loadUsdaFarmFoodExplorer(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const tab = ctx.requestedTab && USDA_FARM_FOOD_TABS.some((t) => t.id === ctx.requestedTab) ? ctx.requestedTab : 'subsidies';
  if (tab === 'snap') {
    const raw = hasManifestTable(ctx.manifest, SNAP_MONTHLY_TABLE)
      ? await readExplorerSliceRows(ctx.manifest, SNAP_MONTHLY_TABLE, SNAP_MONTHLY_COLS, 15_000, 15_000) : [];
    const rows = transformSnapMonthlyExplorerRows(raw);
    return {
      title: TITLE, subtitle: 'Latest fiscal year monthly SNAP participation and benefits by state and territory.',
      searchPlaceholder: 'Search a state or territory…', sourceTable: SNAP_MONTHLY_TABLE, tabs: USDA_FARM_FOOD_TABS,
      activeTab: 'snap', filterLabel: 'State', filterOptions: topFilterOptions(rows.map((r) => r._filterVal ?? ''), 60),
      sourceTotalRows: ctx.tableCount(SNAP_MONTHLY_TABLE) ?? 0, scannedRows: raw.length, rows,
      scopeNote: raw.length === 0 ? 'Monthly SNAP records are pending publication in this data release.'
        : `${USDA_FARM_FOOD_NOTES.nap} ${USDA_FARM_FOOD_NOTES.fnaRename} ${USDA_FARM_FOOD_NOTES.snapPolicy}`,
      columns: [
        { key: 'state', label: 'State or territory' }, { key: 'period', label: 'Month', mono: true }, { key: 'status', label: 'Program' },
        { key: 'persons', label: 'People', align: 'right', mono: true }, { key: 'benefits', label: 'Benefits', align: 'right', mono: true },
        { key: 'perPerson', label: 'Per person', align: 'right', mono: true },
      ],
    };
  }
  if (tab === 'counties') {
    let scanned = 0;
    const kept: Record<string, unknown>[] = [];
    if (hasManifestTable(ctx.manifest, COA_COUNTY_CORE_TABLE)) {
      await scanReleaseTable(ctx.manifest, COA_COUNTY_CORE_TABLE, COA_COUNTY_CORE_COLS, (batch) => {
        scanned += batch.length;
        for (const r of batch) {
          if (!COUNTY_METRICS.has(s(r.metric_code))) continue;
          if (optNum(r.census_year) === 2022) kept.push(r);
        }
      });
    }
    const rows = transformCoaCountyExplorerRows(kept);
    return {
      title: TITLE, subtitle: '2022 Census of Agriculture farm counts, acres, midpoint farm size and sales by county.',
      searchPlaceholder: 'Search a county or state…', sourceTable: COA_COUNTY_CORE_TABLE, tabs: USDA_FARM_FOOD_TABS,
      activeTab: 'counties', filterLabel: 'State', filterOptions: topFilterOptions(rows.map((r) => r._filterVal ?? ''), 60),
      sourceTotalRows: ctx.tableCount(COA_COUNTY_CORE_TABLE) ?? 0, scannedRows: scanned, rows,
      scopeNote: kept.length === 0 ? 'Census of Agriculture county profiles are pending publication in this data release.'
        : `${USDA_LIMITS.baseline} USDA withholds (D) for privacy. Alaska and Puerto Rico use separate agricultural areas.`,
      columns: [
        { key: 'county', label: 'County or ag area' }, { key: 'state', label: 'State' },
        { key: 'farms', label: 'Farms', align: 'right', mono: true }, { key: 'acres', label: 'Land in farms', align: 'right', mono: true },
        { key: 'midpoint', label: 'Midpoint size (acres)', align: 'right', mono: true }, { key: 'sales', label: 'Market sales', align: 'right', mono: true },
      ],
    };
  }
  const raw: Record<string, unknown>[] = [];
  let selectedYear = 0;
  let scannedRows = 0;
  if (hasManifestTable(ctx.manifest, RMA_SUMMARY_TABLE)) {
    // A tail sample could exclude entire counties or the last settled year.
    await scanReleaseTable(ctx.manifest, RMA_SUMMARY_TABLE, RMA_SUMMARY_COLS, (batch) => {
      scannedRows += batch.length;
      const year = rmaDisplayYear(batch, selectedYear);
      if (year !== selectedYear) raw.length = 0;
      selectedYear = year;
      for (const row of batch) if (optNum(row.commodity_year) === year) raw.push(row);
    }, undefined, ['total_liability_usd']);
  }
  const rows = transformRmaSubsidyExplorerRows(raw);
  return {
    title: TITLE, subtitle: 'County crop insurance for the latest settled year available. Open years are marked preliminary.',
    searchPlaceholder: 'Search a county, state or weather cause…', sourceTable: RMA_SUMMARY_TABLE, tabs: USDA_FARM_FOOD_TABS,
    activeTab: 'subsidies', filterLabel: 'State', filterOptions: topFilterOptions(rows.map((r) => r._filterVal ?? ''), 60),
    sourceTotalRows: ctx.tableCount(RMA_SUMMARY_TABLE) ?? 0, scannedRows, rows,
    scopeNote: raw.length === 0 ? 'Crop insurance county summaries are pending publication in this data release.'
      : `${USDA_FARM_FOOD_NOTES.settlement} ${USDA_FARM_FOOD_NOTES.losses} Claims minus producer premiums omit crop damage and costs, so they cannot measure profit. ${USDA_FARM_FOOD_NOTES.acres} ${USDA_FARM_FOOD_NOTES.residual}`,
    columns: [
      { key: 'county', label: 'County' }, { key: 'state', label: 'State' }, { key: 'year', label: 'Year', mono: true },
      { key: 'settlement', label: 'Crop year status' },
      { key: 'subsidy', label: 'Federal subsidy', align: 'right', mono: true }, { key: 'indemnity', label: 'Indemnities', align: 'right', mono: true },
      { key: 'liability', label: 'Total liability', align: 'right', mono: true },
      { key: 'producerPremium', label: 'Producer-paid premium', align: 'right', mono: true },
      { key: 'indemnity_minus_producer_premium', label: 'Indemnity minus producer premium', align: 'right', mono: true },
      { key: 'acres', label: 'Insured acres', align: 'right', mono: true }, { key: 'lossRatio', label: 'Loss ratio', align: 'right', mono: true },
      { key: 'cause', label: 'Top cause of loss' },
    ],
  };
}
