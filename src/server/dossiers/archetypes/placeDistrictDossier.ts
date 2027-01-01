import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import { SITE_NAME } from '../../../data/siteName.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import {
  asOptionalNumber as optNum,
  asString as s,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { congressionalDay, congressOn, describeEndedCongress, NO_NEW_MEMBER_LIST } from '../../../utils/congressCalendar.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import {
  normalizeCongressionalDistrictKey,
  parseDistrictCode,
  US_STATE_BY_ABBR,
  type ParsedDistrictQuery,
} from '../../../utils/districtParser.ts';
import type { FiledTable } from '../../core/lookupFiles.ts';
import { requireReadableSource, type RawDossierRow } from '../dossierHelpers.ts';
import { readFiledRows } from '../keyedReads.ts';
import {
  buildPlaceMembersTable,
  findRepresentative,
  isFromLastCongress,
  memberName,
  PLACE_MEMBER_COLUMNS,
  selectPlaceMembers,
} from './placeMembers.ts';
import { countCoverage, isUnreadCoverage } from '../reportedValues.ts';
import {
  buildElectionTable,
  describeElectionYears,
  findElectionYears,
  type ElectionYears,
  readElectionResults,
  type PlaceElectionResult,
} from './placeElections.ts';
import {
  readPlaceAgriculture,
  type PlaceAgricultureSection,
} from './placeAgriculture.ts';

const BUILDINGS_SHOWN = 30;

const CENSUS_LABELS: Record<string, string> = {
  population: 'Population',
  median_household_income: 'Median household income',
};

/** Reads a state, a district ("NJ-05", "New Jersey 5") or a four-digit Census district code. */
function parsePlaceKey(key: string): ParsedDistrictQuery | null {
  const trimmed = key.trim();
  const geoid = trimmed.match(/^(\d{2})(\d{2})$/);
  if (!geoid) return parseDistrictCode(trimmed);
  const state = Object.entries(US_STATE_BY_ABBR).find(([, meta]) => meta.fips === geoid[1])?.[0];
  return state ? parseDistrictCode(`${state}-${trimmed}`) : null;
}

function placeKeyOf(place: ParsedDistrictQuery): string {
  return place.districtPadded ? `${place.stateAbbr}-${place.districtPadded}` : place.stateAbbr;
}

function isInPlace(place: ParsedDistrictQuery, state: string, rawDistrict: string): boolean {
  if (state.toUpperCase() !== place.stateAbbr) return false;
  if (!place.districtPadded) return true;
  return normalizeCongressionalDistrictKey(place.stateAbbr, rawDistrict)?.key === placeKeyOf(place);
}

function stateOfFips(fips: string): string {
  return Object.entries(US_STATE_BY_ABBR).find(([, meta]) => meta.fips === fips)?.[0] ?? '';
}

/** Each row belongs to its state, and to its district when it names one. */
function placeKeysOf(state: unknown, district: unknown): string[] {
  const abbr = s(state).toUpperCase();
  return [abbr, normalizeCongressionalDistrictKey(abbr, s(district))?.key ?? ''];
}

export const PLACE_CENSUS: FiledTable = {
  table: 'census_acs_congressional_district_observations',
  keyColumn: 'place',
  columns: [
    'dataset', 'vintage', 'congressional_district', 'district_geoid', 'name', 'measure', 'unit', 'estimate', 'margin_of_error',
  ],
  keysOf: (row) => placeKeysOf(stateOfFips(s(row.district_geoid).slice(0, 2)), row.congressional_district),
};

export const PLACE_ELECTIONS: FiledTable<ElectionYears> = {
  table: 'fec_election_results',
  keyColumn: 'place',
  columns: [
    'office', 'state', 'district', 'seat_term', 'stage', 'round', 'vote_basis', 'row_kind',
    'candidate_id', 'candidate_name', 'party', 'votes_raw', 'votes_status', 'votes', 'percentage_raw',
    'general_winner_raw', 'primary_winner_raw', 'footnotes', 'source_cycle',
  ],
  keysOf: (row) => placeKeysOf(row.state, row.district),
  summarize: findElectionYears,
};

