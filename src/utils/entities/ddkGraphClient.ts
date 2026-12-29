/**
 * Client for the DDK viewer’s `/api/graph` and direct graph workers.
 *
 * Used by `SixDegreesView` when a manifest advertises `graphArtifacts.graphApiUrl`
 * (or an explicit endpoint is passed), degrading cleanly to browser-side `csr-slim-v1`
 * or Parquet shards whenever the remote graph API is unreachable.
 */
import type {
  PathHop,
  RelationshipFamily,
  ShortestPathMatch,
  SixDegreesOptions,
  SixDegreesSearchResult,
} from '../../types/spicyEntities.ts';
import { DDK_GRAPH_API_URL, DDK_ROW_SEARCH_ORIGIN } from '../../config/catalogUrls.ts';
import { checkGraphAccess, isAllowedGraphApiUrl, postGraph, type GraphRequestOptions } from './graphRequest.ts';
import { containsLead, creditsOf, provenanceOf, safeRecordTree } from './publicRecords.ts';
import { countOf } from '../joinNames.ts';
import { classifyRelationshipFamily, DEFAULT_MAX_HOPS, DEFAULT_TIER1_HUB_CAP, DEFAULT_TIER2_HUB_CAP } from './graphCore.ts';
import { entityKindFromId, isPlainRecord, isValidEntityId, SpicyEntitiesClientError } from './transport.ts';

