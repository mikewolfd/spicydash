import type { ArchetypeSpec } from '../../data/archetypeRegistry.ts';
import type {
  EntityArchetypeId,
  RollupMode,
} from '../../types/navigation.ts';
import type { LiveArchetypeDossier, ShowOpening } from '../../types/entities.ts';
import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../../utils/displayNormalization.ts';
import { edgesOfRecord } from '../../utils/edgeLookup.ts';
import { getRecordTypeLabel } from '../../data/recordTypeLabels.ts';
import { profileDestinations } from '../graph/graphIndexBuilders.ts';
import type { RecordDirectory } from '../graph/recordDirectory.ts';
import { isDirectoryRecordType, resolveExactEntityId } from './exactEntityIds.ts';

export interface ArchetypeDossierContext {
  spec: ArchetypeSpec;
  archetype: EntityArchetypeId;
  key: string;
  rollupMode: RollupMode;
  data: RecordDirectory;
  showOpening?: ShowOpening;
}

export type ArchetypeDossierBuilder = (
  ctx: ArchetypeDossierContext
) => Promise<LiveArchetypeDossier>;

export function buildNotFoundDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): LiveArchetypeDossier {
  const displayKey = key || 'Unspecified record';
  return {
    key: displayKey,
    archetype: spec.id,
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: displayKey,
    subtitle: `No matching ${getRecordTypeLabel(spec.id, 1)} found`,
    notFound: true,
    suggestedSearchQuery: key || undefined,
    catalogSources: spec.catalogs,
    servingTable: spec.servingTable,
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    conflictCount: 0,
    plainSummary: `We found no ${getRecordTypeLabel(spec.id, 1)} for “${displayKey}”. Check the spelling or number, or search by name.`,
    whyItMatters: '',
    identifiersHeading: 'Requested record',
    identifiers: [{ label: 'Lookup key', value: displayKey, system: 'plain' }],
    stats: [],
    relationships: [],
    tables: [],
    ddkTables: [
      {
        tableName: spec.servingTable,
        plainRole: `${spec.label} serving table`,
        filterHint: `Search for '${displayKey.replace(/'/g, '')}'`,
      },
    ],
  };
}

const MAX_CANDIDATE_ROWS = 100;
/** Table ID the interface can use to recognise a "which one did you mean?" page. */
export const CANDIDATE_MATCHES_TABLE_ID = 'possible-matches';

/** Pages that list records with one name describe nobody, so they have no relationships. */
const CHOICE_TABLE_IDS = new Set([CANDIDATE_MATCHES_TABLE_ID, 'same-name-choices']);

export interface CandidateMatch {
  key: string;
  archetype?: EntityArchetypeId;
  name: string;
  detail: string;
}

/**
 * Several records share the requested name or number, so the reader picks one.
 * Opening the first match would show one record's facts under another's name.
 */
export function buildCandidateMatchesDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  candidates: CandidateMatch[],
  detailLabel: string
): LiveArchetypeDossier {
  const noun = getRecordTypeLabel(spec.id, 2);
  const total = candidates.length.toLocaleString('en-US');
  const shown = candidates.slice(0, MAX_CANDIDATE_ROWS);
  return {
    key,
    archetype: spec.id,
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: `Several ${noun} match “${key}”`,
    subtitle: `${total} possible matches`,
    suggestedSearchQuery: key,
    catalogSources: spec.catalogs,
    servingTable: spec.servingTable,
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    conflictCount: 0,
    plainSummary: `“${key}” matches ${total} different ${noun}. Choose the one you want.`,
    whyItMatters: '',
    identifiers: [],
    stats: [],
    relationships: [],
    tables: [
      {
        id: CANDIDATE_MATCHES_TABLE_ID,
        title: 'Choose a record',
        subtitle: `These ${noun} share the name or number you asked for. Select one to open it.`,
        totalMatches: candidates.length,
        scopeNote:
          candidates.length > shown.length
            ? `Showing the first ${shown.length.toLocaleString('en-US')} of ${total}. Search with more detail to narrow the list.`
            : undefined,
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'detail', label: detailLabel },
        ],
        rows: shown.map((candidate) => ({
          id: `match-${candidate.key}`,
          cells: { name: candidate.name, detail: candidate.detail || 'Not reported' },
          cellDestinations: {
            name: {
              kind: 'archetype',
              archetype: candidate.archetype ?? spec.id,
              key: candidate.key,
              label: `Open ${candidate.name}`,
            },
          },
        })),
      },
    ],
    ddkTables: [],
  };
}

