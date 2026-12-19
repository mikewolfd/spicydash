import { fetchApiJson } from './api';
import type {
  AtlasConceptHit,
  CatalogStatusSummary,
  ConflictTriangleItem,
  DashboardExploreResponse,
  EntityArchetypeId,
  EntityRelationshipsPageResponse,
  FederationGraphPayload,
  FederationRoutePayload,
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  GraphPathResult,
  LifecycleTimelineItem,
  LiveActivityFeedPayload,
  LiveArchetypeDossier,
  LiveSearchMatch,
  PopularActLineageItem,
  PrecomputedTrailsBundle,
  RollupMode,
  TopicBriefingPayload,
} from '../types/civic';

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
  refresh = false
): Promise<LiveActivityFeedPayload> {
  const url = refresh ? '/api/activity?refresh=1' : '/api/activity';
  return fetchApiJson(url);
}

export function fetchCatalogStatuses(): Promise<{ catalogs: CatalogStatusSummary[] }> {
  return fetchApiJson('/api/catalogs/status');
}

export function fetchMultiCatalogSearch(
  query: string,
  signal?: AbortSignal
): Promise<{
  query: string;
  detectedIdentifiers: { name: string; concept: string; description: string }[];
  matches: LiveSearchMatch[];
}> {
  return fetchApiJson(`/api/search?q=${encodeURIComponent(query)}`, signal);
}

export function fetchArchetypeDossier(
  archetype: EntityArchetypeId,
  key: string,
  rollupMode: RollupMode = 'legal'
): Promise<LiveArchetypeDossier> {
  return fetchApiJson(
    `/api/entities/${encodeURIComponent(archetype)}/${encodeURIComponent(key)}?rollup=${rollupMode}`
  );
}

export function fetchGraphSummary(): Promise<GraphSummaryResponse> {
  return fetchApiJson('/api/graph/summary');
}

export async function fetchGraphNodes(
  query: string,
  limit = 8
): Promise<GraphNodeSummary[]> {
  const data = await fetchApiJson<{ nodes: GraphNodeSummary[] }>(
    `/api/graph/nodes?q=${encodeURIComponent(query)}&limit=${limit}`
  );
  return data.nodes ?? [];
}

export function fetchGraphPath(
  from: string,
  to: string,
  maxHops = 4
): Promise<GraphPathResult> {
  return fetchApiJson(
    `/api/graph/path?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&maxHops=${maxHops}`
  );
}

export function fetchGraphNeighborhood(
  key: string,
  maxLinks = 12,
  maxKeystones = 6
): Promise<GraphNeighborhoodAnalysis> {
  return fetchApiJson(
    `/api/graph/neighborhood?key=${encodeURIComponent(key)}&maxLinks=${maxLinks}&maxKeystones=${maxKeystones}`
  );
}

export function fetchConflictTriangles(
  kind = 'all',
  limit = 40
): Promise<{ totalConflicts: number; items: ConflictTriangleItem[] }> {
  return fetchApiJson(
    `/api/graph/conflicts?kind=${encodeURIComponent(kind)}&limit=${limit}`
  );
}

export function fetchLivingLawLineage(
  query: string,
  limit = 30
): Promise<{ totalPopularActs: number; items: PopularActLineageItem[] }> {
  return fetchApiJson(
    `/api/graph/lineage?q=${encodeURIComponent(query)}&limit=${limit}`
  );
}

export function fetchAtlasBridge(
  query: string,
  scheme = 'all',
  limit = 24
): Promise<{
  schemes: { scheme: string; name: string }[];
  totalConcepts: number;
  hits: AtlasConceptHit[];
}> {
  return fetchApiJson(
    `/api/graph/atlas?q=${encodeURIComponent(query)}&scheme=${encodeURIComponent(scheme)}&limit=${limit}`
  );
}

export function fetchLifecycleTimeline(
  query = '',
  limit = 35,
  scope: 'agencies' | 'entities' | 'all' = 'all'
): Promise<{
  totalLifecycleEvents: number;
  totalRedirects: number;
  totalAgencyEvents: number;
  items: LifecycleTimelineItem[];
}> {
  return fetchApiJson(
    `/api/graph/lifecycle?q=${encodeURIComponent(query)}&limit=${limit}&scope=${scope}`
  );
}

export function fetchFederationGraph(): Promise<FederationGraphPayload> {
  return fetchApiJson('/api/federation/graph');
}

export function fetchFederationRoute(
  from: string,
  to: string,
  maxHops = 6
): Promise<FederationRoutePayload> {
  return fetchApiJson(
    `/api/federation/route?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&maxHops=${maxHops}`
  );
}

export function fetchPrecomputedTrails(params?: {
  insightId?: string;
  archetype?: EntityArchetypeId;
  template?: string;
  limit?: number;
}): Promise<PrecomputedTrailsBundle> {
  const qs = new URLSearchParams();
  if (params?.insightId) qs.set('insightId', params.insightId);
  if (params?.archetype) qs.set('archetype', params.archetype);
  if (params?.template) qs.set('template', params.template);
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return fetchApiJson(`/api/trails${suffix}`);
}

export function fetchTopicBriefing(
  topicId: string
): Promise<TopicBriefingPayload> {
  return fetchApiJson(`/api/topics/${encodeURIComponent(topicId)}`);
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

