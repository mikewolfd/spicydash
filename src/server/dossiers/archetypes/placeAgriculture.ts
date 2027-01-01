/** USDA farming and SNAP food-assistance sections for congressional district and state record pages. */
import type { CoverageState } from '../../../types/coverage.ts';
import type { DdkTableRef } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { asOptionalNumber as optNum, asString as s } from '../../../utils/civicPrimitives.ts';
import type { ParsedDistrictQuery } from '../../../utils/districtParser.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { logDegradedRead } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows, type KeyedRows } from '../keyedReads.ts';

const MAX_DISTRICT_ROWS = 30;
const NOT_LOADED: KeyedRows = { rows: [], coverage: { state: 'not_loaded', reason: 'This source is not in the current data release.' } };
const EMPTY_AGRICULTURE: PlaceAgricultureSection = { tables: [], stats: [], ddkTables: [] };
const COA_ERA_LABELS: Record<string, string> = { '2002_2007_pre_cr': 'Pre-2012 method', '2012_2022_capture_recapture': '2012–2022 capture-recapture' };

export const USDA_CD118_PROFILES: LookupTable = {
  table: 'usda_coa_cd118_profiles', keyColumn: 'cd_geoid_118', inKeyOrder: true, optional: true,
  columns: ['cd_geoid_118', 'census_year', 'state_fips', 'state_abbr', 'district_label', 'is_retrojected_boundary_state', 'section_group', 'metric_code', 'metric_label', 'unit_desc', 'value_num', 'value_sentinel', 'is_suppressed'],
};
export const USDA_SNAP_STATE_MONTHLY: LookupTable = {
  table: 'usda_fns_snap_state_monthly', keyColumn: 'state_fips', inKeyOrder: true, optional: true,
  columns: ['state_fips', 'state_abbr', 'fiscal_year', 'calendar_year', 'calendar_month', 'program_status', 'households_participating', 'persons_participating', 'benefits_cost_usd', 'cost_per_person_usd', 'agency_slug'],
};
export const USDA_COA_STATE_SERIES: LookupTable = {
  table: 'usda_coa_state_series', keyColumn: 'state_fips', inKeyOrder: true, optional: true,
  columns: ['state_fips', 'census_year', 'state_abbr', 'coa_methodology_era', 'metric_group', 'metric_code', 'unit_desc', 'value_num', 'value_sentinel', 'is_suppressed'],
};
export const USDA_RMA_COUNTY_SUMMARY: LookupTable = {
  table: 'usda_rma_county_year_summary', keyColumn: 'county_fips', inKeyOrder: true, neverCopied: true, optional: true,
  columns: ['county_fips', 'commodity_year', 'state_fips', 'state_abbr', 'county_name', 'county_geo_vintage', 'is_residual_all_other_county', 'insured_acres', 'subsidy_amount_usd', 'producer_paid_premium_usd', 'indemnity_amount_usd', 'net_farmer_benefit_usd', 'loss_ratio_5yr_rolling', 'top_cause_of_loss_desc'],
};

export interface PlaceAgricultureSection {
  tables: DataTableSection[];
  stats: KeyStat[];
  ddkTables: DdkTableRef[];
}
export interface PlaceAgricultureRows {
  cdRows: RawDossierRow[];
  snapRows: RawDossierRow[];
  coaStateRows: RawDossierRow[];
  cdCoverage?: CoverageState;
  snapCoverage?: CoverageState;
  coaCoverage?: CoverageState;
}