export const PLACE_LEASES: FiledTable = {
  table: 'gsa_iolp_leases',
  keyColumn: 'place',
  columns: [
    'location_code', 'asset_name', 'street_address', 'city', 'state', 'rentable_square_feet_raw',
    'congressional_district', 'lease_effective_date', 'lease_expiration_date', 'snapshot_date',
  ],
  keysOf: (row) => placeKeysOf(row.state, row.congressional_district),
};

/** The members who serve now, by state. */
export const PLACE_MEMBERS: FiledTable = {
  table: 'members',
  keyColumn: 'state',
  columns: PLACE_MEMBER_COLUMNS,
  keysOf: (row) => (s(row.roster) === 'current' ? [s(row.current_term_state)] : []),
  rowsPerFile: 400,
};

function formatEstimate(row: RawDossierRow | undefined, raw: unknown): string {
  const value = optNum(raw);
  if (value === null) return 'Not reported';
  const text = Math.round(value).toLocaleString('en-US');
  return s(row?.unit).toLowerCase().includes('usd') ? `$${text}` : text;
}

/** A five-year survey ("acs5") ends in its vintage year; any other survey is just that year. */
function censusYears(rows: RawDossierRow[]): string {
  const vintage = optNum(rows[0]?.vintage);
  if (vintage === null) return '';
  return s(rows[0]?.dataset).endsWith('acs5') ? `${vintage - 4}–${vintage}` : String(vintage);
}

function buildCensusTable(rows: RawDossierRow[]): DataTableSection {
  return {
    id: 'district-demographics',
    title: 'People and income',
    subtitle: 'Census Bureau estimates for this congressional district.',
    scopeNote: censusYears(rows) ? `American Community Survey, ${censusYears(rows)}.` : undefined,
    sourceTable: 'census_acs_congressional_district_observations',
    columns: [
      { key: 'measure', label: 'Measure' },
      { key: 'estimate', label: 'Estimate', align: 'right', mono: true },
      { key: 'moe', label: 'Margin of error', align: 'right', mono: true },
    ],
    rows: rows.map((a, idx) => {
      const margin = optNum(a.margin_of_error);
      return {
        id: `acs-${idx}`,
        cells: {
          measure: CENSUS_LABELS[s(a.measure)] ?? s(a.measure).replace(/_/g, ' '),
          estimate: formatEstimate(a, a.estimate),
          moe: margin === null ? 'Not given' : `±${formatEstimate(a, margin)}`,
        },
      };
    }),
  };
}

/** One row per district, so two districts' figures never look like two figures for the state. */
function buildStateCensusTable(rows: RawDossierRow[], place: ParsedDistrictQuery): DataTableSection {
  const byDistrict = new Map<string, RawDossierRow[]>();
  for (const row of rows) {
    const key = normalizeCongressionalDistrictKey(place.stateAbbr, s(row.congressional_district))?.key;
    if (key) byDistrict.set(key, [...(byDistrict.get(key) ?? []), row]);
  }
  const measures = Array.from(new Set(rows.map((r) => s(r.measure)).filter(Boolean)));
  const districts = Array.from(byDistrict.entries()).sort(([a], [b]) => a.localeCompare(b));
  return {
    id: 'district-demographics',
    title: 'People and income, by congressional district',
    subtitle: `Census Bureau estimates for each congressional district in ${place.stateName}.`,
    scopeNote: censusYears(rows) ? `American Community Survey, ${censusYears(rows)}.` : undefined,
    sourceTable: 'census_acs_congressional_district_observations',
    totalMatches: districts.length,
    columns: [
      { key: 'district', label: 'District' },
      ...measures.map((measure) => ({
        key: measure,
        label: CENSUS_LABELS[measure] ?? measure.replace(/_/g, ' '),
        align: 'right' as const,
        mono: true,
      })),
    ],
    rows: districts.map(([key, districtRows]) => ({
      id: `acs-${key}`,
      cells: {
        district: key.endsWith('-00') ? `${place.stateAbbr} at large` : key,
        ...Object.fromEntries(
          measures.map((measure) => {
            const row = districtRows.find((r) => s(r.measure) === measure);
            return [measure, formatEstimate(row, row?.estimate)];
          })
        ),
      },
      cellDestinations: { district: { kind: 'archetype' as const, archetype: 'place-district' as const, key } },
    })),
  };
}

