/**
 * Client for the DDK viewer’s `/api/graph` and direct graph workers.
 *
 * Used by `SixDegreesView` when a manifest advertises `graphArtifacts.graphApiUrl`
 * (or an explicit endpoint is passed), falling back to publication Parquet
 * shards for undated searches when live service or required evidence is unavailable.
 */
import type {
  ConduitHubClass,
  PathHop,
  RelationshipFamily,
  ShortestPathMatch,
  SixDegreesOptions,
  SixDegreesSearchResult,
} from '../../types/spicyEntities.ts';
import { RELATIONSHIP_GROUPS, relationshipGroupOf } from '../../data/connectionGroups.ts';
import { DDK_GRAPH_API_URL, DDK_VIEWER_ORIGINS } from '../../config/catalogUrls.ts';
import { checkGraphAccess, isAllowedGraphApiUrl, postGraph, type GraphRequestOptions } from './graphRequest.ts';
import { containsLead, creditsOf, provenanceOf, safeRecordTree } from './publicRecords.ts';
import { countOf } from '../joinNames.ts';
import {
  classifyRelationshipFamily, decodeConduitHubClass, encodeConduitHubClass,
  DEFAULT_MAX_HOPS, DEFAULT_TIER1_HUB_CAP, DEFAULT_TIER2_HUB_CAP,
} from './graphCore.ts';
import {
  entityKindFromId, HEX64_RE, isNonNegSafeInt, isPlainRecord, isValidEntityId, SpicyEntitiesClientError,
} from './transport.ts';

interface DdkGraphNodeRef {
  dataset: string;
  key: (string | number)[];
  external?: boolean;
  externalCatalog?: string;
  conduit?: boolean;
  hubClass?: unknown;
  hub_class?: unknown;
  sentinel?: boolean;
  assumedOpen?: boolean;
  assumed_open?: boolean;
  label?: string;
}

interface DdkGraphHop {
  edgeId: string;
  direction: 'in' | 'out';
  target: DdkGraphNodeRef;
  edgeState?: {
    current?: boolean;
    assumedOpen?: boolean;
    assumed_open?: boolean;
    asserted?: boolean;
    conflict?: boolean;
    quarantined?: boolean;
  };
}

const isRecord = isPlainRecord;

export { isAllowedGraphApiUrl };

export class UnverifiedEndDateError extends SpicyEntitiesClientError {
  constructor() { super('End date unverified', 'unavailable'); }
}

// Omit excludeSentinels: the engine still excludes sentinels when present,
// while explicit excludeSentinels: true rejects conduit-only sidecars with HTTP 501.
const GRAPH_POLICY = Object.freeze({ blockConduitTransit: true, allowConduitEndpoints: true });

function graphEndpoint(url: string, action: 'paths' | 'neighbors') {
  const endpoint = new URL(url);
  const viewer = new URL(DDK_GRAPH_API_URL);
  const isViewerOrigin = DDK_VIEWER_ORIGINS.has(endpoint.origin);
  if (isViewerOrigin && /^\/v1\/graph\/(paths|neighbors)\/?$/.test(endpoint.pathname)) {
    endpoint.pathname = viewer.pathname;
  } else {
    // Direct workers put the operation in the path. The viewer takes it in the body.
    endpoint.pathname = endpoint.pathname.replace(/\/graph\/(paths|neighbors)\/?$/, `/graph/${action}`);
  }
  const legacy = endpoint.pathname.startsWith('/v1/graph/');
  const isViewer = isViewerOrigin && endpoint.pathname === viewer.pathname;
  return { href: endpoint.href, legacy, isViewer, fsgxPolicy: GRAPH_POLICY };
}

function entityDataset(id: string): string {
  switch (entityKindFromId(id)) {
    case 'person': return 'people';
    case 'government_unit': return 'government-units';
    default: return 'organizations';
  }
}

function matchesEntity(ref: unknown, id: string): boolean {
  return isRecord(ref) && Array.isArray(ref.key) && ref.key.length === 1 && ref.key[0] === id &&
    !ref.sentinel && (ref.dataset === 'entities' || ref.dataset === entityDataset(id));
}

