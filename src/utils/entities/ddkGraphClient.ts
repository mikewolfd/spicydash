/**
 * Client for live `ddk-search-graph-v2` `/api/graph` path and neighbor queries.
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
import { isAllowedDdkEndpointUrl, readBoundedJson, strictBrowserFetch } from '../api.ts';
import { discardBody } from '../ddkFetch.ts';
import { countOf } from '../joinNames.ts';
import { classifyRelationshipFamily, DEFAULT_MAX_HOPS, DEFAULT_TIER1_HUB_CAP, DEFAULT_TIER2_HUB_CAP } from './graphCore.ts';
import { isPlainRecord } from './transport.ts';

const DEFAULT_GRAPH_TIMEOUT_MS = 4_000;
const MAX_GRAPH_RESPONSE_BYTES = 2 * 1024 * 1024;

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
  const serverNote = typeof payload.note === 'string' && payload.note.trim() ? ` ${payload.note.trim()}` : '';

  const paths: ShortestPathMatch[] = [];
  for (const rawPath of payload.paths) {
    if (!isRecord(rawPath) || !Array.isArray(rawPath.hops)) continue;
    let prevId = options.srcEntityId;
    const entityIds: string[] = [prevId];
    const hopsDetail: PathHop[] = [];
    let skippedUnsafe = false;

    for (let i = 0; i < rawPath.hops.length; i++) {
      const hop = rawPath.hops[i] as Partial<DdkGraphHop>;
      if (!hop || typeof hop.edgeId !== 'string' || !isRecord(hop.target) || !Array.isArray(hop.target.key)) {
        skippedUnsafe = true;
        break;
      }
      if (hop.edgeState?.conflict || hop.edgeState?.quarantined) {
        skippedUnsafe = true;
        break;
      }
      const nextId = entityIdOfNodeRef(hop.target as DdkGraphNodeRef);
      if (!nextId) {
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
        fromName: prevId,
        toEntityId: nextId,
        toName: nextLabel,
        edgeIdx: i,
        relTypeId: i,
        relationshipType,
        family: classifyRelationshipFamily(relationshipType),
        direction: hop.direction === 'in' ? -1 : 1,
        flags: hop.edgeState?.current === false ? 0 : 1,
        assumedOpen: false,
      });
      entityIds.push(nextId);
      prevId = nextId;
    }

    if (skippedUnsafe || hopsDetail.length === 0) continue;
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
    found: paths.length > 0,
    tierUsed: paths.length > 0 ? 1 : null,
    hubCapUsed: paths.length > 0 ? base.tier1HubCap : null,
    hubCapExplanation:
      paths.length > 0
        ? `Answered by the live connection graph service.${serverNote}`
        : `No route within ${countOf(maxHops, 'step')} was returned by the live connection graph service.${serverNote}`,
    paths,
  };
}

export async function queryDdkGraphPaths(
  graphApiUrl: string,
  options: SixDegreesOptions,
  requestOptions: {
    catalogId?: string;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    allowLocalHttp?: boolean;
  } = {}
): Promise<SixDegreesSearchResult> {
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
    currentOnly: !options.includeAssumedOpen,
    limit: options.maxPaths ?? 5,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestOptions.timeoutMs ?? DEFAULT_GRAPH_TIMEOUT_MS);
  const onOuterAbort = () => controller.abort(requestOptions.signal?.reason);
  requestOptions.signal?.addEventListener('abort', onOuterAbort, { once: true });

  try {
    const res = await strictBrowserFetch(
      graphApiUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: controller.signal,
      },
      requestOptions.fetchImpl
    );
    if (res.redirected || (res.status >= 300 && res.status < 400)) {
      await discardBody(res);
      throw new Error('Graph API redirect refused.');
    }
    if (!res.ok) {
      await discardBody(res);
      throw new Error(`HTTP ${res.status}`);
    }
    const payload = await readBoundedJson(res, MAX_GRAPH_RESPONSE_BYTES, 'Graph API response');
    return translateGraphPaths(payload, options, performance.now() - startedAt);
  } finally {
    clearTimeout(timeout);
    requestOptions.signal?.removeEventListener('abort', onOuterAbort);
  }
}
