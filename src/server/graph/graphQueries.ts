import type {
  CivicDestination,
  EntityArchetypeId,
} from '../../types/navigation.ts';
import type {
  AtlasConceptHit,
  ConflictTriangleItem,
  EntityRelationshipsPageResponse,
  GraphEdgeRecord,
  GraphNeighborhoodAnalysis,
  GraphPathResult,
  LifecycleTimelineItem,
  PopularActLineageItem,
} from '../../types/graph.ts';
import { cleanRoleDetail, normalizeDisplayName } from '../../utils/displayNormalization.ts';
import {
  normalizeEntityMatchText,
  resolveEntityGraphMatch,
  type EntityGraphMatchCandidate,
} from '../../utils/entityGraphMatching.ts';
import { findAgencyRecord } from '../../utils/federalAgencyMatching.ts';
import { formatNominationRecordLabel } from '../../utils/federalAgencyProfile.ts';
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
  directoryDestination,
  profileDestinations,
  uniqueCommitteeByName,
  type DatedGraphEdge,
  type DestinationDirectory,
} from './graphIndexBuilders.ts';
import { getMultiCatalogData } from './graphStore.ts';
import type { MultiCatalogDataCache } from './graphTypes.ts';

/** True for an endpoint that the source names only by a number or a hash. */
export function isOpaqueEndpointId(val: string): boolean {
  return /^[0-9a-f]{10,}$/i.test(val.trim()) || /^\d{3,}$/.test(val.trim());
}

/** Plain name for an endpoint the source lists only by number. Never shows the number. */
export function humanizeRelationshipEndpointLabel(
  label: string,
  relType: string,
  roleDetail?: string,
  date?: string
): string {
  const trimmed = label.trim();
  const nomLabel = formatNominationRecordLabel(trimmed);
  if (nomLabel) return nomLabel;
  if (!isOpaqueEndpointId(trimmed)) return normalizeDisplayName(trimmed);
  const recorded = date ? ` (${date})` : '';
  if (relType === 'former_official_of') return `Unnamed former official${recorded}`;
  if (relType === 'testified_representing') {
    const cleanRole = cleanRoleDetail(roleDetail);
    if (cleanRole && cleanRole.length <= 48) return `Unnamed witness: ${cleanRole}`;
    return `Unnamed witness${recorded}`;
  }
  return `Unnamed record${recorded}`;
}

function resolveCanonicalRelationshipEntity(
  data: MultiCatalogDataCache,
  archetype: EntityArchetypeId,
  key: string
): { canonicalId?: string; entityTitle: string } {
  const lowerKey = key.toLowerCase();
  const normKey = normalizeEntityMatchText(key);

  if (archetype === 'federal-agency' || data.agencyByOrg.has(key)) {
    const agency = data.agencyByOrg.get(key) ?? findAgencyRecord(data.agencies, key);
    if (agency) {
      return { canonicalId: data.agencyOrg.get(agency.resource_iri), entityTitle: agency.name };
    }
  }

  const extId =
    data.orgIdByExternalId.get(lowerKey) ??
    data.orgIdByExternalId.get(`cik:${lowerKey.padStart(10, '0')}`) ??
    data.committeeOrgIdByCode.get(lowerKey);
  const org = data.orgMetaById.get(key) ?? (extId ? data.orgMetaById.get(extId) : undefined);
  if (org) {
    return { canonicalId: org.orgId, entityTitle: org.canonicalName };
  }

  const comm =
    data.committees.lookup(key) ?? uniqueCommitteeByName(data.congressionalCommittees, normKey);
  if (comm) {
    return {
      canonicalId: data.committeeOrgIdByCode.get(comm.system_code.toLowerCase()),
      entityTitle: comm.name,
    };
  }

  const person = data.people.byId.get(lowerKey) ?? data.people.byExternal.get(lowerKey);
  if (person) {
    return { canonicalId: person.id, entityTitle: person.name };
  }

  const xwalk = data.externalEntityIdMap;
  if (xwalk) {
    const xHit =
      (archetype === 'member-of-congress' ? xwalk.get(`bioguide:${lowerKey}`) : undefined) ??
      (archetype === 'federal-judge'
        ? xwalk.get(`fjc:${lowerKey}`) ?? xwalk.get(`courtlistener_person:${lowerKey}`)
        : undefined) ??
      (archetype === 'court'
        ? xwalk.get(`courtlistener_court:${lowerKey}`) ?? xwalk.get(`pacer_pcl_court:${lowerKey}`)
        : undefined) ??
      xwalk.get(`sec:${lowerKey}`) ??
      xwalk.get(`sec:${lowerKey.padStart(10, '0')}`) ??
      xwalk.get(`sam:${lowerKey}`) ??
      xwalk.get(`fec_committee:${lowerKey}`) ??
      xwalk.get(`ein:${lowerKey.replace(/\D/g, '')}`);
    if (xHit) {
      const p = data.people.byId.get(xHit);
      const o = data.orgMetaById.get(xHit);
      return { canonicalId: xHit, entityTitle: p?.name ?? o?.canonicalName ?? key };
    }
  }

  const node = data.csrIndex.resolveNode(key);
  if (node) {
    return { canonicalId: node.id, entityTitle: node.label };
  }

  return { canonicalId: undefined, entityTitle: key };
}

