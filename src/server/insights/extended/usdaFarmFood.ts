/** Extended live dashboard builder for USDA crop insurance subsidies, SNAP food aid and county farm profiles. */
import { USDA_FARM_FOOD_NOTES } from '../../../data/sources/usdaSources.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import type { ComparisonChartSection, DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  COA_SUPPRESSION_COLS, COA_SUPPRESSION_TABLE, hasManifestTable,
  readRmaDisplayRows, RMA_SUMMARY_TABLE, SNAP_MONTHLY_COLS, SNAP_MONTHLY_TABLE,
  SNAP_RETAILERS_COLS, SNAP_RETAILERS_TABLE, statePlaceDestination,
  summarizeCoaSuppression, summarizeRmaSubsidies, summarizeSnapMonthly, summarizeSnapRetailers,
  type CoaSuppressionAggregate, type RetailersAggregate, type RmaAggregate, type SnapAggregate,
} from '../../usdaFarmFood.ts';
import { countStat, percentStat, rankedBars, usdStat } from '../insightStats.ts';
import type { ExtendedInsightContext } from './extendedHelpers.ts';

const SNAP_CEILING = 100_000;
const RETAILERS_CEILING = 500_000;
const SUPPRESSION_CEILING = 50_000;

export interface UsdaFarmFoodInput {
  rmaRows: Record<string, unknown>[];
  snapRows: Record<string, unknown>[];
  retailerRows: Record<string, unknown>[];
  suppressionRows: Record<string, unknown>[];
  rmaCoverage?: CoverageState;
  snapCoverage?: CoverageState;
  retailerCoverage?: CoverageState;
  suppressionCoverage?: CoverageState;
}

function buildPendingFarmFood(base: InsightDashboard, releaseId: string, updatedDate: string): InsightDashboard {
  return {
    ...base, releaseId, updatedDate, dataSource: 'directory', pending: true, cardStats: [],
    cardHeadline: 'USDA crop insurance and SNAP food assistance files are pending publication',
    plainSummary: 'These USDA public files are not yet published in the current release. Once published, this dashboard shows crop insurance subsidies, monthly SNAP benefits, active authorized stores and county privacy-suppression rates.',
    takeaways: Object.values(USDA_FARM_FOOD_NOTES), stats: [], tables: [],
    comparisonChart: {
      id: 'usda-farm-food-state-comparison', title: 'Federal crop insurance premiums by state',
      subtitle: 'Pending publication of USDA Risk Management Agency and SNAP monthly files.',
      sourceTable: RMA_SUMMARY_TABLE, primarySeriesName: 'Crop insurance subsidies', unit: 'usd', points: [],
    },
  };
}

function buildFarmFoodCharts(
  rma: RmaAggregate | null,
  snap: SnapAggregate | null,
  retailers: RetailersAggregate | null,
  suppression: CoaSuppressionAggregate | null
): ComparisonChartSection[] {
  const charts: ComparisonChartSection[] = [];
  if (rma && rma.byState.length > 0) {
    charts.push({
      id: 'usda-premiums-by-state', variant: 'horizontal',
      title: `Top states by ${rma.latestYear} crop insurance subsidies${rma.preliminary ? ' (preliminary)' : ''}`,
      subtitle: 'Federal premium subsidies by state include pooled counties. Open a state to see its named counties.',
      sourceTable: RMA_SUMMARY_TABLE, primarySeriesName: 'Federal premium subsidies', unit: 'usd',
      points: rma.byState.slice(0, 10).map((st) => ({
        label: st.stateName, primaryValue: st.latestYearSubsidyUsd, primaryLabel: formatUsdCompact(st.latestYearSubsidyUsd),
        ...(rma.statesWithNamedLatestCounties.has(st.stateAbbr) ? { tableFilter: { tab: 'subsidies', filter: st.stateAbbr } } : {}),
      })),
    });
  }
  if (snap && Object.keys(snap.byStateMonthlyUsd).length > 0) {
    const top = Object.entries(snap.byStateMonthlyUsd).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
    charts.push({
      id: 'usda-snap-by-state', variant: 'horizontal',
      title: `Top states by average monthly SNAP benefits (FY ${snap.latestFy})`,
      subtitle: `Averages use reported state benefits over ${snap.monthsReported} reporting ${snap.monthsReported === 1 ? 'month' : 'months'}. Excludes territories with separate block grants.`,
      sourceTable: SNAP_MONTHLY_TABLE, primarySeriesName: 'Monthly SNAP benefits', unit: 'usd',
      points: top.map(([abbr, usd]) => ({ label: abbr, primaryValue: usd, primaryLabel: formatUsdCompact(usd), tableFilter: { tab: 'snap', filter: abbr } })),
    });
  }
  if (charts.length) return charts;
  if (retailers && retailers.byGroup.length > 0) {
    return [{
      id: 'usda-farm-food-state-comparison', variant: 'horizontal',
      title: 'Active SNAP-authorized food retailers by store type',
      subtitle: USDA_FARM_FOOD_NOTES.stores,
      sourceTable: SNAP_RETAILERS_TABLE, primarySeriesName: 'Active stores', unit: 'count',
      points: retailers.byGroup.slice(0, 8).map((g) => ({ label: g.label, primaryValue: g.count, primaryLabel: g.count.toLocaleString('en-US') })),
    }];
  }
  const supStates = suppression?.byState.slice(0, 10) ?? [];
  return [{
    id: 'usda-farm-food-state-comparison', variant: 'horizontal',
    title: `States with highest ${suppression?.censusYear ?? ''} county farm privacy suppression`,
    subtitle: 'Share of reporting county farm-value cells withheld (D) by USDA to protect individual farms.',
    sourceTable: COA_SUPPRESSION_TABLE, primarySeriesName: 'Suppressed county share', unit: 'percent',
    points: supStates.length > 0
      ? supStates.map((st) => ({ label: st.stateName, primaryValue: st.sharePct, primaryLabel: `${st.sharePct.toFixed(1)}%` }))
      : suppression?.suppressedCountySharePct != null
        ? [{ label: 'United States', primaryValue: suppression.suppressedCountySharePct, primaryLabel: `${suppression.suppressedCountySharePct.toFixed(1)}%` }]
        : [],
  }];
}

