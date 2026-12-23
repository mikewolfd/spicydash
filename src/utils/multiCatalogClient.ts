import { fetchApiJson } from './api';
import type {
  EntityArchetypeId,
  RollupMode,
} from '../types/navigation';
import type {
  CatalogStatusSummary,
  FederationGraphPayload,
  PrecomputedTrailsBundle,
} from '../types/catalog';
import type {
  EntityRelationshipsPageResponse,
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  GraphPathResult,
} from '../types/graph';
import type {
  CrsTopicsIndexPayload,
  DashboardExploreResponse,
  LiveActivityFeedPayload,
  LiveArchetypeDossier,
  MemberVotesPayload,
  MultiCatalogSearchResponse,
  TopicBriefingPayload,
} from '../types/entities';
import type { SourceDetailPayload, SourcesPayload } from '../types/sources';

export interface GraphSummaryResponse {
  catalogs: CatalogStatusSummary[];
  totalEdges: number;
  nodeCount?: number;
  indexBuildTimeMs?: number;
  conflictEdgeCount: number;
  relationshipTypes: { type: string; label: string; count: number }[];
  identifierGrammarCount: number;
  agencyCount: number;
  agencyAliasCount: number;
  popularActCount: number;
  atlasSchemeCount: number;
  atlasConceptCount: number;
  atlasRelationCount: number;
  witnessDecisionCount: number;
  lifecycleEventCount: number;
  redirectCount: number;
  demoPathPair: {
    from: { id: string; label: string };
    to: { id: string; label: string };
  };
}

export function fetchLiveActivity(
  refresh = false,
  signal?: AbortSignal
): Promise<LiveActivityFeedPayload> {
  const url = refresh ? '/api/activity?refresh=1' : '/api/activity';
  return fetchApiJson(url, signal);
}

export function fetchMultiCatalogSearch(
  query: string,
  signal?: AbortSignal,
  options?: { exact?: boolean }
): Promise<MultiCatalogSearchResponse> {
  const exactParam = options?.exact ? '&exact=1' : '';
  return fetchApiJson(`/api/search?q=${encodeURIComponent(query)}${exactParam}`, signal);
}

export function fetchArchetypeDossier(
  archetype: EntityArchetypeId,
  key: string,
  rollupMode: RollupMode = 'legal',
  signal?: AbortSignal
): Promise<LiveArchetypeDossier> {
  return fetchApiJson(
    `/api/entities/${encodeURIComponent(archetype)}/${encodeURIComponent(key)}?rollup=${rollupMode}`,
    signal
  );
}

export function fetchBillPublisherSummary(
  billKey: string,
  signal?: AbortSignal
): Promise<{ summaryText: string; coverage: import('../types/coverage').CoverageState }> {
  return fetchApiJson(
    `/api/entities/bill-diff/${encodeURIComponent(billKey)}/summary`,
    signal
  );
}

export function fetchMemberVotes(
  bioguideId: string,
  signal?: AbortSignal
): Promise<MemberVotesPayload> {
  return fetchApiJson(
    `/api/entities/member-of-congress/${encodeURIComponent(bioguideId)}/votes`,
    signal
  );
}

export function fetchGraphSummary(
  signal?: AbortSignal
): Promise<GraphSummaryResponse> {
  return fetchApiJson('/api/graph/summary', signal);
}

export async function fetchGraphNodes(
  query: string,
  limit = 8,
  signal?: AbortSignal
): Promise<GraphNodeSummary[]> {
  const data = await fetchApiJson<{ nodes: GraphNodeSummary[] }>(
    `/api/graph/nodes?q=${encodeURIComponent(query)}&limit=${limit}`,
    signal
  );
  return data.nodes ?? [];
}

export function fetchGraphPath(
  from: string,
  to: string,
  maxHops = 4,
  signal?: AbortSignal
): Promise<GraphPathResult> {
  return fetchApiJson(
    `/api/graph/path?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&maxHops=${maxHops}`,
    signal
  );
}

export function fetchGraphNeighborhood(
  key: string,
  maxLinks = 12,
  maxKeystones = 6,
  signal?: AbortSignal
): Promise<GraphNeighborhoodAnalysis> {
  return fetchApiJson(
    `/api/graph/neighborhood?key=${encodeURIComponent(key)}&maxLinks=${maxLinks}&maxKeystones=${maxKeystones}`,
    signal
  );
}

export function fetchFederationGraph(
  signal?: AbortSignal
): Promise<FederationGraphPayload> {
  return fetchApiJson('/api/federation/graph', signal);
}

export function fetchPrecomputedTrails(
  params?: {
    insightId?: string;
    archetype?: EntityArchetypeId;
    template?: string;
    limit?: number;
  },
  signal?: AbortSignal
): Promise<PrecomputedTrailsBundle> {
  const qs = new URLSearchParams();
  if (params?.insightId) qs.set('insightId', params.insightId);
  if (params?.archetype) qs.set('archetype', params.archetype);
  if (params?.template) qs.set('template', params.template);
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return fetchApiJson(`/api/trails${suffix}`, signal);
}

export function fetchTopicsIndex(
  signal?: AbortSignal
): Promise<CrsTopicsIndexPayload> {
  return fetchApiJson('/api/topics', signal);
}

export function fetchTopicBriefing(
  topicId: string,
  signal?: AbortSignal
): Promise<TopicBriefingPayload> {
  return fetchApiJson(`/api/topics/${encodeURIComponent(topicId)}`, signal);
}

export function fetchSourcesIndex(signal?: AbortSignal): Promise<SourcesPayload> {
  return fetchApiJson('/api/sources', signal);
}

export function fetchSourceDetail(
  sourceId: string,
  signal?: AbortSignal
): Promise<SourceDetailPayload> {
  return fetchApiJson(`/api/sources/${encodeURIComponent(sourceId)}`, signal);
}

export function fetchDashboardExplore(
  insightId: string,
  params: {
    q?: string;
    filter?: string;
    tab?: string;
    sort?: string;
    dir?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  },
  signal?: AbortSignal
): Promise<DashboardExploreResponse> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.filter && params.filter !== 'all') qs.set('filter', params.filter);
  if (params.tab) qs.set('tab', params.tab);
  if (params.sort) qs.set('sort', params.sort);
  if (params.dir) qs.set('dir', params.dir);
  if (params.page && params.page > 1) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return fetchApiJson(`/api/insights/${encodeURIComponent(insightId)}/explore${suffix}`, signal);
}

export function fetchEntityRelationshipsPage(
  archetype: EntityArchetypeId,
  key: string,
  params: {
    q?: string;
    role?: string;
    page?: number;
    pageSize?: number;
  },
  signal?: AbortSignal
): Promise<EntityRelationshipsPageResponse> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.role && params.role !== 'all') qs.set('role', params.role);
  if (params.page && params.page > 1) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return fetchApiJson(
    `/api/entities/${encodeURIComponent(archetype)}/${encodeURIComponent(key)}/relationships${suffix}`,
    signal
  );
}

