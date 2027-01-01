/** Extended live dashboard builder for USDA crop insurance subsidies, SNAP food aid and county farm profiles. */
import type { CoverageState } from '../../../types/coverage.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import type { ComparisonChartSection, DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  COA_SUPPRESSION_COLS, COA_SUPPRESSION_TABLE, hasManifestTable,
  RMA_SUMMARY_COLS, RMA_SUMMARY_TABLE, SNAP_MONTHLY_COLS, SNAP_MONTHLY_TABLE,
  SNAP_RETAILERS_COLS, SNAP_RETAILERS_TABLE, statePlaceDestination,
  summarizeCoaSuppression, summarizeRmaSubsidies, summarizeSnapMonthly, summarizeSnapRetailers,
  USDA_FARM_FOOD_NOTES, type RetailersAggregate, type RmaAggregate, type SnapAggregate,
} from '../../usdaFarmFood.ts';
import { countStat, percentStat, rankedBars, usdStat } from '../insightStats.ts';
import type { ExtendedInsightContext } from './extendedHelpers.ts';

const RMA_CEILING = 250_000;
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
    ...base, releaseId, updatedDate, dataSource: 'directory',
    cardHeadline: 'USDA crop insurance and SNAP food assistance files are pending publication',
    plainSummary: 'These USDA public files are not yet published in the current release. Once published, this dashboard shows crop insurance subsidies, monthly SNAP benefits, active authorized stores and county privacy-suppression rates.',
    takeaways: Object.values(USDA_FARM_FOOD_NOTES), stats: [], tables: [],
    comparisonChart: {
      id: 'usda-farm-food-state-comparison', title: 'Crop insurance subsidies and SNAP benefits by state',
      subtitle: 'Pending publication of USDA Risk Management Agency and SNAP monthly files.',
      sourceTable: RMA_SUMMARY_TABLE, primarySeriesName: 'Crop insurance subsidies', unit: 'usd', points: [],
    },
  };
}

function buildFarmFoodChart(
  rma: RmaAggregate | null,
  snap: SnapAggregate | null,
  retailers: RetailersAggregate | null
): ComparisonChartSection {
  const snapByState = snap?.byStateLatestFyUsd ?? {};
  if (rma && rma.byState.length > 0) {
    const top = rma.byState.slice(0, 10);
    const hasSnap = top.some((st) => (snapByState[st.stateAbbr] ?? 0) > 0);
    return {
      id: 'usda-farm-food-state-comparison',
      variant: hasSnap ? 'vertical-grouped' : 'horizontal',
      title: `Top states by five-year crop insurance subsidies (${rma.windowStartYear} to ${rma.latestYear})`,
      subtitle: hasSnap
        ? 'Five-year federal crop insurance taxpayer subsidies beside latest fiscal year SNAP food benefits reported for each state.'
        : 'Five-year federal crop insurance taxpayer subsidies by state, including pooled county 999 rows in state totals.',
      sourceTable: RMA_SUMMARY_TABLE,
      primarySeriesName: 'Crop insurance subsidies (5 yr)',
      ...(hasSnap ? { secondarySeriesName: `SNAP benefits (FY ${snap?.latestFy ?? ''})` } : {}),
      unit: 'usd',
      points: top.map((st) => ({
        label: st.stateName, primaryValue: st.subsidy5yrUsd, primaryLabel: formatUsdCompact(st.subsidy5yrUsd),
        ...(hasSnap ? { secondaryValue: snapByState[st.stateAbbr] ?? 0, secondaryLabel: formatUsdCompact(snapByState[st.stateAbbr] ?? 0) } : {}),
        tableFilter: { tab: 'subsidies', filter: st.stateAbbr },
      })),
    };
  }
  if (snap) {
    const top = Object.entries(snapByState).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
    return {
      id: 'usda-farm-food-state-comparison', variant: 'horizontal',
      title: `Top states by reported SNAP benefits (FY ${snap.latestFy})`,
      subtitle: 'Latest fiscal year SNAP food benefits by state. Territories on NAP block grants are excluded.',
      sourceTable: SNAP_MONTHLY_TABLE, primarySeriesName: 'SNAP benefits', unit: 'usd',
      points: top.map(([abbr, usd]) => ({ label: abbr, primaryValue: usd, primaryLabel: formatUsdCompact(usd), tableFilter: { tab: 'snap', filter: abbr } })),
    };
  }
  return {
    id: 'usda-farm-food-state-comparison', variant: 'horizontal',
    title: 'Active SNAP-authorized food retailers by store type',
    subtitle: 'Point-in-time active USDA authorized retailer counts grouped by store format.',
    sourceTable: SNAP_RETAILERS_TABLE, primarySeriesName: 'Active stores', unit: 'count',
    points: (retailers?.byGroup ?? []).slice(0, 8).map((g) => ({ label: g.label, primaryValue: g.count, primaryLabel: g.count.toLocaleString('en-US') })),
  };
}

