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

function resolveExactGraphNodeId(
  data: MultiCatalogDataCache,
  { archetype, engineGroup, key, identifiers }: LiveArchetypeDossier
): string | null {
  const xwalk = data.externalEntityIdMap;
  const rawKey = key.trim();
  const lowerKey = rawKey.toLowerCase();

  if (data.csrIndex.resolveNode(rawKey)) return rawKey;

  const tryLookup = (sys: string, val: string): string | null => {
    const norm = val.trim().toLowerCase();
    if (!norm) return null;
    const hit = xwalk?.get(`${sys}:${norm}`);
    if (hit) return hit;
    return null;
  };

  if (archetype === 'member-of-congress') {
    const hit = tryLookup('bioguide', lowerKey) ?? data.people?.byExternal?.get(lowerKey)?.id ?? null;
    if (hit) return hit;
  } else if (archetype === 'federal-judge') {
    const hit = tryLookup('fjc', lowerKey) ?? tryLookup('courtlistener_person', lowerKey);
    if (hit) return hit;
  } else if (archetype === 'pac-committee') {
    const hit = tryLookup('fec_committee', lowerKey) ?? data.orgIdByExternalId?.get(lowerKey) ?? null;
    if (hit) return hit;
  } else if (archetype === 'corporate-family' || archetype === 'hospital-research') {
    const hit =
      tryLookup('sec', lowerKey) ??
      tryLookup('sec', lowerKey.padStart(10, '0')) ??
      tryLookup('sam', lowerKey) ??
      tryLookup('ein', lowerKey.replace(/\D/g, '')) ??
      data.orgIdByExternalId?.get(lowerKey) ??
      null;
    if (hit) return hit;
  } else if (archetype === 'federal-agency') {
    const hit = tryLookup('federal_agencies', lowerKey) ?? tryLookup('federal_register_agency', lowerKey);
    if (hit) return hit;
  } else if (archetype === 'court') {
    const hit = tryLookup('courtlistener_court', lowerKey) ?? tryLookup('pacer_pcl_court', lowerKey);
    if (hit) return hit;
  } else if (archetype === 'congressional-committee') {
    const hit = tryLookup('house_committee', lowerKey) ?? data.committeeOrgIdByCode?.get(lowerKey) ?? null;
    if (hit) return hit;
  }

  // A document's identifiers can name someone else, such as a bill's sponsor.
  const ownIdentifiers = engineGroup === 'legal-policy' ? [] : identifiers;
  for (const ident of ownIdentifiers) {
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
  data: MultiCatalogDataCache,
  dossier: LiveArchetypeDossier
): LiveArchetypeDossier {
  if (dossier.archetype === 'place-district') {
    return dossier;
  }
  const resolvedNodeId = resolveExactGraphNodeId(data, dossier);
  const graphNode = resolvedNodeId ? data.csrIndex.resolveNode(resolvedNodeId) : null;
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
    ...(data.projectedAsOfDate ? { asOfDate: dossier.asOfDate ?? data.projectedAsOfDate } : {}),
    inConnectionGraph: true,
    graphNodeId: graphNode.id,
    notableTwoHopPaths: notablePaths,
    relationships: directEdges,
    destinations: profileDestinations(data, directEdges, notablePaths),
  };
}
