import type {
  GraphEdgeRecord,
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  GraphPathResult,
  NotableTwoHopPath,
} from '../types/graph.ts';
import {
  computeCsrNotableTwoHopPaths,
  findCsrShortestPath,
} from './csrGraphPaths.ts';
import {
  DEFAULT_HUB_DEGREE_THRESHOLD,
  isOpaqueIdentifierLabel,
  toCsrNodeSummary,
  type CsrGraphStorage,
} from './csrGraphState.ts';
import { computeCsrNeighborhoodAnalysis } from './csrNeighborhoodAnalysis.ts';
import { BoundedLruCache } from './parquetRangeReader.ts';

export interface CsrGraphIndexOptions {
  hubDegreeThreshold?: number;
  /** A filing label may describe one relationship. Use directory names for nodes. */
  identity?: (id: string) => { label: string; kind: string } | undefined;
  /** Optional extra aliases mapping lowercase alias -> canonical node ID or label */
  aliases?: Map<string, string>;
}

export interface CsrGraphIndex {
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly hubDegreeThreshold: number;
  readonly buildTimeMs: number;
  /** Exact ID, official alias or unique full name only. Never a prefix or partial match. */
  resolveNode(query: string): GraphNodeSummary | null;
  searchNodes(query: string, limit?: number): GraphNodeSummary[];
  findBidirectionalShortestPath(
    fromQuery: string,
    toQuery: string,
    maxHops?: number
  ): GraphPathResult;
  getNotableTwoHopConnections(
    nodeQuery: string,
    limit?: number
  ): NotableTwoHopPath[];
  analyzeNeighborhood(
    nodeQuery: string,
    options?: { maxLinks?: number; maxKeystones?: number }
  ): GraphNeighborhoodAnalysis;
  getNodeById(id: string): GraphNodeSummary | null;
}

/** The answer for a record that no relationship names. */
export function emptyNeighborhood(
  key: string,
  hubDegreeThreshold = DEFAULT_HUB_DEGREE_THRESHOLD
): GraphNeighborhoodAnalysis {
  return {
    found: false,
    anchor: { id: key, label: key, kind: 'unknown', degree: 0 },
    narrativeHighlight: 'This record has no connections that we know of.',
    summary: {
      directConnections: 0,
      weightedPartnersCount: 0,
      multiBridgePartnersCount: 0,
      closedTrianglesCount: 0,
      keystoneCount: 0,
      scannedNeighbors: 0,
      skippedSuperHubs: 0,
      hubDegreeThreshold,
    },
    clusters: [],
    strongestLinks: [],
    keystoneBridges: [],
  };
}

function countDistinctNeighbors(offsets: Int32Array, neighbors: Int32Array): Int32Array {
  const nodeCount = offsets.length - 1;
  const degrees = new Int32Array(nodeCount);
  const lastSeenFrom = new Int32Array(nodeCount).fill(-1);
  for (let u = 0; u < nodeCount; u++) {
    for (let slot = offsets[u]; slot < offsets[u + 1]; slot++) {
      const v = neighbors[slot];
      if (lastSeenFrom[v] === u) continue;
      lastSeenFrom[v] = u;
      degrees[u] += 1;
    }
  }
  return degrees;
}

