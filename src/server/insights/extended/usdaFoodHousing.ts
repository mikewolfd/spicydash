/** Extended live dashboard builder for USDA Section 515/514 rural housing exits and livestock concentration. */
import { USDA_LIMITS } from '../../../data/sources/usdaSources.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import type { ComparisonChartSection, DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { asOptionalNumber as optNum, asString as s } from '../../../utils/civicPrimitives.ts';
import { scanReleaseTable } from '../../core/parquetSlice.ts';
import {
  COA_SUPPRESSION_COLS, COA_SUPPRESSION_TABLE, hasManifestTable, statePlaceDestination,
} from '../../usdaFarmFood.ts';
import {
  COA_LIVESTOCK_COLS, COA_LIVESTOCK_TABLE, LIVESTOCK_METRICS,
  RD_ACTIVE_COLS, RD_ACTIVE_TABLE, RD_EXITS_COLS, RD_EXITS_TABLE, RD_TENANTS_COLS, RD_TENANTS_TABLE,
  summarizeHousingExits, summarizeLivestockConcentration,
  type HousingExitAggregate, type PivotedLivestockRow,
} from '../../usdaFoodHousing.ts';
import { countStat } from '../insightStats.ts';
import type { ExtendedInsightContext } from './extendedHelpers.ts';

const RD_CEILING = 50_000;
const SUPPRESSION_CEILING = 50_000;
const HOUSING_TAKEAWAYS = [
  USDA_LIMITS.housing, USDA_LIMITS.farmLabor,
  'USDA withholds tenant details at properties with fewer than 11 households.',
];

export interface UsdaFoodHousingInput {
  exitRows: Record<string, unknown>[];
  activeRows: Record<string, unknown>[];
  tenantRows: Record<string, unknown>[];
  livestockRows: Record<string, unknown>[];
  suppressionRows: Record<string, unknown>[];
  exitCoverage?: CoverageState;
  livestockCoverage?: CoverageState;
}

function buildPendingFoodHousing(base: InsightDashboard, releaseId: string, updatedDate: string): InsightDashboard {
  return {
    ...base, releaseId, updatedDate, dataSource: 'directory', pending: true, cardStats: [],
    cardHeadline: 'USDA rural housing exit and livestock concentration files are pending publication',
    plainSummary: 'Rural rental loan schedules and the separate county livestock census await publication.',
    takeaways: HOUSING_TAKEAWAYS, stats: [], tables: [],
    comparisonChart: {
      id: 'usda-housing-exit-cohorts', title: 'Projected Section 515 and 514 loan exits by period',
      subtitle: 'Pending publication of USDA Rural Development multifamily housing exit files.',
      sourceTable: RD_EXITS_TABLE, primarySeriesName: 'For-profit, no housing tax credits',
      secondarySeriesName: 'Other units', unit: 'count', points: [],
    },
  };
}

function buildFoodHousingChart(
  housing: HousingExitAggregate | null,
  livestock: PivotedLivestockRow[]
): ComparisonChartSection {
  if (housing && housing.totalExitProperties > 0) {
    return {
      id: 'usda-housing-exit-cohorts', variant: 'vertical-grouped',
      title: 'Section 515 and 514 rural rental units by projected exit period',
      subtitle: 'Each property counts once, in the period when USDA expects its final loan to end.',
      sourceTable: RD_EXITS_TABLE, primarySeriesName: 'For-profit, no housing tax credits',
      secondarySeriesName: 'Other units', unit: 'count',
      points: housing.cohorts.map((c) => ({
        label: c.label, primaryValue: c.unstackedProfitUnits,
        primaryLabel: `${Math.round(c.unstackedProfitUnits).toLocaleString('en-US')} units`,
        secondaryValue: c.stackedOrNonprofitUnits,
        secondaryLabel: `${Math.round(c.stackedOrNonprofitUnits).toLocaleString('en-US')} units`,
        meta: `${c.properties.toLocaleString('en-US')} properties`,
        ...(c.properties > 0 ? { tableFilter: { tab: 'housing-exits', filter: c.label } } : {}),
      })),
    };
  }
  if (housing && housing.activeByState.length > 0) {
    return {
      id: 'usda-housing-active-states', variant: 'horizontal',
      title: 'Active USDA rural rental units by state',
      subtitle: 'Section 515 and 514 rural apartment units in the latest active USDA Rural Development snapshot.',
      sourceTable: RD_ACTIVE_TABLE, primarySeriesName: 'Active units', unit: 'count',
      points: housing.activeByState.slice(0, 10).map((st) => ({
        label: st.stateName, primaryValue: st.units, primaryLabel: `${Math.round(st.units).toLocaleString('en-US')} units`,
      })),
    };
  }
  return buildLivestockChart(livestock);
}