function formatAgMetricValue(row: RawDossierRow | undefined, currency = false): string {
  if (!row) return 'Not reported';
  const sentinel = s(row.value_sentinel).toLowerCase();
  if (row.is_suppressed === true || sentinel === 'd') return 'Withheld for privacy (D)';
  if (sentinel === 'blank_zero') return '0';
  if (sentinel === 'z') return 'Less than half unit (Z)';
  if (sentinel === 'lower_bound_ge_2000') return '2,000+';
  const value = optNum(row.value_num);
  if (value === null) return 'Not reported';
  const unit = s(row.unit_desc).toLowerCase();
  if (currency || /\$|usd|dollar/.test(unit)) return formatUsdCompact(/1,?000|thousand/.test(unit) ? value * 1_000 : value);
  if (/pct|%|percent/.test(unit)) return `${value.toFixed(1)}%`;
  return Math.round(value).toLocaleString('en-US');
}

function averageMetric(rows: RawDossierRow[], column: string): number | null {
  const nums = rows.map((r) => optNum(r[column])).filter((v): v is number => v !== null);
  return nums.length > 0 ? nums.reduce((acc, v) => acc + v, 0) / nums.length : null;
}

function buildDistrictAgricultureSection(place: ParsedDistrictQuery, cdRows: RawDossierRow[], coverage?: CoverageState): PlaceAgricultureSection {
  const matching = cdRows.filter((r) => s(r.cd_geoid_118) === `${place.stateFips}${place.districtPadded ?? ''}`);
  if (matching.length === 0) return EMPTY_AGRICULTURE;
  const latestYear = Math.max(...matching.map((r) => optNum(r.census_year) ?? 0));
  const current = matching
    .filter((r) => (optNum(r.census_year) ?? 0) === latestYear)
    .sort((a, b) => s(a.section_group).localeCompare(s(b.section_group)) || s(a.metric_label).localeCompare(s(b.metric_label)));
  const scopeParts = [
    current.length > MAX_DISTRICT_ROWS ? `Showing ${MAX_DISTRICT_ROWS} of ${current.length.toLocaleString('en-US')} published measures.` : '',
    `${latestYear || 2022} Census of Agriculture profile on the 118th Congress district map.`,
    'Values marked (D) are withheld by USDA to protect farm privacy and are never counted as zero.',
    current.some((r) => r.is_retrojected_boundary_state === true)
      ? 'Court-ordered redistricting changed this state’s congressional lines after the 118th Congress, so these figures reflect the 118th Congress map.'
      : '',
  ];
  return {
    tables: [{
      id: 'district-agriculture', title: 'Farming in this congressional district',
      subtitle: 'Census of Agriculture figures published by USDA for this congressional district.',
      sourceTable: USDA_CD118_PROFILES.table, totalMatches: current.length,
      scopeNote: scopeParts.filter(Boolean).join(' '), ...(coverage ? { coverage } : {}),
      columns: [
        { key: 'group', label: 'Category' }, { key: 'metric', label: 'Measure' },
        { key: 'value', label: 'Value', align: 'right', mono: true }, { key: 'unit', label: 'Unit' },
      ],
      rows: current.slice(0, MAX_DISTRICT_ROWS).map((r, idx) => ({
        id: `coa-cd-${idx}`,
        cells: {
          group: s(r.section_group).replace(/_/g, ' ') || 'General',
          metric: s(r.metric_label) || s(r.metric_code).replace(/_/g, ' '),
          value: formatAgMetricValue(r), unit: s(r.unit_desc) || '—',
        },
      })),
    }],
    stats: [],
    ddkTables: [{ tableName: USDA_CD118_PROFILES.table, plainRole: 'USDA Census of Agriculture congressional district profiles' }],
  };
}

