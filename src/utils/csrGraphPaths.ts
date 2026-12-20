import type {
  GraphPathResult,
  NotableTwoHopPath,
} from '../types/graph.ts';
import {
  HIGH_SIGNAL_REL_WEIGHT,
  toCsrNodeSummary,
  type CsrGraphStorage,
} from './csrGraphState.ts';
import { formatRelationshipLabel } from './formatters.ts';

/**
 * Bidirectional BFS directly over flat Int32Array CSR adjacency.
 * Expands the smaller frontier at each step up to maxHops.
 */
export function runCsrBidirectionalBfs(
  storage: CsrGraphStorage,
  startIdx: number,
  targetIdx: number,
  maxHops: number,
  skipSuperHubs: boolean
): number[] | null {
  if (startIdx === targetIdx) return [];

  const { offsets, neighbors, edgeIndices, nodeDegrees, hubDegreeThreshold } = storage;
  const parentA = new Map<number, { prev: number; edgeIdx: number }>();
  const parentB = new Map<number, { prev: number; edgeIdx: number }>();
  parentA.set(startIdx, { prev: -1, edgeIdx: -1 });
  parentB.set(targetIdx, { prev: -1, edgeIdx: -1 });

  let frontierA: number[] = [startIdx];
  let frontierB: number[] = [targetIdx];
  let depthA = 0;
  let depthB = 0;

  const reconstruct = (meetNode: number): number[] => {
    const leftEdges: number[] = [];
    let cur = meetNode;
    while (cur !== startIdx) {
      const step = parentA.get(cur)!;
      leftEdges.push(step.edgeIdx);
      cur = step.prev;
    }
    leftEdges.reverse();

    const rightEdges: number[] = [];
    cur = meetNode;
    while (cur !== targetIdx) {
      const step = parentB.get(cur)!;
      rightEdges.push(step.edgeIdx);
      cur = step.prev;
    }

    return [...leftEdges, ...rightEdges];
  };

  while (
    frontierA.length > 0 &&
    frontierB.length > 0 &&
    depthA + depthB < maxHops
  ) {
    const expandA = frontierA.length <= frontierB.length;
    const activeFrontier = expandA ? frontierA : frontierB;
    const ownVisited = expandA ? parentA : parentB;
    const otherVisited = expandA ? parentB : parentA;
    const nextFrontier: number[] = [];

    if (expandA) depthA += 1;
    else depthB += 1;

    for (let i = 0; i < activeFrontier.length; i++) {
      const u = activeFrontier[i];
      if (
        skipSuperHubs &&
        u !== startIdx &&
        u !== targetIdx &&
        nodeDegrees[u] > hubDegreeThreshold
      ) {
        continue;
      }
      const begin = offsets[u];
      const end = offsets[u + 1];
      for (let slot = begin; slot < end; slot++) {
        const v = neighbors[slot];
        if (ownVisited.has(v)) continue;
        const eIdx = edgeIndices[slot];
        ownVisited.set(v, { prev: u, edgeIdx: eIdx });
        if (otherVisited.has(v)) {
          return reconstruct(v);
        }
        if (
          !skipSuperHubs ||
          v === startIdx ||
          v === targetIdx ||
          nodeDegrees[v] <= hubDegreeThreshold
        ) {
          nextFrontier.push(v);
        }
      }
    }

    if (expandA) frontierA = nextFrontier;
    else frontierB = nextFrontier;
  }

  return null;
}

