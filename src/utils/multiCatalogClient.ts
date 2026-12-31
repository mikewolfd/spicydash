import { creditsOf, safeRecordTree } from './entities/publicRecords.ts';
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
  TraceOptions,
} from '../types/graph.ts';
import type {
  CrsTopicsIndexPayload,
  DashboardExploreResponse,
  LiveActivityFeedPayload,
  LiveArchetypeDossier,
  MemberVotesPayload,
  MultiCatalogSearchResponse,
  SearchEngine,
  SearchOptions,
  ShowOpening,
  TopicBriefingPayload,
} from '../types/entities.ts';
import type { RecordList } from '../types/recordLists.ts';
import type { SourceDetailPayload, SourcesPayload } from '../types/sources.ts';

import {
  csvOfFile,
  EXPLORER_PAGE_SIZE,
  pageOfFile,
  type ExplorerCsv,
  type ExplorerFile,
  type ExplorerFirstPages,
} from './explorerPages.ts';
import type { DashboardExploreParams } from './explorerRows.ts';
import { getTrailsForContext } from './precomputedTrails.ts';
import { loadRecordPages } from './recordPages.ts';
import { pageOfRelationshipSet, type RelationshipPage } from './relationshipPages.ts';
import { isNotFound, loadSiteFile } from './siteData.ts';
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
let loadSearchEngine = async (): Promise<SearchEngine> => (await import('./siteSearch.ts')).siteSearch;

let isMatchVisible: SearchEngine['isMatchVisible'];

/** Puts another search engine behind the search box. docs/SEARCH_ENGINE.md says what it must return. */
export function provideSearchEngine(loader: () => Promise<SearchEngine>): void {
  loadSearchEngine = loader;
  isMatchVisible = undefined;
}

/** Shared previews and cached answers can predate a withdrawal on a different query. */
export function recheckSearchResponse(answer: MultiCatalogSearchResponse): MultiCatalogSearchResponse {
  if (!isMatchVisible) return answer;
  const matches = answer.matches.filter(isMatchVisible);
  return matches.length === answer.matches.length ? answer : { ...answer, matches };
}

function publicSearchResponse(result: MultiCatalogSearchResponse): MultiCatalogSearchResponse {
  return { ...result, matches: result.matches.filter(safeRecordTree).map((match) => {
    const credits = match.credits ?? creditsOf(match);
    return credits.length ? { ...match, credits } : match;
  }) };
}