function isGraphHop(hop: unknown): hop is DdkGraphHop {
  return isRecord(hop) && typeof hop.edgeId === 'string' && (hop.direction === 'in' || hop.direction === 'out') &&
    isRecord(hop.target) && typeof hop.target.dataset === 'string' && Array.isArray(hop.target.key) &&
    hop.target.key.length > 0 && hop.target.key.every((part) => typeof part === 'string' || Number.isSafeInteger(part)) &&
    String(hop.target.key[0]).trim() !== '' && !hop.target.sentinel && (hop.target.label === undefined || typeof hop.target.label === 'string') &&
    (hop.edgeState === undefined || isRecord(hop.edgeState));
}

/** An affirmative flag on either the edge or its target takes precedence. */
function assumedOpenFlag({ edgeState, target }: DdkGraphHop): boolean | undefined | null {
  const flags = [edgeState?.assumedOpen, edgeState?.assumed_open, target.assumedOpen, target.assumed_open];
  if (flags.some((flag) => flag !== undefined && typeof flag !== 'boolean')) return null;
  return flags.includes(true) ? true : flags.includes(false) ? false : undefined;
}

function relTypeFromEdgeId(edgeId: string): string {
  const trimmed = edgeId.trim();
  const tail = trimmed.split(':').pop() ?? trimmed;
  return tail || 'connected_to';
}

// These joins can prove a direct parent link. Only the published graph covers
// the rest of Ownership, including fund managers and individual owners.
const OWNERSHIP_EDGES = [
  'urn:spicyentities:relationship:organizations-parent',
  'urn:spicyentities:relationship:organizations-child-organizations',
];

type LiveFilters = Pick<SixDegreesOptions, 'relationshipFamilies' | 'relationshipGroups'> & {
  edgeIds?: readonly string[];
};

function graphFilters(options: LiveFilters, legacy: boolean, allowParentLookup = false) {
  const { relationshipGroups: groups, relationshipFamilies: families, edgeIds } = options;
  const ids = edgeIds?.length ? [...new Set(edgeIds)] : undefined;
  if (!groups?.length && !families?.length) return { edgeIds: ids };
  const selected = RELATIONSHIP_GROUPS.filter(({ id, family }) =>
    (!groups?.length || groups.includes(id)) && (!families?.length || families.includes(family)));
  if (selected.length && legacy) {
    return { edgeIds: ids, relationshipFamilies: [...new Set(selected.map(({ family }) => family))] };
  }
  // Explicit IDs define the requested set. An automatic parent lookup can
  // only establish a positive match and cannot enumerate all neighbors.
  if (ids) return { edgeIds: ids };
  if (
    allowParentLookup &&
    selected.length > 0 &&
    selected.every(({ family }) => family === 'ownership_control') &&
    selected.some(({ id }) => id === 'ownership')
  ) {
    return { edgeIds: OWNERSHIP_EDGES, parentLookup: true };
  }
  throw new SpicyEntitiesClientError('This filter needs the published graph.', 'unavailable');
}

function checkedEdge(
  value: unknown,
  options: LiveFilters & Pick<SixDegreesOptions, 'includeAssumedOpen' | 'asOfYear'>,
  legacy = false
) {
  if (!isGraphHop(value) || value.edgeState?.conflict || value.edgeState?.quarantined) return null;
  const assumed = assumedOpenFlag(value);
  if (options.includeAssumedOpen && !legacy && assumed == null) return 'unverified';
  if (assumed === null || (!options.includeAssumedOpen &&
      (assumed || (options.asOfYear === undefined && value.edgeState?.current === false)))) return null;

  // Recheck every hop. The service can ignore a filter or return a wider family.
  const { edgeId } = value;
  if (options.edgeIds?.length && !options.edgeIds.includes(edgeId)) return null;
  const relationshipType = relTypeFromEdgeId(edgeId);
  const ownership = OWNERSHIP_EDGES.includes(edgeId);
  const family = ownership ? 'ownership_control' : classifyRelationshipFamily(relationshipType);
  if (options.relationshipFamilies?.length && (family === 'other' || !options.relationshipFamilies.includes(family))) return null;
  if (options.relationshipGroups?.length) {
    const group = ownership ? 'ownership' : relationshipGroupOf(relationshipType)?.id;
    if (!group || !options.relationshipGroups.includes(group)) return null;
  }
  return { hop: value, relationshipType, family, assumedOpen: assumed === true };
}

