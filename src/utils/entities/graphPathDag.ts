/**
 * Shortest-path DAG reconstruction and K-best path enumeration helpers for Two-Tier BiBFS.
 * Extracted from `graphPaths.ts` to keep both modules concise and within CL-SPEC-1 ceilings.
 */

export interface ParentStep {
  parent: number;
  edgeIdx: number;
  relTypeId: number;
  dir: 1 | -1;
  flags: number;
}

export interface StoredPath {
  hops: number;
  weight: number;
  nodes: number[];
  edges: number[];
  relTypes: number[];
  dirs: (1 | -1)[];
  flags: number[];
}

export interface DagEdge {
  to: number;
  edgeIdx: number;
  relTypeId: number;
  dir: 1 | -1;
  flags: number;
}

interface HeapItem {
  fEst: number;
  depth: number;
  nodes: number[];
  edges: number[];
  relTypes: number[];
  dirs: (1 | -1)[];
  flags: number[];
  gBefore: number;
}

export interface WalkState {
  nodes: number[];
  edges: number[];
  relTypes: number[];
  dirs: (1 | -1)[];
  flags: number[];
  cost: number;
}

export function compareNumberArrays(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

export function nodeKey(nodes: readonly number[]): string {
  return nodes.join(',');
}

class PathMinHeap {
  private items: HeapItem[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: HeapItem): void {
    const arr = this.items;
    arr.push(item);
    let idx = arr.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.compare(arr[idx], arr[parent]) >= 0) break;
      [arr[idx], arr[parent]] = [arr[parent], arr[idx]];
      idx = parent;
    }
  }

  pop(): HeapItem | undefined {
    const arr = this.items;
    if (arr.length === 0) return undefined;
    const top = arr[0];
    const last = arr.pop()!;
    if (arr.length > 0) {
      arr[0] = last;
      let idx = 0;
      const n = arr.length;
      for (;;) {
        const left = idx * 2 + 1;
        const right = left + 1;
        let smallest = idx;
        if (left < n && this.compare(arr[left], arr[smallest]) < 0) smallest = left;
        if (right < n && this.compare(arr[right], arr[smallest]) < 0) smallest = right;
        if (smallest === idx) break;
        [arr[idx], arr[smallest]] = [arr[smallest], arr[idx]];
        idx = smallest;
      }
    }
    return top;
  }

  private compare(a: HeapItem, b: HeapItem): number {
    const df = a.fEst - b.fEst;
    if (Math.abs(df) > 1e-12) return df;
    const dn = compareNumberArrays(a.nodes, b.nodes);
    return dn !== 0 ? dn : compareNumberArrays(a.edges, b.edges);
  }
}

function pushDagEdge(layer: Map<number, DagEdge[]>, from: number, edge: DagEdge): void {
  let list = layer.get(from);
  if (!list) {
    list = [];
    layer.set(from, list);
  }
  list.push(edge);
}

function buildShortestDag(
  dF: number,
  dB: number,
  meetNodes: Set<number>,
  fwdParents: Map<number, ParentStep[]>[],
  bwdParents: Map<number, ParentStep[]>[]
): Map<number, DagEdge[]>[] {
  const totalHops = dF + dB;
  const dagOut: Map<number, DagEdge[]>[] = Array.from({ length: totalHops }, () => new Map());

  let active = new Set<number>(meetNodes);
  for (let k = dF; k > 0; k--) {
    const prevActive = new Set<number>();
    const pmap = fwdParents[k];
    for (const child of active) {
      for (const step of pmap.get(child) ?? []) {
        pushDagEdge(dagOut[k - 1], step.parent, {
          to: child,
          edgeIdx: step.edgeIdx,
          relTypeId: step.relTypeId,
          dir: step.dir,
          flags: step.flags,
        });
        prevActive.add(step.parent);
      }
    }
    active = prevActive;
  }

  active = new Set<number>(meetNodes);
  for (let k = dB; k > 0; k--) {
    const nextActive = new Set<number>();
    const pmap = bwdParents[k];
    const outLayer = dagOut[dF + (dB - k)];
    for (const node of active) {
      for (const step of pmap.get(node) ?? []) {
        pushDagEdge(outLayer, node, {
          to: step.parent,
          edgeIdx: step.edgeIdx,
          relTypeId: step.relTypeId,
          dir: step.dir,
          flags: step.flags,
        });
        nextActive.add(step.parent);
      }
    }
    active = nextActive;
  }

  return dagOut;
}