export function findCsrShortestPath(
  storage: CsrGraphStorage,
  resolveNodeIndex: (query: string) => number,
  fromQuery: string,
  toQuery: string,
  maxHops = 4
): GraphPathResult {
  const safeHops = Math.max(1, Math.min(4, maxHops));
  const startIdx = resolveNodeIndex(fromQuery);
  const targetIdx = resolveNodeIndex(toQuery);

  if (startIdx < 0 || targetIdx < 0) {
    const missingName = startIdx < 0 ? fromQuery : toQuery;
    return {
      fromId: startIdx >= 0 ? storage.nodeIds[startIdx] : fromQuery,
      fromLabel: startIdx >= 0 ? storage.nodeLabels[startIdx] : fromQuery,
      toId: targetIdx >= 0 ? storage.nodeIds[targetIdx] : toQuery,
      toLabel: targetIdx >= 0 ? storage.nodeLabels[targetIdx] : toQuery,
      found: false,
      hopCount: 0,
      edges: [],
      note: `"${missingName}" was not found in the pre-compiled people and organizations connection graph. Pick a suggested name from the dropdown.`,
    };
  }

  if (startIdx === targetIdx) {
    return {
      fromId: storage.nodeIds[startIdx],
      fromLabel: storage.nodeLabels[startIdx],
      toId: storage.nodeIds[targetIdx],
      toLabel: storage.nodeLabels[targetIdx],
      found: true,
      hopCount: 0,
      edges: [],
      note: 'Start and target resolve to the same public-record entity.',
    };
  }

  let pathEdgeIndices = runCsrBidirectionalBfs(storage, startIdx, targetIdx, safeHops, true);
  let usedHubFallback = false;

  if (!pathEdgeIndices) {
    pathEdgeIndices = runCsrBidirectionalBfs(storage, startIdx, targetIdx, safeHops, false);
    usedHubFallback = Boolean(pathEdgeIndices);
  }

  if (!pathEdgeIndices) {
    return {
      fromId: storage.nodeIds[startIdx],
      fromLabel: storage.nodeLabels[startIdx],
      toId: storage.nodeIds[targetIdx],
      toLabel: storage.nodeLabels[targetIdx],
      found: false,
      hopCount: 0,
      edges: [],
      note: `No connection found within ${safeHops} steps across ${storage.nodeCount.toLocaleString('en-US')} indexed entities.`,
    };
  }

  const pathEdges = pathEdgeIndices.map((idx) => storage.edges[idx]);
  return {
    fromId: storage.nodeIds[startIdx],
    fromLabel: storage.nodeLabels[startIdx],
    toId: storage.nodeIds[targetIdx],
    toLabel: storage.nodeLabels[targetIdx],
    found: true,
    hopCount: pathEdges.length,
    edges: pathEdges,
    note: usedHubFallback
      ? `Connected in ${pathEdges.length} ${pathEdges.length === 1 ? 'step' : 'steps'} (via a high-volume institutional hub).`
      : `Verified in ${pathEdges.length} ${pathEdges.length === 1 ? 'step' : 'steps'} across pre-compiled public records.`,
  };
}

/**
 * Computes top hub-filtered 2-hop notable connections for a node.
 */
export function computeCsrNotableTwoHopPaths(
  storage: CsrGraphStorage,
  startIdx: number,
  safeLimit: number
): NotableTwoHopPath[] {
  const { offsets, neighbors, edgeIndices, nodeDegrees, opaqueFlags, hubDegreeThreshold, edges, nodeIds } =
    storage;
  const directNeighbors = new Set<number>([startIdx]);
  const startBegin = offsets[startIdx];
  const startEnd = offsets[startIdx + 1];
  for (let slot = startBegin; slot < startEnd; slot++) {
    directNeighbors.add(neighbors[slot]);
  }

  const bestByTarget = new Map<number, NotableTwoHopPath>();
  const maxFirstHops = Math.min(startEnd - startBegin, 180);

  for (let k = 0; k < maxFirstHops; k++) {
    const slot1 = startBegin + k;
    const viaIdx = neighbors[slot1];
    if (viaIdx === startIdx) continue;
    const viaDegree = nodeDegrees[viaIdx];
    if (viaDegree > hubDegreeThreshold || viaDegree < 2) continue;

    const edge1 = edges[edgeIndices[slot1]];
    const w1 = HIGH_SIGNAL_REL_WEIGHT[edge1.relationshipType] ?? 8;

    const viaBegin = offsets[viaIdx];
    const viaEnd = offsets[viaIdx + 1];
    const maxSecondHops = Math.min(viaEnd - viaBegin, 120);

    for (let j = 0; j < maxSecondHops; j++) {
      const slot2 = viaBegin + j;
      const targetIdx = neighbors[slot2];
      if (targetIdx === startIdx || directNeighbors.has(targetIdx)) continue;

      const edge2 = edges[edgeIndices[slot2]];
      const w2 = HIGH_SIGNAL_REL_WEIGHT[edge2.relationshipType] ?? 8;
      const hasConflict = Boolean(edge1.conflict || edge2.conflict);

      let score = w1 + w2;
      if (hasConflict) score += 100;
      score -= Math.log2(viaDegree + 1) * 4;
      if (opaqueFlags[viaIdx] === 0) score += 18;
      if (opaqueFlags[targetIdx] === 0) score += 22;
      if (edge1.relationshipType !== edge2.relationshipType) score += 14;

      const existing = bestByTarget.get(targetIdx);
      if (!existing || score > existing.score) {
        const viaSummary = toCsrNodeSummary(storage, viaIdx);
        const targetSummary = toCsrNodeSummary(storage, targetIdx);
        bestByTarget.set(targetIdx, {
          id: `${nodeIds[startIdx]}__${viaSummary.id}__${targetSummary.id}`,
          via: viaSummary,
          target: targetSummary,
          firstEdge: edge1,
          secondEdge: edge2,
          hasConflict,
          score: Math.round(score * 10) / 10,
          summary: `${formatRelationshipLabel(edge1.relationshipType)} via ${viaSummary.label} -> ${formatRelationshipLabel(edge2.relationshipType)}`,
        });
      }
    }
  }

  return Array.from(bestByTarget.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, safeLimit);
}
