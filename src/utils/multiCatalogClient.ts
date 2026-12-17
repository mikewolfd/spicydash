import {
  AtlasConceptHit,
  CatalogStatusSummary,
  ConflictTriangleItem,
  EntityArchetypeId,
  FederationGraphPayload,
  FederationRoutePayload,
  GraphNodeSummary,
  GraphPathResult,
  LifecycleTimelineItem,
  LiveActivityFeedPayload,
  LiveArchetypeDossier,
  LiveSearchMatch,
  PopularActLineageItem,
  RollupMode,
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

async function fetchApiJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, signal ? { signal } : undefined);
  if (!res.ok) {
    let detail = `Live catalog request failed (HTTP ${res.status}).`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) detail = body.error;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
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
}): Promise<import('../types/civic').PrecomputedTrailsBundle> {
  const qs = new URLSearchParams();
  if (params?.insightId) qs.set('insightId', params.insightId);
  if (params?.archetype) qs.set('archetype', params.archetype);
  if (params?.template) qs.set('template', params.template);
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return fetchApiJson(`/api/trails${suffix}`);
}
