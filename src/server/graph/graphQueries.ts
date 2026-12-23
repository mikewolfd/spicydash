import type {
  CivicDestination,
  EntityArchetypeId,
} from '../../types/navigation.ts';
import type {
  AtlasConceptHit,
  ConflictTriangleItem,
  GraphNeighborhoodAnalysis,
  GraphPathResult,
  LifecycleTimelineItem,
  PopularActLineageItem,
} from '../../types/graph.ts';
import {
  normalizeEntityMatchText,
  resolveEntityGraphMatch,
} from '../../utils/entityGraphMatching.ts';
import { findAgencyRecord } from '../../utils/federalAgencyMatching.ts';
import { formatRelationshipLabel } from '../../utils/formatters.ts';
import {
  AGENCY_REORGANIZATION_LABEL,
  countConflictRecords,
  extractConflictTriangles,
  UNLISTED_AGENCY,
} from '../../utils/graphKernel.ts';
import { mergeCompatiblePopularActRows } from '../../utils/popularActsMerge.ts';
import { distinctKeys } from '../dashboardSources.ts';
import {
  pageOfRelationshipSet,
  type EntityRelationshipSet,
  type RelationshipPage,
} from '../../utils/relationshipPages.ts';
import {
  directoryDestination,
  profileDestinations,
  uniqueCommitteeByName,
  type DestinationDirectory,
} from './graphIndexBuilders.ts';
import { isDirectoryRecordType, resolveExactEntityId } from '../dossiers/exactEntityIds.ts';
import { edgesOfRecord } from '../../utils/edgeLookup.ts';
import { getMultiCatalogData } from './graphStore.ts';
import type { MultiCatalogDataCache } from './graphTypes.ts';

/**
 * The directory record a page is about. An official ID is read by the record type's own numbering
 * systems, because one number can be a judge in one system and a company in another.
 */
export function resolveRelationshipOwner(
  data: MultiCatalogDataCache,
  archetype: EntityArchetypeId,
  key: string
): { canonicalId?: string; entityTitle: string } {
  if (archetype === 'federal-agency' || data.agencyByOrg.has(key)) {
    const agency = data.agencyByOrg.get(key) ?? findAgencyRecord(data.agencies, key);
    if (agency) {
      return { canonicalId: data.agencyOrg.get(agency.resource_iri), entityTitle: agency.name };
    }
  }
  if (archetype === 'congressional-committee') {
    const committee =
      data.committees.lookup(key) ??
      uniqueCommitteeByName(data.congressionalCommittees, normalizeEntityMatchText(key));
    if (committee) {
      return {
        canonicalId: data.committeeOrgIdByCode.get(committee.system_code.toLowerCase()),
        entityTitle: committee.name,
      };
    }
  }
  const node = data.csrIndex.getNodeById(key);
  const id =
    node?.id ??
    (data.orgMetaById.has(key) ? key : undefined) ??
    data.people.byId.get(key.toLowerCase())?.id ??
    resolveExactEntityId(data, archetype, key) ??
    undefined;
  if (!id) return { canonicalId: undefined, entityTitle: key };
  return {
    canonicalId: id,
    entityTitle:
      data.people.byId.get(id)?.name ?? data.orgMetaById.get(id)?.canonicalName ?? node?.label ?? key,
  };
}

export async function getEntityRelationshipSet(
  archetype: EntityArchetypeId,
  rawKey: string
): Promise<EntityRelationshipSet> {
  const data = await getMultiCatalogData();
  const key = rawKey.trim().slice(0, 1024);
  const { canonicalId, entityTitle } = resolveRelationshipOwner(data, archetype, key);

  // A bill, rule or place has no relationships of its own, and its key is not a name to search for.
  const canMatchByName = !canonicalId && isDirectoryRecordType(archetype) && !/^\d+$/.test(key);
  const match = canMatchByName
    ? resolveEntityGraphMatch(data.edges, key, { maxRows: Number.MAX_SAFE_INTEGER })
    : null;
  const edges = match?.edges ?? (canonicalId ? edgesOfRecord(data.edges, canonicalId) : []);
  const ids = new Set(edges.flatMap((e) => [e.subjectId, e.objectId]));
  return {
    canonicalId,
    entityTitle,
    edges,
    degrees: Object.fromEntries([...ids].map((id) => [id, data.csrIndex.resolveNode(id)?.degree ?? 0])),
    destinations: profileDestinations(data, edges, []),
    ...(match?.candidates.length
      ? { candidates: match.candidates.map((c) => ({ ...c, destination: directoryDestination(data, c.id) })) }
      : {}),
  };
}

