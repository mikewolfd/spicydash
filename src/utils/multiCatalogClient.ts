import type { EntityArchetypeId } from '../types/navigation.ts';
import type {
  CatalogStatusSummary,
  CatalogTablePreviewResponse,
  FederationGraphPayload,
  PrecomputedTrail,
  PrecomputedTrailsBundle,
} from '../types/catalog.ts';
import type {
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  GraphPathResult,
} from '../types/graph.ts';
import type {
  CrsTopicsIndexPayload,
  DashboardExploreResponse,
  LiveActivityFeedPayload,
  LiveArchetypeDossier,
  MemberVotesPayload,
  MultiCatalogSearchResponse,
  TopicBriefingPayload,
} from '../types/entities.ts';
import type { SourceDetailPayload, SourcesPayload } from '../types/sources.ts';

import {
  csvOfExplorer,
  EXPLORER_PAGE_SIZE,
  pageOfExplorer,
  type ExplorerCsv,
  type ExplorerFirstPages,
  type PublishedExplorer,
} from './explorerPages.ts';
import type { DashboardExploreParams } from './explorerRows.ts';
import { getTrailsForContext } from './precomputedTrails.ts';
import {
  pageOfRelationshipSet,
  type EntityRelationshipSet,
  type RelationshipPage,
} from './relationshipPages.ts';
import { findRecord, isNotFound, loadSiteFile, previewFileOf } from './siteData.ts';
import { toPolicyAreaSlug } from './topicSlug.ts';
import { ApiError } from './userSafeError.ts';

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

export function fetchLiveActivity(signal?: AbortSignal): Promise<LiveActivityFeedPayload> {
  return loadSiteFile('activity', signal);
}

/** Loaded on the first search: it is not needed to show a page. */
export async function fetchMultiCatalogSearch(
  query: string,
  options?: { exact?: boolean }
): Promise<MultiCatalogSearchResponse> {
  const { siteSearch } = await import('./siteSearch.ts');
  return siteSearch.search(query, { exact: options?.exact ?? false });
}

/** Trails depend on the record type only, so they are not repeated in every record. */
async function loadTrailsFor(archetype: EntityArchetypeId): Promise<PrecomputedTrail[] | undefined> {
  try {
    const { trails } = await fetchPrecomputedTrails();
    return getTrailsForContext(trails, { archetype, limit: 2 });
  } catch (err) {
    console.warn('[multiCatalogClient] table guides unavailable:', err);
    return undefined;
  }
}

export async function fetchArchetypeDossier(
  archetype: EntityArchetypeId,
  key: string,
  signal?: AbortSignal
): Promise<LiveArchetypeDossier> {
  const record = await findRecord(archetype, key, signal);
  if (!record) {
    throw new ApiError('We couldn’t find this public record.', {
      kind: 'not-found',
      retryable: false,
      status: 404,
    });
  }
  const { dossier } = record;
  if (dossier.notFound) return dossier;
  return { ...dossier, precomputedTrails: await loadTrailsFor(dossier.archetype) };
}

/** Empty when the publisher has no summary of the bill. */
export async function fetchBillPublisherSummary(billKey: string, signal?: AbortSignal): Promise<string> {
  return (await findRecord('bill-diff', billKey, signal))?.summary ?? '';
}

export function fetchMemberVotes(
  bioguideId: string,
  signal?: AbortSignal
): Promise<MemberVotesPayload> {
  return loadSiteFile(`votes/${bioguideId.trim().toLowerCase()}`, signal);
}

export function fetchGraphSummary(signal?: AbortSignal): Promise<GraphSummaryResponse> {
  return loadSiteFile('graph-summary', signal);
}

/** The connection finder and its file are loaded when a reader first uses it. */
const loadFinder = () => import('./connectionFinder.ts');

export async function fetchGraphNodes(query: string, limit = 8): Promise<GraphNodeSummary[]> {
  return (await loadFinder()).findNodes(query, limit);
}

export async function fetchGraphPath(from: string, to: string, maxHops = 4): Promise<GraphPathResult> {
  return (await loadFinder()).findPath(from, to, maxHops);
}

