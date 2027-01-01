/** Tabbed explorer for USDA Section 515/514 housing exits, farmworker housing and county livestock concentration. */
import type { DashboardExplorerTab } from '../../../types/entities.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import { asOptionalNumber as optNum, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { scanReleaseTable } from '../../core/parquetSlice.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import { postalAreaName } from '../../placeNames.ts';
import { NOT_REPORTED } from '../../reportedText.ts';
import {
  COA_SUPPRESSION_COLS, COA_SUPPRESSION_TABLE, hasManifestTable, statePlaceDestination,
} from '../../usdaFarmFood.ts';
import {
  COA_LIVESTOCK_COLS, COA_LIVESTOCK_TABLE, describeExitRiskStatus, extractCorporateHousingOrgs,
  formatRdProgram, formatTenantHouseholdsCell, labelExitCohort, latestRdSnapshotRows,
  LIVESTOCK_METRICS, pivotLivestockByCountySpecies, RD_ACTIVE_COLS, RD_ACTIVE_TABLE,
  RD_EXITS_COLS, RD_EXITS_TABLE, RD_TENANTS_COLS, RD_TENANTS_TABLE,
} from '../../usdaFoodHousing.ts';
import {
  readExplorerSliceRows, reportedSortValues, topFilterOptions,
  type ExplorerDataset, type ExplorerLoaderContext, type ExplorerRow,
} from '../explorerCore.ts';
import { getExplorerEntityLookup, type ExplorerEntityLookup } from '../explorerEntityLinking.ts';

export const USDA_FOOD_HOUSING_TABS: DashboardExplorerTab[] = [
  { id: 'housing-exits', label: 'Expiring rural housing', sourceTable: RD_EXITS_TABLE },
  { id: 'farmworker-housing', label: 'Section 514 farmworker housing', sourceTable: RD_ACTIVE_TABLE },
  { id: 'livestock', label: 'Livestock concentration', sourceTable: COA_LIVESTOCK_TABLE },
];

const TITLE = 'Rural affordable housing and food-chain concentration';
type CompanyLookup = Pick<ExplorerEntityLookup, 'resolveCompany'>;

function buildHousingCellLinks(stateAbbr: string, orgName: string, lookup?: CompanyLookup): Record<string, CivicDestination> | undefined {
  const dests: Record<string, CivicDestination> = {};
  const stateDest = statePlaceDestination(stateAbbr);
  if (stateDest) dests.state = stateDest;
  const orgDest = orgName && lookup ? lookup.resolveCompany(orgName) : undefined;
  if (orgDest) dests.organization = orgDest;
  return Object.keys(dests).length > 0 ? dests : undefined;
}

export function transformHousingExitExplorerRows(
  exitsRaw: readonly Record<string, unknown>[],
  activeRaw: readonly Record<string, unknown>[],
  tenantsRaw: readonly Record<string, unknown>[],
  lookup?: CompanyLookup
): ExplorerRow[] {
  const [exits, active, tenants] = [latestRdSnapshotRows(exitsRaw), latestRdSnapshotRows(activeRaw), latestRdSnapshotRows(tenantsRaw)];
  const activeById = new Map(active.map((r) => [s(r.project_mfis_id), r]));
  const tenantById = new Map(tenants.map((r) => [s(r.project_mfis_id), r]));
  return exits
    .map((r, idx): { row: ExplorerRow; unstacked: boolean; exitYear: number; units: number } => {
      const id = s(r.project_mfis_id);
      const act = activeById.get(id);
      const stateAbbr = s(r.state_abbr || act?.state_abbr).toUpperCase();
      const orgs = extractCorporateHousingOrgs(act);
      const exitYear = optNum(r.estimated_exit_year);
      const units = optNum(r.total_units);
      const cohort = labelExitCohort(r.exit_cohort);
      const links = buildHousingCellLinks(stateAbbr, orgs.primary, lookup);
      return {
        unstacked: r.is_unstacked_profit_motivated_expiring === true || act?.is_unstacked_profit_motivated === true,
        exitYear: exitYear ?? 9999, units: units ?? 0,
        row: {
          id: `rd-exit-exp-${id || idx}`, _filterVal: cohort, ...(stateAbbr ? { _extraFilterVals: [stateAbbr] } : {}),
          cells: {
            property: normalizeDisplayName(s(act?.project_name)) || `Property ${id || idx + 1}`,
            state: stateAbbr ? postalAreaName(stateAbbr) : NOT_REPORTED,
            program: formatRdProgram(r.program_type ?? act?.program_type),
            organization: orgs.primary || 'Withheld or individual',
            exitYear: exitYear ? String(exitYear) : NOT_REPORTED, cohort,
            units: units === null ? NOT_REPORTED : Math.round(units).toLocaleString('en-US'),
            risk: describeExitRiskStatus(r, act), tenants: formatTenantHouseholdsCell(tenantById.get(id)),
          },
          ...(orgs.manager ? { cellSubtext: { organization: `Managed by ${orgs.manager}` } } : {}),
          ...(links ? { cellDestinations: links } : {}),
          sortValues: reportedSortValues({ exitYear, units }),
        },
      };
    })
    .sort((a, b) => Number(b.unstacked) - Number(a.unstacked) || a.exitYear - b.exitYear || b.units - a.units)
    .map((x) => x.row);
}