function buildTopCountiesTable(rma: RmaAggregate, coverage?: CoverageState): DataTableSection {
  const top = rma.topCounties.slice(0, 10);
  const resNote = rma.residualCountLatestYear > 0
    ? ` ${rma.residualCountLatestYear.toLocaleString('en-US')} pooled "All Other Counties" (999) state rows are excluded from county rankings.`
    : '';
  return {
    id: 'usda-top-subsidy-counties',
    title: `Counties receiving the largest crop insurance subsidies (${rma.latestYear})`,
    subtitle: `Top ${top.length} named counties by federal taxpayer premium subsidy in ${rma.latestYear}.${resNote}`,
    sourceTable: RMA_SUMMARY_TABLE, totalMatches: rma.topCounties.length,
    scopeNote: `${USDA_FARM_FOOD_NOTES.acres} ${USDA_FARM_FOOD_NOTES.residual}`,
    ...(coverage ? { coverage } : {}),
    columns: [
      { key: 'county', label: 'County' }, { key: 'state', label: 'State' },
      { key: 'subsidy', label: 'Federal subsidy', align: 'right', mono: true },
      { key: 'acres', label: 'Insured acres', align: 'right', mono: true },
      { key: 'lossRatio', label: '5-yr loss ratio', align: 'right', mono: true },
      { key: 'cause', label: 'Top cause of loss' },
    ],
    rows: top.map((c) => {
      const dest = statePlaceDestination(c.stateAbbr);
      return {
        id: `rma-${c.countyFips}-${c.commodityYear}`,
        cells: {
          county: c.countyName, state: c.stateAbbr, subsidy: formatUsdCompact(c.subsidyUsd),
          acres: c.insuredAcres === null ? 'Not measured in acres' : Math.round(c.insuredAcres).toLocaleString('en-US'),
          lossRatio: c.lossRatio5yr === null ? 'Not reported' : c.lossRatio5yr.toFixed(2), cause: c.topCause,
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
  if (!rma && !snap && !retailers && !suppression) return buildPendingFarmFood(base, releaseId, updatedDate);

  const stats: KeyStat[] = [];
  if (rma) {
    stats.push(usdStat({
      key: 'rma-subsidies', label: `${rma.latestYear} crop insurance subsidies`, value: rma.latestSubsidyUsd,
      periodLabel: String(rma.latestYear), targetSectionId: 'usda-top-subsidy-counties',
      plainNote: `Federal taxpayer premium subsidies across ${Math.round(rma.latestInsuredAcres).toLocaleString('en-US')} insured acres (acres-only policies)`,
      scopeNote: USDA_FARM_FOOD_NOTES.acres, stafferNote: `${RMA_SUMMARY_TABLE} · commodity_year ${rma.latestYear}`,
    }));
  }
  if (snap) {
    const fna = snap.hasFnaRename ? ' · FNS renamed FNA in June 2026' : '';
    stats.push(usdStat({
      key: 'snap-benefits', label: `FY ${snap.latestFy} SNAP benefits (annualized)`, value: snap.annualizedBenefitsUsd,
      periodLabel: `FY ${snap.latestFy}`,
      plainNote: `${Math.round(snap.avgMonthlyPersons).toLocaleString('en-US')} average people per month across ${snap.monthsReported} reported ${snap.monthsReported === 1 ? 'month' : 'months'}`,
      scopeNote: `${snap.napTerritories.length > 0 ? `${snap.napTerritories.join(', ')} use NAP block grants` : 'Active SNAP jurisdictions'}${fna}`,
      stafferNote: `${SNAP_MONTHLY_TABLE} · fiscal_year ${snap.latestFy}`,
    }));
  }
  if (retailers) {
    const topGroup = retailers.byGroup[0];
    stats.push(countStat({
      key: 'snap-retailers', label: 'Active SNAP food retailers', value: retailers.totalStores,
      plainNote: topGroup ? `${topGroup.label} lead with ${topGroup.count.toLocaleString('en-US')} active stores` : 'Active retail stores authorized to accept SNAP',
      scopeNote: 'Point-in-time active directory; store-type mix differs across metro and rural areas',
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

  const headline = [
    rma ? `Taxpayers paid ${formatUsdCompact(rma.latestSubsidyUsd)} in federal crop insurance subsidies in ${rma.latestYear}` : '',
    snap ? `SNAP food aid ran at ${formatUsdCompact(snap.annualizedBenefitsUsd)} a year in FY ${snap.latestFy}` : '',
  ].filter(Boolean).join(', while ') || `${retailers?.totalStores.toLocaleString('en-US') ?? 'Active'} SNAP food retailers are listed by USDA`;

  return {
    ...base, releaseId, updatedDate, dataSource: 'live',
    cardHeadline: headline, cardSummary: `${headline}.`,
    takeaways: Object.values(USDA_FARM_FOOD_NOTES), stats,
    comparisonChart: buildFarmFoodChart(rma, snap, retailers),
    tables: rma && rma.topCounties.length > 0 ? [buildTopCountiesTable(rma, input.rmaCoverage)] : [],
  };
}

export async function buildUsdaFarmFoodInsight(ctx: ExtendedInsightContext): Promise<InsightDashboard> {
  const [rma, snap, retailers, suppression] = await Promise.all([
    hasManifestTable(ctx.manifest, RMA_SUMMARY_TABLE)
      ? ctx.read(RMA_SUMMARY_TABLE, RMA_SUMMARY_COLS, RMA_CEILING, {
          allowSampled: true, sampleReason: 'Preview of recent county crop insurance rows when the archive exceeds the full-scan ceiling.',
        }) : Promise.resolve(null),
    hasManifestTable(ctx.manifest, SNAP_MONTHLY_TABLE)
      ? ctx.read(SNAP_MONTHLY_TABLE, SNAP_MONTHLY_COLS, SNAP_CEILING, {
          allowSampled: true, sampleReason: 'Preview of recent monthly SNAP rows when the series exceeds the full-scan ceiling.',
        }) : Promise.resolve(null),
    hasManifestTable(ctx.manifest, SNAP_RETAILERS_TABLE)
      ? ctx.read(SNAP_RETAILERS_TABLE, SNAP_RETAILERS_COLS, RETAILERS_CEILING, {
          allowSampled: true, sampleReason: 'Preview of active SNAP retail stores when store rows exceed the full-scan ceiling.',
        }) : Promise.resolve(null),
    hasManifestTable(ctx.manifest, COA_SUPPRESSION_TABLE)
      ? ctx.read(COA_SUPPRESSION_TABLE, COA_SUPPRESSION_COLS, SUPPRESSION_CEILING)
      : Promise.resolve(null),
  ]);
  return transformUsdaFarmFood(ctx.base, ctx.releaseId, ctx.updatedDate, {
    rmaRows: rma?.rows ?? [], snapRows: snap?.rows ?? [], retailerRows: retailers?.rows ?? [], suppressionRows: suppression?.rows ?? [],
    rmaCoverage: rma?.coverage, snapCoverage: snap?.coverage, retailerCoverage: retailers?.coverage, suppressionCoverage: suppression?.coverage,
  });
}