function buildLivestockChart(livestock: PivotedLivestockRow[]): ComparisonChartSection {
  const first = livestock.find((item) => item.sharePct !== null);
  const published = livestock.filter((item) => item.sharePct !== null
    && item.species === first?.species && item.threshold === first.threshold).slice(0, 8);
  if (published.length > 0) {
    return {
      id: 'usda-livestock-chart', variant: 'horizontal',
      title: `Large farms’ share of ${published[0].speciesLabel.toLowerCase()} by county (${published[0].threshold})`,
      subtitle: 'Compare the same species and size bracket. Sales and inventory measure different things.',
      sourceTable: COA_LIVESTOCK_TABLE, primarySeriesName: 'Large-tier share', unit: 'percent',
      points: published.map((item) => ({
        label: `${item.county}, ${item.stateAbbr} · ${item.speciesLabel}`, primaryValue: item.sharePct!, primaryLabel: item.shareCell,
        tableFilter: { tab: 'livestock', filter: item.speciesLabel },
      })),
    };
  }
  // A range for a withheld count does not support a midpoint estimate.
  const bySpecies = new Map<string, number>();
  for (const item of livestock) {
    if (item.countWithheld) {
      bySpecies.set(item.speciesLabel, (bySpecies.get(item.speciesLabel) ?? 0) + 1);
    }
  }
  return {
    id: 'usda-livestock-chart', variant: 'horizontal',
    title: 'Withheld counts in the livestock preview',
    subtitle: 'Each count refers to a county and a species. USDA marks withheld figures (D).',
    sourceTable: COA_LIVESTOCK_TABLE, primarySeriesName: 'Withheld counts', unit: 'count',
    points: [...bySpecies].map(([label, value]) => ({ label, primaryValue: value, primaryLabel: String(value) })),
  };
}

function buildExpiringPropertiesTable(housing: HousingExitAggregate, coverage?: CoverageState): DataTableSection {
  return {
    id: 'usda-expiring-rural-housing', title: 'Projected Section 515 and 514 loan exits',
    subtitle: 'For-profit properties without additional housing tax credits come first, in order of projected loan payoff.',
    sourceTable: RD_EXITS_TABLE, totalMatches: housing.totalExitProperties,
    scopeNote: 'Personal management names and street-address phone numbers are excluded. Properties with fewer than 11 households show tenant figures as withheld for privacy.',
    ...(coverage ? { coverage } : {}),
    columns: [
      { key: 'property', label: 'Property' }, { key: 'state', label: 'State' }, { key: 'program', label: 'Program', mono: true },
      { key: 'organization', label: 'Corporate owner or manager' }, { key: 'exitYear', label: 'Exit year', mono: true },
      { key: 'units', label: 'Units', align: 'right', mono: true }, { key: 'risk', label: 'Financing risk' }, { key: 'tenants', label: 'Tenant households' },
    ],
    rows: housing.topExpiring.map((item) => {
      const dest = statePlaceDestination(item.stateAbbr);
      return {
        id: `rd-exit-${item.projectId}`,
        cells: {
          property: item.propertyName, state: item.stateAbbr || 'Not reported', program: item.program,
          organization: item.corporateOrg || 'Withheld or individual',
          exitYear: item.exitYear ? String(item.exitYear) : 'Not reported',
          units: Math.round(item.units).toLocaleString('en-US'), risk: item.riskStatus, tenants: item.tenantsCell,
        },
        ...(dest ? { cellDestinations: { state: dest } } : {}),
        sortValues: { units: item.units, ...(item.exitYear ? { exitYear: item.exitYear } : {}) },
      };
    }),
  };
}

