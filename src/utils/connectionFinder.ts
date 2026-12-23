/** Answers the connection finder in the browser, from the published relationship file. */
import type {
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  GraphPathResult,
} from '../types/graph.ts';
import type { CivicDestination } from '../types/navigation.ts';
import { indexConnections, type ConnectionFile, type ConnectionIndex } from './connectionFile.ts';
import { loadSiteFile } from './siteData.ts';
import { TtlCache } from './ttlCache.ts';

/** Page of each record named in an answer, by record ID. `kind: 'none'` means it has no page. */
interface NodeDestinations {
  destinations: Record<string, CivicDestination>;
}

/** Kept for the whole visit: the file is large, and a reader usually tries several names. */
const indexCache = new TtlCache<ConnectionIndex>({ ttlMs: 24 * 60 * 60 * 1000, maxEntries: 1 });

function loadConnections(): Promise<ConnectionIndex> {
  return indexCache.getOrLoad('connections', async () =>
    indexConnections(await loadSiteFile<ConnectionFile>('connections'))
  );
}

function destinationsOf(index: ConnectionIndex, ids: Iterable<string>): NodeDestinations {
  return { destinations: Object.fromEntries(Array.from(new Set(ids), (id) => [id, index.destinationOf(id)])) };
}

export async function suggestNodes(query: string, limit: number): Promise<GraphNodeSummary[]> {
  return (await loadConnections()).graph.searchNodes(query.trim(), limit);
}

export async function findPath(
  from: string,
  to: string,
  maxHops: number
): Promise<GraphPathResult & NodeDestinations> {
  const index = await loadConnections();
  const path = index.graph.findBidirectionalShortestPath(from.trim(), to.trim(), maxHops);
  return { ...path, ...destinationsOf(index, path.edges.flatMap((e) => [e.subjectId, e.objectId])) };
}

export async function analyzeNeighborhood(
  key: string,
  maxLinks: number,
  maxKeystones: number
): Promise<GraphNeighborhoodAnalysis & NodeDestinations> {
  const index = await loadConnections();
  const analysis = index.graph.analyzeNeighborhood(key.trim(), { maxLinks, maxKeystones });
  const nodes = [
    ...analysis.strongestLinks.flatMap((link) => [link.target, ...link.bridges]),
    ...analysis.keystoneBridges.flatMap((bridge) => [bridge.node, ...bridge.topConnections]),
  ];
  return { ...analysis, ...destinationsOf(index, nodes.map((node) => node.id)) };
}