function buildTopCountiesTable(rma: RmaAggregate, coverage?: CoverageState): DataTableSection {
  const top = rma.topCounties.slice(0, 10);
  const resNote = rma.residualCountLatestYear > 0
    ? ` ${rma.residualCountLatestYear.toLocaleString('en-US')} pooled "All Other Counties" (999) state rows are excluded from county rankings.`
    : '';
  return {
    id: 'usda-top-subsidy-counties',
    title: `Counties receiving the largest crop insurance subsidies (${rma.latestYear}${rma.preliminary ? ', preliminary' : ''})`,
    subtitle: `Top ${top.length} named counties by federal taxpayer premium subsidy in ${rma.latestYear}.${resNote}`,
    sourceTable: RMA_SUMMARY_TABLE, totalMatches: rma.topCounties.length,
    scopeNote: `${USDA_FARM_FOOD_NOTES.acres} ${USDA_FARM_FOOD_NOTES.residual}`,
    ...(coverage ? { coverage } : {}),
    columns: [
      { key: 'county', label: 'County' }, { key: 'state', label: 'State' },
      { key: 'subsidy', label: 'Federal subsidy', align: 'right', mono: true },
      { key: 'acres', label: 'Insured acres', align: 'right', mono: true },
      { key: 'lossRatio', label: 'Loss ratio', align: 'right', mono: true },
      { key: 'cause', label: 'Top cause of loss' },
    ],
    rows: top.map((c) => {
      const dest = statePlaceDestination(c.stateAbbr);
      return {
        id: `rma-${c.countyFips}-${c.commodityYear}`,
        cells: {
          county: c.countyName, state: c.stateAbbr, subsidy: formatUsdCompact(c.subsidyUsd),
          acres: c.insuredAcres === null ? 'Not measured in acres' : Math.round(c.insuredAcres).toLocaleString('en-US'),
          lossRatio: c.lossRatio === null ? 'Not reported' : c.lossRatio.toFixed(2), cause: c.topCause,
        },
        ...(dest ? { cellDestinations: { state: dest } } : {}),
        sortValues: { subsidy: c.subsidyUsd },
      };
    }),
    visual: rankedBars('Federal subsidy', top.map((c) => ({
      id: `rma-${c.countyFips}`, label: `${c.countyName}, ${c.stateAbbr}`, value: c.subsidyUsd, valueLabel: formatUsdCompact(c.subsidyUsd),
    }))),
  };
}

