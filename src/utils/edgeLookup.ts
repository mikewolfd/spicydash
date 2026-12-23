import type { GraphEdgeRecord } from '../types/graph.ts';

const EDGES_BY_RECORD = new WeakMap<object, Map<string, GraphEdgeRecord[]>>();

/** Every relationship of one record, in list order. The list is indexed once, on first use. */
export function edgesOfRecord<T extends GraphEdgeRecord>(edges: readonly T[], id: string): T[] {
  let index = EDGES_BY_RECORD.get(edges);
  if (!index) {
    index = new Map();
    for (const edge of edges) {
      for (const end of new Set([edge.subjectId, edge.objectId])) {
        const known = index.get(end);
        if (known) known.push(edge);
        else index.set(end, [edge]);
      }
    }
    EDGES_BY_RECORD.set(edges, index);
  }
  return [...((index.get(id) ?? []) as T[])];
}