interface DdkGraphNodeRef {
  dataset: string;
  key: (string | number)[];
  external?: boolean;
  conduit?: boolean;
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

const GRAPH_POLICY = { blockConduitTransit: true, allowConduitEndpoints: true, excludeSentinels: true };

function graphEndpoint(url: string, action: 'paths' | 'neighbors') {
  const endpoint = new URL(url);
  const viewer = new URL(DDK_GRAPH_API_URL);
  if (endpoint.origin === viewer.origin && /^\/v1\/graph\/(paths|neighbors)\/?$/.test(endpoint.pathname)) {
    endpoint.pathname = viewer.pathname;
  } else {
    // Direct workers put the operation in the path. The viewer takes it in the body.
    endpoint.pathname = endpoint.pathname.replace(/\/graph\/(paths|neighbors)\/?$/, `/graph/${action}`);
  }
  const legacy = endpoint.pathname.startsWith('/v1/graph/');
  // The catalog-scoped worker rejects FSGX options with 501. We can use
  // direct links, but longer routes still need proof of enforcement.
  const rowWorker = endpoint.origin === DDK_ROW_SEARCH_ORIGIN && !legacy;
  return { href: endpoint.href, legacy, fsgxPolicy: rowWorker ? undefined : GRAPH_POLICY };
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
    !hop.target.sentinel && (hop.target.label === undefined || typeof hop.target.label === 'string') &&
    (hop.edgeState === undefined || isRecord(hop.edgeState));
}

/** An affirmative flag on either the edge or its target takes precedence. */
function assumedOpenFlag({ edgeState, target }: DdkGraphHop): boolean | undefined | null {
  const flags = [edgeState?.assumedOpen, edgeState?.assumed_open, target.assumedOpen, target.assumed_open];
  if (flags.some((flag) => flag !== undefined && typeof flag !== 'boolean')) return null;
  return flags.includes(true) ? true : flags.includes(false) ? false : undefined;
}

function usableEdge(
  hop: unknown,
  options: Pick<SixDegreesOptions, 'includeAssumedOpen' | 'asOfYear'> = {},
  legacy = false
): hop is DdkGraphHop {
  if (!isGraphHop(hop)) return false;
  const state = hop.edgeState;
  const assumedOpen = assumedOpenFlag(hop);
  if (assumedOpen === null || state?.conflict || state?.quarantined) return false;
  // Without an explicit flag, an assumed-open link could look like a verified one.
  if (options.includeAssumedOpen) return legacy || assumedOpen !== undefined;
  return !assumedOpen && (options.asOfYear !== undefined || state?.current !== false);
}

function relTypeFromEdgeId(edgeId: string): string {
  const trimmed = edgeId.trim();
  const tail = trimmed.split(':').pop() ?? trimmed;
  return tail || 'connected_to';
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
function confirmedPolicy(policy: unknown): boolean {
  return isRecord(policy) && policy.enforced === true &&
    policy.blockConduitTransit === true && policy.excludeSentinels === true;
}

function translateGraphPaths(
  payload: unknown,
  options: SixDegreesOptions,
  legacy: boolean,
  elapsedMs: number
): SixDegreesSearchResult {
  const maxHops = Math.max(0, Math.min(DEFAULT_MAX_HOPS, Math.trunc(options.maxHops ?? DEFAULT_MAX_HOPS)));
  const includeAssumedOpen = Boolean(options.includeAssumedOpen);
  const families: RelationshipFamily[] = [...(options.relationshipFamilies ?? [])];
  const base = {
    srcEntityId: options.srcEntityId,
    dstEntityId: options.dstEntityId,
    tier1HubCap: options.tier1HubCap ?? DEFAULT_TIER1_HUB_CAP,
    tier2HubCap: options.tier2HubCap ?? DEFAULT_TIER2_HUB_CAP,
    hubNodesSkipped: 0,
    conduitNodesSkipped: 0,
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
  const policyConfirmed = legacy || confirmedPolicy(metadata.fsgxPolicy);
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
    const entityIds: string[] = [prevId];
    const hopsDetail: PathHop[] = [];
    let skippedUnsafe = false;

    for (let i = 0; i < rawPath.hops.length; i++) {
      const hop: unknown = rawPath.hops[i];
      if (!usableEdge(hop, options, legacy)) {
        skippedUnsafe = true;
        break;
      }
      const assumedOpen = assumedOpenFlag(hop) === true;
      const nextId = entityIdOfNodeRef(hop.target);
      if (withheld.has(nextId) || !isValidEntityId(nextId) || entityIds.includes(nextId) || !matchesEntity(hop.target, nextId) ||
          (i < rawPath.hops.length - 1 && hop.target.conduit)) {
        skippedUnsafe = true;
        break;
      }
      const relationshipType = relTypeFromEdgeId(hop.edgeId);
      const nextLabel = hop.target.label?.trim() || nextId;
      hopsDetail.push({
        fromEntityId: prevId,
        fromName: prevName,
        recordId: hop.edgeId,
        credits: creditsOf([hop, i === 0 ? [metadata, rawPath.start] : undefined], payload.attr_groups),
        provenance: lead || containsLead(hop) || provenanceOf(rawPath) === 'HYPOTHESIS_SIGNAL' ? 'HYPOTHESIS_SIGNAL' :
          provenanceOf(hop) ?? provenanceOf(hop.edgeState) ?? provenanceOf(rawPath) ??
          (hop.edgeState?.asserted === true ? 'ASSERTED' : hop.edgeState?.asserted === false ? 'DERIVED' : undefined),
        toEntityId: nextId,
        toName: nextLabel,
        edgeIdx: i,
        relTypeId: i,
        relationshipType,
        family: classifyRelationshipFamily(relationshipType),
        direction: hop.direction === 'in' ? -1 : 1,
        flags: hop.edgeState?.current === false ? 0 : 1,
        assumedOpen,
      });
      entityIds.push(nextId);
      prevId = nextId;
      prevName = nextLabel;
    }

    if (skippedUnsafe || prevId !== options.dstEntityId || hopsDetail.length === 0) continue;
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
  if (rawPaths.length && !paths.length && !refused) {
    throw new SpicyEntitiesClientError('No live route could be verified.', 'unavailable');
  }

  return {
    ...base,
    truncated,
    found: paths.length > 0,
    tierUsed: paths.length > 0 ? 1 : null,
    hubCapUsed: paths.length > 0 ? base.tier1HubCap : null,
    hubCapExplanation:
      paths.length > 0
        ? `Answered by the live connection graph service.`
        : `No route within ${countOf(maxHops, 'step')} was returned by the live connection graph service.`,
    paths,
  };
}

export async function queryDdkGraphPaths(
  graphApiUrl: string,
  options: SixDegreesOptions,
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
      hubCapUsed: options.tier1HubCap ?? DEFAULT_TIER1_HUB_CAP,
      tier1HubCap: options.tier1HubCap ?? DEFAULT_TIER1_HUB_CAP,
      tier2HubCap: options.tier2HubCap ?? DEFAULT_TIER2_HUB_CAP,
      hubNodesSkipped: 0,
      conduitNodesSkipped: 0,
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
  const maxHops = Math.max(1, Math.min(DEFAULT_MAX_HOPS, Math.trunc(options.maxHops ?? DEFAULT_MAX_HOPS)));
  const endpoint = graphEndpoint(graphApiUrl, 'paths');
  const node = (id: string) => ({ dataset: endpoint.legacy ? 'entities' : entityDataset(id), key: [id] });
  const body = {
    catalogId: requestOptions.catalogId ?? 'spicyentities',
    action: 'paths',
    start: node(options.srcEntityId),
    target: node(options.dstEntityId),
    direction: 'both',
    maxHops,
    // The viewer rejects minHops > 1 with a target. Filter returned paths below.
    minHops: endpoint.legacy ? options.minHops ?? 1 : 1,
    currentOnly: options.asOfYear === undefined ? !options.includeAssumedOpen : false,
    asOfYear: options.asOfYear,
    fsgxPolicy: endpoint.fsgxPolicy,
    limit: options.maxPaths ?? 5,
  };

  const payload = await postGraph(endpoint.href, body, requestOptions);
  return translateGraphPaths(payload, options, endpoint.legacy, performance.now() - startedAt);
}

/** A page of direct links. The tracer's ranked two-hop analysis still comes from its published file. */
export async function queryDdkGraphNeighbors(
  graphApiUrl: string,
  node: DdkGraphNodeRef,
  options: GraphRequestOptions & { catalogId?: string; limit?: number; cursor?: string } = {}
) {
  if (!isAllowedGraphApiUrl(graphApiUrl, options.allowLocalHttp) || !safeRecordTree(node)) {
    throw new Error('Disallowed graph request.');
  }
  const endpoint = graphEndpoint(graphApiUrl, 'neighbors');
  const payload = await postGraph(endpoint.href, {
    catalogId: options.catalogId ?? 'spicyentities', action: 'neighbors',
    node: { dataset: node.dataset, key: node.key }, direction: 'both', currentOnly: true,
    fsgxPolicy: endpoint.fsgxPolicy, limit: options.limit ?? 25, cursor: options.cursor,
  }, options);
  if (!isRecord(payload) || !Array.isArray(payload.neighbors) || !isRecord(payload.node) ||
      payload.node.dataset !== node.dataset || JSON.stringify(payload.node.key) !== JSON.stringify(node.key)) {
    throw new Error('Malformed graph neighbors response.');
  }
  const { neighbors, filteredWithheld: _omitted, ...metadata } = payload;
  if (!safeRecordTree(metadata) || payload.node.sentinel) throw new Error('This graph is unavailable.');
  const withheld = withheldIds([{ hops: neighbors }], true);
  const visible = neighbors.filter((hop): hop is DdkGraphHop =>
    usableEdge(hop) && safeRecordTree(hop) &&
    !withheld.has(neighborKey(hop.target.dataset, hop.target.key))
  );
  return {
    neighbors: visible,
    more: Boolean(payload.more),
    unread: Boolean(payload.unread),
    nextCursor: typeof payload.nextCursor === 'string' ? payload.nextCursor : null,
  };
}