function compileCsrStorage(
  edges: GraphEdgeRecord[],
  options: CsrGraphIndexOptions
): CsrGraphStorage {
  const hubDegreeThreshold =
    options.hubDegreeThreshold ?? DEFAULT_HUB_DEGREE_THRESHOLD;

  const nodeIndexById = new Map<string, number>();
  const nodeIds: string[] = [];
  const nodeLabels: string[] = [];
  const nodeKinds: string[] = [];
  const nodeLowerLabels: string[] = [];

  const getOrCreateNode = (
    rawId: string,
    rawLabel: string,
    rawKind: string
  ): number => {
    const id = rawId.trim();
    const lowerId = id.toLowerCase();
    const existing = nodeIndexById.get(lowerId);
    if (existing !== undefined) {
      if (
        rawLabel &&
        isOpaqueIdentifierLabel(nodeLabels[existing]) &&
        !isOpaqueIdentifierLabel(rawLabel)
      ) {
        nodeLabels[existing] = rawLabel.trim();
        nodeLowerLabels[existing] = rawLabel.trim().toLowerCase();
      }
      return existing;
    }
    const idx = nodeIds.length;
    const identity = options.identity?.(id);
    const label = (identity?.label || rawLabel || id).trim();
    nodeIndexById.set(lowerId, idx);
    nodeIds.push(id);
    nodeLabels.push(label);
    nodeKinds.push((identity?.kind || rawKind || 'organization').trim());
    nodeLowerLabels.push(label.toLowerCase());
    return idx;
  };

  const validEdgeSubjects: number[] = [];
  const validEdgeObjects: number[] = [];
  const validEdgeSourceIdx: number[] = [];
  const slotCounts: number[] = [];

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!e.subjectId || !e.objectId || e.subjectId === e.objectId) continue;
    const u = getOrCreateNode(e.subjectId, e.subjectLabel, e.subjectKind);
    const v = getOrCreateNode(e.objectId, e.objectLabel, e.objectKind);
    if (u === v) continue;
    while (slotCounts.length < nodeIds.length) slotCounts.push(0);
    slotCounts[u] += 1;
    slotCounts[v] += 1;
    validEdgeSubjects.push(u);
    validEdgeObjects.push(v);
    validEdgeSourceIdx.push(i);
  }

  const nodeCount = nodeIds.length;
  const edgeCount = validEdgeSourceIdx.length;
  const opaqueFlags = new Uint8Array(nodeCount);
  const offsets = new Int32Array(nodeCount + 1);

  for (let u = 0; u < nodeCount; u++) {
    opaqueFlags[u] = isOpaqueIdentifierLabel(nodeLabels[u]) ? 1 : 0;
    offsets[u + 1] = offsets[u] + (slotCounts[u] ?? 0);
  }

  const neighbors = new Int32Array(offsets[nodeCount]);
  const edgeIndices = new Int32Array(offsets[nodeCount]);
  const cursor = new Int32Array(offsets);

  for (let i = 0; i < edgeCount; i++) {
    const u = validEdgeSubjects[i];
    const v = validEdgeObjects[i];
    const srcIdx = validEdgeSourceIdx[i];

    const posU = cursor[u]++;
    neighbors[posU] = v;
    edgeIndices[posU] = srcIdx;

    const posV = cursor[v]++;
    neighbors[posV] = u;
    edgeIndices[posV] = srcIdx;
  }

  const nodeDegrees = countDistinctNeighbors(offsets, neighbors);

  const nodeIndexByExactLabel = new Map<string, number[]>();
  for (let u = 0; u < nodeCount; u++) {
    const key = nodeLowerLabels[u];
    const bucket = nodeIndexByExactLabel.get(key);
    if (bucket) bucket.push(u);
    else nodeIndexByExactLabel.set(key, [u]);
  }
  for (const bucket of nodeIndexByExactLabel.values()) {
    if (bucket.length > 1) {
      bucket.sort((a, b) => {
        if (opaqueFlags[a] !== opaqueFlags[b]) return opaqueFlags[a] - opaqueFlags[b];
        return nodeDegrees[b] - nodeDegrees[a];
      });
    }
  }

  const readableNodesByDegree: number[] = [];
  const opaqueNodesByDegree: number[] = [];
  for (let u = 0; u < nodeCount; u++) {
    if (opaqueFlags[u] === 0) readableNodesByDegree.push(u);
    else opaqueNodesByDegree.push(u);
  }
  readableNodesByDegree.sort((a, b) => nodeDegrees[b] - nodeDegrees[a]);
  opaqueNodesByDegree.sort((a, b) => nodeDegrees[b] - nodeDegrees[a]);

  const aliasMap = new Map<string, string>();
  if (options.aliases) {
    for (const [k, v] of options.aliases.entries()) {
      aliasMap.set(k.trim().toLowerCase(), v.trim().toLowerCase());
    }
  }

  return {
    edges,
    nodeCount,
    edgeCount,
    hubDegreeThreshold,
    nodeIds,
    nodeLabels,
    nodeKinds,
    nodeLowerLabels,
    nodeDegrees,
    opaqueFlags,
    offsets,
    neighbors,
    edgeIndices,
    nodeIndexById,
    nodeIndexByExactLabel,
    readableNodesByDegree,
    opaqueNodesByDegree,
    aliasMap,
  };
}