function resolveExactGraphNodeId(
  data: RecordDirectory,
  archetype: EntityArchetypeId,
  key: string,
  identifiers: LiveArchetypeDossier['identifiers'] = []
): string | null {
  const directNode = data.csrIndex.getNodeById(key.trim());
  if (directNode) return directNode.id;

  const keyHit = resolveExactEntityId(data, archetype, key);
  if (keyHit) return keyHit;

  const tryLookup = (sys: string, val: string): string | null => {
    const norm = val.trim().toLowerCase();
    return (norm && data.externalEntityIdMap?.get(`${sys}:${norm}`)) || null;
  };

  if (!isDirectoryRecordType(archetype)) return null;
  for (const ident of identifiers) {
    const val = (ident.value ?? '').trim();
    if (!val) continue;
    const lbl = (ident.label ?? '').toLowerCase();
    const sys = (ident.system ?? '').toLowerCase();
    let hit: string | null = null;
    if (lbl.includes('bioguide') || sys === 'bioguide') hit = tryLookup('bioguide', val);
    else if (lbl.includes('fjc')) hit = tryLookup('fjc', val);
    else if (lbl.includes('courtlistener')) {
      hit =
        archetype === 'court'
          ? tryLookup('courtlistener_court', val)
          : tryLookup('courtlistener_person', val);
    } else if (lbl.includes('fec candidate') || sys === 'fec_candidate') {
      hit = tryLookup('fec_candidate', val);
    } else if (lbl.includes('fec committee') || sys === 'fec_committee') {
      hit = tryLookup('fec_committee', val);
    } else if (lbl.includes('cik') || sys === 'sec_cik') {
      hit = tryLookup('sec', val) ?? tryLookup('sec', val.padStart(10, '0'));
    } else if (lbl.includes('uei') || sys === 'sam_uei') {
      hit = tryLookup('sam', val);
    } else if (lbl.includes('ein') || sys === 'ein') {
      hit = tryLookup('ein', val.replace(/\D/g, ''));
    } else if (lbl.includes('ipeds')) {
      hit = tryLookup('ipeds_unitid', val);
    } else if (lbl.includes('opeid')) {
      hit = tryLookup('opeid', val);
    }
    if (hit) return hit;
  }

  return null;
}

export function attachGraphConnectionsToDossier(
  data: RecordDirectory,
  dossier: LiveArchetypeDossier
): LiveArchetypeDossier {
  if (dossier.archetype === 'place-district' || CHOICE_TABLE_IDS.has(dossier.tables[0]?.id)) {
    return dossier;
  }
  const resolvedNodeId = resolveExactGraphNodeId(
    data,
    dossier.archetype,
    dossier.key,
    dossier.identifiers
  );
  const graphNode = resolvedNodeId ? data.csrIndex.getNodeById(resolvedNodeId) : null;
  if (!graphNode) {
    return dossier;
  }
  const directEdges = edgesOfRecord(data.edges, graphNode.id)
    .sort((a, b) => (b.validFrom || '').localeCompare(a.validFrom || ''))
    .slice(0, 40)
    .map((e) => ({
      ...e,
      subjectLabel: normalizeDisplayName(e.subjectLabel),
      objectLabel: normalizeDisplayName(e.objectLabel),
      roleDetail: cleanRoleDetail(e.roleDetail),
    }));
  const notablePaths = data.csrIndex.getNotableTwoHopConnections(graphNode.id, 6);
  return {
    ...dossier,
    ...(data.projectedAsOfDate ? { asOfDate: dossier.asOfDate ?? data.projectedAsOfDate } : {}),
    inConnectionGraph: true,
    graphNodeId: graphNode.id,
    notableTwoHopPaths: notablePaths,
    relationships: directEdges,
    destinations: profileDestinations(data, directEdges, notablePaths),
  };
}
