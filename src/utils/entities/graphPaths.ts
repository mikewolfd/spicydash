import { countOf } from '../joinNames.ts';
import { FLAG_ASSUMED_OPEN, RELATIONSHIP_FAMILY_IDS } from '../../data/spicyEntitiesMeta.ts';
import type {
  CsrGraphIndex,
  PathHop,
  RelationshipFamily,
  ShortestPathMatch,
  SixDegreesOptions,
  SixDegreesSearchResult,
} from '../../types/spicyEntities.ts';
import {
  buildAllowedRelTypeBitset,
  classifyRelationshipFamily,
  DEFAULT_MAX_HOPS,
  DEFAULT_MAX_PATHS,
  DEFAULT_TIER1_HUB_CAP,
  DEFAULT_TIER2_HUB_CAP,
  forEachValidNeighbor,
} from './graphCore.ts';

interface ParentStep {
  parent: number;
  edgeIdx: number;
  relTypeId: number;
  dir: 1 | -1;
  flags: number;
}

interface StoredPath {
  hops: number;
  weight: number;
  nodes: number[];
  edges: number[];
  relTypes: number[];
  dirs: (1 | -1)[];
  flags: number[];
}

interface DagEdge {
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

interface WalkState {
  nodes: number[];
  edges: number[];
  relTypes: number[];
  dirs: (1 | -1)[];
  flags: number[];
  cost: number;
}

function compareNumberArrays(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

function nodeKey(nodes: readonly number[]): string {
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

function reconstructShortestDagPaths(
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

function traceHalfDag(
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

function expandSimpleWalks(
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

function expandLengthLayer(
  graph: CsrGraphIndex,
  frontier: number[],
  forbiddenNode: number,
  invertDir: boolean,
  includeAssumedOpen: boolean,
  allowedRelTypes: Uint8Array | null
): { nextSet: Set<number>; revMap: Map<number, ParentStep[]> } {
  const nextSet = new Set<number>();
  const revMap = new Map<number, ParentStep[]>();
  for (const u of frontier) {
    forEachValidNeighbor(graph, u, includeAssumedOpen, allowedRelTypes, (nb, edgeIdx, relTypeId, dir, flags) => {
      if (nb === forbiddenNode) return;
      nextSet.add(nb);
      let arr = revMap.get(nb);
      if (!arr) {
        arr = [];
        revMap.set(nb, arr);
      }
      arr.push({ parent: u, edgeIdx, relTypeId, dir: (invertDir ? -dir : dir) as 1 | -1, flags });
    });
  }
  return { nextSet, revMap };
}

function enumerateLongerLengthPaths(
  graph: CsrGraphIndex,
  sIdx: number,
  tIdx: number,
  targetLen: number,
  includeAssumedOpen: boolean,
  allowedRelTypes: Uint8Array | null,
  hubCap: number,
  nodeDeg: Int32Array,
  found: Map<string, StoredPath>
): void {
  const fwdReach: Set<number>[] = [new Set([sIdx])];
  const bwdReach: Set<number>[] = [new Set([tIdx])];
  const fwdRev: Map<number, ParentStep[]>[] = [new Map()];
  const bwdRev: Map<number, ParentStep[]>[] = [new Map()];
  let dF = 0;
  let dB = 0;

  while (dF + dB < targetLen) {
    const fExp = Array.from(fwdReach[dF]).filter((u) => u !== tIdx && (dF === 0 || nodeDeg[u] <= hubCap));
    const bExp = Array.from(bwdReach[dB]).filter((u) => u !== sIdx && (dB === 0 || nodeDeg[u] <= hubCap));
    if (fExp.length === 0 || bExp.length === 0) return;

    const fWork = fExp.reduce((acc, u) => acc + (graph.adjOffset[u + 1] - graph.adjOffset[u]), 0);
    const bWork = bExp.reduce((acc, u) => acc + (graph.adjOffset[u + 1] - graph.adjOffset[u]), 0);

    if (fWork <= bWork) {
      const { nextSet, revMap } = expandLengthLayer(graph, fExp, sIdx, false, includeAssumedOpen, allowedRelTypes);
      if (nextSet.size === 0) return;
      fwdReach.push(nextSet);
      fwdRev.push(revMap);
      dF++;
    } else {
      const { nextSet, revMap } = expandLengthLayer(graph, bExp, tIdx, true, includeAssumedOpen, allowedRelTypes);
      if (nextSet.size === 0) return;
      bwdReach.push(nextSet);
      bwdRev.push(revMap);
      dB++;
    }
  }

  const canMeet = new Set<number>();
  for (const m of fwdReach[dF]) {
    if (bwdReach[dB].has(m) && (dF === 0 || dB === 0 || nodeDeg[m] <= hubCap)) canMeet.add(m);
  }
  if (canMeet.size === 0) return;

  const fwdOut = traceHalfDag(dF, canMeet, fwdRev, sIdx);
  const bwdOut = traceHalfDag(dB, canMeet, bwdRev, tIdx);
  if (!fwdOut || !bwdOut) return;

  const fByM = expandSimpleWalks(sIdx, dF, fwdOut, nodeDeg);
  const bByM = expandSimpleWalks(tIdx, dB, bwdOut, nodeDeg);

  for (const m of canMeet) {
    const flist = fByM.get(m);
    const blist = bByM.get(m);
    if (!flist || !blist) continue;
    const meetW = dF > 0 && dB > 0 ? Math.log2(Math.max(nodeDeg[m], 2)) : 0.0;
    for (const fw of flist) {
      const fPrefix = new Set<number>(fw.nodes.slice(0, -1));
      for (const bw of blist) {
        if (bw.nodes.slice(0, -1).some((node) => fPrefix.has(node))) continue;
        const fullNodes = [...fw.nodes, ...bw.nodes.slice(0, -1).reverse()];
        const fullEdges = [...fw.edges, ...bw.edges.slice().reverse()];
        const key = nodeKey(fullNodes);
        const prev = found.get(key);
        if (!prev || compareNumberArrays(fullEdges, prev.edges) < 0) {
          found.set(key, {
            hops: targetLen,
            weight: fw.cost + bw.cost + meetW,
            nodes: fullNodes,
            edges: fullEdges,
            relTypes: [...fw.relTypes, ...bw.relTypes.slice().reverse()],
            dirs: [...fw.dirs, ...bw.dirs.slice().reverse()],
            flags: [...fw.flags, ...bw.flags.slice().reverse()],
          });
        }
      }
    }
  }
}

interface SingleTierOutput {
  paths: StoredPath[];
  hubNodesSkipped: number;
}

function expandBfsStep(
  graph: CsrGraphIndex,
  frontier: number[],
  nextDepth: number,
  dist: Int32Array,
  invertDir: boolean,
  includeAssumedOpen: boolean,
  allowedRelTypes: Uint8Array | null
): { nxtLayer: Set<number>; pmap: Map<number, ParentStep[]> } {
  const nxtLayer = new Set<number>();
  const pmap = new Map<number, ParentStep[]>();
  for (const u of frontier) {
    forEachValidNeighbor(graph, u, includeAssumedOpen, allowedRelTypes, (nb, edgeIdx, relTypeId, dir, flags) => {
      const prevD = dist[nb];
      if (prevD !== -1 && prevD < nextDepth) return;
      if (prevD === -1) {
        dist[nb] = nextDepth;
        nxtLayer.add(nb);
      }
      let arr = pmap.get(nb);
      if (!arr) {
        arr = [];
        pmap.set(nb, arr);
      }
      arr.push({ parent: u, edgeIdx, relTypeId, dir: (invertDir ? -dir : dir) as 1 | -1, flags });
    });
  }
  return { nxtLayer, pmap };
}

function collectEligibleFrontier(
  layer: Set<number>,
  depth: number,
  targetIdx: number,
  hubCap: number,
  nodeDeg: Int32Array,
  skippedHubs: Set<number>
): number[] {
  const eligible: number[] = [];
  for (const u of layer) {
    if (u === targetIdx) continue;
    if (depth > 0 && nodeDeg[u] > hubCap) {
      skippedHubs.add(u);
      continue;
    }
    eligible.push(u);
  }
  return eligible;
}

function collectMeetingNodes(
  newLayer: Set<number>,
  otherLayer: Set<number>,
  dF: number,
  dB: number,
  hubCap: number,
  nodeDeg: Int32Array,
  skippedHubs: Set<number>
): Set<number> {
  const meets = new Set<number>();
  for (const m of newLayer) {
    if (!otherLayer.has(m)) continue;
    if (dF > 0 && dB > 0 && nodeDeg[m] > hubCap) {
      skippedHubs.add(m);
      continue;
    }
    meets.add(m);
  }
  return meets;
}

function searchSingleTier(
  graph: CsrGraphIndex,
  sIdx: number,
  tIdx: number,
  hubCap: number,
  maxHops: number,
  includeAssumedOpen: boolean,
  allowedRelTypes: Uint8Array | null,
  nodeDeg: Int32Array,
  maxPaths: number
): SingleTierOutput {
  const fwdDist = new Int32Array(graph.numNodes).fill(-1);
  const bwdDist = new Int32Array(graph.numNodes).fill(-1);
  fwdDist[sIdx] = 0;
  bwdDist[tIdx] = 0;

  const fwdLayers: Set<number>[] = [new Set([sIdx])];
  const bwdLayers: Set<number>[] = [new Set([tIdx])];
  const fwdParents: Map<number, ParentStep[]>[] = [new Map()];
  const bwdParents: Map<number, ParentStep[]>[] = [new Map()];
  const skippedHubs = new Set<number>();

  let dF = 0;
  let dB = 0;
  let meetNodes = new Set<number>();

  while (dF + dB < maxHops) {
    const fExp = collectEligibleFrontier(fwdLayers[dF], dF, tIdx, hubCap, nodeDeg, skippedHubs);
    const bExp = collectEligibleFrontier(bwdLayers[dB], dB, sIdx, hubCap, nodeDeg, skippedHubs);
    if (fExp.length === 0 || bExp.length === 0) {
      return { paths: [], hubNodesSkipped: skippedHubs.size };
    }
    const fWork = fExp.reduce((acc, u) => acc + (graph.adjOffset[u + 1] - graph.adjOffset[u]), 0);
    const bWork = bExp.reduce((acc, u) => acc + (graph.adjOffset[u + 1] - graph.adjOffset[u]), 0);

    if (fWork <= bWork) {
      const nextDepth = dF + 1;
      const { nxtLayer, pmap } = expandBfsStep(graph, fExp, nextDepth, fwdDist, false, includeAssumedOpen, allowedRelTypes);
      if (nxtLayer.size === 0) return { paths: [], hubNodesSkipped: skippedHubs.size };
      fwdLayers.push(nxtLayer);
      fwdParents.push(pmap);
      dF = nextDepth;
      const meets = collectMeetingNodes(nxtLayer, bwdLayers[dB], dF, dB, hubCap, nodeDeg, skippedHubs);
      if (meets.size > 0) {
        meetNodes = meets;
        break;
      }
    } else {
      const nextDepth = dB + 1;
      const { nxtLayer, pmap } = expandBfsStep(graph, bExp, nextDepth, bwdDist, true, includeAssumedOpen, allowedRelTypes);
      if (nxtLayer.size === 0) return { paths: [], hubNodesSkipped: skippedHubs.size };
      bwdLayers.push(nxtLayer);
      bwdParents.push(pmap);
      dB = nextDepth;
      const meets = collectMeetingNodes(nxtLayer, fwdLayers[dF], dF, dB, hubCap, nodeDeg, skippedHubs);
      if (meets.size > 0) {
        meetNodes = meets;
        break;
      }
    }
  }

  if (meetNodes.size === 0) return { paths: [], hubNodesSkipped: skippedHubs.size };

  const shortestHops = dF + dB;
  const found = reconstructShortestDagPaths(sIdx, tIdx, dF, dB, meetNodes, fwdParents, bwdParents, nodeDeg, maxPaths);
  if (found.size < maxPaths && shortestHops < maxHops) {
    for (let targetLen = shortestHops + 1; targetLen <= maxHops; targetLen++) {
      enumerateLongerLengthPaths(graph, sIdx, tIdx, targetLen, includeAssumedOpen, allowedRelTypes, hubCap, nodeDeg, found);
      if (found.size >= maxPaths) break;
    }
  }

  const ranked = Array.from(found.values())
    .sort((a, b) => {
      if (a.hops !== b.hops) return a.hops - b.hops;
      const wa = Math.round(a.weight * 1e12);
      const wb = Math.round(b.weight * 1e12);
      if (wa !== wb) return wa - wb;
      const dn = compareNumberArrays(a.nodes, b.nodes);
      return dn !== 0 ? dn : compareNumberArrays(a.edges, b.edges);
    })
    .slice(0, maxPaths);

  return { paths: ranked, hubNodesSkipped: skippedHubs.size };
}

function hydratePaths(
  graph: CsrGraphIndex,
  tier: 1 | 2,
  stored: readonly StoredPath[]
): ShortestPathMatch[] {
  return stored.map((item) => {
    const entityIds = item.nodes.map((idx) => graph.entityIds[idx]);
    const hopsDetail: PathHop[] = [];
    for (let i = 0; i < item.edges.length; i++) {
      const fromIdx = item.nodes[i];
      const toIdx = item.nodes[i + 1];
      const relTypeId = item.relTypes[i];
      const relationshipType = graph.relTypeVocab[relTypeId] ?? `rel_${relTypeId}`;
      const flags = item.flags[i];
      hopsDetail.push({
        fromEntityId: graph.entityIds[fromIdx],
        fromName: graph.canonicalNames[fromIdx] || graph.entityIds[fromIdx],
        toEntityId: graph.entityIds[toIdx],
        toName: graph.canonicalNames[toIdx] || graph.entityIds[toIdx],
        edgeIdx: item.edges[i],
        relTypeId,
        relationshipType,
        family: classifyRelationshipFamily(relationshipType),
        direction: item.dirs[i],
        flags,
        assumedOpen: (flags & FLAG_ASSUMED_OPEN) !== 0,
      });
    }
    return {
      tier,
      hops: item.hops,
      pathWeight: item.weight,
      nodeIndices: item.nodes,
      edgeIndices: item.edges,
      edgeDirs: item.dirs,
      entityIds,
      hopsDetail,
    };
  });
}

/**
 * Run Two-Tier Progressive Hub-Capped BiBFS over a loaded CsrGraphIndex.
 */
export function findShortestPaths(
  graph: CsrGraphIndex,
  options: SixDegreesOptions
): SixDegreesSearchResult {
  const t0 = performance.now();
  const maxHops = Math.max(0, Math.min(6, Math.trunc(options.maxHops ?? DEFAULT_MAX_HOPS)));
  const maxPaths = Math.max(1, Math.min(10, Math.trunc(options.maxPaths ?? DEFAULT_MAX_PATHS)));
  const includeAssumedOpen = Boolean(options.includeAssumedOpen);
  const tier1HubCap = Math.max(1, Math.trunc(options.tier1HubCap ?? DEFAULT_TIER1_HUB_CAP));
  const tier2HubCap = Math.max(tier1HubCap, Math.trunc(options.tier2HubCap ?? DEFAULT_TIER2_HUB_CAP));
  const families: RelationshipFamily[] = (options.relationshipFamilies ?? []).filter((f) =>
    RELATIONSHIP_FAMILY_IDS.has(f)
  );
  const mode = includeAssumedOpen ? 'links_with_assumed_open' : 'strict_links';
  const baseResult = {
    srcEntityId: options.srcEntityId,
    dstEntityId: options.dstEntityId,
    tier1HubCap,
    tier2HubCap,
    mode,
    relationshipFamilies: families,
  } as const;

  const sIdx = graph.entityToIdx.get(options.srcEntityId);
  const tIdx = graph.entityToIdx.get(options.dstEntityId);
  if (sIdx === undefined || tIdx === undefined) {
    return {
      ...baseResult,
      found: false,
      tierUsed: null,
      hubCapUsed: null,
      hubNodesSkipped: 0,
      hubCapExplanation:
        sIdx === undefined && tIdx === undefined
          ? 'Neither name has connections of the kinds you chose.'
          : `The ${sIdx === undefined ? 'first' : 'second'} name has no connections of the kinds you chose.`,
      elapsedMs: performance.now() - t0,
      paths: [],
    };
  }

  if (sIdx === tIdx) {
    return {
      ...baseResult,
      found: true,
      tierUsed: 1,
      hubCapUsed: tier1HubCap,
      hubNodesSkipped: 0,
      hubCapExplanation: 'Both names are the same record.',
      elapsedMs: performance.now() - t0,
      paths: [
        {
          tier: 1,
          hops: 0,
          pathWeight: 0,
          nodeIndices: [sIdx],
          edgeIndices: [],
          edgeDirs: [],
          entityIds: [options.srcEntityId],
          hopsDetail: [],
        },
      ],
    };
  }

  if (maxHops === 0) {
    return {
      ...baseResult,
      found: false,
      tierUsed: null,
      hubCapUsed: null,
      hubNodesSkipped: 0,
      hubCapExplanation: 'The search was set to allow no steps.',
      elapsedMs: performance.now() - t0,
      paths: [],
    };
  }

  const allowedRelTypes = buildAllowedRelTypeBitset(graph.relTypeVocab, families);
  const nodeDeg = includeAssumedOpen ? graph.linkDegree : graph.strictDegree;
  const tier1 = searchSingleTier(graph, sIdx, tIdx, tier1HubCap, maxHops, includeAssumedOpen, allowedRelTypes, nodeDeg, maxPaths);

  if (tier1.paths.length > 0) {
    const skippedNote =
      tier1.hubNodesSkipped > 0
        ? ` It skipped ${countOf(tier1.hubNodesSkipped, 'name')} with more connections than that, because a link through them says little.`
        : '';
    return {
      ...baseResult,
      found: true,
      tierUsed: 1,
      hubCapUsed: tier1HubCap,
      hubNodesSkipped: tier1.hubNodesSkipped,
      hubCapExplanation: `This search went only through names with up to ${tier1HubCap.toLocaleString('en-US')} connections.${skippedNote}`,
      elapsedMs: performance.now() - t0,
      paths: hydratePaths(graph, 1, tier1.paths),
    };
  }

  const tier2 = searchSingleTier(graph, sIdx, tIdx, tier2HubCap, maxHops, includeAssumedOpen, allowedRelTypes, nodeDeg, maxPaths);
  if (tier2.paths.length > 0) {
    return {
      ...baseResult,
      found: true,
      tierUsed: 2,
      hubCapUsed: tier2HubCap,
      hubNodesSkipped: tier1.hubNodesSkipped + tier2.hubNodesSkipped,
      hubCapExplanation: `No route within ${countOf(maxHops, 'step')} goes only through names with up to ${tier1HubCap.toLocaleString('en-US')} connections, so this search also used names with up to ${tier2HubCap.toLocaleString('en-US')}. Routes through less connected names come first.`,
      elapsedMs: performance.now() - t0,
      paths: hydratePaths(graph, 2, tier2.paths),
    };
  }

  return {
    ...baseResult,
    found: false,
    tierUsed: null,
    hubCapUsed: tier2HubCap,
    hubNodesSkipped: tier1.hubNodesSkipped + tier2.hubNodesSkipped,
    hubCapExplanation: `We found no route within ${countOf(maxHops, 'step')}. The search skips names with more than ${tier2HubCap.toLocaleString('en-US')} connections.`,
    elapsedMs: performance.now() - t0,
    paths: [],
  };
}
