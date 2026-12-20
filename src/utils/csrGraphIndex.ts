import { escapeRegExp } from './civicPrimitives.ts';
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
  const degreeTemp: number[] = [];

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!e.subjectId || !e.objectId || e.subjectId === e.objectId) continue;
    const u = getOrCreateNode(e.subjectId, e.subjectLabel, e.subjectKind);
    const v = getOrCreateNode(e.objectId, e.objectLabel, e.objectKind);
    if (u === v) continue;
    while (degreeTemp.length < nodeIds.length) degreeTemp.push(0);
    degreeTemp[u] += 1;
    degreeTemp[v] += 1;
    validEdgeSubjects.push(u);
    validEdgeObjects.push(v);
    validEdgeSourceIdx.push(i);
  }

  const nodeCount = nodeIds.length;
  const edgeCount = validEdgeSourceIdx.length;
  const nodeDegrees = new Int32Array(nodeCount);
  const opaqueFlags = new Uint8Array(nodeCount);
  const offsets = new Int32Array(nodeCount + 1);

  for (let u = 0; u < nodeCount; u++) {
    nodeDegrees[u] = degreeTemp[u] ?? 0;
    opaqueFlags[u] = isOpaqueIdentifierLabel(nodeLabels[u]) ? 1 : 0;
    offsets[u + 1] = offsets[u] + nodeDegrees[u];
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

function resolveCsrNodeIndex(storage: CsrGraphStorage, rawQuery: string): number {
  const trimmed = rawQuery.trim();
  if (!trimmed) return -1;
  const lower = trimmed.toLowerCase();

  const byId = storage.nodeIndexById.get(lower);
  if (byId !== undefined) return byId;

  const aliasTarget = storage.aliasMap.get(lower);
  if (aliasTarget) {
    const aliasById = storage.nodeIndexById.get(aliasTarget);
    if (aliasById !== undefined) return aliasById;
    const aliasByLabel = storage.nodeIndexByExactLabel.get(aliasTarget);
    if (aliasByLabel && aliasByLabel.length > 0) return aliasByLabel[0];
  }

  const exactBucket = storage.nodeIndexByExactLabel.get(lower);
  if (exactBucket && exactBucket.length > 0) return exactBucket[0];

  const queryLooksOpaque = isOpaqueIdentifierLabel(trimmed);
  const wordBoundaryRe = new RegExp(`\\b${escapeRegExp(lower)}\\b`, 'i');

  let bestIdx = -1;
  let bestScore = -1;

  if (!queryLooksOpaque) {
    for (let i = 0; i < storage.readableNodesByDegree.length; i++) {
      const u = storage.readableNodesByDegree[i];
      const lbl = storage.nodeLowerLabels[u];
      let matchScore = 0;
      if (lbl.startsWith(lower)) matchScore = 300;
      else if (wordBoundaryRe.test(lbl)) matchScore = 200;
      else if (lower.length >= 5 && lbl.includes(lower)) matchScore = 100;
      else continue;
      const score = matchScore + Math.min(50, Math.log2(storage.nodeDegrees[u] + 1) * 6);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = u;
      }
    }
  } else {
    for (let i = 0; i < storage.opaqueNodesByDegree.length; i++) {
      const u = storage.opaqueNodesByDegree[i];
      if (storage.nodeLowerLabels[u] === lower || storage.nodeIds[u].toLowerCase() === lower) {
        return u;
      }
    }
  }

  return bestIdx;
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
  const wordRe = new RegExp(`\\b${escapeRegExp(lower)}`, 'i');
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
    const lbl = storage.nodeLowerLabels[u];
    let base = 0;
    if (lbl.startsWith(lower)) base = 500;
    else if (wordRe.test(lbl)) base = 350;
    else if (lower.length >= 4 && lbl.includes(lower)) base = 200;
    else continue;
    scored.push({
      idx: u,
      score: base + Math.min(80, Math.log2(storage.nodeDegrees[u] + 1) * 10),
    });
    seen.add(u);
    if (scored.length >= safeLimit * 8) break;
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

  const resolveIdx = (q: string) => resolveCsrNodeIndex(storage, q);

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
      findCsrShortestPath(storage, resolveIdx, fromQuery, toQuery, maxHops),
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
        return {
          found: false,
          anchor: { id: nodeQuery, label: nodeQuery, kind: 'unknown', degree: 0 },
          narrativeHighlight:
            'This record has no linked public records in the connection index.',
          summary: {
            directConnections: 0,
            weightedPartnersCount: 0,
            multiBridgePartnersCount: 0,
            closedTrianglesCount: 0,
            keystoneCount: 0,
            scannedNeighbors: 0,
            skippedSuperHubs: 0,
            hubDegreeThreshold: storage.hubDegreeThreshold,
          },
          clusters: [],
          strongestLinks: [],
          keystoneBridges: [],
        };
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