function buildStateSnapStat(place: ParsedDistrictQuery, snapRows: RawDossierRow[]): { stat: KeyStat | null; isNap: boolean } {
  const rows = snapRows.filter((r) => s(r.state_fips) === place.stateFips);
  const active = rows.filter((r) => s(r.program_status) === 'snap_active');
  if (active.length === 0) {
    if (!rows.some((r) => s(r.program_status) === 'not_applicable_nap_block_grant')) return { stat: null, isNap: false };
    return {
      isNap: true,
      stat: {
        label: 'SNAP food assistance', value: 'NAP block grant', scopeNote: 'Marked “--” in USDA monthly SNAP tables',
        plainNote: `${place.stateName} operates a Nutrition Assistance Program (NAP) block grant rather than monthly SNAP.`,
        stafferNote: 'usda_fns_snap_state_monthly, program_status = not_applicable_nap_block_grant.',
      },
    };
  }
  const latestFy = Math.max(...active.map((r) => optNum(r.fiscal_year) ?? 0));
  const fyRows = active.filter((r) => (optNum(r.fiscal_year) ?? 0) === latestFy);
  const avgPersons = averageMetric(fyRows, 'persons_participating');
  const avgBenefits = averageMetric(fyRows, 'benefits_cost_usd');
  const agencyNote = fyRows.some((r) => s(r.agency_slug).toLowerCase() === 'fna') ? '; USDA renamed FNS to FNA in June 2026' : '';
  return {
    isNap: false,
    stat: {
      label: 'SNAP food assistance',
      value: avgPersons === null ? 'Not reported' : `${Math.round(avgPersons).toLocaleString('en-US')} people/mo`,
      numericValue: avgPersons ?? undefined, unit: avgBenefits === null ? undefined : `${formatUsdCompact(avgBenefits)}/mo in benefits`,
      scopeNote: `FY ${latestFy} monthly average (${fyRows.length} ${fyRows.length === 1 ? 'month' : 'months'}${agencyNote})`,
      plainNote: 'Average people receiving monthly SNAP benefits in this state.',
      stafferNote: 'usda_fns_snap_state_monthly filtered by state_fips and latest active fiscal_year.',
    },
  };
}

function buildStateCoaSection(place: ParsedDistrictQuery, coaRows: RawDossierRow[], isNap: boolean, coverage?: CoverageState): PlaceAgricultureSection {
  const rows = coaRows.filter((r) => s(r.state_fips) === place.stateFips);
  const years = Array.from(new Set(rows.map((r) => optNum(r.census_year)).filter((y): y is number => y !== null))).sort((a, b) => a - b);
  if (years.length === 0) return EMPTY_AGRICULTURE;
  const pick = (yr: number, code: string) => rows.find((r) => optNum(r.census_year) === yr && s(r.metric_code) === code);
  const firstYr = years[0];
  const latestYr = years[years.length - 1];
  const latestFarms = pick(latestYr, 'farm_operations_count');
  const midpointText = formatAgMetricValue(pick(latestYr, 'macdonald_midpoint_acres'));
  const farmsNum = latestFarms && !latestFarms.is_suppressed && s(latestFarms.value_sentinel).toLowerCase() !== 'd' ? optNum(latestFarms.value_num) : null;
  const napNote = isNap ? ' For food assistance, this territory operates a separate NAP block grant (“--” in USDA SNAP tables).' : '';
  const spanTitle = years.length === 1 ? `Farming profile, ${latestYr}` : `Farming trend, ${firstYr} to ${latestYr}`;
  const spanRole = years.length === 1 ? `USDA Census of Agriculture state profile (${latestYr})` : `USDA Census of Agriculture state series (${firstYr}–${latestYr})`;
  return {
    stats: [{
      label: 'Farms in state', value: formatAgMetricValue(latestFarms), numericValue: farmsNum ?? undefined,
      unit: midpointText !== 'Not reported' ? `midpoint ${midpointText} acres` : undefined,
      scopeNote: `${latestYr} Census of Agriculture`, targetSectionId: 'state-agriculture-trend',
      plainNote: 'Farm operations counted in the five-year USDA Census of Agriculture.',
      stafferNote: 'usda_coa_state_series, metric_code farm_operations_count and macdonald_midpoint_acres.',
    }],
    tables: [{
      id: 'state-agriculture-trend', title: spanTitle,
      subtitle: `Five-year USDA Census of Agriculture totals for ${place.stateName}.`,
      sourceTable: USDA_COA_STATE_SERIES.table, ...(coverage ? { coverage } : {}),
      scopeNote: `USDA adopted capture-recapture coverage adjustment in 2012, so 2002–2007 counts are not directly comparable with 2012–2022. Values marked (D) are withheld for privacy.${napNote}`,
      columns: [
        { key: 'year', label: 'Census year', mono: true }, { key: 'farms', label: 'Farms', align: 'right', mono: true },
        { key: 'land', label: 'Land in farms (acres)', align: 'right', mono: true }, { key: 'midpoint', label: 'Midpoint size (acres)', align: 'right', mono: true },
        { key: 'sales', label: 'Market value sold', align: 'right', mono: true }, { key: 'era', label: 'Survey method' },
      ],
      rows: years.map((yr) => {
        const eraRaw = s(rows.find((r) => optNum(r.census_year) === yr)?.coa_methodology_era);
        return {
          id: `coa-state-${yr}`,
          cells: {
            year: String(yr), farms: formatAgMetricValue(pick(yr, 'farm_operations_count')), land: formatAgMetricValue(pick(yr, 'land_in_farms_acres')),
            midpoint: formatAgMetricValue(pick(yr, 'macdonald_midpoint_acres')), sales: formatAgMetricValue(pick(yr, 'market_value_sold_total_usd'), true),
            era: COA_ERA_LABELS[eraRaw] ?? (eraRaw || 'Not reported'),
          },
        };
      }),
    }],
    ddkTables: [{ tableName: USDA_COA_STATE_SERIES.table, plainRole: spanRole }],
  };
}