export async function fetchMultiCatalogSearch(
  query: string,
  options?: Partial<SearchOptions>
): Promise<MultiCatalogSearchResponse> {
  const onLocal = options?.onLocal;
  const engine = await loadSearchEngine();
  options?.signal?.throwIfAborted();
  isMatchVisible = engine.isMatchVisible;
  const result = await engine.search(query, {
    exact: options?.exact ?? false,
    collapseGroups: options?.collapseGroups ?? true,
    submitted: options?.submitted ?? false,
    signal: options?.signal,
    ...(options?.forceRetry ? { forceRetry: true } : {}),
    onLocal: onLocal && ((local) => onLocal(publicSearchResponse(local))),
  });
  return publicSearchResponse(result);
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

const NO_SUCH_RECORD = { kind: 'not-found', retryable: false, status: 404 } as const;

export async function fetchArchetypeDossier(
  archetype: EntityArchetypeId,
  key: string,
  signal?: AbortSignal,
  showOpening?: ShowOpening
): Promise<LiveArchetypeDossier> {
  const { buildRecordPage } = await loadRecordPages();
  const dossier = await buildRecordPage(archetype, key, (opening) => {
    // A reader who has left also stops the reads that were still to come.
    signal?.throwIfAborted();
    if (!safeRecordTree(opening)) throw new ApiError('Record unavailable', NO_SUCH_RECORD);
    if (archetype !== 'federal-judge') showOpening?.(opening);
  });
  signal?.throwIfAborted();
  if (!safeRecordTree(dossier)) throw new ApiError('Record unavailable', NO_SUCH_RECORD);
  if (dossier.notFound) return dossier;
  const credits = dossier.credits ?? creditsOf(dossier);
  return { ...dossier, ...(credits.length && { credits }), precomputedTrails: await loadTrailsFor(dossier.archetype) };
}

/** Empty when the publisher has no summary of the bill. */
export async function fetchBillPublisherSummary(billKey: string): Promise<string> {
  return (await loadRecordPages()).loadBillSummary(billKey);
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
let loadFinder = async (): Promise<ConnectionFinder> => import('./connectionFinder.ts');

export interface ConnectionFinder {
  suggestNodes(query: string, limit: number): Promise<GraphNodeSummary[]>;
  findPath(from: string, to: string, maxHops: number, options?: TraceOptions): Promise<GraphPathResult>;
  analyzeNeighborhood(recordId: string): Promise<GraphNeighborhoodAnalysis>;
}

/** Puts another connection finder behind the connection tracer. */
export function provideConnectionFinder(loader: () => Promise<ConnectionFinder>): void {
  loadFinder = loader;
}

export async function fetchGraphNodes(query: string, limit = 8): Promise<GraphNodeSummary[]> {
  return (await (await loadFinder()).suggestNodes(query, limit)).filter(safeRecordTree);
}

export async function fetchGraphPath(from: string, to: string, maxHops = 6, options?: TraceOptions): Promise<GraphPathResult> {
  const result = await (await loadFinder()).findPath(from, to, maxHops, options);
  if (!safeRecordTree(result)) throw new Error('This route is unavailable.');
  return result;
}

export async function fetchGraphNeighborhood(
  recordId: string
): Promise<GraphNeighborhoodAnalysis> {
  const neighborhood = await (await loadFinder()).analyzeNeighborhood(recordId);
  if (!safeRecordTree(neighborhood)) throw new Error('Connections unavailable');
  return neighborhood;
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

/** Null for a type with nothing to list. */
export async function fetchRecordList(archetype: EntityArchetypeId, signal?: AbortSignal): Promise<RecordList | null> {
  try {
    return await loadSiteFile<RecordList>(`records/${archetype}`, signal);
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

export function fetchSourceDetail(sourceId: string, signal?: AbortSignal): Promise<SourceDetailPayload> {
  return loadSiteFile(`sources/${sourceId.trim().toLowerCase()}`, signal);
}

export async function fetchTablePreview(tableName: string): Promise<CatalogTablePreviewResponse> {
  const preview = await (await loadRecordPages()).previewTable(tableName);
  if (!preview) throw new ApiError('No table with this name is in the catalog.', NO_SUCH_RECORD);
  return preview;
}

export type ExploreParams = Omit<DashboardExploreParams, 'insightId'>;

/** The first page is a small file of its own; more of the table loads when the reader asks for it. */
async function loadFirstPage(
  insightId: string,
  tab: string | undefined,
  signal?: AbortSignal
): Promise<DashboardExploreResponse> {
  const index = await loadSiteFile<ExplorerFirstPages>(`explore/${insightId}`, signal);
  return (tab && index.tabs[tab]) || index.tabs[index.defaultTab];
}

/** A table and the folder of its blocks, if it is a large one. */
async function loadTable(
  insightId: string,
  tab: string | undefined,
  signal?: AbortSignal
): Promise<[file: ExplorerFile, folder: string]> {
  const { activeTab } = await loadFirstPage(insightId, tab, signal);
  const folder = `explore/${insightId}/${activeTab}`;
  return [await loadSiteFile<ExplorerFile>(folder, signal), folder];
}

export async function fetchDashboardExplore(
  insightId: string,
  params: ExploreParams,
  signal?: AbortSignal
): Promise<DashboardExploreResponse> {
  const { query, filter, sort, page, pageSize, tab } = params;
  const isPlain = !query?.trim() && (!filter || filter === 'all') && !sort && (page ?? 1) === 1;
  if (isPlain && pageSize === EXPLORER_PAGE_SIZE) return loadFirstPage(insightId, tab, signal);
  return pageOfFile(...(await loadTable(insightId, tab, signal)), { insightId, ...params }, signal);
}

export async function fetchDashboardCsv(
  insightId: string,
  params: ExploreParams,
  signal?: AbortSignal
): Promise<ExplorerCsv> {
  return csvOfFile(...(await loadTable(insightId, params.tab, signal)), { insightId, ...params }, signal);
}

export async function fetchEntityRelationshipsPage(
  archetype: EntityArchetypeId,
  key: string,
  params: { q?: string; role?: string; page?: number; pageSize?: number },
  signal?: AbortSignal
): Promise<RelationshipPage> {
  const links = await (await loadRecordPages()).loadRelationships(archetype, key);
  signal?.throwIfAborted();
  return pageOfRelationshipSet(links, key, params);
}