export function transformFarmworkerHousingExplorerRows(activeRaw: readonly Record<string, unknown>[], lookup?: CompanyLookup): ExplorerRow[] {
  return latestRdSnapshotRows(activeRaw)
    .filter((r) => s(r.program_type) === '514')
    .map((r, idx): { row: ExplorerRow; units: number } => {
      const stateAbbr = s(r.state_abbr).toUpperCase();
      const orgs = extractCorporateHousingOrgs(r);
      const units = optNum(r.total_units);
      const raUnits = optNum(r.rental_assistance_units);
      const links = buildHousingCellLinks(stateAbbr, orgs.primary, lookup);
      return {
        units: units ?? 0,
        row: {
          id: `rd-514-${s(r.project_mfis_id) || idx}`, _filterVal: stateAbbr || NOT_REPORTED,
          cells: {
            property: normalizeDisplayName(s(r.project_name)) || `Property ${s(r.project_mfis_id) || idx + 1}`,
            state: stateAbbr ? postalAreaName(stateAbbr) : NOT_REPORTED,
            county: normalizeDisplayName(s(r.county_name || r.city)) || NOT_REPORTED,
            organization: orgs.primary || 'Withheld or individual',
            units: units === null ? NOT_REPORTED : Math.round(units).toLocaleString('en-US'),
            raUnits: raUnits === null ? NOT_REPORTED : Math.round(raUnits).toLocaleString('en-US'),
            status: r.is_unstacked_profit_motivated === true ? 'Unstacked profit-motivated' : r.has_stacked_lihtc === true ? 'Stacked with tax credits' : normalizeDisplayName(s(r.profit_type_code)) || NOT_REPORTED,
          },
          ...(orgs.manager ? { cellSubtext: { organization: `Managed by ${orgs.manager}` } } : {}),
          ...(links ? { cellDestinations: links } : {}),
          sortValues: reportedSortValues({ units, raUnits }),
        },
      };
    })
    .sort((a, b) => b.units - a.units || a.row.cells.property.localeCompare(b.row.cells.property))
    .map((x) => x.row);
}

export function transformLivestockExplorerRows(
  livestock: readonly Record<string, unknown>[],
  suppression: readonly Record<string, unknown>[]
): ExplorerRow[] {
  return pivotLivestockByCountySpecies(livestock, suppression).map((item): ExplorerRow => {
    const dest = statePlaceDestination(item.stateAbbr);
    return {
      id: `livestock-exp-${item.geoKey}-${item.species}`,
      _filterVal: item.speciesLabel, ...(item.stateAbbr ? { _extraFilterVals: [item.stateAbbr] } : {}),
      cells: {
        county: item.county, state: item.stateAbbr ? postalAreaName(item.stateAbbr) : NOT_REPORTED,
        species: item.speciesLabel, threshold: item.threshold,
        share: item.shareCell, head: item.headCell, bounds: item.boundsCell, suppression: item.suppressedCountyShare,
      },
      ...(dest ? { cellDestinations: { state: dest } } : {}),
      sortValues: reportedSortValues({ share: item.sharePct, head: item.headCount, suppression: item.suppressedCountySharePct }),
    };
  });
}

