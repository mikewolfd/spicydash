/** Answers the connection finder in the browser, from the published relationship file. */
import type {
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  GraphPathResult,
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

export async function findPath(
  from: string,
  to: string,
  maxHops: number
): Promise<GraphPathResult> {
  const index = await loadConnections();
  const path = index.graph.findBidirectionalShortestPath(from.trim(), to.trim(), maxHops);
  return { ...path, destinations: destinationsOf(index, path.edges.flatMap((e) => [e.subjectId, e.objectId])) };
}

/** Read from a small file for each record. The build works these out from the whole relationship file. */
export async function analyzeNeighborhood(recordId: string): Promise<GraphNeighborhoodAnalysis> {
  const id = recordId.trim();
  const file = await loadSiteFile<NeighborhoodFile>(neighborhoodFileOf(id));
  return file[id.toLowerCase()] ?? emptyNeighborhood(id);
}
