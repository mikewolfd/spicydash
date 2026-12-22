import type { ArchetypeSpec } from '../../data/archetypeRegistry.ts';
import type {
  EntityArchetypeId,
  RollupMode,
} from '../../types/navigation.ts';
import type { LiveArchetypeDossier } from '../../types/entities.ts';
import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../../utils/displayNormalization.ts';
import { profileDestinations } from '../graph/graphIndexBuilders.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';

export interface ArchetypeDossierContext {
  spec: ArchetypeSpec;
  archetype: EntityArchetypeId;
  key: string;
  rollupMode: RollupMode;
  data: MultiCatalogDataCache;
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
    subtitle: `No matching ${spec.label.toLowerCase()} record found`,
    notFound: true,
    suggestedSearchQuery: key || undefined,
    catalogSources: spec.catalogs,
    servingTable: spec.servingTable,
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    conflictCount: 0,
    plainSummary: `No ${spec.label.toLowerCase()} record matched "${displayKey}" in the currently loaded federal catalog snapshot.`,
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

export function attachGraphConnectionsToDossier(
  data: MultiCatalogDataCache,
  dossier: LiveArchetypeDossier
): LiveArchetypeDossier {
  if (dossier.archetype === 'place-district') {
    return dossier;
  }
  const graphNode = data.csrIndex.resolveNode(dossier.key);
  if (!graphNode) {
    return dossier;
  }
  const directEdges = data.edges
    .filter((e) => e.subjectId === graphNode.id || e.objectId === graphNode.id)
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
    inConnectionGraph: true,
    graphNodeId: graphNode.id,
    notableTwoHopPaths: notablePaths,
    relationships: directEdges,
    destinations: profileDestinations(data, directEdges, notablePaths),
  };
}