export async function getEntityRelationshipsPage(params: {
  archetype: EntityArchetypeId;
  key: string;
  q?: string;
  role?: string;
  page?: number;
  pageSize?: number;
}): Promise<RelationshipPage> {
  const set = await getEntityRelationshipSet(params.archetype, params.key);
  return pageOfRelationshipSet(set, params.key.trim().slice(0, 1024), params);
}

export async function getGraphSummary() {
  const data = await getMultiCatalogData();
  const relEntries = Object.entries(data.relationshipCounts).sort((a, b) => b[1] - a[1]);

  let demoFrom = {
    id: 'urn:ref:federal-register-agency:145',
    label: 'Environmental Protection Agency',
  };
  let demoTo = {
    id: 'urn:ref:federal-register-agency:180',
    label: 'Federal Energy Regulatory Commission',
  };
  const topNodes = data.csrIndex.searchNodes('', 12);
  for (const candidate of topNodes) {
    const twoHops = data.csrIndex.getNotableTwoHopConnections(candidate.id, 3);
    const readableHit = twoHops.find((p) => p.target.label && p.via.label);
    if (readableHit) {
      demoFrom = { id: candidate.id, label: candidate.label };
      demoTo = { id: readableHit.target.id, label: readableHit.target.label };
      break;
    }
  }

  return {
    catalogs: data.statuses,
    totalEdges: data.edges.length,
    nodeCount: data.csrIndex.nodeCount,
    indexBuildTimeMs: data.csrIndex.buildTimeMs,
    conflictEdgeCount: data.conflictEdgeCount,
    relationshipTypes: relEntries.map(([type, count]) => ({
      type,
      label: formatRelationshipLabel(type),
      count,
    })),
    identifierGrammarCount: data.identifierDefinitions.length,
    agencyCount: data.agencies.length,
    agencyAliasCount: data.agencyAliases.length,
    popularActCount: data.popularActs.length,
    atlasSchemeCount: data.atlasSchemes.length,
    atlasConceptCount: data.atlasConcepts.length,
    atlasRelationCount: data.atlasRelations.length,
    witnessDecisionCount: data.witnessDecisions.length,
    lifecycleEventCount: data.lifecycleEvents.length,
    redirectCount: data.entityRedirects.length,
    demoPathPair: { from: demoFrom, to: demoTo },
  };
}

/** Page for each record named in a graph answer, by record ID. `kind: 'none'` means it has no page. */
export interface NodeDestinations {
  destinations: Record<string, CivicDestination>;
}

export function pathDestinations(
  data: DestinationDirectory,
  path: Pick<GraphPathResult, 'edges'>
): NodeDestinations['destinations'] {
  const ids = new Set(path.edges.flatMap((edge) => [edge.subjectId, edge.objectId]));
  return Object.fromEntries(Array.from(ids, (id) => [id, directoryDestination(data, id)]));
}

export function neighborhoodDestinations(
  data: DestinationDirectory,
  analysis: Pick<GraphNeighborhoodAnalysis, 'strongestLinks' | 'keystoneBridges'>
): NodeDestinations['destinations'] {
  const nodes = [
    ...analysis.strongestLinks.flatMap((link) => [link.target, ...link.bridges]),
    ...analysis.keystoneBridges.flatMap((bridge) => [bridge.node, ...bridge.topConnections]),
  ];
  return Object.fromEntries(nodes.map(({ id }) => [id, directoryDestination(data, id)]));
}

export async function queryGraphPath(
  rawFrom: string,
  rawTo: string,
  maxHops = 4
): Promise<GraphPathResult & NodeDestinations> {
  const data = await getMultiCatalogData();
  const fromQuery = rawFrom.trim().slice(0, 120);
  const toQuery = rawTo.trim().slice(0, 120);

  if (!fromQuery || !toQuery) {
    return {
      fromId: fromQuery,
      fromLabel: fromQuery,
      toId: toQuery,
      toLabel: toQuery,
      found: false,
      hopCount: 0,
      edges: [],
      destinations: {},
      note: 'Enter two people or organizations to check how they connect.',
    };
  }

  const path = data.csrIndex.findBidirectionalShortestPath(fromQuery, toQuery, maxHops);
  return { ...path, destinations: pathDestinations(data, path) };
}