/**
 * Finds the node for an exact ID, an official alias, or a full name. A name
 * shared by several records resolves to nothing and returns every candidate.
 */
function resolveCsrNode(
  storage: CsrGraphStorage,
  rawQuery: string
): { idx: number; candidates: number[] } {
  const none = { idx: -1, candidates: [] };
  const lower = rawQuery.trim().toLowerCase();
  if (!lower) return none;

  const byId = storage.nodeIndexById.get(lower);
  if (byId !== undefined) return { idx: byId, candidates: [byId] };

  const aliasTarget = storage.aliasMap.get(lower);
  const aliasById = aliasTarget ? storage.nodeIndexById.get(aliasTarget) : undefined;
  if (aliasById !== undefined) return { idx: aliasById, candidates: [aliasById] };

  for (const label of [aliasTarget, lower]) {
    const bucket = label ? storage.nodeIndexByExactLabel.get(label) : undefined;
    if (bucket?.length) {
      return { idx: bucket.length === 1 ? bucket[0] : -1, candidates: bucket };
    }
  }
  return none;
}

/**
 * Rates how a typed name matches a label. Whole words always beat partial words,
 * so "ford" offers Ford Motor and Henry Ford Health before Fordham University.
 */
function scoreLabelMatch(label: string, query: string): number {
  let best = 0;
  for (let at = label.indexOf(query); at >= 0; at = label.indexOf(query, at + 1)) {
    const startsWord = at === 0 || !/[a-z0-9]/.test(label[at - 1]);
    const next = label[at + query.length];
    const endsWord = next === undefined || !/[a-z0-9]/.test(next);
    let score = 0;
    if (startsWord && endsWord) score = at === 0 ? 600 : 450;
    else if (startsWord) score = at === 0 ? 300 : 200;
    else if (query.length >= 4) score = 100;
    if (score > best) best = score;
    if (best === 600) break;
  }
  return best;
}