interface LeasedBuilding {
  name: string;
  city: string;
  locationCode: string;
  /** Size of the whole building. The source does not say how much of it is leased. */
  buildingSquareFeet: number | null;
  leaseCount: number;
  latestEnd: string;
}

interface CurrentLeases {
  leaseCount: number;
  buildings: LeasedBuilding[];
  notInEffect: number;
  undated: number;
  listDate: string;
}

function groupLeasesByBuilding(leases: RawDossierRow[]): LeasedBuilding[] {
  const byCode = new Map<string, LeasedBuilding>();
  leases.forEach((l, idx) => {
    const locationCode = s(l.location_code);
    const key = locationCode || `row-${idx}`;
    const ends = formatIsoDate(l.lease_expiration_date);
    const known = byCode.get(key);
    if (known) {
      known.leaseCount += 1;
      if (ends > known.latestEnd) known.latestEnd = ends;
      return;
    }
    byCode.set(key, {
      name: normalizeDisplayName(s(l.asset_name || l.street_address)) || 'Not named',
      city: normalizeDisplayName(s(l.city)) || 'Not reported',
      locationCode,
      buildingSquareFeet: optNum(l.rentable_square_feet_raw),
      leaseCount: 1,
      latestEnd: ends,
    });
  });
  return Array.from(byCode.values()).sort(
    (a, b) => (b.buildingSquareFeet ?? -1) - (a.buildingSquareFeet ?? -1)
  );
}

/** Keeps leases in effect on the given day; the published list also holds ended ones. */
export function selectCurrentLeases(rows: RawDossierRow[], today: string): CurrentLeases {
  const inEffect = rows.filter((l) => {
    const ends = formatIsoDate(l.lease_expiration_date);
    const starts = formatIsoDate(l.lease_effective_date);
    return (!ends || ends >= today) && (!starts || starts <= today);
  });
  return {
    leaseCount: inEffect.length,
    buildings: groupLeasesByBuilding(inEffect),
    notInEffect: rows.length - inEffect.length,
    undated: inEffect.filter((l) => !formatIsoDate(l.lease_expiration_date)).length,
    listDate: rows.map((l) => formatIsoDate(l.snapshot_date)).sort().pop() ?? '',
  };
}

