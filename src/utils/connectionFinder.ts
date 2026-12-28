import type { SixDegreesOptions } from '../types/spicyEntities.ts';
import { GRAPH_PATHS_URL } from '../config/catalogUrls.ts';
import { queryDdkGraphPaths } from './entities/ddkGraphClient.ts';
import { serviceUnavailable } from './entities/graphRequest.ts';
import { isValidEntityId } from './entities/transport.ts';
/** Answers the connection finder in the browser, from the published relationship file. */
import type {
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  GraphPathResult,
  TraceOptions,
} from '../types/graph.ts';
import {
  destinationsOf,
  indexConnections,
  neighborhoodFileOf,
  type ConnectionFile,
  type ConnectionIndex,
  type NeighborhoodFile,
} from './connectionFile.ts';
import { emptyNeighborhood } from './csrGraphIndex.ts';
import { loadSiteFile } from './siteData.ts';
import { TtlCache } from './ttlCache.ts';

/** Kept for the whole visit: the file is large, and a reader usually tries several names. */
const indexCache = new TtlCache<ConnectionIndex>({ ttlMs: 24 * 60 * 60 * 1000, maxEntries: 1 });

function loadConnections(): Promise<ConnectionIndex> {
  return indexCache.getOrLoad('connections', async () =>
    indexConnections(await loadSiteFile<ConnectionFile>('connections'))
  );
}

export async function suggestNodes(query: string, limit: number): Promise<GraphNodeSummary[]> {
  return (await loadConnections()).graph.searchNodes(query.trim(), limit);
}

// Cache the pair together so receipts always come from the graph's own release.
// A single search must not cancel the shared download for the next search.
async function loadPublishedGraph() {
  const [{ fetchPublicationV2 }, { openGraphSession }] = await Promise.all([
    import('./entities/manifest.ts'), import('./entities/graphSession.ts'),
  ]);
  const manifest = await fetchPublicationV2();
  const session = await openGraphSession(manifest, 'all');
  return { manifest, session };
}

const publishedGraph = new TtlCache<Awaited<ReturnType<typeof loadPublishedGraph>>>({ ttlMs: 600_000, maxEntries: 1 });

async function entityPath(options: SixDegreesOptions, signal?: AbortSignal) {
  try {
    return { receipts: await queryDdkGraphPaths(GRAPH_PATHS_URL, options, { signal }) };
  } catch (error) {
    if (!serviceUnavailable(error) || signal?.aborted || options.asOfYear !== undefined) throw error;
    console.warn('[connectionFinder] live graph unavailable', { source: 'graph', op: 'paths', errorClass: 'unavailable' });
    // The directory lacks conduit classifications. Only the release graph can enforce the same transit rules.
    const { manifest, session } = await publishedGraph.getOrLoad('all', loadPublishedGraph);
    signal?.throwIfAborted();
    const receipts = await session.findPaths({ ...options, strictTransit: true });
    signal?.throwIfAborted();
    receipts.hubCapExplanation = 'Searched the published graph. ' + receipts.hubCapExplanation;
    return { receipts, manifest };
  }
}

export async function findPath(
  from: string,
  to: string,
  maxHops: number,
  options: TraceOptions = { minHops: 1 }
): Promise<GraphPathResult> {
  const index = isValidEntityId(from.trim()) && isValidEntityId(to.trim()) ? null : await loadConnections();
  const start = index?.graph.resolveNode(from.trim());
  const target = index?.graph.resolveNode(to.trim());
  const srcEntityId = start?.id ?? from.trim();
  const dstEntityId = target?.id ?? to.trim();
  if (isValidEntityId(srcEntityId) && isValidEntityId(dstEntityId)) {
    const path = await entityPath({ srcEntityId, dstEntityId, maxHops,
      minHops: options.minHops, asOfYear: options.asOfYear }, options.signal);
    const { receipts } = path;
    return { fromId: srcEntityId, toId: dstEntityId, fromLabel: start?.label ?? from, toLabel: target?.label ?? to,
      found: receipts.found, hopCount: receipts.paths[0]?.hops ?? 0, note: receipts.hubCapExplanation, edges: [], ...path };
  }
  if (!index || options.asOfYear !== undefined || options.minHops === 2) throw new Error('These filters require the live graph.');
  const path = index.graph.findBidirectionalShortestPath(from.trim(), to.trim(), maxHops);
  if (path.edges.some((edge) => edge.conflict)) throw new Error('Disputed connection refused.');
  return { ...path, destinations: destinationsOf(index, path.edges.flatMap((e) => [e.subjectId, e.objectId])) };
}

/** Read from a small file for each record. The build works these out from the whole relationship file. */
export async function analyzeNeighborhood(recordId: string): Promise<GraphNeighborhoodAnalysis> {
  const id = recordId.trim();
  const file = await loadSiteFile<NeighborhoodFile>(neighborhoodFileOf(id));
  return file[id.toLowerCase()] ?? emptyNeighborhood(id);
}
