import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import { parseDistrictCode } from '../../../utils/districtParser.ts';
import {
  buildPlaceAgriculture,
  USDA_CD118_PROFILES,
  USDA_COA_STATE_SERIES,
  USDA_RMA_COUNTY_SUMMARY,
  USDA_SNAP_STATE_MONTHLY,
} from './placeAgriculture.ts';
import { transformPlaceDistrictDossier } from './placeDistrictDossier.ts';

const placeOf = (key: string) => {
  const parsed = parseDistrictCode(key);
  assert.ok(parsed);
  return parsed;
};

describe('place agriculture enrichment', () => {
  it('registers direct-read sorted optional lookup tables with expected key columns', () => {
    assert.equal(USDA_CD118_PROFILES.inKeyOrder, true);
    assert.equal(USDA_CD118_PROFILES.optional, true);
    assert.equal(USDA_CD118_PROFILES.keyColumn, 'cd_geoid_118');
    assert.equal(USDA_SNAP_STATE_MONTHLY.inKeyOrder, true);
    assert.equal(USDA_SNAP_STATE_MONTHLY.optional, true);
    assert.equal(USDA_SNAP_STATE_MONTHLY.keyColumn, 'state_fips');
    assert.equal(USDA_COA_STATE_SERIES.inKeyOrder, true);
    assert.equal(USDA_COA_STATE_SERIES.optional, true);
    assert.equal(USDA_COA_STATE_SERIES.keyColumn, 'state_fips');
    assert.equal(USDA_RMA_COUNTY_SUMMARY.inKeyOrder, true);
    assert.equal(USDA_RMA_COUNTY_SUMMARY.neverCopied, true);
    assert.equal(USDA_RMA_COUNTY_SUMMARY.optional, true);
  });

  it('preserves (D) disclosure suppression as text (never 0) and keeps blank_zero distinct on district pages', () => {
    const place = placeOf('IA-04');
    const result = buildPlaceAgriculture(place, {
      cdRows: [
        {
          cd_geoid_118: '1904', census_year: 2022, state_fips: '19', state_abbr: 'IA',
          district_label: 'IA-04', is_retrojected_boundary_state: false, section_group: 'farms',
          metric_code: 'farm_operations_count', metric_label: 'Farms', unit_desc: 'operations',
          value_num: 34210, value_sentinel: 'numeric', is_suppressed: false,
        },
        {
          cd_geoid_118: '1904', census_year: 2022, state_fips: '19', state_abbr: 'IA',
          district_label: 'IA-04', is_retrojected_boundary_state: false, section_group: 'livestock',
          metric_code: 'broilers_sold', metric_label: 'Broilers sold', unit_desc: 'head',
          value_num: null, value_sentinel: 'D', is_suppressed: true,
        },
        {
          cd_geoid_118: '1904', census_year: 2022, state_fips: '19', state_abbr: 'IA',
          district_label: 'IA-04', is_retrojected_boundary_state: false, section_group: 'crops',
          metric_code: 'rice_acres', metric_label: 'Rice acres', unit_desc: 'acres',
          value_num: 0, value_sentinel: 'blank_zero', is_suppressed: false,
        },
        {
          cd_geoid_118: '1904', census_year: 2022, state_fips: '19', state_abbr: 'IA',
          metric_code: 'hired_labor_workers', metric_label: 'Workers', unit_desc: 'people',
          value_num: 1120, value_sentinel: 'numeric', is_suppressed: false,
        },
        {
          cd_geoid_118: '1903', census_year: 2022, state_fips: '19', state_abbr: 'IA',
          district_label: 'IA-03', is_retrojected_boundary_state: false, section_group: 'farms',
          metric_code: 'farm_operations_count', metric_label: 'Other district', unit_desc: 'operations',
          value_num: 99999, value_sentinel: 'numeric', is_suppressed: false,
        },
      ],
      snapRows: [],
      coaStateRows: [],
    });

    assert.equal(result.tables.length, 1);
    const table = result.tables[0];
    assert.equal(table.id, 'district-agriculture');
    assert.equal(table.title, 'Farming in this congressional district');
    assert.equal(table.rows.length, 4);
    assert.match(table.scopeNote ?? '', /modeled estimates.*AL, GA, LA, NC and NY.*payroll jobs/);
    assert.equal(table.rows.find((row) => row.cells.metric === 'Hired labor payroll jobs')?.cells.unit, 'Jobs');
    const byMetric = new Map(table.rows.map((r) => [r.cells.metric, r.cells.value]));
    assert.equal(byMetric.get('Farms'), '34,210');
    assert.equal(byMetric.get('Broilers sold'), 'Withheld for privacy (D)');
    assert.equal(byMetric.get('Rice acres'), '0');
    assert.doesNotMatch(table.scopeNote ?? '', /Court-ordered redistricting/);
  });

  it('adds an explicit redistricting scope note for retrojected boundary states (AL, GA, LA, NC, NY)', () => {
    const result = buildPlaceAgriculture(placeOf('NC-01'), {
      cdRows: [
        {
          cd_geoid_118: '3701', census_year: 2022, state_fips: '37', state_abbr: 'NC',
          district_label: 'NC-01', is_retrojected_boundary_state: true, section_group: 'farms',
          metric_code: 'farm_operations_count', metric_label: 'Farms', unit_desc: 'operations',
          value_num: 4120, value_sentinel: 'numeric', is_suppressed: false,
        },
      ],
      snapRows: [],
      coaStateRows: [],
    });

    assert.match(result.tables[0].scopeNote ?? '', /Court-ordered redistricting changed this state’s congressional lines after the 118th Congress/);
  });

  it('renders state SNAP monthly average and 2002-2022 Census of Agriculture trend with methodology era disclosure', () => {
    const result = buildPlaceAgriculture(placeOf('IA'), {
      cdRows: [],
      snapRows: [
        { state_fips: '19', state_abbr: 'IA', fiscal_year: 2025, calendar_year: 2025, calendar_month: 1, program_status: 'snap_active', persons_participating: 250000, benefits_cost_usd: 45_000_000, agency_slug: 'fns' },
        { state_fips: '19', state_abbr: 'IA', fiscal_year: 2026, calendar_year: 2026, calendar_month: 7, program_status: 'snap_active', persons_participating: 260000, benefits_cost_usd: 48_000_000, agency_slug: 'fna' },
        { state_fips: '19', state_abbr: 'IA', fiscal_year: 2026, calendar_year: 2026, calendar_month: 8, program_status: 'snap_active', persons_participating: 270000, benefits_cost_usd: 52_000_000, agency_slug: 'fna' },
      ],
      coaStateRows: [
        { state_fips: '19', census_year: 2002, state_abbr: 'IA', coa_methodology_era: '2002_2007_pre_cr', metric_group: 'farms', metric_code: 'farm_operations_count', unit_desc: 'operations', value_num: 90655, value_sentinel: 'numeric', is_suppressed: false },
        { state_fips: '19', census_year: 2002, state_abbr: 'IA', coa_methodology_era: '2002_2007_pre_cr', metric_group: 'macdonald_midpoint', metric_code: 'macdonald_midpoint_acres', unit_desc: 'acres', value_num: 740, value_sentinel: 'numeric', is_suppressed: false },
        { state_fips: '19', census_year: 2022, state_abbr: 'IA', coa_methodology_era: '2012_2022_capture_recapture', metric_group: 'farms', metric_code: 'farm_operations_count', unit_desc: 'operations', value_num: 86911, value_sentinel: 'numeric', is_suppressed: false },
        { state_fips: '19', census_year: 2022, state_abbr: 'IA', coa_methodology_era: '2012_2022_capture_recapture', metric_group: 'macdonald_midpoint', metric_code: 'macdonald_midpoint_acres', unit_desc: 'acres', value_num: 1180, value_sentinel: 'numeric', is_suppressed: false },
        { state_fips: '19', census_year: 2022, state_abbr: 'IA', coa_methodology_era: '2012_2022_capture_recapture', metric_group: 'sales', metric_code: 'market_value_sold_total_usd', unit_desc: 'usd', value_num: 43_900_000_000, value_sentinel: 'numeric', is_suppressed: false },
      ],
    });

    const snapStat = result.stats.find((s) => s.label === 'SNAP food assistance');
    assert.equal(snapStat?.value, '265,000 people/mo');
    assert.equal(snapStat?.unit, '$50M/mo in benefits');
    assert.match(snapStat?.scopeNote ?? '', /FY 2026 monthly average.*Food and Nutrition Administration.*June 24, 2026/);

    const farmStat = result.stats.find((s) => s.label === 'Farms in state');
    assert.equal(farmStat?.value, '86,911');
    assert.equal(farmStat?.unit, 'midpoint 1,180 acres');

    const trend = result.tables.find((t) => t.id === 'state-agriculture-trend');
    assert.ok(trend);
    assert.equal(trend.title, 'Farming profiles, 2002 to 2022');
    assert.match(trend.scopeNote ?? '', /capture-recapture coverage adjustment in 2012/);
    assert.deepEqual(
      trend.rows.map((r) => [r.cells.year, r.cells.farms, r.cells.midpoint, r.cells.era]),
      [
        ['2002', '90,655', '740', 'Pre-2012 method'],
        ['2022', '86,911', '1,180', '2012–2022 capture-recapture'],
      ]
    );
  });

  it('titles a single-year 2022 canary profile accurately without claiming a 2002-2022 trend', () => {
    const result = buildPlaceAgriculture(placeOf('IA'), {
      cdRows: [],
      snapRows: [],
      coaStateRows: [
        { state_fips: '19', census_year: 2022, state_abbr: 'IA', coa_methodology_era: '2012_2022_capture_recapture', metric_group: 'farms', metric_code: 'farm_operations_count', unit_desc: 'operations', value_num: 86911, value_sentinel: 'numeric', is_suppressed: false },
      ],
    });
    assert.equal(result.tables[0].title, 'Farming profile, 2022');
    assert.equal(result.ddkTables[0].plainRole, 'USDA Census of Agriculture state profile (2022)');
  });

  it('discloses NAP block-grant status (never 0 SNAP recipients) for Puerto Rico', () => {
    const result = buildPlaceAgriculture(placeOf('PR'), {
      cdRows: [],
      snapRows: [
        { state_fips: '72', state_abbr: 'PR', fiscal_year: 2026, calendar_year: 2026, calendar_month: 1, program_status: 'not_applicable_nap_block_grant', persons_participating: null, benefits_cost_usd: null, agency_slug: 'fns' },
      ],
      coaStateRows: [
        { state_fips: '72', census_year: 2022, state_abbr: 'PR', coa_methodology_era: '2012_2022_capture_recapture', metric_group: 'farms', metric_code: 'farm_operations_count', unit_desc: 'operations', value_num: 7602, value_sentinel: 'numeric', is_suppressed: false },
      ],
    });

    const snapStat = result.stats.find((s) => s.label === 'SNAP food assistance');
    assert.equal(snapStat?.value, 'NAP block grant');
    assert.equal(snapStat?.numericValue, undefined);
    assert.match(snapStat?.scopeNote ?? '', /“--”/);
    assert.match(result.tables[0].scopeNote ?? '', /NAP block grant/);
  });

  it('degrades gracefully to empty sections when Wave 2B tables are absent and wires cleanly into placeDistrictDossier', () => {
    const empty = buildPlaceAgriculture(placeOf('IA-04'), { cdRows: [], snapRows: [], coaStateRows: [] });
    assert.deepEqual(empty, { tables: [], stats: [], ddkTables: [] });

    const spec = ALL_ARCHETYPES.find((a) => a.id === 'place-district');
    assert.ok(spec);
    const ag = buildPlaceAgriculture(placeOf('IA-04'), {
      cdRows: [
        {
          cd_geoid_118: '1904', census_year: 2022, state_fips: '19', state_abbr: 'IA',
          district_label: 'IA-04', is_retrojected_boundary_state: false, section_group: 'farms',
          metric_code: 'farm_operations_count', metric_label: 'Farms', unit_desc: 'operations',
          value_num: 34210, value_sentinel: 'numeric', is_suppressed: false,
        },
      ],
      snapRows: [],
      coaStateRows: [],
    });
    const dossier = transformPlaceDistrictDossier(spec, 'IA-04', 'legal', [], [], [], undefined, undefined, '2026-12-22', [], {}, ag);
    assert.ok(dossier);
    assert.ok(dossier.tables.some((t) => t.id === 'district-agriculture'));
    assert.ok(dossier.ddkTables.some((t) => t.tableName === 'usda_coa_cd118_profiles'));
  });
});