export async function queryGraphNeighborhood(
  rawKey: string,
  maxLinks = 12,
  maxKeystones = 6
): Promise<GraphNeighborhoodAnalysis & NodeDestinations> {
  const data = await getMultiCatalogData();
  const key = rawKey.trim().slice(0, 160);
  const analysis = data.csrIndex.analyzeNeighborhood(key, { maxLinks, maxKeystones });
  return { ...analysis, destinations: neighborhoodDestinations(data, analysis) };
}

/** Rows a caller may ask for. The public routes apply their own, smaller limits. */
const MAX_QUERY_ROWS = 50_000;

function clampRows(limit: number): number {
  return Math.max(1, Math.min(MAX_QUERY_ROWS, limit));
}

export async function queryConflictTriangles(
  kindFilter = 'all',
  limit = 40
): Promise<{ totalConflicts: number; items: ConflictTriangleItem[] }> {
  const data = await getMultiCatalogData();
  const items = extractConflictTriangles(data.edges, clampRows(limit), kindFilter);
  return {
    totalConflicts: countConflictRecords(data.edges, kindFilter),
    items: items.map((item) => ({
      ...item,
      subjectDestination: directoryDestination(data, item.officialId),
      objectDestination: directoryDestination(data, item.organizationId),
    })),
  };
}

export async function queryLivingLawLineage(
  rawQuery: string,
  limit = 30
): Promise<{ totalPopularActs: number; items: Omit<PopularActLineageItem, 'cfrHint'>[] }> {
  const data = await getMultiCatalogData();
  const q = rawQuery.trim().toLowerCase().slice(0, 100);

  const matchedRaw = q
    ? data.popularActs.filter(
        (a) =>
          a.name_key.includes(q) ||
          a.name.toLowerCase().includes(q) ||
          a.usc_title === q ||
          (a.usc_title && `${a.usc_title} u.s.c. ${a.usc_section}`.includes(q))
      )
    : data.popularActs;

  const mergedMatched = mergeCompatiblePopularActRows(matchedRaw).sort((a, b) => {
    const exactA = q && (a.name_key === q || a.name.toLowerCase() === q) ? 8 : 0;
    const exactB = q && (b.name_key === q || b.name.toLowerCase() === q) ? 8 : 0;
    const prefixA = q && a.name_key.startsWith(q) ? 3 : 0;
    const prefixB = q && b.name_key.startsWith(q) ? 3 : 0;
    const scoreA =
      exactA +
      prefixA +
      (a.usc_title ? 2 : 0) +
      (a.usc_section ? 1 : 0) +
      (a.statutes_at_large_volume ? 1 : 0) +
      (a.table3_key ? 1 : 0);
    const scoreB =
      exactB +
      prefixB +
      (b.usc_title ? 2 : 0) +
      (b.usc_section ? 1 : 0) +
      (b.statutes_at_large_volume ? 1 : 0) +
      (b.table3_key ? 1 : 0);
    return scoreB - scoreA;
  });

  return {
    totalPopularActs: data.popularActs.length,
    items: mergedMatched.slice(0, clampRows(limit)).map((a) => ({
      name: a.name,
      table3Key: a.table3_key || '',
      uscTitle: a.usc_title || '',
      uscSection: a.usc_section || '',
      statutesAtLarge: a.statutes_at_large_volume
        ? `${a.statutes_at_large_volume} Stat. ${a.statutes_at_large_page}`
        : '',
      releasePoint: a.release_point || '',
      seeAlso: a.see_also || undefined,
      relatedInsightId: 'popular-acts-and-us-code',
    })),
  };
}

export async function queryAtlasBridge(
  rawQuery: string,
  scheme = 'all',
  limit = 24
): Promise<{
  schemes: { scheme: string; name: string }[];
  totalConcepts: number;
  hits: AtlasConceptHit[];
}> {
  const data = await getMultiCatalogData();
  const hits = data.atlas.search(rawQuery.slice(0, 100), scheme, clampRows(limit));
  return {
    schemes: data.atlasSchemes,
    totalConcepts: data.atlasConcepts.length,
    hits,
  };
}

/** A timeline item. `sourceNote` keeps the raw source remark, with its internal IDs, out of `evidence`. */
export interface LifecycleTimelineEntry extends LifecycleTimelineItem {
  sourceNote?: string;
}