export async function loadUsdaFoodHousingExplorer(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const tab = ctx.requestedTab && USDA_FOOD_HOUSING_TABS.some((t) => t.id === ctx.requestedTab) ? ctx.requestedTab : 'housing-exits';
  if (tab === 'livestock') {
    let latestYear = 0;
    let scanned = 0;
    const livestockKept: Record<string, unknown>[] = [];
    const [suppression] = await Promise.all([
      hasManifestTable(ctx.manifest, COA_SUPPRESSION_TABLE)
        ? readExplorerSliceRows(ctx.manifest, COA_SUPPRESSION_TABLE, COA_SUPPRESSION_COLS, 15_000, 15_000) : Promise.resolve([]),
      hasManifestTable(ctx.manifest, COA_LIVESTOCK_TABLE)
        ? scanReleaseTable(ctx.manifest, COA_LIVESTOCK_TABLE, COA_LIVESTOCK_COLS, (batch) => {
            scanned += batch.length;
            for (const r of batch) {
              if (!LIVESTOCK_METRICS.has(s(r.metric_code))) continue;
              const yr = optNum(r.census_year) ?? 0;
              if (yr < latestYear) continue;
              if (yr > latestYear) { latestYear = yr; livestockKept.length = 0; }
              livestockKept.push(r);
            }
          }) : Promise.resolve(),
    ]);
    const rows = transformLivestockExplorerRows(livestockKept, suppression);
    return {
      title: TITLE, subtitle: `${latestYear || 'Latest'} Census of Agriculture county livestock concentration with derived (D) bounds and state suppression share.`,
      searchPlaceholder: 'Search a county, state or livestock species…', sourceTable: COA_LIVESTOCK_TABLE, tabs: USDA_FOOD_HOUSING_TABS,
      activeTab: 'livestock', filterLabel: 'Livestock species', filterOptions: topFilterOptions(rows.map((r) => r._filterVal ?? '')),
      sourceTotalRows: ctx.tableCount(COA_LIVESTOCK_TABLE) ?? 0, scannedRows: scanned, rows,
      scopeNote: livestockKept.length === 0 ? 'Livestock concentration records are pending publication in this data release.'
        : 'Suppressed (D) county headcounts are never replaced with zero and show deterministic bounds where published operation size bins allow.',
      columns: [
        { key: 'county', label: 'County' }, { key: 'state', label: 'State' }, { key: 'species', label: 'Livestock' },
        { key: 'threshold', label: 'Large-tier threshold' }, { key: 'share', label: 'Large-tier share', align: 'right', mono: true },
        { key: 'head', label: 'Total herd or birds', align: 'right', mono: true }, { key: 'bounds', label: 'Derived bounds', mono: true },
        { key: 'suppression', label: 'State (D) share', align: 'right', mono: true },
      ],
    };
  }
  if (tab === 'farmworker-housing') {
    const active = hasManifestTable(ctx.manifest, RD_ACTIVE_TABLE)
      ? await readExplorerSliceRows(ctx.manifest, RD_ACTIVE_TABLE, RD_ACTIVE_COLS, 25_000, 25_000) : [];
    const lookup = active.length > 0 ? getExplorerEntityLookup(await getMultiCatalogData()) : undefined;
    const rows = transformFarmworkerHousingExplorerRows(active, lookup);
    return {
      title: TITLE, subtitle: 'Active USDA Rural Development Section 514 farm labor housing properties.',
      searchPlaceholder: 'Search a property, county, state or corporate owner…', sourceTable: RD_ACTIVE_TABLE, tabs: USDA_FOOD_HOUSING_TABS,
      activeTab: 'farmworker-housing', filterLabel: 'State', filterOptions: topFilterOptions(rows.map((r) => r._filterVal ?? ''), 60),
      sourceTotalRows: ctx.tableCount(RD_ACTIVE_TABLE) ?? 0, scannedRows: active.length, rows,
      scopeNote: active.length === 0 ? 'Section 514 farmworker housing records are pending publication in this data release.'
        : 'Personal management names and street-address phone numbers are withheld; only corporate borrowers and corporate managers are displayed.',
      columns: [
        { key: 'property', label: 'Property' }, { key: 'state', label: 'State' }, { key: 'county', label: 'County or city' },
        { key: 'organization', label: 'Corporate owner or manager' }, { key: 'units', label: 'Units', align: 'right', mono: true },
        { key: 'raUnits', label: 'Rental assistance', align: 'right', mono: true }, { key: 'status', label: 'Financing status' },
      ],
    };
  }
  const [exits, active, tenants] = await Promise.all([
    hasManifestTable(ctx.manifest, RD_EXITS_TABLE) ? readExplorerSliceRows(ctx.manifest, RD_EXITS_TABLE, RD_EXITS_COLS, 25_000, 25_000) : Promise.resolve([]),
    hasManifestTable(ctx.manifest, RD_ACTIVE_TABLE) ? readExplorerSliceRows(ctx.manifest, RD_ACTIVE_TABLE, RD_ACTIVE_COLS, 25_000, 25_000) : Promise.resolve([]),
    hasManifestTable(ctx.manifest, RD_TENANTS_TABLE) ? readExplorerSliceRows(ctx.manifest, RD_TENANTS_TABLE, RD_TENANTS_COLS, 25_000, 25_000) : Promise.resolve([]),
  ]);
  const lookup = exits.length > 0 ? getExplorerEntityLookup(await getMultiCatalogData()) : undefined;
  const rows = transformHousingExitExplorerRows(exits, active, tenants, lookup);
  return {
    title: TITLE, subtitle: 'USDA Section 515 and 514 rural rental properties sorted by unstacked profit-motivated risk and projected exit year.',
    searchPlaceholder: 'Search a property, state or corporate owner…', sourceTable: RD_EXITS_TABLE, tabs: USDA_FOOD_HOUSING_TABS,
    activeTab: 'housing-exits', filterLabel: 'Exit period', filterOptions: topFilterOptions(rows.map((r) => r._filterVal ?? '')),
    sourceTotalRows: ctx.tableCount(RD_EXITS_TABLE) ?? 0, scannedRows: exits.length, rows,
    scopeNote: exits.length === 0 ? 'USDA rural housing exit schedules are pending publication in this data release.'
      : 'Tenant household counts under 11 are withheld for privacy. Personal management names and phone numbers are removed.',
    columns: [
      { key: 'property', label: 'Property' }, { key: 'state', label: 'State' }, { key: 'program', label: 'Program', mono: true },
      { key: 'organization', label: 'Corporate owner or manager' }, { key: 'exitYear', label: 'Exit year', mono: true },
      { key: 'cohort', label: 'Exit period' }, { key: 'units', label: 'Units', align: 'right', mono: true },
      { key: 'risk', label: 'Financing risk' }, { key: 'tenants', label: 'Tenant households' },
    ],
  };
}