function searchCsrNodes(
  storage: CsrGraphStorage,
  rawQuery: string,
  limit = 10
): GraphNodeSummary[] {
  const trimmed = rawQuery.trim();
  const safeLimit = Math.max(1, Math.min(30, limit));
  if (!trimmed) {
    const picks: GraphNodeSummary[] = [];
    for (let i = 0; i < storage.readableNodesByDegree.length && picks.length < safeLimit; i++) {
      const u = storage.readableNodesByDegree[i];
      if (storage.nodeDegrees[u] <= storage.hubDegreeThreshold && storage.nodeDegrees[u] >= 2) {
        picks.push(toCsrNodeSummary(storage, u));
      }
    }
    return picks;
  }

  const lower = trimmed.toLowerCase();
  const queryLooksOpaque = isOpaqueIdentifierLabel(trimmed);
  const scored: { idx: number; score: number }[] = [];
  const seen = new Set<number>();

  const aliasTarget = storage.aliasMap.get(lower);
  if (aliasTarget) {
    const aId =
      storage.nodeIndexById.get(aliasTarget) ??
      storage.nodeIndexByExactLabel.get(aliasTarget)?.[0];
    if (aId !== undefined) {
      scored.push({ idx: aId, score: 1000 });
      seen.add(aId);
    }
  }

  const exactId = storage.nodeIndexById.get(lower);
  if (exactId !== undefined && !seen.has(exactId)) {
    scored.push({ idx: exactId, score: 950 });
    seen.add(exactId);
  }

  const exactLabels = storage.nodeIndexByExactLabel.get(lower);
  if (exactLabels) {
    for (const u of exactLabels.slice(0, 3)) {
      if (!seen.has(u)) {
        scored.push({ idx: u, score: 900 + Math.min(40, storage.nodeDegrees[u]) });
        seen.add(u);
      }
    }
  }

  for (let i = 0; i < storage.readableNodesByDegree.length; i++) {
    const u = storage.readableNodesByDegree[i];
    if (seen.has(u)) continue;
    const base = scoreLabelMatch(storage.nodeLowerLabels[u], lower);
    if (base === 0) continue;
    scored.push({
      idx: u,
      score: base + Math.min(80, Math.log2(storage.nodeDegrees[u] + 1) * 10),
    });
    seen.add(u);
  }

  if (queryLooksOpaque || (lower.length >= 6 && scored.length < safeLimit)) {
    for (let i = 0; i < storage.opaqueNodesByDegree.length; i++) {
      const u = storage.opaqueNodesByDegree[i];
      if (seen.has(u)) continue;
      if (
        storage.nodeLowerLabels[u].startsWith(lower) ||
        storage.nodeIds[u].toLowerCase().startsWith(lower)
      ) {
        scored.push({
          idx: u,
          score: 120 + Math.min(30, Math.log2(storage.nodeDegrees[u] + 1) * 5),
        });
        seen.add(u);
        if (scored.length >= safeLimit * 10) break;
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, safeLimit).map((item) => toCsrNodeSummary(storage, item.idx));
}

/**
 * Compiles an edge list into a compact Compressed Sparse Row (CSR) undirected
 * adjacency index backed by flat Int32Arrays for sub-millisecond bidirectional
 * shortest-path search and hub-filtered 2-hop notable connection ranking.
 */
export function buildCsrGraphIndex(
  edges: GraphEdgeRecord[],
  options: CsrGraphIndexOptions = {}
): CsrGraphIndex {
  const startMs = Date.now();
  const storage = compileCsrStorage(edges, options);
  const notableCache = new BoundedLruCache<NotableTwoHopPath[]>(512);
  const neighborhoodCache = new BoundedLruCache<GraphNeighborhoodAnalysis>(256);
  const buildTimeMs = Date.now() - startMs;

  const resolve = (q: string) => resolveCsrNode(storage, q);
  const resolveIdx = (q: string) => resolve(q).idx;

  return {
    nodeCount: storage.nodeCount,
    edgeCount: storage.edgeCount,
    hubDegreeThreshold: storage.hubDegreeThreshold,
    buildTimeMs,
    resolveNode: (q: string) => {
      const idx = resolveIdx(q);
      return idx >= 0 ? toCsrNodeSummary(storage, idx) : null;
    },
    searchNodes: (q: string, limit = 10) => searchCsrNodes(storage, q, limit),
    findBidirectionalShortestPath: (fromQuery: string, toQuery: string, maxHops = 4) =>
      findCsrShortestPath(storage, resolve, fromQuery, toQuery, maxHops),
    getNotableTwoHopConnections: (nodeQuery: string, limit = 6) => {
      const startIdx = resolveIdx(nodeQuery);
      if (startIdx < 0) return [];
      const safeLimit = Math.max(1, Math.min(16, limit));
      const cacheKey = `${startIdx}:${safeLimit}`;
      const cached = notableCache.get(cacheKey);
      if (cached) return cached;
      const ranked = computeCsrNotableTwoHopPaths(storage, startIdx, safeLimit);
      notableCache.set(cacheKey, ranked);
      return ranked;
    },
    analyzeNeighborhood: (nodeQuery: string, opts?: { maxLinks?: number; maxKeystones?: number }) => {
      const maxLinks = Math.max(4, Math.min(24, opts?.maxLinks ?? 12));
      const maxKeystones = Math.max(3, Math.min(10, opts?.maxKeystones ?? 6));
      const startIdx = resolveIdx(nodeQuery);
      if (startIdx < 0) {
        return emptyNeighborhood(nodeQuery, storage.hubDegreeThreshold);
      }
      const cacheKey = `${startIdx}:${maxLinks}:${maxKeystones}`;
      const cached = neighborhoodCache.get(cacheKey);
      if (cached) return cached;
      const analysis = computeCsrNeighborhoodAnalysis(storage, startIdx, maxLinks, maxKeystones);
      neighborhoodCache.set(cacheKey, analysis);
      return analysis;
    },
    getNodeById: (id: string) => {
      const idx = storage.nodeIndexById.get(id.trim().toLowerCase());
      return idx !== undefined ? toCsrNodeSummary(storage, idx) : null;
    },
  };
}
