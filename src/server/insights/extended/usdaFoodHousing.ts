/** Extended live dashboard builder for USDA Section 515/514 rural housing exits and livestock concentration. */
import type { CoverageState } from '../../../types/coverage.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import type { ComparisonChartSection, DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import {
  COA_SUPPRESSION_COLS, COA_SUPPRESSION_TABLE, hasManifestTable, statePlaceDestination,
} from '../../usdaFarmFood.ts';
import {
  COA_LIVESTOCK_COLS, COA_LIVESTOCK_TABLE,
  RD_ACTIVE_COLS, RD_ACTIVE_TABLE, RD_EXITS_COLS, RD_EXITS_TABLE, RD_TENANTS_COLS, RD_TENANTS_TABLE,
  summarizeHousingExits, summarizeLivestockConcentration,
  type HousingExitAggregate, type LivestockConcentrationSummary,
} from '../../usdaFoodHousing.ts';
import { countStat } from '../insightStats.ts';
import type { ExtendedInsightContext } from './extendedHelpers.ts';

const RD_CEILING = 50_000;
const LIVESTOCK_CEILING = 250_000;
const SUPPRESSION_CEILING = 50_000;
const HOUSING_TAKEAWAYS = [
  'Tenant demographics are withheld for every property with fewer than 11 households (k < 11 disclosure control).',
  'Personal management names and street-address phone numbers are stripped; only corporate borrowers and corporate managers appear.',
  'Livestock concentration is paired with state-level (D) county suppression share and deterministic lower/upper bounds rather than plant counts.',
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
    ...base, releaseId, updatedDate, dataSource: 'directory',
    cardHeadline: 'USDA rural housing exit and livestock concentration files are pending publication',
    plainSummary: 'These USDA public files are not yet published in the current release. Once published, this dashboard tracks Section 515 and 514 rural apartment exit schedules alongside county livestock concentration and suppression bounds.',
    takeaways: HOUSING_TAKEAWAYS, stats: [], tables: [],
    comparisonChart: {
      id: 'usda-housing-exit-cohorts', title: 'Expiring Section 515 and 514 rural rental units by exit period',
      subtitle: 'Pending publication of USDA Rural Development multifamily housing exit files.',
      sourceTable: RD_EXITS_TABLE, primarySeriesName: 'Unstacked profit-motivated units',
      secondarySeriesName: 'Stacked or nonprofit units', unit: 'count', points: [],
    },
  };
}

function buildFoodHousingChart(
  housing: HousingExitAggregate | null,
  livestock: LivestockConcentrationSummary[]
): ComparisonChartSection {
  if (housing) {
    return {
      id: 'usda-housing-exit-cohorts', variant: 'vertical-grouped',
      title: 'Section 515 and 514 rural rental units by projected exit period',
      subtitle: 'Split between unstacked profit-motivated units and properties backed by stacked tax credits or nonprofit owners.',
      sourceTable: RD_EXITS_TABLE, primarySeriesName: 'Unstacked profit-motivated units',
      secondarySeriesName: 'Stacked or nonprofit units', unit: 'count',
      points: housing.cohorts.map((c) => ({
        label: c.label, primaryValue: c.unstackedProfitUnits,
        primaryLabel: `${Math.round(c.unstackedProfitUnits).toLocaleString('en-US')} units`,
        secondaryValue: c.stackedOrNonprofitUnits,
        secondaryLabel: `${Math.round(c.stackedOrNonprofitUnits).toLocaleString('en-US')} units`,
        meta: `${c.properties.toLocaleString('en-US')} properties`,
        tableFilter: { tab: 'housing-exits', filter: c.label },
      })),
    };
  }
  return {
    id: 'usda-livestock-chart', variant: 'horizontal',
    title: 'Counties with highest published large-tier livestock share',
    subtitle: 'Published Census of Agriculture shares only; counties withheld for privacy (D) appear with derived bounds in the table below.',
    sourceTable: COA_LIVESTOCK_TABLE, primarySeriesName: 'Large-tier share', unit: 'percent',
    points: livestock.filter((item) => item.sortValue >= 0).slice(0, 8).map((item) => ({
      label: `${item.county}, ${item.stateAbbr}`, primaryValue: item.sortValue, primaryLabel: item.value,
      tableFilter: { tab: 'livestock', filter: item.speciesLabel },
    })),
  };
}