export async function fetchGraphNeighborhood(
  key: string,
  maxLinks = 12,
  maxKeystones = 6
): Promise<GraphNeighborhoodAnalysis> {
  return (await loadFinder()).analyzeNeighborhood(key, maxLinks, maxKeystones);
}

export function fetchFederationGraph(signal?: AbortSignal): Promise<FederationGraphPayload> {
  return loadSiteFile('federation', signal);
}

export function fetchPrecomputedTrails(signal?: AbortSignal): Promise<PrecomputedTrailsBundle> {
  return loadSiteFile('trails', signal);
}

export function fetchTopicsIndex(signal?: AbortSignal): Promise<CrsTopicsIndexPayload> {
  return loadSiteFile('topics', signal);
}

/** Other names of a topic, and its official identifiers, lead to the same page. */
export async function fetchTopicBriefing(
  topicId: string,
  signal?: AbortSignal
): Promise<TopicBriefingPayload> {
  const slug = toPolicyAreaSlug(topicId);
  try {
    return await loadSiteFile(`topics/${slug}`, signal);
  } catch (err) {
    if (!isNotFound(err)) throw err;
    const names = await loadSiteFile<Record<string, string>>('topic-names', signal);
    const known = names[topicId.trim().toLowerCase()] ?? names[slug];
    if (!known) throw err;
    return loadSiteFile(`topics/${known}`, signal);
  }
}

export function fetchSourcesIndex(signal?: AbortSignal): Promise<SourcesPayload> {
  return loadSiteFile('sources', signal);
}

export function fetchSourceDetail(sourceId: string, signal?: AbortSignal): Promise<SourceDetailPayload> {
  return loadSiteFile(`sources/${sourceId.trim().toLowerCase()}`, signal);
}

export function fetchTablePreview(
  tableName: string,
  signal?: AbortSignal
): Promise<CatalogTablePreviewResponse> {
  return loadSiteFile(previewFileOf(tableName), signal);
}

export type ExploreParams = Omit<DashboardExploreParams, 'insightId'>;

/** The first page is a small file of its own; the whole table loads when the reader asks for more. */
async function loadFirstPage(
  insightId: string,
  tab: string | undefined,
  signal?: AbortSignal
): Promise<DashboardExploreResponse> {
  const index = await loadSiteFile<ExplorerFirstPages>(`explore/${insightId}`, signal);
  return (tab && index.tabs[tab]) || index.tabs[index.defaultTab];
}

async function loadWholeTable(
  insightId: string,
  tab: string | undefined,
  signal?: AbortSignal
): Promise<PublishedExplorer> {
  const { activeTab } = await loadFirstPage(insightId, tab, signal);
  return loadSiteFile(`explore/${insightId}/${activeTab}`, signal);
}

export async function fetchDashboardExplore(
  insightId: string,
  params: ExploreParams,
  signal?: AbortSignal
): Promise<DashboardExploreResponse> {
  const { query, filter, sort, page, pageSize, tab } = params;
  const isPlain = !query?.trim() && (!filter || filter === 'all') && !sort && (page ?? 1) === 1;
  if (isPlain && pageSize === EXPLORER_PAGE_SIZE) return loadFirstPage(insightId, tab, signal);
  return pageOfExplorer(await loadWholeTable(insightId, tab, signal), { insightId, ...params });
}

export async function fetchDashboardCsv(
  insightId: string,
  params: ExploreParams,
  signal?: AbortSignal
): Promise<ExplorerCsv> {
  return csvOfExplorer(await loadWholeTable(insightId, params.tab, signal), { insightId, ...params });
}

export async function fetchEntityRelationshipsPage(
  archetype: EntityArchetypeId,
  key: string,
  params: { q?: string; role?: string; page?: number; pageSize?: number },
  signal?: AbortSignal
): Promise<RelationshipPage> {
  const record = await findRecord(archetype, key, signal);
  const links = record?.linksFile
    ? await loadSiteFile<EntityRelationshipSet>(record.linksFile, signal)
    : record?.links;
  return pageOfRelationshipSet(
    links ?? { entityTitle: record?.dossier.title ?? key, edges: [], degrees: {}, destinations: {} },
    key,
    params
  );
}
