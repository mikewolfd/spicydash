import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
  } from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  normalizeCongressionalDistrictKey,
  parseDistrictCode,
  US_STATE_BY_ABBR,
} from '../../../utils/districtParser.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

function formatPlaceFecOffice(officeRaw: string, distRaw: string): string {
  const o = officeRaw.trim().toLowerCase();
  if (o === 'h' || o === 'house') {
    const dClean = distRaw.replace(/^0+/, '');
    return dClean && /^\d+$/.test(dClean) ? `U.S. House (District ${dClean})` : 'U.S. House (At-Large)';
  }
  if (o === 's' || o === 'senate') return 'U.S. Senate';
  if (o === 'p' || o === 'president') return 'President';
  return normalizeDisplayName(officeRaw) || 'Federal office';
}

function buildPlaceDistrictTables(
  acsMatches: RawDossierRow[],
  fecMatches: RawDossierRow[],
  leaseMatches: RawDossierRow[],
  fecCoverage?: CoverageState,
  leasesCoverage?: CoverageState
): DataTableSection[] {
  const tables: DataTableSection[] = [];

  if (acsMatches.length > 0) {
    tables.push({
      id: 'district-demographics',
      title: 'Census American Community Survey (ACS) indicators',
      subtitle: 'Official Census Bureau demographic and economic estimates for this congressional district.',
      sourceTable: 'census_acs_congressional_district_observations',
      coverage: { state: 'complete', count: acsMatches.length },
      columns: [
        { key: 'measure', label: 'Census indicator' },
        { key: 'vintage', label: 'ACS vintage', mono: true },
        { key: 'estimate', label: 'Estimate', align: 'right', mono: true },
        { key: 'moe', label: 'Margin of error', align: 'right', mono: true },
      ],
      rows: acsMatches.slice(0, 40).map((a, idx) => ({
        id: `acs-${idx}`,
        cells: {
          measure: s(a.measure).replace(/_/g, ' '),
          vintage: s(a.vintage) || '—',
          estimate: s(a.unit).toLowerCase().includes('usd')
            ? formatUsdCompact(n(a.estimate))
            : n(a.estimate).toLocaleString('en-US'),
          moe: n(a.margin_of_error) ? `±${n(a.margin_of_error).toLocaleString('en-US')}` : '—',
        },
      })),
    });
  }

  const generalMatches = fecMatches.filter((f) => {
    const st = s(f.stage).toLowerCase();
    return !st || st === 'general' || st === 'general_runoff';
  });
  const primaryMatches = fecMatches.filter((f) => {
    const st = s(f.stage).toLowerCase();
    return st === 'primary' || st === 'primary_runoff';
  });

  const formatStage = (raw: string): string => {
    const lower = raw.trim().toLowerCase();
    if (lower === 'general_runoff') return 'General runoff';
    if (lower === 'primary_runoff') return 'Primary runoff';
    if (lower === 'primary') return 'Primary';
    return 'General';
  };

  if (generalMatches.length > 0) {
    tables.push({
      id: 'district-elections',
      title: 'General election results (FEC)',
      subtitle: 'Certified federal general-election candidate vote totals and shares (primaries listed separately below).',
      sourceTable: 'fec_election_results',
      totalMatches: generalMatches.length,
      scopeNote:
        generalMatches.length > 40
          ? `Showing 40 most recent or top general-election results of ${generalMatches.length.toLocaleString('en-US')} total.`
          : undefined,
      coverage: fecCoverage,
      columns: [
        { key: 'cycle', label: 'Cycle', mono: true },
        { key: 'stage', label: 'Stage' },
        { key: 'office', label: 'Office' },
        { key: 'candidate', label: 'Candidate' },
        { key: 'party', label: 'Party' },
        { key: 'votes', label: 'Votes', align: 'right', mono: true },
        { key: 'pct', label: 'Share', align: 'right', mono: true },
      ],
      rows: generalMatches.slice(0, 40).map((f, idx) => ({
        id: `fec-gen-${idx}`,
        cells: {
          cycle: s(f.source_cycle) || '—',
          stage: formatStage(s(f.stage)),
          office: formatPlaceFecOffice(s(f.office), s(f.district)),
          candidate: `${normalizeDisplayName(s(f.candidate_name))}${s(f.general_winner_raw) ? ' ★' : ''}`,
          party: s(f.party) || '—',
          votes: n(f.votes).toLocaleString('en-US'),
          pct: s(f.percentage_raw) || '—',
        },
      })),
    });
  }

  if (primaryMatches.length > 0) {
    tables.push({
      id: 'district-primary-elections',
      title: 'Primary election results (FEC)',
      subtitle: 'Certified federal primary and primary-runoff candidate vote totals, kept separate from general elections.',
      sourceTable: 'fec_election_results',
      totalMatches: primaryMatches.length,
      scopeNote:
        primaryMatches.length > 40
          ? `Showing 40 most recent or top primary results of ${primaryMatches.length.toLocaleString('en-US')} total.`
          : undefined,
      coverage: fecCoverage,
      columns: [
        { key: 'cycle', label: 'Cycle', mono: true },
        { key: 'stage', label: 'Stage' },
        { key: 'office', label: 'Office' },
        { key: 'candidate', label: 'Candidate' },
        { key: 'party', label: 'Party' },
        { key: 'votes', label: 'Votes', align: 'right', mono: true },
        { key: 'pct', label: 'Share', align: 'right', mono: true },
      ],
      rows: primaryMatches.slice(0, 40).map((f, idx) => ({
        id: `fec-pri-${idx}`,
        cells: {
          cycle: s(f.source_cycle) || '—',
          stage: formatStage(s(f.stage)),
          office: formatPlaceFecOffice(s(f.office), s(f.district)),
          candidate: `${normalizeDisplayName(s(f.candidate_name))}${s(f.primary_winner_raw) ? ' ★' : ''}`,
          party: s(f.party) || '—',
          votes: n(f.votes).toLocaleString('en-US'),
          pct: s(f.percentage_raw) || '—',
        },
      })),
    });
  }

  if (leaseMatches.length > 0) {
    tables.push({
      id: 'district-leases',
      title: 'GSA federal office leases',
      subtitle: 'Largest federally leased facilities in this state or district.',
      sourceTable: 'gsa_iolp_leases',
      totalMatches: leaseMatches.length,
      scopeNote:
        leaseMatches.length > 30
          ? `Showing 30 largest of ${leaseMatches.length.toLocaleString('en-US')} total GSA leases.`
          : undefined,
      coverage: leasesCoverage,
      columns: [
        { key: 'location', label: 'Location code', mono: true },
        { key: 'city', label: 'City and facility' },
        { key: 'type', label: 'Asset type' },
        { key: 'rsf', label: 'Square feet', align: 'right', mono: true },
      ],
      rows: leaseMatches.slice(0, 30).map((l, idx) => ({
        id: `gsa-${idx}`,
        cells: {
          location: s(l.location_code) || '—',
          city:
            [normalizeDisplayName(s(l.city)), normalizeDisplayName(s(l.asset_name || l.street_address))]
              .filter(Boolean)
              .join(' · ') || '—',
          type: normalizeDisplayName(s(l.asset_type)) || 'Office lease',
          rsf: n(l.rentable_square_feet_raw) > 0 ? Math.round(n(l.rentable_square_feet_raw)).toLocaleString('en-US') : '—',
        },
      })),
    });
  }

  return tables;
}