function buildExpiringPropertiesTable(housing: HousingExitAggregate, coverage?: CoverageState): DataTableSection {
  return {
    id: 'usda-expiring-rural-housing', title: 'Upcoming Section 515 and 514 affordability exits',
    subtitle: 'Prioritized by unstacked profit-motivated properties and nearest projected exit year. Only corporate borrowers or corporate managers are named.',
    sourceTable: RD_EXITS_TABLE, totalMatches: housing.exits2026to2030Properties + housing.exits2031to2035Properties,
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

function buildLivestockTable(items: LivestockConcentrationSummary[], coverage?: CoverageState): DataTableSection {
  return {
    id: 'usda-livestock-concentration', title: 'County livestock concentration with privacy-suppression bounds',
    subtitle: 'Large-tier herd share from the Census of Agriculture paired with state-level (D) county suppression share and deterministic bounds.',
    sourceTable: COA_LIVESTOCK_TABLE, totalMatches: items.length,
    scopeNote: 'USDA withholds (D) cells where publishing a county total would identify an individual farm. Bounds are derived from published operation size classes and state residuals, never raw plant counts.',
    ...(coverage ? { coverage } : {}),
    columns: [
      { key: 'county', label: 'County' }, { key: 'state', label: 'State' }, { key: 'species', label: 'Livestock' },
      { key: 'value', label: 'Large-tier share', align: 'right', mono: true },
      { key: 'bounds', label: 'Derived bounds', mono: true }, { key: 'suppression', label: 'State (D) share', align: 'right', mono: true },
    ],
    rows: items.map((item, idx) => {
      const dest = statePlaceDestination(item.stateAbbr);
      return {
        id: `livestock-${idx}-${item.county}`,
        cells: {
          county: item.county, state: item.stateAbbr || 'Not reported', species: item.speciesLabel,
          value: item.value, bounds: item.bounds, suppression: item.suppressedCountyShare,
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
  if (!housing && livestock.length === 0) return buildPendingFoodHousing(base, releaseId, updatedDate);

  const stats: KeyStat[] = housing ? [
    countStat({
      key: 'exits-2026-2030', label: 'Expiring rural units (2026–2030)', value: housing.exits2026to2030Units,
      plainNote: `Across ${housing.exits2026to2030Properties.toLocaleString('en-US')} Section 515 and 514 properties projected to exit from 2026 through 2030`,
      scopeNote: 'Affordability restrictions end when USDA mortgages mature unless renewed',
      stafferNote: `${RD_EXITS_TABLE} · exit_cohort 2026_2030`, targetSectionId: 'usda-expiring-rural-housing',
    }),
    countStat({
      key: 'exits-2031-2035', label: 'Expiring rural units (2031–2035)', value: housing.exits2031to2035Units,
      plainNote: `Across ${housing.exits2031to2035Properties.toLocaleString('en-US')} additional properties projected to exit from 2031 through 2035`,
      stafferNote: `${RD_EXITS_TABLE} · exit_cohort 2031_2035`,
    }),
    countStat({
      key: 'unstacked-profit-exits', label: 'Unstacked profit-motivated expiring units', value: housing.unstackedProfitExpiringUnits,
      plainNote: 'Units exiting by 2035 under profit-motivated ownership without stacked low-income housing tax credits',
      scopeNote: 'Highest risk of leaving the affordable stock at maturity',
      stafferNote: `${RD_EXITS_TABLE} · is_unstacked_profit_motivated_expiring`,
    }),
    countStat({
      key: 'farmworker-housing', label: 'Section 514 farmworker units', value: housing.farmworkerUnits,
      plainNote: `Across ${housing.farmworkerProperties.toLocaleString('en-US')} active USDA farm labor housing properties`,
      scopeNote: housing.suppressedTenantProperties > 0
        ? `${housing.suppressedTenantProperties.toLocaleString('en-US')} small properties (<11 households) withhold tenant demographics`
        : 'Small properties (<11 households) withhold tenant demographics',
      stafferNote: `${RD_ACTIVE_TABLE} · program_type 514`,
    }),
  ] : [
    countStat({
      key: 'livestock-counties', label: 'Counties with livestock concentration data', value: livestock.length,
      plainNote: 'Top counties ranked with state (D) suppression rates and derived bounds',
      stafferNote: `${COA_LIVESTOCK_TABLE} · large_tier_head_share_pct`,
    }),
  ];

  const headline = housing
    ? `${Math.round(housing.exits2026to2030Units).toLocaleString('en-US')} rural rental units face expiring USDA affordability limits from 2026 to 2030, and ${Math.round(housing.exits2031to2035Units).toLocaleString('en-US')} more from 2031 to 2035`
    : 'County livestock concentration paired with USDA disclosure-suppression bounds';

  return {
    ...base, releaseId, updatedDate, dataSource: 'live',
    cardHeadline: headline, cardSummary: `${headline}.`, takeaways: HOUSING_TAKEAWAYS, stats,
    comparisonChart: buildFoodHousingChart(housing, livestock),
    tables: [
      ...(housing && housing.topExpiring.length > 0 ? [buildExpiringPropertiesTable(housing, input.exitCoverage)] : []),
      ...(livestock.length > 0 ? [buildLivestockTable(livestock, input.livestockCoverage)] : []),
    ],
  };
}

export async function buildUsdaFoodHousingInsight(ctx: ExtendedInsightContext): Promise<InsightDashboard> {
  const [exits, active, tenants, livestock, suppression] = await Promise.all([
    hasManifestTable(ctx.manifest, RD_EXITS_TABLE) ? ctx.read(RD_EXITS_TABLE, RD_EXITS_COLS, RD_CEILING) : Promise.resolve(null),
    hasManifestTable(ctx.manifest, RD_ACTIVE_TABLE) ? ctx.read(RD_ACTIVE_TABLE, RD_ACTIVE_COLS, RD_CEILING) : Promise.resolve(null),
    hasManifestTable(ctx.manifest, RD_TENANTS_TABLE) ? ctx.read(RD_TENANTS_TABLE, RD_TENANTS_COLS, RD_CEILING) : Promise.resolve(null),
    hasManifestTable(ctx.manifest, COA_LIVESTOCK_TABLE)
      ? ctx.read(COA_LIVESTOCK_TABLE, COA_LIVESTOCK_COLS, LIVESTOCK_CEILING, {
          allowSampled: true, sampleReason: 'Preview of livestock concentration rows when multi-census records exceed the scan ceiling.',
        }) : Promise.resolve(null),
    hasManifestTable(ctx.manifest, COA_SUPPRESSION_TABLE) ? ctx.read(COA_SUPPRESSION_TABLE, COA_SUPPRESSION_COLS, SUPPRESSION_CEILING) : Promise.resolve(null),
  ]);
  return transformUsdaFoodHousing(ctx.base, ctx.releaseId, ctx.updatedDate, {
    exitRows: exits?.rows ?? [], activeRows: active?.rows ?? [], tenantRows: tenants?.rows ?? [],
    livestockRows: livestock?.rows ?? [], suppressionRows: suppression?.rows ?? [],
    exitCoverage: exits?.coverage, livestockCoverage: livestock?.coverage,
  });
}