function describeLeaseScope(current: CurrentLeases, today: string): string {
  const ended = current.notInEffect;
  return [
    current.buildings.length > BUILDINGS_SHOWN
      ? `Showing the ${BUILDINGS_SHOWN} largest of ${current.buildings.length.toLocaleString('en-US')} buildings.`
      : '',
    `Leases in effect on ${today}${current.listDate ? `, from the list published ${current.listDate}` : ''}.`,
    ended > 0
      ? `${ended.toLocaleString('en-US')} other ${ended === 1 ? 'lease on that list has' : 'leases on that list have'} ended or not yet started.`
      : '',
    current.undated > 0
      ? `${current.undated.toLocaleString('en-US')} ${current.undated === 1 ? 'has' : 'have'} no end date.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function buildLeaseTable(current: CurrentLeases, today: string): DataTableSection {
  return {
    id: 'district-leases',
    title: 'Buildings where the federal government rents space',
    subtitle:
      'Leases held by the General Services Administration (GSA). The size is the whole building; the list does not say how much of it is rented.',
    sourceTable: 'gsa_iolp_leases',
    totalMatches: current.buildings.length,
    scopeNote: describeLeaseScope(current, today),
    columns: [
      { key: 'building', label: 'Building' },
      { key: 'city', label: 'City' },
      { key: 'size', label: 'Building size (sq ft)', align: 'right', mono: true },
      { key: 'leases', label: 'Leases', align: 'right', mono: true },
      { key: 'ends', label: 'Last lease ends', mono: true },
    ],
    rows: current.buildings.slice(0, BUILDINGS_SHOWN).map((b, idx) => ({
      id: `gsa-${idx}`,
      cells: {
        building: b.name,
        city: b.city,
        size: b.buildingSquareFeet === null ? 'Not reported' : Math.round(b.buildingSquareFeet).toLocaleString('en-US'),
        leases: b.leaseCount.toLocaleString('en-US'),
        ends: b.latestEnd || 'Not reported',
      },
      ...(b.locationCode ? { stafferNote: `GSA location code ${b.locationCode}.` } : {}),
    })),
  };
}

function buildElectionTables(
  results: PlaceElectionResult[],
  electionYears: string,
  isDistrict: boolean
): DataTableSection[] {
  const generals = results.filter((r) => r.stage === 'general' || r.stage === 'general_runoff');
  const primaries = results.filter((r) => r.stage === 'primary' || r.stage === 'primary_runoff');
  const coverageNote = [
    electionYears ? `Years covered: ${electionYears}.` : '',
    isDistrict ? 'District lines change over time, so older results may be for a different area.' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return [
    ...(generals.length > 0
      ? [
          buildElectionTable(generals, {
            id: 'district-elections',
            title: 'General election results',
            subtitle: 'Votes for each candidate in the official results the Federal Election Commission publishes.',
            coverageNote,
          }),
        ]
      : []),
    ...(primaries.length > 0
      ? [
          buildElectionTable(primaries, {
            id: 'district-primary-elections',
            title: 'Primary election results',
            subtitle: 'Votes to choose who runs in the general election. “Advanced” means the candidate went on to it. In most states a share is of that party’s primary.',
            coverageNote,
          }),
        ]
      : []),
  ];
}

function findCensusRow(rows: RawDossierRow[], measure: string): RawDossierRow | undefined {
  return rows.find((r) => s(r.measure) === measure);
}

/** The state's total, only when every one of its districts has an estimate. */
function sumStatePopulation(rows: RawDossierRow[]): number | null {
  const values = rows.filter((r) => s(r.measure) === 'population').map((r) => optNum(r.estimate));
  if (values.length === 0 || values.some((v) => v === null)) return null;
  return values.reduce<number>((acc, v) => acc + (v ?? 0), 0);
}

function buildCensusStats(rows: RawDossierRow[], isDistrict: boolean): KeyStat[] {
  if (rows.length === 0) return [];
  const years = censusYears(rows);
  const scopeNote = years ? `Census estimate, ${years}` : 'Census estimate';
  const population = isDistrict
    ? optNum(findCensusRow(rows, 'population')?.estimate)
    : sumStatePopulation(rows);
  const stats: KeyStat[] = [
    {
      label: 'Population',
      value: population === null ? 'Not reported' : population.toLocaleString('en-US'),
      numericValue: population ?? undefined,
      unitKind: 'count',
      scopeNote,
      targetSectionId: 'district-demographics',
      plainNote: isDistrict ? 'People living in the district.' : 'People living in all the state’s districts.',
      stafferNote: 'census_acs_congressional_district_observations, measure population.',
    },
  ];
  const incomeRow = findCensusRow(rows, 'median_household_income');
  if (isDistrict && incomeRow) {
    stats.push({
      label: 'Median household income',
      value: formatEstimate(incomeRow, incomeRow.estimate),
      numericValue: optNum(incomeRow.estimate) ?? undefined,
      unitKind: 'usd',
      scopeNote,
      targetSectionId: 'district-demographics',
      plainNote: 'Half of households earn more than this and half earn less.',
      stafferNote: 'census_acs_congressional_district_observations, measure median_household_income.',
    });
  }
  return stats;
}

/** ", a Democrat," set between commas, or nothing when no party is given. */
function describeParty(party: string): string {
  if (!party) return '';
  return /^independent$/i.test(party) ? ', an independent,' : `, a ${party},`;
}

/** House elections are held in November of every even year. */
function missesLaterElection(cycle: string, today: string): boolean {
  const nextElection = Number(cycle) + 2;
  return `${nextElection}-12-01` <= today;
}

function describePlace(input: {
  title: string;
  census: RawDossierRow[];
  isDistrict: boolean;
  latestWinner?: PlaceElectionResult;
  buildingCount: number;
  leasesKnown: boolean;
  representative: RawDossierRow | null;
  today: string;
}): string {
  const { today, representative, title, census, isDistrict, latestWinner, buildingCount, leasesKnown } = input;
  const population = isDistrict
    ? optNum(findCensusRow(census, 'population')?.estimate)
    : sumStatePopulation(census);
  return [
    population === null ? `${title}.` : `${title} has about ${population.toLocaleString('en-US')} people.`,
    isDistrict && representative
      ? `Rep. ${memberName(representative)}${describeParty(s(representative.current_term_party))} ${
          isFromLastCongress(representative, today)
            ? `represented it in the House in ${describeEndedCongress(congressOn(today) - 1)}. ${NO_NEW_MEMBER_LIST}`
            : 'represents it in the House.'
        }`
      : '',
    isDistrict && latestWinner && !representative
      ? `The newest House result on ${SITE_NAME} is from ${latestWinner.cycle}, when ${latestWinner.candidate} won.${missesLaterElection(latestWinner.cycle, today) ? ' Later elections are missing.' : ''}`
      : '',
    leasesKnown && buildingCount > 0
      ? `The federal government rents space in ${buildingCount.toLocaleString('en-US')} ${buildingCount === 1 ? 'building' : 'buildings'} here.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function transformPlaceDistrictDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  acsRows: RawDossierRow[],
  fecRows: RawDossierRow[],
  leaseRows: RawDossierRow[],
  fecCoverage?: CoverageState,
  leasesCoverage?: CoverageState,
  today: string = congressionalDay(),
  memberRows: RawDossierRow[] = [],
  electionYearsHeld: ElectionYears = findElectionYears(fecRows),
  agriculture?: PlaceAgricultureSection
): LiveArchetypeDossier | null {
  const place = parsePlaceKey(key);
  if (!place) return null;
  const isDistrict = place.districtPadded !== null;

  const census = acsRows.filter((a) =>
    isInPlace(place, stateOfFips(s(a.district_geoid).slice(0, 2)), s(a.congressional_district))
  );
  const elections = readElectionResults(
    fecRows.filter((f) => {
      if (!isDistrict) return s(f.state).toUpperCase() === place.stateAbbr;
      return /^h(?:ouse)?$/i.test(s(f.office)) && isInPlace(place, s(f.state), s(f.district));
    })
  );
  const leasesHere = leaseRows.filter((l) => isInPlace(place, s(l.state), s(l.congressional_district)));
  const current = selectCurrentLeases(leasesHere, today);
  const hasAgriculture = Boolean(agriculture?.tables.length || agriculture?.stats.length);
  if (!census.length && !elections.length && !leasesHere.length && !hasAgriculture) return null;

  const title = isDistrict
    ? s(census[0]?.name).replace(/\s*\(\d+\w{2} Congress\)/i, '') || place.displayLabel
    : place.stateName;
  const electionCov = countCoverage(fecCoverage, elections.length);
  const leaseCov = countCoverage(leasesCoverage, current.leaseCount);
  const electionFmt = formatCoverageStatDisplay(electionCov);
  const leaseFmt = formatCoverageStatDisplay(leaseCov);
  const electionYears = describeElectionYears(
    electionYearsHeld,
    isDistrict ? ['house'] : ['house', 'senate', 'president']
  );
  const members = selectPlaceMembers(memberRows, place.stateAbbr, (district) =>
    isInPlace(place, place.stateAbbr, district)
  );
  const tables: DataTableSection[] = [
    ...buildPlaceMembersTable(members, today),
    ...(census.length > 0
      ? [isDistrict ? buildCensusTable(census) : buildStateCensusTable(census, place)]
      : []),
    ...buildElectionTables(elections, electionYears, isDistrict),
    ...(current.leaseCount > 0 ? [buildLeaseTable(current, today)] : []),
    ...(agriculture?.tables ?? []),
  ];

  return {
    key: placeKeyOf(place),
    archetype: 'place-district',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title,
    subtitle: isDistrict ? `Congressional district ${placeKeyOf(place)}` : 'State and its congressional districts',
    catalogSources: ['spicygov'],
    servingTable: 'census_acs_congressional_district_observations',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: describePlace({
      today,
      representative: findRepresentative(members),
      title: isDistrict ? place.displayLabel.replace("'", "’") : title,
      census,
      isDistrict,
      latestWinner: elections.find((r) => r.outcome === 'won' && r.office === 'house'),
      buildingCount: current.buildings.length,
      leasesKnown: leaseCov.state === 'complete',
    }),
    whyItMatters:
      'Puts who lives here, how they voted and which buildings the federal government rents in one place.',
    identifiersHeading: 'Geographic record',
    identifiers: [
      ...(isDistrict && s(census[0]?.district_geoid)
        ? [{ label: 'District GEOID', value: s(census[0]?.district_geoid), system: 'plain' }]
        : []),
      { label: 'State', value: place.stateAbbr, system: 'plain' },
    ],
    stats: [
      ...buildCensusStats(census, isDistrict),
      {
        label: 'Election records',
        value: electionFmt.displayValue,
        scopeNote: electionYears || electionFmt.scopeNote,
        coverage: electionCov,
        targetSectionId: elections.length > 0 ? (tables.find((t) => t.id.endsWith('elections'))?.id) : undefined,
        plainNote: 'Candidate results in general and primary elections.',
        stafferNote: 'fec_election_results, candidate rows with votes (full table read).',
      },
      {
        label: 'GSA federal leases',
        value: leaseFmt.displayValue,
        unit:
          leaseCov.state === 'complete'
            ? `in ${current.buildings.length.toLocaleString('en-US')} ${current.buildings.length === 1 ? 'building' : 'buildings'}`
            : undefined,
        scopeNote: isUnreadCoverage(leaseCov) ? leaseFmt.scopeNote : `In effect on ${today}`,
        coverage: leaseCov,
        targetSectionId: current.leaseCount > 0 ? 'district-leases' : undefined,
        plainNote: 'Leases for space the federal government rents through GSA.',
        stafferNote: 'gsa_iolp_leases by state and congressional_district (full table read).',
      },
      ...(agriculture?.stats ?? []),
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'census_acs_congressional_district_observations', plainRole: 'Census ACS congressional district statistics' },
      { tableName: 'fec_election_results', plainRole: 'Official federal election returns' },
      { tableName: 'gsa_iolp_leases', plainRole: 'GSA federal office lease inventory' },
      { tableName: 'members', plainRole: 'Current members of Congress', filterHint: `roster = 'current' AND current_term_state = '${place.stateAbbr}'` },
      ...(agriculture?.ddkTables ?? []),
    ],
  };
}

export async function buildPlaceDistrictDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const place = parsePlaceKey(key);
  if (!place) return null;
  const placeKey = placeKeyOf(place);
  const [census, elections, leases, members, agriculture] = await Promise.all([
    readFiledRows(PLACE_CENSUS, [placeKey]),
    readFiledRows(PLACE_ELECTIONS, [placeKey]),
    readFiledRows(PLACE_LEASES, [placeKey]),
    readFiledRows(PLACE_MEMBERS, [place.stateAbbr]),
    readPlaceAgriculture(place),
  ]);
  const dossier = transformPlaceDistrictDossier(
    spec,
    key,
    rollupMode,
    census.rows,
    elections.rows,
    leases.rows,
    elections.coverage,
    leases.coverage,
    undefined,
    members.rows,
    elections.summary,
    agriculture
  );
  if (!dossier) {
    requireReadableSource(census, 'Census district figures');
    requireReadableSource(elections, 'FEC election results');
    requireReadableSource(leases, 'Federal building leases');
  }
  return dossier;
}