export function transformPlaceDistrictDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  acsRows: RawDossierRow[],
  fecRows: RawDossierRow[],
  leaseRows: RawDossierRow[],
  fecCoverage?: CoverageState,
  leasesCoverage?: CoverageState
): LiveArchetypeDossier | null {
  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();
  const parsed = parseDistrictCode(trimmed);
  const stateCodeParam = parsed?.stateAbbr || '';
  const stateNameLower = parsed?.stateName.toLowerCase() || '';
  const distParam = parsed?.districtPadded ? parsed.districtPadded.replace(/^0+/, '') || '0' : '';

  const acsMatches = acsRows.filter((a) => {
    const nm = s(a.name).toLowerCase();
    const geoid = s(a.district_geoid).toLowerCase();
    const rowDist = s(a.congressional_district).replace(/^0+/, '') || '0';
    if (geoid && geoid === lower) return true;
    if (nm === lower) return true;
    if (stateNameLower) {
      const stateHit = nm.endsWith(`, ${stateNameLower}`) || nm === stateNameLower;
      if (!stateHit) return false;
      if (distParam) {
        return rowDist === distParam || (distParam === '0' && /at large|district \(at large\)/i.test(nm));
      }
      return true;
    }
    return lower.length >= 6 && nm.includes(lower);
  });

  const fecMatches = fecRows
    .filter((f) => {
      const rowKind = s(f.row_kind).toLowerCase();
      if (rowKind && rowKind !== 'candidate') return false;
      const cand = s(f.candidate_name);
      if (!cand || /^total|scattering|write-?in|none of these|over ?votes|under ?votes/i.test(cand)) {
        return false;
      }
      if (stateCodeParam && s(f.state).toUpperCase() === stateCodeParam) {
        if (!distParam) return true;
        const rowDist = s(f.district).replace(/^0+/, '') || '0';
        return rowDist === distParam;
      }
      return false;
    })
    .sort((a, b) => n(b.source_cycle) - n(a.source_cycle) || n(b.votes) - n(a.votes));

  const leaseState = stateCodeParam;
  const targetDistrictKey =
    parsed?.stateAbbr && parsed?.districtPadded
      ? `${parsed.stateAbbr}-${parsed.districtPadded}`
      : '';
  const leaseMatches = leaseState
    ? leaseRows
        .filter((l) => {
          const rowState = s(l.state).toUpperCase();
          if (rowState !== leaseState) return false;
          if (targetDistrictKey) {
            const rawDist = s(l.congressional_district);
            if (!rawDist) return false;
            const norm = normalizeCongressionalDistrictKey(rowState, rawDist);
            if (!norm) return false;
            return norm.key === targetDistrictKey;
          }
          return true;
        })
        .sort((a, b) => n(b.rentable_square_feet_raw) - n(a.rentable_square_feet_raw))
    : [];

  if (!acsMatches.length && !fecMatches.length && !leaseMatches.length) return null;

  const stateFull = (stateCodeParam && US_STATE_BY_ABBR[stateCodeParam]?.name) || parsed?.stateName || '';
  const title = distParam
    ? s(acsMatches[0]?.name) || (stateFull ? `${stateFull} Congressional District ${distParam}` : trimmed.toUpperCase())
    : stateFull || s(acsMatches[0]?.name) || trimmed.toUpperCase();

  const effFecCov: CoverageState =
    fecCoverage?.state === 'partial_sample' || fecCoverage?.state === 'failed' || fecCoverage?.state === 'not_loaded'
      ? fecCoverage
      : fecMatches.length > 0
        ? { state: 'complete', count: fecMatches.length }
        : { state: 'confirmed_empty' };
  const effLeaseCov: CoverageState =
    leasesCoverage?.state === 'partial_sample' || leasesCoverage?.state === 'failed' || leasesCoverage?.state === 'not_loaded'
      ? leasesCoverage
      : leaseMatches.length > 0
        ? { state: 'complete', count: leaseMatches.length }
        : { state: 'confirmed_empty' };

  const fecFmt = formatCoverageStatDisplay(effFecCov);
  const leaseFmt = formatCoverageStatDisplay(effLeaseCov);

  const tables = buildPlaceDistrictTables(acsMatches, fecMatches, leaseMatches, effFecCov, effLeaseCov);
  const totalSqft = leaseMatches.reduce((acc, l) => acc + n(l.rentable_square_feet_raw), 0);

  return {
    key: parsed ? (parsed.districtPadded ? `${parsed.stateAbbr}-${parsed.districtPadded}` : parsed.stateAbbr) : trimmed,
    archetype: 'place-district',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title,
    subtitle: 'Congressional district and state federal footprint',
    catalogSources: ['spicygov'],
    servingTable: 'census_acs_congressional_district_observations',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `Federal geographic profile for ${title}, combining ${acsMatches.length} Census ACS indicators, ${fecMatches.length} federal election candidate results, and ${leaseMatches.length} active GSA office leases${totalSqft > 0 ? ` totaling ${Math.round(totalSqft).toLocaleString('en-US')} sq ft` : ''}.`,
    whyItMatters:
      'Connects local Census demographics, federal election outcomes, and physical federal real estate footprint in one place.',
    identifiersHeading: 'Geographic record',
    identifiers: [
      ...(s(acsMatches[0]?.district_geoid)
        ? [{ label: 'District GEOID', value: s(acsMatches[0]?.district_geoid), system: 'plain' }]
        : []),
      ...(leaseState ? [{ label: 'State', value: leaseState, system: 'plain' }] : []),
    ],
    stats: [
      {
        label: 'Census indicators',
        value: acsMatches.length.toLocaleString('en-US'),
        coverage: acsMatches.length > 0 ? { state: 'complete', count: acsMatches.length } : { state: 'confirmed_empty' },
        targetSectionId: acsMatches.length > 0 ? 'district-demographics' : undefined,
        plainNote: 'ACS demographic and economic metrics.',
        stafferNote: 'census_acs_congressional_district_observations (full table read).',
      },
      {
        label: 'Election records',
        value: fecFmt.displayValue,
        scopeNote: fecFmt.scopeNote,
        coverage: effFecCov,
        targetSectionId: fecMatches.length > 0 ? 'district-elections' : undefined,
        plainNote: 'Federal candidate vote rows matched across the full election results table.',
        stafferNote: 'fec_election_results (full table read).',
      },
      {
        label: 'GSA federal leases',
        value: leaseFmt.displayValue,
        unit: effLeaseCov.state === 'complete' && totalSqft > 0 ? `${Math.round(totalSqft).toLocaleString('en-US')} sq ft` : undefined,
        scopeNote: leaseFmt.scopeNote,
        coverage: effLeaseCov,
        targetSectionId: leaseMatches.length > 0 ? 'district-leases' : undefined,
        plainNote: 'Federally leased office buildings across the full GSA lease inventory.',
        stafferNote: 'gsa_iolp_leases (full table read).',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'census_acs_congressional_district_observations', plainRole: 'Census ACS congressional district statistics' },
      { tableName: 'fec_election_results', plainRole: 'Official federal election returns' },
      { tableName: 'gsa_iolp_leases', plainRole: 'GSA federal office lease inventory' },
    ],
  };
}

export async function buildPlaceDistrictDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [acsSlice, fecSlice, leasesSlice] = await Promise.all([
    readCachedDossierSlice(
      'census_acs_congressional_district_observations',
      ['vintage', 'state_code', 'congressional_district', 'district_geoid', 'name', 'measure', 'unit', 'estimate', 'margin_of_error'],
      2000
    ),
    readCachedDossierSlice(
      'fec_election_results',
      ['office', 'state', 'district', 'stage', 'row_kind', 'candidate_name', 'party', 'votes', 'percentage_raw', 'general_winner_raw', 'primary_winner_raw', 'source_cycle'],
      120000,
      false
    ),
    readCachedDossierSlice(
      'gsa_iolp_leases',
      ['location_code', 'asset_name', 'street_address', 'city', 'state', 'rentable_square_feet_raw', 'congressional_district', 'asset_type'],
      10000
    ),
  ]);

  return transformPlaceDistrictDossier(
    spec,
    key,
    rollupMode,
    acsSlice.rows,
    fecSlice.rows,
    leasesSlice.rows,
    fecSlice.coverage,
    leasesSlice.coverage
  );
}