function buildLivestockTable(items: PivotedLivestockRow[], coverage?: CoverageState): DataTableSection {
  return {
    id: 'usda-livestock-concentration', title: 'County livestock concentration with privacy-suppression bounds',
    subtitle: 'Compare the same species and farm size. A range shows what published figures allow when USDA withholds a count.',
    sourceTable: COA_LIVESTOCK_TABLE, totalMatches: items.length,
    scopeNote: USDA_LIMITS.livestock,
    ...(coverage ? { coverage } : {}),
    columns: [
      { key: 'county', label: 'County' }, { key: 'state', label: 'State' }, { key: 'species', label: 'Livestock' },
      { key: 'threshold', label: 'Large-tier threshold' }, { key: 'share', label: 'Large-tier share', align: 'right', mono: true },
      { key: 'basis', label: 'Count period' }, { key: 'head', label: 'Animal count', align: 'right', mono: true }, { key: 'bounds', label: 'Derived bounds', mono: true },
      { key: 'suppression', label: 'State (D) share', align: 'right', mono: true },
    ],
    rows: items.map((item) => {
      const dest = statePlaceDestination(item.stateAbbr);
      return {
        id: `livestock-${item.geoKey}-${item.species}`,
        cells: {
          county: item.county, state: item.stateAbbr || 'Not reported', species: item.speciesLabel,
          threshold: item.threshold, share: item.shareCell, basis: item.countBasis, head: item.headCell,
          bounds: item.boundsCell, suppression: item.suppressedCountyShare,
        },
        ...(dest ? { cellDestinations: { state: dest } } : {}),
      };
    }),
  };
}

export function transformUsdaFoodHousing(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  input: UsdaFoodHousingInput
): InsightDashboard {
  const housing = summarizeHousingExits(input.exitRows, input.activeRows, input.tenantRows);
  const livestock = summarizeLivestockConcentration(input.livestockRows, input.suppressionRows);
  const comparisonChart = buildFoodHousingChart(housing, livestock);
  const stats: KeyStat[] = [];
  if (housing && housing.totalExitProperties > 0) stats.push(
    countStat({
      key: 'exits-2026-2030', label: 'Units at projected loan exit (2026–2030)', value: housing.exits2026to2030Units,
      plainNote: `Across ${housing.exits2026to2030Properties.toLocaleString('en-US')} Section 515 and 514 properties projected to exit from 2026 through 2030`,
      scopeNote: USDA_LIMITS.housing,
      stafferNote: `${RD_EXITS_TABLE} · exit_cohort 2026_2030`, targetSectionId: 'usda-expiring-rural-housing',
    }),
    countStat({
      key: 'exits-2031-2035', label: 'Units at projected loan exit (2031–2035)', value: housing.exits2031to2035Units,
      plainNote: `Across ${housing.exits2031to2035Properties.toLocaleString('en-US')} additional properties projected to exit from 2031 through 2035`,
      stafferNote: `${RD_EXITS_TABLE} · exit_cohort 2031_2035`,
    }),
    countStat({
      key: 'unstacked-profit-exits', label: 'For-profit units without additional tax credits', value: housing.unstackedProfitExpiringUnits,
      plainNote: 'Units exiting by 2035 under profit-motivated ownership without stacked low-income housing tax credits',
      scopeNote: 'Check use restrictions before assuming affordability will end',
      stafferNote: `${RD_EXITS_TABLE} · is_unstacked_profit_motivated_expiring`,
    }),
  );
  if (housing && input.activeRows.length) stats.push(
    countStat({
      key: 'farmworker-housing', label: 'Section 514 farmworker units', value: housing.farmworkerUnits,
      plainNote: `Across ${housing.farmworkerProperties.toLocaleString('en-US')} active USDA farm labor housing properties`,
      scopeNote: housing.suppressedTenantProperties > 0
        ? `${housing.suppressedTenantProperties.toLocaleString('en-US')} small properties (<11 households) withhold tenant demographics`
        : 'Small properties (<11 households) withhold tenant demographics',
      stafferNote: `${RD_ACTIVE_TABLE} · program_type 514`,
    }),
  );
  if (!housing && livestock.length) stats.push(
    countStat({
      key: 'livestock-counties', label: 'County and species pairs shown', value: livestock.length,
      plainNote: 'Preview of census figures with ranges where USDA withholds a count',
      stafferNote: `${COA_LIVESTOCK_TABLE} · large_tier_head_share_pct`,
    }),
  );
  if (stats.length === 0 || comparisonChart.points.length === 0) return buildPendingFoodHousing(base, releaseId, updatedDate);

  const headline = housing && housing.totalExitProperties > 0
    ? `${Math.round(housing.exits2026to2030Units).toLocaleString('en-US')} rural rental units have projected USDA loan payoffs from 2026 to 2030, and ${Math.round(housing.exits2031to2035Units).toLocaleString('en-US')} more from 2031 to 2035`
    : housing ? `${Math.round(housing.farmworkerUnits).toLocaleString('en-US')} Section 514 farmworker housing units are active in USDA records`
      : 'County livestock counts and estimates for withheld figures';

  return {
    ...base, releaseId, updatedDate, dataSource: 'live',
    cardHeadline: headline, cardSummary: `${headline}.`, stats, comparisonChart,
    takeaways: [...(housing ? HOUSING_TAKEAWAYS : []), ...(livestock.length ? [USDA_LIMITS.livestock] : [])],
    supportingCharts: housing && livestock.length ? [buildLivestockChart(livestock)].filter((chart) => chart.points.length) : [],
    tables: [
      ...(housing && housing.topExpiring.length > 0 ? [buildExpiringPropertiesTable(housing, input.exitCoverage)] : []),
      ...(livestock.length > 0 ? [buildLivestockTable(livestock, input.livestockCoverage)] : []),
    ],
  };
}