export function reconstructShortestDagPaths(
  sIdx: number,
  tIdx: number,
  dF: number,
  dB: number,
  meetNodes: Set<number>,
  fwdParents: Map<number, ParentStep[]>[],
  bwdParents: Map<number, ParentStep[]>[],
  nodeDeg: Int32Array,
  maxPaths: number
): Map<string, StoredPath> {
  const totalHops = dF + dB;
  const dagOut = buildShortestDag(dF, dB, meetNodes, fwdParents, bwdParents);

  const minRem: Map<number, number>[] = Array.from({ length: totalHops + 1 }, () => new Map());
  minRem[totalHops].set(tIdx, 0.0);
  for (let k = totalHops - 1; k >= 0; k--) {
    const nxtRem = minRem[k + 1];
    const curRem = minRem[k];
    for (const [u, edges] of dagOut[k]) {
      let bestChild = Infinity;
      for (const e of edges) {
        const rem = nxtRem.get(e.to);
        if (rem !== undefined && rem < bestChild) bestChild = rem;
      }
      if (!Number.isFinite(bestChild)) continue;
      const nodeW = k > 0 && k < totalHops ? Math.log2(Math.max(nodeDeg[u], 2)) : 0.0;
      curRem.set(u, nodeW + bestChild);
    }
  }

  const startRem = minRem[0].get(sIdx);
  if (startRem === undefined) return new Map();

  const heap = new PathMinHeap();
  heap.push({ fEst: startRem, depth: 0, nodes: [sIdx], edges: [], relTypes: [], dirs: [], flags: [], gBefore: 0.0 });
  const found = new Map<string, StoredPath>();
  let cutoffWeight: number | null = null;

  while (heap.size > 0) {
    const cur = heap.pop()!;
    if (cutoffWeight !== null && cur.fEst > cutoffWeight + 1e-9) break;
    const u = cur.nodes[cur.nodes.length - 1];
    if (cur.depth === totalHops) {
      if (u === tIdx) {
        const key = nodeKey(cur.nodes);
        const prev = found.get(key);
        if (!prev || compareNumberArrays(cur.edges, prev.edges) < 0) {
          found.set(key, {
            hops: totalHops,
            weight: cur.gBefore,
            nodes: cur.nodes,
            edges: cur.edges,
            relTypes: cur.relTypes,
            dirs: cur.dirs,
            flags: cur.flags,
          });
        }
        if (found.size >= maxPaths && cutoffWeight === null) {
          const weights = Array.from(found.values(), (v) => v.weight).sort((a, b) => a - b);
          cutoffWeight = weights[maxPaths - 1];
        }
      }
      continue;
    }

    const nodeW = cur.depth > 0 ? Math.log2(Math.max(nodeDeg[u], 2)) : 0.0;
    const gNext = cur.gBefore + nodeW;
    const nxtRem = minRem[cur.depth + 1];
    for (const e of dagOut[cur.depth].get(u) ?? []) {
      if (cur.nodes.includes(e.to)) continue;
      const rem = nxtRem.get(e.to);
      if (rem === undefined) continue;
      heap.push({
        fEst: gNext + rem,
        depth: cur.depth + 1,
        nodes: [...cur.nodes, e.to],
        edges: [...cur.edges, e.edgeIdx],
        relTypes: [...cur.relTypes, e.relTypeId],
        dirs: [...cur.dirs, e.dir],
        flags: [...cur.flags, e.flags],
        gBefore: gNext,
      });
    }
  }
  return found;
}

export function traceHalfDag(
  depth: number,
  meetNodes: Set<number>,
  revMaps: Map<number, ParentStep[]>[],
  originIdx: number
): Map<number, DagEdge[]>[] | null {
  const out: Map<number, DagEdge[]>[] = Array.from({ length: depth }, () => new Map());
  let active = new Set<number>(meetNodes);
  for (let k = depth; k > 0; k--) {
    const prevActive = new Set<number>();
    const rmap = revMaps[k];
    for (const child of active) {
      for (const step of rmap.get(child) ?? []) {
        pushDagEdge(out[k - 1], step.parent, {
          to: child,
          edgeIdx: step.edgeIdx,
          relTypeId: step.relTypeId,
          dir: step.dir,
          flags: step.flags,
        });
        prevActive.add(step.parent);
      }
    }
    active = prevActive;
  }
  return active.has(originIdx) ? out : null;
}

export function expandSimpleWalks(
  originIdx: number,
  depth: number,
  dagLayers: Map<number, DagEdge[]>[],
  nodeDeg: Int32Array
): Map<number, WalkState[]> {
  let walks: WalkState[] = [{ nodes: [originIdx], edges: [], relTypes: [], dirs: [], flags: [], cost: 0 }];
  for (let k = 0; k < depth; k++) {
    const nextWalks: WalkState[] = [];
    for (const w of walks) {
      const u = w.nodes[w.nodes.length - 1];
      const stepW = k > 0 ? Math.log2(Math.max(nodeDeg[u], 2)) : 0.0;
      for (const e of dagLayers[k].get(u) ?? []) {
        if (w.nodes.includes(e.to)) continue;
        nextWalks.push({
          nodes: [...w.nodes, e.to],
          edges: [...w.edges, e.edgeIdx],
          relTypes: [...w.relTypes, e.relTypeId],
          dirs: [...w.dirs, e.dir],
          flags: [...w.flags, e.flags],
          cost: w.cost + stepW,
        });
      }
    }
    walks = nextWalks;
    if (walks.length === 0) break;
  }
  const byMeet = new Map<number, WalkState[]>();
  for (const w of walks) {
    const m = w.nodes[w.nodes.length - 1];
    let list = byMeet.get(m);
    if (!list) {
      list = [];
      byMeet.set(m, list);
    }
    list.push(w);
  }
  return byMeet;
}