interface RelationshipPageParams {
  rawAllEdges: DatedGraphEdge[];
  canonicalId?: string;
  key: string;
  entityTitle: string;
  q?: string;
  role?: string;
  page?: number;
  /** People or organizations on one page, each with every record, so nobody is split over two pages. */
  pageSize?: number;
  degreeOf: (id: string) => number;
}

/** Counts added to the shared response type. `relationships` holds each connection's records together. */
export interface RelationshipPageCounts {
  /** People and organizations that match the current filter, on all pages. */
  connectionTotal: number;
  /** Position of this page's first and last record among the matching records. 0 when empty. */
  firstRecord: number;
  lastRecord: number;
}

type EdgeTest = (edge: GraphEdgeRecord) => boolean;

/** The record at the other end of a relationship from the profile. */
function counterpartOf(edge: GraphEdgeRecord, selfId: string): { id: string; label: string } {
  return edge.objectId.trim().toLowerCase() === selfId
    ? { id: edge.subjectId, label: edge.subjectLabel }
    : { id: edge.objectId, label: edge.objectLabel };
}

/** Named, current, recent and well-connected records first. */
function sortRelationships<T extends GraphEdgeRecord>(
  edges: T[],
  selfId: string,
  degreeOf: (id: string) => number
): T[] {
  const unnamedEnds = (e: GraphEdgeRecord) =>
    Number(isOpaqueEndpointId(e.subjectLabel)) + Number(isOpaqueEndpointId(e.objectLabel));
  const dateOf = (e: GraphEdgeRecord) => e.validFrom || e.validThrough || '';
  return [...edges].sort(
    (a, b) =>
      unnamedEnds(a) - unnamedEnds(b) ||
      Number(Boolean(b.isCurrent)) - Number(Boolean(a.isCurrent)) ||
      dateOf(b).localeCompare(dateOf(a)) ||
      degreeOf(counterpartOf(b, selfId).id) - degreeOf(counterpartOf(a, selfId).id) ||
      a.subjectLabel.localeCompare(b.subjectLabel)
  );
}

/** Puts all records of one person or organization together, in the order of its first record. */
function groupByConnection<T extends GraphEdgeRecord>(edges: T[], selfId: string): T[][] {
  const groups = new Map<string, T[]>();
  for (const edge of edges) {
    const { id, label } = counterpartOf(edge, selfId);
    const key = id.trim() || `name:${normalizeEntityMatchText(label)}`;
    const group = groups.get(key);
    if (group) group.push(edge);
    else groups.set(key, [edge]);
  }
  return Array.from(groups.values());
}

/**
 * Which role filter a record belongs to, with the filter's label. The label is worded for
 * the record at the other end: a company's page lists "Board director", not "Board seat".
 */
function roleOf(edge: GraphEdgeRecord, selfId: string): { role: string; label: string } {
  if (edge.relationshipType === 'committee_member') {
    return edge.isCurrent
      ? { role: 'committee_member:current', label: 'Current membership' }
      : { role: 'committee_member:former', label: 'Former membership' };
  }
  if (edge.relationshipType === 'ultimate_parent' && edge.objectId.trim().toLowerCase() === selfId) {
    return { role: 'subsidiary_of', label: 'Subsidiary' };
  }
  const side = edge.objectId.trim().toLowerCase() === selfId ? 'object' : 'subject';
  return { role: edge.relationshipType, label: formatRelationshipLabel(edge.relationshipType, side) };
}

function countRoles(edges: GraphEdgeRecord[], selfId: string): EntityRelationshipsPageResponse['roleCounts'] {
  const counts = new Map<string, { role: string; label: string; count: number }>();
  for (const edge of edges) {
    const { role, label } = roleOf(edge, selfId);
    const known = counts.get(role);
    if (known) {
      known.count += 1;
      // One filter covers both directions, so its label must fit both.
      if (known.label !== label) known.label = formatRelationshipLabel(edge.relationshipType);
    } else counts.set(role, { role, label, count: 1 });
  }
  const roleCounts = Array.from(counts.values()).sort((a, b) => b.count - a.count);
  const disagreements = edges.filter((e) => e.conflict).length;
  if (disagreements > 0) {
    roleCounts.push({ role: 'conflict', label: 'Source disagreement', count: disagreements });
  }
  return roleCounts;
}