export function buildPlaceAgriculture(place: ParsedDistrictQuery, input: PlaceAgricultureRows): PlaceAgricultureSection {
  if (place.districtPadded !== null) return buildDistrictAgricultureSection(place, input.cdRows, input.cdCoverage);
  const snap = buildStateSnapStat(place, input.snapRows);
  const coa = buildStateCoaSection(place, input.coaStateRows, snap.isNap, input.coaCoverage);
  return {
    tables: coa.tables, stats: [...(snap.stat ? [snap.stat] : []), ...coa.stats],
    ddkTables: [...(snap.stat ? [{ tableName: USDA_SNAP_STATE_MONTHLY.table, plainRole: 'USDA monthly SNAP participation and benefits by state' }] : []), ...coa.ddkTables],
  };
}

export async function readPlaceAgriculture(place: ParsedDistrictQuery): Promise<PlaceAgricultureSection> {
  let tablesByName: Record<string, { url?: string } | undefined>;
  try { tablesByName = (await getLiveManifest()).byTableName; } catch (err) {
    logDegradedRead('placeAgriculture', 'manifest', err);
    return EMPTY_AGRICULTURE;
  }
  if (place.districtPadded !== null) {
    const cd = tablesByName[USDA_CD118_PROFILES.table]?.url
      ? await readKeyedRows(USDA_CD118_PROFILES, [`${place.stateFips}${place.districtPadded}`]) : NOT_LOADED;
    return buildPlaceAgriculture(place, { cdRows: cd.rows, snapRows: [], coaStateRows: [], cdCoverage: cd.coverage });
  }
  const [snap, coa] = await Promise.all([
    tablesByName[USDA_SNAP_STATE_MONTHLY.table]?.url ? readKeyedRows(USDA_SNAP_STATE_MONTHLY, [place.stateFips]) : NOT_LOADED,
    tablesByName[USDA_COA_STATE_SERIES.table]?.url ? readKeyedRows(USDA_COA_STATE_SERIES, [place.stateFips]) : NOT_LOADED,
  ]);
  return buildPlaceAgriculture(place, { cdRows: [], snapRows: snap.rows, coaStateRows: coa.rows, snapCoverage: snap.coverage, coaCoverage: coa.coverage });
}