function hubClassOf(node: unknown): ConduitHubClass | undefined {
  if (!isRecord(node)) return undefined;
  for (const value of [node.hubClass, node.hub_class]) {
    const hub = decodeConduitHubClass(isNonNegSafeInt(value) ? value : encodeConduitHubClass(value));
    if (hub) return hub;
  }
  return undefined;
}

function blockedIntermediate(node: DdkGraphNodeRef): boolean {
  // A newer, unknown class must not silently turn into an ordinary node.
  return Boolean(node.conduit) || [node.hubClass, node.hub_class].some((value) =>
    value != null && value !== 0 && value !== 'none');
}

function reportedCount(envelope: Record<string, unknown>, key: string, alias: string): number | undefined {
  const values = [envelope, envelope.metadata].filter(isRecord)
    .flatMap((source) => [source, source.fsgxPolicy, source.stats, source.rangeGets, source.telemetry])
    .filter(isRecord).flatMap((source) => [source[key], source[alias]]).filter((value) => value !== undefined);
  const first = values[0];
  return isNonNegSafeInt(first) && values.every((value) => value === first) ? first : undefined;
}

function entityIdOfNodeRef(ref: DdkGraphNodeRef): string {
  return String(ref.key[0] ?? '').trim();
}

// A catalog row can have several key columns. In the entity graph, a
// withdrawal follows the entity ID across both legacy and current node types.
function neighborKey(dataset: unknown, key: unknown[]): string {
  return dataset === 'entities' ? String(key[0]).trim() : `${dataset}:${JSON.stringify(key)}`;
}

function withheldIds(rawPaths: unknown[], neighbors = false): Set<string> {
  const withheld = new Set<string>();
  // A second path may repeat the same entity without its withdrawal flag.
  for (const path of rawPaths) {
    if (!isRecord(path) || !Array.isArray(path.hops)) continue;
    for (const node of [path.start, ...path.hops.map((hop: unknown) => isRecord(hop) ? hop.target : undefined)]) {
      if (isRecord(node) && Array.isArray(node.key) && !safeRecordTree(node)) {
        withheld.add(neighbors ? neighborKey(node.dataset, node.key) : String(node.key[0]).trim());
      }
    }
  }
  return withheld;
}

// Echoing the request is not evidence that the service enforced it. Older
// viewers can omit all the flags that identify a prohibited intermediate.
// Conduit-only sidecars omit excludeSentinels when no sentinel metadata exists;
// still fail closed on explicit false or any non-boolean value.
function confirmedPolicy(policy: unknown): boolean {
  return isRecord(policy) && policy.enforced === true &&
    policy.blockConduitTransit === true &&
    (policy.excludeSentinels === undefined || policy.excludeSentinels === true);
}

/** Wave 2A reports enforcement under metadata. A second receipt must agree on enforcement. */
function policyReceiptOf(envelope: Record<string, unknown>) {
  const nested = isRecord(envelope.metadata) ? envelope.metadata.fsgxPolicy : undefined;
  const outer = envelope.fsgxPolicy;
  if (nested !== undefined && outer !== undefined && !confirmedPolicy(outer)) return undefined;
  const receipt = nested === undefined ? outer : nested;
  return confirmedPolicy(receipt) ? receipt : undefined;
}

