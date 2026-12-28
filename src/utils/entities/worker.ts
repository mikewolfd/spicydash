/**
 * Browser Web Worker for SpicyEntities Six Degrees & Ego Network queries.
 * Keeps typed-array CSR decoding and BiBFS off the UI thread.
 */
import type {
  EntitiesWorkerRequest,
  EntitiesWorkerResponse,
  GraphNodeRow,
  GraphTopologyRow,
} from '../../types/spicyEntities.ts';
import { TtlCache } from '../ttlCache.ts';
import { buildCsrGraph, searchEntityCsrNodes } from './graphCore.ts';
import { openGraphSession, sessionFromGraph, type GraphSession } from './graphSession.ts';
import { VISIBILITY_COLUMNS } from './publicRecords.ts';
import { decodeParquetBuffer, parseRelTypeVocab } from './transport.ts';

export type { EntitiesWorkerRequest, EntitiesWorkerResponse };

const loadedShards = new TtlCache<GraphSession>({
  ttlMs: 30 * 60 * 1000,
  maxEntries: 2,
});

export async function handleWorkerRequest(
  request: EntitiesWorkerRequest
): Promise<EntitiesWorkerResponse> {
  const requestId =
    request && typeof (request as { requestId?: unknown }).requestId === 'string'
      ? (request as { requestId: string }).requestId
      : '';
  try {
    if (!request || typeof request !== 'object') {
      return { type: 'error', requestId, message: 'Malformed worker request payload.' };
    }
    switch (request.type) {
      case 'load-manifest-shard': {
        const session = await openGraphSession(request.manifest, request.family);
        const { graph } = session;
        loadedShards.set(request.shardKey, session);
        return {
          type: 'shard-ready',
          requestId,
          shardKey: request.shardKey,
          numNodes: graph.numNodes,
          numEdges: graph.numDirectedEdges,
          estimatedBytes: graph.estimatedBytes,
        };
      }
      case 'load-buffers': {
        const [nodesDecoded, topoDecoded] = await Promise.all([
          decodeParquetBuffer(request.nodesBuffer, {
            columns: ['node_idx', 'entity_id', 'entity_kind', 'canonical_name', 'strict_degree', 'link_degree', 'hub_class', ...VISIBILITY_COLUMNS],
          }),
          decodeParquetBuffer(request.topologyBuffer, {
            columns: ['edge_idx', 'src_idx', 'dst_idx', 'rel_type_id', 'flags', ...VISIBILITY_COLUMNS],
          }),
        ]);
        const vocab = parseRelTypeVocab(topoDecoded.keyValueMetadata);
        const graph = buildCsrGraph(
          nodesDecoded.rows as unknown as GraphNodeRow[],
          topoDecoded.rows as unknown as GraphTopologyRow[],
          vocab,
          { strictValidation: true }
        );
        loadedShards.set(request.shardKey, sessionFromGraph(graph));
        return {
          type: 'shard-ready',
          requestId,
          shardKey: request.shardKey,
          numNodes: graph.numNodes,
          numEdges: graph.numDirectedEdges,
          estimatedBytes: graph.estimatedBytes,
        };
      }
      case 'search-paths': {
        const session = loadedShards.get(request.shardKey);
        if (!session) throw new Error(`Graph shard "${request.shardKey}" is not loaded.`);
        return {
          type: 'paths-result',
          requestId,
          shardKey: request.shardKey,
          result: await session.findPaths(request.options),
        };
      }
      case 'ego-network': {
        const session = loadedShards.get(request.shardKey);
        if (!session) throw new Error(`Graph shard "${request.shardKey}" is not loaded.`);
        return {
          type: 'ego-network-result',
          requestId,
          shardKey: request.shardKey,
          result: await session.egoNetwork(request.options),
        };
      }
      case 'search-nodes': {
        const graph = loadedShards.get(request.shardKey)?.graph;
        return {
          type: 'nodes-result',
          requestId,
          shardKey: request.shardKey,
          hits: graph ? searchEntityCsrNodes(graph, request.query, request.limit ?? 12) : [],
        };
      }
      case 'evict-shard': {
        loadedShards.delete(request.shardKey);
        return { type: 'evicted', requestId, shardKey: request.shardKey };
      }
      default: {
        const unknownType = (request as { type?: unknown }).type;
        return {
          type: 'error',
          requestId,
          message: `Unsupported worker request type: ${String(unknownType)}`,
        };
      }
    }
  } catch (error) {
    return {
      type: 'error',
      requestId,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

// Register Web Worker message loop only when executing inside a Worker scope.
if (
  typeof self !== 'undefined' &&
  typeof (self as unknown as { postMessage?: unknown }).postMessage === 'function' &&
  typeof window === 'undefined'
) {
  self.onmessage = async (event: MessageEvent<EntitiesWorkerRequest>) => {
    const response = await handleWorkerRequest(event.data);
    self.postMessage(response);
  };
}