export async function buildUsdaFoodHousingInsight(ctx: ExtendedInsightContext): Promise<InsightDashboard> {
  let latestLivestockYear = 0;
  const livestockKept: Record<string, unknown>[] = [];
  const hasLivestock = hasManifestTable(ctx.manifest, COA_LIVESTOCK_TABLE);
  const [exits, active, tenants, suppression] = await Promise.all([
    hasManifestTable(ctx.manifest, RD_EXITS_TABLE) ? ctx.read(RD_EXITS_TABLE, RD_EXITS_COLS, RD_CEILING) : Promise.resolve(null),
    hasManifestTable(ctx.manifest, RD_ACTIVE_TABLE) ? ctx.read(RD_ACTIVE_TABLE, RD_ACTIVE_COLS, RD_CEILING) : Promise.resolve(null),
    hasManifestTable(ctx.manifest, RD_TENANTS_TABLE) ? ctx.read(RD_TENANTS_TABLE, RD_TENANTS_COLS, RD_CEILING) : Promise.resolve(null),
    hasManifestTable(ctx.manifest, COA_SUPPRESSION_TABLE) ? ctx.read(COA_SUPPRESSION_TABLE, COA_SUPPRESSION_COLS, SUPPRESSION_CEILING) : Promise.resolve(null),
    hasLivestock ? scanReleaseTable(ctx.manifest, COA_LIVESTOCK_TABLE, COA_LIVESTOCK_COLS, (batch) => {
      for (const r of batch) {
        if (!LIVESTOCK_METRICS.has(s(r.metric_code))) continue;
        const yr = optNum(r.census_year) ?? 0;
        if (yr < latestLivestockYear) continue;
        if (yr > latestLivestockYear) { latestLivestockYear = yr; livestockKept.length = 0; }
        livestockKept.push(r);
      }
    }) : Promise.resolve(),
  ]);
  const totalLivestockRows = ctx.manifest.tableRowCounts[COA_LIVESTOCK_TABLE] ?? 0;
  if (hasLivestock) ctx.sources.add(COA_LIVESTOCK_TABLE, `Latest census (${latestLivestockYear || 'all'}) across all ${totalLivestockRows.toLocaleString('en-US')} rows`);
  const livestockCoverage: CoverageState | undefined = hasLivestock
    ? { state: 'complete', count: livestockKept.length, totalRows: totalLivestockRows } : undefined;
  return transformUsdaFoodHousing(ctx.base, ctx.releaseId, ctx.updatedDate, {
    exitRows: exits?.rows ?? [], activeRows: active?.rows ?? [], tenantRows: tenants?.rows ?? [],
    livestockRows: livestockKept, suppressionRows: suppression?.rows ?? [],
    exitCoverage: exits?.coverage, livestockCoverage,
  });
}