function liveEvidence(metadata: Record<string, unknown>) {
  const releaseId = metadata.releaseId ?? metadata.release_id;
  const releaseSha256 = metadata.releaseSha256 ?? metadata.release_sha256;
  return {
    liveGraph: {
      policyEnforced: policyReceiptOf(metadata) !== undefined,
      releaseId: typeof releaseId === 'string' ? releaseId : undefined,
      releaseSha256: typeof releaseSha256 === 'string' && HEX64_RE.test(releaseSha256) ? releaseSha256 : undefined,
    },
    hubNodesSkipped: reportedCount(metadata, 'hubNodesSkipped', 'hub_nodes_skipped'),
    conduitNodesSkipped: reportedCount(metadata, 'conduitNodesSkipped', 'conduit_nodes_skipped'),
    hubCapUsed: isNonNegSafeInt(metadata.hubCapUsed) ? metadata.hubCapUsed : null,
  };
}

function hopProvenance(hop: DdkGraphHop, rawPath: unknown, lead: boolean) {
  if (lead || containsLead(hop) || provenanceOf(rawPath) === 'HYPOTHESIS_SIGNAL') return 'HYPOTHESIS_SIGNAL';
  return provenanceOf(hop) ?? provenanceOf(hop.edgeState) ?? provenanceOf(rawPath) ??
    (hop.edgeState?.asserted === true ? 'ASSERTED' : hop.edgeState?.asserted === false ? 'DERIVED' : undefined);
}