export function transformUsdaFarmFood(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  input: UsdaFarmFoodInput
): InsightDashboard {
  const rma = summarizeRmaSubsidies(input.rmaRows);
  const snap = summarizeSnapMonthly(input.snapRows);
  const retailers = summarizeSnapRetailers(input.retailerRows);
  const suppression = summarizeCoaSuppression(input.suppressionRows);
  const stats: KeyStat[] = [];
  if (rma) {
    stats.push(usdStat({
      key: 'rma-subsidies', label: `${rma.latestYear} crop insurance subsidies${rma.preliminary ? ' (preliminary)' : ''}`, value: rma.latestSubsidyUsd,
      periodLabel: String(rma.latestYear), targetSectionId: 'usda-top-subsidy-counties',
      plainNote: `Federal taxpayer premium subsidies across ${Math.round(rma.latestInsuredAcres).toLocaleString('en-US')} insured acres (acres-only policies)`,
      scopeNote: USDA_FARM_FOOD_NOTES.acres, stafferNote: `${RMA_SUMMARY_TABLE} · commodity_year ${rma.latestYear}`,
    }));
  }
  if (snap) {
    const fna = snap.hasFnaRename ? ` · ${USDA_FARM_FOOD_NOTES.fnaRename}` : '';
    stats.push(usdStat({
      key: 'snap-benefits', label: `FY ${snap.latestFy} monthly SNAP benefits`, value: snap.avgMonthlyBenefitsUsd,
      periodLabel: `FY ${snap.latestFy}`,
      plainNote: `${Math.round(snap.avgMonthlyPersons).toLocaleString('en-US')} average people per month across ${snap.monthsReported} reporting ${snap.monthsReported === 1 ? 'month' : 'months'}`,
      scopeNote: `${snap.napTerritories.length > 0 ? `${snap.napTerritories.join(', ')} use NAP block grants` : 'Active SNAP jurisdictions'}${fna}`,
      stafferNote: `${SNAP_MONTHLY_TABLE} · fiscal_year ${snap.latestFy}`,
    }));
  }
  if (retailers) {
    const topGroup = retailers.byGroup[0];
    stats.push(countStat({
      key: 'snap-retailers', label: 'Active SNAP food retailers', value: retailers.totalStores,
      plainNote: topGroup ? `${topGroup.label} lead with ${topGroup.count.toLocaleString('en-US')} active stores` : 'Active retail stores authorized to accept SNAP',
      scopeNote: USDA_FARM_FOOD_NOTES.stores,
      stafferNote: `${SNAP_RETAILERS_TABLE} · active rows`,
    }));
  }
  if (suppression && suppression.suppressedCountySharePct !== null) {
    stats.push(percentStat({
      key: 'coa-suppression', label: `${suppression.censusYear} county values withheld (D)`, value: suppression.suppressedCountySharePct,
      periodLabel: String(suppression.censusYear),
      plainNote: 'Share of reporting county farm-value cells withheld by USDA to protect farm privacy',
      scopeNote: 'Withheld (D) cells are never replaced with zero',
      stafferNote: `${COA_SUPPRESSION_TABLE} · census_year ${suppression.censusYear}`,
    }));
  }
  const [comparisonChart, ...supportingCharts] = buildFarmFoodCharts(rma, snap, retailers, suppression);
  if (stats.length === 0 || comparisonChart.points.length === 0) return buildPendingFarmFood(base, releaseId, updatedDate);

  const headline = rma
    ? `USDA paid ${formatUsdCompact(rma.latestSubsidyUsd)} toward crop insurance premiums in ${rma.latestYear}${rma.preliminary ? ' (preliminary)' : ''}`
    : snap ? `SNAP benefits averaged ${formatUsdCompact(snap.avgMonthlyBenefitsUsd)} per month in fiscal year ${snap.latestFy}`
    : retailers ? `USDA lists ${retailers.totalStores.toLocaleString('en-US')} stores authorized to accept SNAP`
    : `USDA withheld some county farm figures in ${suppression?.censusYear} to protect privacy`;

  return {
    ...base, releaseId, updatedDate, dataSource: 'live',
    cardHeadline: headline, cardSummary: `${headline}.`,
    takeaways: Object.values(USDA_FARM_FOOD_NOTES), stats, comparisonChart, supportingCharts,
    tables: rma && rma.topCounties.length > 0 ? [buildTopCountiesTable(rma, input.rmaCoverage)] : [],
  };
}

export async function buildUsdaFarmFoodInsight(ctx: ExtendedInsightContext): Promise<InsightDashboard> {
  const hasRma = hasManifestTable(ctx.manifest, RMA_SUMMARY_TABLE);
  if (hasRma) ctx.sources.reserve(RMA_SUMMARY_TABLE);
  const [rma, snap, retailers, suppression] = await Promise.all([
    readRmaDisplayRows(ctx.manifest),
    hasManifestTable(ctx.manifest, SNAP_MONTHLY_TABLE)
      ? ctx.read(SNAP_MONTHLY_TABLE, SNAP_MONTHLY_COLS, SNAP_CEILING, {
          allowSampled: true, sampleReason: 'Preview of recent monthly SNAP rows when the series exceeds the full-scan ceiling.',
        }) : Promise.resolve(null),
    hasManifestTable(ctx.manifest, SNAP_RETAILERS_TABLE)
      ? ctx.read(SNAP_RETAILERS_TABLE, SNAP_RETAILERS_COLS, RETAILERS_CEILING, {
          allowSampled: true, sampleReason: 'Preview of active SNAP retail stores when store rows exceed the full-scan ceiling.',
        }) : Promise.resolve(null),
    hasManifestTable(ctx.manifest, COA_SUPPRESSION_TABLE)
      ? ctx.read(COA_SUPPRESSION_TABLE, COA_SUPPRESSION_COLS, SUPPRESSION_CEILING) : Promise.resolve(null),
  ]);
  if (hasRma) ctx.sources.add(RMA_SUMMARY_TABLE, `All ${rma.scannedRows.toLocaleString('en-US')} rows`);
  return transformUsdaFarmFood(ctx.base, ctx.releaseId, ctx.updatedDate, {
    rmaRows: rma.rows, snapRows: snap?.rows ?? [], retailerRows: retailers?.rows ?? [], suppressionRows: suppression?.rows ?? [],
    rmaCoverage: hasRma ? { state: 'complete', count: rma.rows.length, totalRows: rma.scannedRows } : undefined,
    snapCoverage: snap?.coverage, retailerCoverage: retailers?.coverage, suppressionCoverage: suppression?.coverage,
  });
}