const LIFECYCLE_EVIDENCE_LABELS: Readonly<Record<string, string>> = {
  deactivated: 'No longer listed as active by its source registry',
  merged: 'Combined with another entry for the same record',
  duplicate: 'Marked as a duplicate of another entry',
  split: 'Separated into more than one record',
  renamed: 'Name changed in its source registry',
};

export async function queryLifecycleTimeline(
  rawQuery = '',
  limit = 35,
  scope: 'agencies' | 'entities' | 'all' = 'all'
): Promise<{
  totalLifecycleEvents: number;
  totalRedirects: number;
  /** Distinct reorganizations. One can cover several agencies. */
  totalAgencyEvents: number;
  /** Agency changes as listed in `items`: one for each agency a reorganization replaced. */
  totalAgencyChanges: number;
  items: LifecycleTimelineEntry[];
}> {
  const data = await getMultiCatalogData();
  const q = rawQuery.trim().toLowerCase().slice(0, 100);

  const agencyNameMap = new Map(data.agencies.map((a) => [a.resource_iri, a.name]));
  const items: LifecycleTimelineEntry[] = [];

  const agencyDestination = (key: string): CivicDestination =>
    agencyNameMap.has(key) ? { kind: 'archetype', archetype: 'federal-agency', key } : { kind: 'none' };
  const nameOf = (id: string) =>
    data.orgMetaById.get(id)?.canonicalName ??
    data.inactiveNames.get(id) ??
    data.people.byId.get(id)?.name ??
    'A record without a listed name';

  if (scope !== 'entities') {
    data.agencyEvents.forEach((ev, idx) => {
      const resName = agencyNameMap.get(ev.result) ?? UNLISTED_AGENCY;
      const origLabel = ev.originals.map((o) => agencyNameMap.get(o) ?? UNLISTED_AGENCY).join(', ');
      if (q && !resName.toLowerCase().includes(q) && !origLabel.toLowerCase().includes(q)) {
        return;
      }
      items.push({
        id: `agency-${ev.event_id || 'ev'}-${idx}`,
        date: ev.effective_date,
        entityId: ev.result,
        entityDestination: agencyDestination(ev.result),
        relatedDestination: ev.originals.length === 1 ? agencyDestination(ev.originals[0]) : undefined,
        entityName: resName,
        entityKind: 'Federal agency',
        eventKind: 'agency_succession',
        relatedId: ev.originals[0],
        relatedName: origLabel,
        evidence: AGENCY_REORGANIZATION_LABEL,
        ...(ev.date_basis ? { sourceNote: ev.date_basis } : {}),
        sourceCatalog: 'refspec',
      });
    });
  }

  for (const [idx, ev] of (scope === 'agencies' ? [] : data.lifecycleEvents).entries()) {
    const entityName = nameOf(ev.entity_id);
    const relatedName = ev.related_entity_id ? nameOf(ev.related_entity_id) : undefined;
    if (
      q &&
      !entityName.toLowerCase().includes(q) &&
      !relatedName?.toLowerCase().includes(q) &&
      !ev.related_entity_id.toLowerCase().includes(q) &&
      !ev.entity_id.toLowerCase().includes(q) &&
      !ev.event_kind.toLowerCase().includes(q) &&
      !ev.evidence.toLowerCase().includes(q)
    ) {
      continue;
    }
    items.push({
      id: `lifecycle-${ev.event_id || 'ev'}-${idx}`,
      date: ev.effective_on,
      entityId: ev.entity_id,
      entityName,
      relatedName,
      entityDestination: directoryDestination(data, ev.entity_id),
      relatedDestination: directoryDestination(data, ev.related_entity_id),
      entityKind: ev.entity_kind || 'entity',
      eventKind: ev.event_kind || 'lifecycle_event',
      relatedId: ev.related_entity_id || undefined,
      evidence: LIFECYCLE_EVIDENCE_LABELS[ev.event_kind] ?? 'Recorded in the public entity directory',
      ...(ev.evidence ? { sourceNote: ev.evidence } : {}),
      sourceCatalog: 'spicyentities',
    });
  }

  items.sort((a, b) => b.date.localeCompare(a.date));

  return {
    totalLifecycleEvents: data.lifecycleEvents.length,
    totalRedirects: data.entityRedirects.length,
    totalAgencyEvents: distinctKeys(data.agencyEvents, (event) => event.event_id),
    totalAgencyChanges: data.agencyEvents.length,
    items: items.slice(0, clampRows(limit)),
  };
}