function translateGraphPaths(
  payload: unknown,
  options: SixDegreesOptions & LiveFilters & { maxHops: number; parentLookup?: boolean },
  legacy: boolean,
  elapsedMs: number
): SixDegreesSearchResult {
  const { maxHops } = options;
  const includeAssumedOpen = Boolean(options.includeAssumedOpen);
  const families: RelationshipFamily[] = [...(options.relationshipFamilies ?? [])];
  const base = {
    srcEntityId: options.srcEntityId,
    dstEntityId: options.dstEntityId,
    tier1HubCap: options.tier1HubCap ?? DEFAULT_TIER1_HUB_CAP,
    tier2HubCap: options.tier2HubCap ?? DEFAULT_TIER2_HUB_CAP,
    mode: includeAssumedOpen ? ('links_with_assumed_open' as const) : ('strict_links' as const),
    relationshipFamilies: families,
    elapsedMs,
  };

  if (!isRecord(payload) || !Array.isArray(payload.paths)) {
    throw new Error('Malformed graph paths response.');
  }
  // filteredWithheld counts omitted paths. It is not a record visibility flag.
  const { paths: rawPaths, filteredWithheld, ...metadata } = payload;
  if (!safeRecordTree(metadata) ||
      (payload.start !== undefined && !matchesEntity(payload.start, options.srcEntityId)) ||
      (payload.target !== undefined && !matchesEntity(payload.target, options.dstEntityId))) {
    throw new Error('This graph is unavailable.');
  }
  if (payload.unread === true && !rawPaths.length && !filteredWithheld) {
    throw new SpicyEntitiesClientError('Live graph search was incomplete.', 'unavailable');
  }
  const truncated = Boolean(payload.truncated || payload.more || payload.unread);
  const lead = containsLead(metadata);
  const withheld = withheldIds(rawPaths);

  const paths: ShortestPathMatch[] = [];
  const evidence = liveEvidence(metadata);
  const policyConfirmed = evidence.liveGraph.policyEnforced;
  const { conduitNodesSkipped } = evidence;
  let missingEndDate = false;
  let refused = Boolean(filteredWithheld) || withheld.size > 0;
  for (const rawPath of rawPaths) {
    if (!safeRecordTree(rawPath)) {
      refused = true;
      continue;
    }
    if (withheld.has(options.srcEntityId) || !isRecord(rawPath) || !Array.isArray(rawPath.hops) ||
        rawPath.hops.length > maxHops || rawPath.hops.length < (options.minHops ?? 1) ||
        (rawPath.hops.length > 1 && !policyConfirmed) || (isRecord(rawPath.start) &&
          (rawPath.start.sentinel || (Array.isArray(rawPath.start.key) && rawPath.start.key[0] !== options.srcEntityId)))) continue;
    let prevId = options.srcEntityId;
    const start = rawPath.start ?? payload.start;
    let prevName = isRecord(start) && typeof start.label === 'string' ? start.label : prevId;
    let fromHubClass = hubClassOf(start) ?? hubClassOf(payload.start);
    const entityIds: string[] = [prevId];
    const hopsDetail: PathHop[] = [];

    for (let i = 0; i < rawPath.hops.length; i++) {
      const edge = checkedEdge(rawPath.hops[i], options, legacy);
      if (!edge) break;
      if (edge === 'unverified') {
        missingEndDate = true;
        break;
      }
      const { hop, relationshipType, family, assumedOpen } = edge;
      const nextId = entityIdOfNodeRef(hop.target);
      if (withheld.has(nextId) || !isValidEntityId(nextId) || entityIds.includes(nextId) || !matchesEntity(hop.target, nextId) ||
          (i < rawPath.hops.length - 1 && blockedIntermediate(hop.target))) break;
      const nextLabel = hop.target.label?.trim() || nextId;
      const toHubClass = hubClassOf(hop.target) ?? (nextId === options.dstEntityId ? hubClassOf(payload.target) : undefined);
      hopsDetail.push({
        fromEntityId: prevId,
        fromName: prevName,
        recordId: hop.edgeId,
        credits: creditsOf([hop, i === 0 ? [metadata, rawPath.start] : undefined], payload.attr_groups),
        provenance: hopProvenance(hop, rawPath, lead),
        toEntityId: nextId,
        toName: nextLabel,
        edgeIdx: i,
        relTypeId: i,
        relationshipType,
        family,
        fromHubClass,
        toHubClass,
        direction: hop.direction === 'in' ? -1 : 1,
        flags: hop.edgeState?.current === false ? 0 : 1,
        assumedOpen,
      });
      entityIds.push(nextId);
      fromHubClass = toHubClass;
      prevId = nextId;
      prevName = nextLabel;
    }

    if (hopsDetail.length !== rawPath.hops.length || prevId !== options.dstEntityId || !hopsDetail.length) continue;
    paths.push({
      tier: 1,
      hops: hopsDetail.length,
      pathWeight: typeof rawPath.score === 'number' && Number.isFinite(rawPath.score) ? rawPath.score : hopsDetail.length,
      nodeIndices: entityIds.map((_, idx) => idx),
      edgeIndices: hopsDetail.map((h) => h.edgeIdx),
      edgeDirs: hopsDetail.map((h) => h.direction),
      entityIds,
      hopsDetail,
    });
  }

  // Rejected shortest paths cannot rule out a longer eligible connection.
  // A privacy refusal, unlike an inconclusive search, must never trigger another lookup.
  if (missingEndDate && !refused) {
    throw new UnverifiedEndDateError();
  }
  if ((rawPaths.length || options.parentLookup) && !paths.length && !refused) {
    throw new SpicyEntitiesClientError('No live route could be verified.', 'unavailable');
  }

  return {
    ...base,
    ...evidence,
    truncated,
    found: paths.length > 0,
    tierUsed: paths.length > 0 ? 1 : null,
    hubCapExplanation: (paths.length > 0
      ? 'Documented route returned by the connection graph.'
      : `No connection found under current filters within ${countOf(maxHops, 'step')}.`) +
      (conduitNodesSkipped === undefined
        ? ' The live service did not report how many intermediaries it skipped.'
        : ` Skipped ${countOf(conduitNodesSkipped, 'pass-through intermediary', 'pass-through intermediaries')} (start and end names are always searched).`),
    paths,
  };
}