function roleTest(roleFilter: string, selfId: string): EdgeTest {
  if (roleFilter === 'all') return () => true;
  if (roleFilter === 'conflict') return (e) => e.conflict;
  // "committee_member" without a suffix covers current and former memberships.
  return (e) => roleOf(e, selfId).role === roleFilter || (roleFilter === 'committee_member' && e.relationshipType === roleFilter);
}

function textTest(query: string): EdgeTest {
  const q = query.toLowerCase();
  return (e) =>
    !q ||
    `${e.subjectLabel} ${e.objectLabel} ${e.roleDetail ?? ''} ${formatRelationshipLabel(e.relationshipType)} ${e.validFrom ?? ''} ${e.validThrough ?? ''}`
      .toLowerCase()
      .includes(q);
}

/** Replaces numbers and codes with plain names before a record is sent to readers. */
export function toReaderEdge(e: DatedGraphEdge): DatedGraphEdge {
  const isNomination = (id: string, label: string) =>
    Boolean(formatNominationRecordLabel(id) || formatNominationRecordLabel(label));
  // Year-precision dates are stored as 1 January.
  const date = e.datePrecision === 'year' ? e.validFrom?.slice(0, 4) : e.validFrom;
  const nameOf = (label: string) =>
    humanizeRelationshipEndpointLabel(label, e.relationshipType, e.roleDetail, date);
  return {
    ...e,
    subjectKind: isNomination(e.subjectId, e.subjectLabel) ? 'nomination' : e.subjectKind,
    objectKind: isNomination(e.objectId, e.objectLabel) ? 'nomination' : e.objectKind,
    subjectLabel: nameOf(e.subjectLabel),
    objectLabel: nameOf(e.objectLabel),
    roleDetail: cleanRoleDetail(e.roleDetail),
  };
}

export function paginateEntityRelationships(
  params: RelationshipPageParams
): Omit<EntityRelationshipsPageResponse, 'destinations'> & RelationshipPageCounts {
  const pageSize = Math.max(5, Math.min(100, params.pageSize ?? 25));
  const selfId = (params.canonicalId ?? params.key).trim().toLowerCase();
  const roleFilter = (params.role ?? 'all').trim() || 'all';
  const query = (params.q ?? '').trim();

  const hasRole = roleTest(roleFilter, selfId);
  const hasText = textTest(query);
  const matching = params.rawAllEdges.filter((e) => hasRole(e) && hasText(e));
  const connections = groupByConnection(sortRelationships(matching, selfId, params.degreeOf), selfId);

  const totalPages = Math.max(1, Math.ceil(connections.length / pageSize));
  const page = Math.max(1, Math.min(totalPages, params.page ?? 1));
  const start = (page - 1) * pageSize;
  const pageRecords = connections.slice(start, start + pageSize).flat();
  const recordsBefore = connections.slice(0, start).flat().length;

  return {
    key: params.canonicalId || params.key,
    title: normalizeDisplayName(params.entityTitle),
    totalRelationships: params.rawAllEdges.length,
    filteredTotal: matching.length,
    connectionTotal: connections.length,
    firstRecord: pageRecords.length > 0 ? recordsBefore + 1 : 0,
    lastRecord: recordsBefore + pageRecords.length,
    page,
    pageSize,
    totalPages,
    query,
    roleFilter,
    roleCounts: countRoles(params.rawAllEdges, selfId),
    relationships: pageRecords.map(toReaderEdge),
  };
}

export async function getEntityRelationshipsPage(params: {
  archetype: EntityArchetypeId;
  key: string;
  q?: string;
  role?: string;
  page?: number;
  pageSize?: number;
}): Promise<
  EntityRelationshipsPageResponse & RelationshipPageCounts & {
    /** Different records that share the requested name. No relationships are listed then. */
    candidates?: (EntityGraphMatchCandidate & { destination: CivicDestination })[];
  }
> {
  const data = await getMultiCatalogData();
  const key = params.key.trim().slice(0, 1024);
  const { canonicalId, entityTitle } = resolveCanonicalRelationshipEntity(data, params.archetype, key);

  const match = canonicalId
    ? null
    : resolveEntityGraphMatch(data.edges, key, { maxRows: Number.MAX_SAFE_INTEGER });
  const rawAllEdges =
    match?.edges ??
    data.edges.filter((e) => e.subjectId === canonicalId || e.objectId === canonicalId);

  const pageResult = paginateEntityRelationships({
    rawAllEdges,
    canonicalId,
    key,
    entityTitle,
    q: params.q,
    role: params.role,
    page: params.page,
    pageSize: params.pageSize,
    degreeOf: (id) => data.csrIndex.resolveNode(id)?.degree ?? 0,
  });

  return {
    ...pageResult,
    destinations: profileDestinations(data, pageResult.relationships, []),
    ...(match?.candidates.length
      ? { candidates: match.candidates.map((c) => ({ ...c, destination: directoryDestination(data, c.id) })) }
      : {}),
  };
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
