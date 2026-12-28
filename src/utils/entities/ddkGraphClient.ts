/**
 * Client for live `ddk-search-graph-v2` `/v1/graph/paths` queries.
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
import { isAllowedDdkEndpointUrl } from '../api.ts';
import { checkGraphAccess, postGraph, type GraphRequestOptions } from './graphRequest.ts';
import { containsLead, creditsOf, provenanceOf, safeRecordTree } from './publicRecords.ts';
import { countOf } from '../joinNames.ts';
import { classifyRelationshipFamily, DEFAULT_MAX_HOPS, DEFAULT_TIER1_HUB_CAP, DEFAULT_TIER2_HUB_CAP } from './graphCore.ts';
import { isPlainRecord, isValidEntityId } from './transport.ts';

interface DdkGraphNodeRef {
  dataset: string;
  key: (string | number)[];
  external?: boolean;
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

export const isAllowedGraphApiUrl = isAllowedDdkEndpointUrl;

function relTypeFromEdgeId(edgeId: string): string {
  const trimmed = edgeId.trim();
  const tail = trimmed.split(':').pop() ?? trimmed;
  return tail || 'connected_to';
}

function entityIdOfNodeRef(ref: DdkGraphNodeRef): string {
  return String(ref.key[0] ?? '').trim();
}

function withheldIds(rawPaths: unknown[]): Set<string> {
  const withheld = new Set<string>();
  // A second path may repeat the same entity without its withdrawal flag.
  for (const path of rawPaths) {
    if (!isRecord(path) || !Array.isArray(path.hops)) continue;
    for (const node of [path.start, ...path.hops.map((hop: unknown) => isRecord(hop) ? hop.target : undefined)]) {
      if (isRecord(node) && Array.isArray(node.key) && !safeRecordTree(node)) withheld.add(String(node.key[0]).trim());
    }
  }
  return withheld;
}

function translateGraphPaths(
  payload: unknown,
  options: SixDegreesOptions,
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
  if (payload.unread === true && payload.paths.length === 0) {
    throw new Error('Live graph search was incomplete.');
  }
  const { paths: rawPaths, ...metadata } = payload;
  if (!safeRecordTree(metadata)) throw new Error('This graph is unavailable.');
  const truncated = Boolean(payload.truncated || payload.unread);
  const lead = containsLead(metadata);
  const withheld = withheldIds(rawPaths);

  const paths: ShortestPathMatch[] = [];
  for (const rawPath of rawPaths) {
    if (withheld.has(options.srcEntityId) || !isRecord(rawPath) || !Array.isArray(rawPath.hops)) continue;
    if ((isRecord(rawPath.start) && (rawPath.start.sentinel || (Array.isArray(rawPath.start.key) &&
        String(rawPath.start.key[0]) !== options.srcEntityId))) || !safeRecordTree(rawPath) || rawPath.hops.length < (options.minHops ?? 1) || rawPath.hops.length > maxHops) continue;
    let prevId = options.srcEntityId;
    let prevName = isRecord(rawPath.start) && typeof rawPath.start.label === 'string' ? rawPath.start.label : prevId;
    const entityIds: string[] = [prevId];
    const hopsDetail: PathHop[] = [];
    let skippedUnsafe = false;

    for (let i = 0; i < rawPath.hops.length; i++) {
      const hop = rawPath.hops[i] as Partial<DdkGraphHop>;
      if (!hop || typeof hop.edgeId !== 'string' || !isRecord(hop.target) || !Array.isArray(hop.target.key)) {
        skippedUnsafe = true;
        break;
      }
      const assumedOpen = Boolean(hop.edgeState?.assumedOpen || hop.edgeState?.assumed_open);
      if (hop.edgeState?.conflict || hop.edgeState?.quarantined || (!includeAssumedOpen && assumedOpen) ||
          (options.asOfYear === undefined && !includeAssumedOpen && hop.edgeState?.current === false)) {
        skippedUnsafe = true;
        break;
      }
      const nextId = entityIdOfNodeRef(hop.target as DdkGraphNodeRef);
      if (withheld.has(nextId) || !isValidEntityId(nextId) || entityIds.includes(nextId) || hop.target.dataset !== 'entities' ||
          hop.target.sentinel || (i < rawPath.hops.length - 1 && hop.target.conduit)) {
        skippedUnsafe = true;
        break;
      }
      const relationshipType = relTypeFromEdgeId(hop.edgeId);
      const nextLabel =
        typeof (hop.target as DdkGraphNodeRef).label === 'string'
          ? (hop.target as DdkGraphNodeRef).label!.trim() || nextId
          : nextId;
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
  const body = {
    catalogId: requestOptions.catalogId ?? 'spicyentities',
    action: 'paths',
    start: { dataset: 'entities', key: [options.srcEntityId] },
    target: { dataset: 'entities', key: [options.dstEntityId] },
    direction: 'both',
    maxHops,
    minHops: options.minHops ?? 1,
    currentOnly: options.asOfYear === undefined ? !options.includeAssumedOpen : false,
    asOfYear: options.asOfYear,
    fsgxPolicy: { blockConduitTransit: true, allowConduitEndpoints: true, excludeSentinels: true },
    limit: options.maxPaths ?? 5,
  };

  const target = new URL(graphApiUrl);
  if (target.pathname.replace(/\/$/, '') === '/api/graph') target.pathname = '/v1/graph/paths';
  const payload = await postGraph(target.href, body, requestOptions);
  return translateGraphPaths(payload, options, performance.now() - startedAt);
}