export async function queryDdkGraphPaths(
  graphApiUrl: string,
  options: SixDegreesOptions & LiveFilters,
  requestOptions: GraphRequestOptions & { catalogId?: string } = {}
): Promise<SixDegreesSearchResult> {
  checkGraphAccess(options);
  if (options.minHops !== undefined && ![1, 2].includes(options.minHops)) throw new RangeError('Invalid minimum steps');
  if (options.asOfYear !== undefined && (!Number.isSafeInteger(options.asOfYear) || options.asOfYear < 1 || options.asOfYear > 9999)) {
    throw new RangeError('Invalid year');
  }
  if (!isAllowedGraphApiUrl(graphApiUrl, requestOptions.allowLocalHttp ?? false)) {
    throw new Error('Disallowed graph API URL.');
  }
  if (options.srcEntityId === options.dstEntityId) {
    return {
      srcEntityId: options.srcEntityId,
      dstEntityId: options.dstEntityId,
      found: true,
      tierUsed: 1,
      hubCapUsed: null,
      tier1HubCap: options.tier1HubCap ?? DEFAULT_TIER1_HUB_CAP,
      tier2HubCap: options.tier2HubCap ?? DEFAULT_TIER2_HUB_CAP,
      hubCapExplanation: 'Both names are the same record.',
      mode: options.includeAssumedOpen ? 'links_with_assumed_open' : 'strict_links',
      relationshipFamilies: [...(options.relationshipFamilies ?? [])],
      elapsedMs: 0,
      paths: [
        {
          tier: 1,
          hops: 0,
          pathWeight: 0,
          nodeIndices: [0],
          edgeIndices: [],
          edgeDirs: [],
          entityIds: [options.srcEntityId],
          hopsDetail: [],
        },
      ],
    };
  }
  const startedAt = performance.now();
  const endpoint = graphEndpoint(graphApiUrl, 'paths');
  const node = (id: string) => ({ dataset: endpoint.legacy ? 'entities' : entityDataset(id), key: [id] });
  const catalogId = requestOptions.catalogId ?? 'spicyentities';
  const start = node(options.srcEntityId);
  const target = node(options.dstEntityId);
  const { parentLookup, ...filters } = graphFilters(options, endpoint.legacy,
    catalogId === 'spicyentities' && options.minHops !== 2 &&
    start.dataset === 'organizations' && target.dataset === 'organizations');
  const cap = parentLookup ? 1 : DEFAULT_MAX_HOPS;
  const maxHops = Math.max(0, Math.min(cap, Math.trunc(options.maxHops ?? cap)));
  const body = {
    ...(endpoint.isViewer ? { catalogId, action: 'paths' } : {}),
    ...filters,
    start,
    target,
    direction: 'both',
    maxHops: Math.max(1, maxHops),
    // The viewer rejects minHops > 1 with a target. Filter returned paths below.
    minHops: endpoint.legacy ? options.minHops ?? 1 : 1,
    currentOnly: options.asOfYear === undefined ? !options.includeAssumedOpen : false,
    asOfYear: options.asOfYear,
    fsgxPolicy: endpoint.fsgxPolicy,
    limit: options.maxPaths ?? 5,
  };

  const payload = await postGraph(endpoint.href, body, requestOptions);
  return translateGraphPaths(payload, {
    ...options, maxHops, parentLookup, edgeIds: filters.edgeIds,
  }, endpoint.legacy, performance.now() - startedAt);
}

/** A page of direct links. The tracer's ranked two-hop analysis still comes from its published file. */
export async function queryDdkGraphNeighbors(
  graphApiUrl: string,
  node: DdkGraphNodeRef,
  options: GraphRequestOptions & LiveFilters & {
    catalogId?: string;
    limit?: number;
    cursor?: string;
    maxPerEdgeType?: number;
    omitFsgxPolicy?: boolean;
  } = {}
) {
  if (!isAllowedGraphApiUrl(graphApiUrl, options.allowLocalHttp) || !safeRecordTree(node)) {
    throw new Error('Disallowed graph request.');
  }
  const endpoint = graphEndpoint(graphApiUrl, 'neighbors');
  const catalogId = options.catalogId ?? 'spicyentities';
  const filters = graphFilters(options, endpoint.legacy);
  const payload = await postGraph(endpoint.href, {
    ...(endpoint.isViewer ? { catalogId, action: 'neighbors' } : {}),
    ...filters,
    node: { dataset: node.dataset, key: node.key }, direction: 'both', currentOnly: true,
    ...(!options.omitFsgxPolicy && { fsgxPolicy: endpoint.fsgxPolicy }),
    // The viewer rejects maxPerEdgeType. Apply its cap after visibility checks.
    ...(!endpoint.isViewer && { maxPerEdgeType: options.maxPerEdgeType }),
    limit: options.limit ?? 25, cursor: options.cursor,
  }, options);
  if (!isRecord(payload) || !Array.isArray(payload.neighbors) || !sameGraphNode(payload.node, node)) {
    throw new Error('Malformed graph neighbors response.');
  }
  const { neighbors, filteredWithheld: _omitted, ...metadata } = payload;
  if (!safeRecordTree(metadata)) throw new Error('This graph is unavailable.');
  const withheld = withheldIds([{ hops: neighbors }], true);
  const applied = { ...options, edgeIds: filters.edgeIds };
  const counts = new Map<string, number>();
  const visible = neighbors.filter((hop): hop is DdkGraphHop => {
    const edge = checkedEdge(hop, applied);
    if (!edge || edge === 'unverified' || !safeRecordTree(hop) ||
        withheld.has(neighborKey(edge.hop.target.dataset, edge.hop.target.key))) return false;
    if (options.maxPerEdgeType === undefined) return true;
    const count = counts.get(edge.hop.edgeId) ?? 0;
    if (count >= options.maxPerEdgeType) return false;
    counts.set(edge.hop.edgeId, count + 1);
    return true;
  });
  return {
    neighbors: visible,
    more: Boolean(payload.more),
    unread: Boolean(payload.unread),
    nextCursor: typeof payload.nextCursor === 'string' ? payload.nextCursor : null,
  };
}

function sameGraphNode(value: unknown, node: DdkGraphNodeRef): boolean {
  return isRecord(value) && !value.sentinel && value.dataset === node.dataset &&
    JSON.stringify(value.key) === JSON.stringify(node.key);
}

/** Ask the service for complete paths so it can enforce transit rules across both steps. */
export async function queryDdkGraphTwoHopRecords(
  graphApiUrl: string, node: DdkGraphNodeRef, options: GraphRequestOptions & { catalogId: string }
) {
  if (!isAllowedGraphApiUrl(graphApiUrl, options.allowLocalHttp) || !safeRecordTree(node)) {
    throw new Error('Disallowed graph request.');
  }
  const endpoint = graphEndpoint(graphApiUrl, 'paths');
  const limit = 16;
  const payload = await postGraph(endpoint.href, {
    ...(endpoint.isViewer && { action: 'paths', catalogId: options.catalogId }),
    start: { dataset: node.dataset, key: node.key }, direction: 'both', currentOnly: true,
    minHops: 2, maxHops: 2, limit, fsgxPolicy: endpoint.fsgxPolicy,
  }, options);
  if (!isRecord(payload) || !Array.isArray(payload.paths) || !sameGraphNode(payload.start, node)) {
    throw new Error('Malformed graph paths response.');
  }
  const { paths, filteredWithheld: _omitted, ...metadata } = payload;
  if (!safeRecordTree(metadata) || policyReceiptOf(metadata) === undefined) {
    throw new SpicyEntitiesClientError('No live route could be verified.', 'unavailable');
  }
  const withheld = withheldIds(paths, true);
  const keyOf = (ref: DdkGraphNodeRef) => neighborKey(ref.dataset, ref.key);
  const start = keyOf(node);
  const seen = new Set<string>();
  const results = [];
  for (const path of paths) {
    if (!isRecord(path) || !Array.isArray(path.hops) || path.hops.length !== 2 || !safeRecordTree(path) ||
        (path.start !== undefined && !sameGraphNode(path.start, node))) continue;
    const via = checkedEdge(path.hops[0], {});
    const end = checkedEdge(path.hops[1], {});
    if (!via || via === 'unverified' || !end || end === 'unverified' || blockedIntermediate(via.hop.target)) continue;
    const keys = [start, keyOf(via.hop.target), keyOf(end.hop.target)];
    if (new Set(keys).size !== 3 || keys.some((key) => withheld.has(key)) || seen.has(keys[2])) continue;
    seen.add(keys[2]);
    results.push({ hop: end.hop, via: via.hop, lead: containsLead(metadata) || containsLead(path),
      credits: creditsOf(path, payload.attr_groups) });
    if (results.length === limit) break;
  }
  return results;
}
