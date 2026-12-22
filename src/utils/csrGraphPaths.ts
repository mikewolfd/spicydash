import type {
  GraphEdgeRecord,
  GraphPathResult,
  NotableTwoHopPath,
} from '../types/graph.ts';
import {
  relationshipWeight,
  strongestEdgeByNeighbor,
  toCsrNodeSummary,
  type CsrGraphStorage,
} from './csrGraphState.ts';
import { formatRelationshipLabel } from './formatters.ts';

/**
 * Bidirectional BFS directly over flat Int32Array CSR adjacency.
 * Expands the smaller frontier at each step up to maxHops. With `skipSuperHubs`
 * a very large organization is never part of the path, not even as the point
 * where both sides meet, unless it is the start or the target.
 * Returns the node indices from start to target, or null when nothing connects them.
 */
export function runCsrBidirectionalBfs(
  storage: CsrGraphStorage,
  startIdx: number,
  targetIdx: number,
  maxHops: number,
  skipSuperHubs: boolean
): number[] | null {
  if (startIdx === targetIdx) return [startIdx];

  const { offsets, neighbors, nodeDegrees, hubDegreeThreshold } = storage;
  const parentA = new Map<number, number>([[startIdx, -1]]);
  const parentB = new Map<number, number>([[targetIdx, -1]]);

  let frontierA: number[] = [startIdx];
  let frontierB: number[] = [targetIdx];
  let depthA = 0;
  let depthB = 0;
  const isSkippedHub = (idx: number): boolean =>
    skipSuperHubs &&
    idx !== startIdx &&
    idx !== targetIdx &&
    nodeDegrees[idx] > hubDegreeThreshold;

  const reconstruct = (meetNode: number): number[] => {
    const path: number[] = [];
    for (let cur = meetNode; cur !== -1; cur = parentA.get(cur) ?? -1) path.push(cur);
    path.reverse();
    for (let cur = parentB.get(meetNode) ?? -1; cur !== -1; cur = parentB.get(cur) ?? -1) path.push(cur);
    return path;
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
      const begin = offsets[u];
      const end = offsets[u + 1];
      for (let slot = begin; slot < end; slot++) {
        const v = neighbors[slot];
        if (ownVisited.has(v) || isSkippedHub(v)) continue;
        ownVisited.set(v, u);
        if (otherVisited.has(v)) {
          return reconstruct(v);
        }
        nextFrontier.push(v);
      }
    }

    if (expandA) frontierA = nextFrontier;
    else frontierB = nextFrontier;
  }

  return null;
}

function describeUnresolvedName(name: string, candidateCount: number): string {
  return candidateCount > 1
    ? `${candidateCount.toLocaleString('en-US')} records are named "${name}". Pick one from the suggested list.`
    : `"${name}" was not found in the linked people and organizations index. Pick a suggested name from the list.`;
}

export function findCsrShortestPath(
  storage: CsrGraphStorage,
  resolveNode: (query: string) => { idx: number; candidates: number[] },
  fromQuery: string,
  toQuery: string,
  maxHops = 4
): GraphPathResult {
  const safeHops = Math.max(1, Math.min(4, maxHops));
  const start = resolveNode(fromQuery);
  const target = resolveNode(toQuery);
  const startIdx = start.idx;
  const targetIdx = target.idx;

  if (startIdx < 0 || targetIdx < 0) {
    const note =
      startIdx < 0
        ? describeUnresolvedName(fromQuery, start.candidates.length)
        : describeUnresolvedName(toQuery, target.candidates.length);
    return {
      fromId: startIdx >= 0 ? storage.nodeIds[startIdx] : fromQuery,
      fromLabel: startIdx >= 0 ? storage.nodeLabels[startIdx] : fromQuery,
      toId: targetIdx >= 0 ? storage.nodeIds[targetIdx] : toQuery,
      toLabel: targetIdx >= 0 ? storage.nodeLabels[targetIdx] : toQuery,
      found: false,
      hopCount: 0,
      edges: [],
      note,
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
      note: 'Start and target are the same public record.',
    };
  }

  let pathNodes = runCsrBidirectionalBfs(storage, startIdx, targetIdx, safeHops, true);
  let usedHubFallback = false;

  if (!pathNodes) {
    pathNodes = runCsrBidirectionalBfs(storage, startIdx, targetIdx, safeHops, false);
    usedHubFallback = Boolean(pathNodes);
  }

  if (!pathNodes) {
    return {
      fromId: storage.nodeIds[startIdx],
      fromLabel: storage.nodeLabels[startIdx],
      toId: storage.nodeIds[targetIdx],
      toLabel: storage.nodeLabels[targetIdx],
      found: false,
      hopCount: 0,
      edges: [],
      note: `No connection found within ${safeHops} steps across ${storage.nodeCount.toLocaleString('en-US')} indexed records.`,
    };
  }

  const pathEdges = pathNodes
    .slice(1)
    .map((nodeIdx, i) => strongestEdgeByNeighbor(storage, pathNodes[i]).get(nodeIdx))
    .filter((edge): edge is GraphEdgeRecord => edge !== undefined);
  return {
    fromId: storage.nodeIds[startIdx],
    fromLabel: storage.nodeLabels[startIdx],
    toId: storage.nodeIds[targetIdx],
    toLabel: storage.nodeLabels[targetIdx],
    found: true,
    hopCount: pathEdges.length,
    edges: pathEdges,
    note: usedHubFallback
      ? `Connected in ${pathEdges.length} ${pathEdges.length === 1 ? 'step' : 'steps'} (through a large shared organization).`
      : `Connected in ${pathEdges.length} ${pathEdges.length === 1 ? 'step' : 'steps'} across linked public records.`,
  };
}

/**
 * Computes top hub-filtered 2-hop notable connections for a node. Every direct
 * neighbour is considered, and each hop shows its strongest relationship.
 * A source disagreement marks a doubtful record, so it adds nothing to the score.
 */
export function computeCsrNotableTwoHopPaths(
  storage: CsrGraphStorage,
  startIdx: number,
  safeLimit: number
): NotableTwoHopPath[] {
  const { nodeDegrees, opaqueFlags, hubDegreeThreshold, nodeIds } = storage;
  const directEdges = strongestEdgeByNeighbor(storage, startIdx);
  const bestByTarget = new Map<
    number,
    { viaIdx: number; edge1: GraphEdgeRecord; edge2: GraphEdgeRecord; score: number }
  >();

  for (const [viaIdx, edge1] of directEdges) {
    const viaDegree = nodeDegrees[viaIdx];
    if (viaDegree > hubDegreeThreshold || viaDegree < 2) continue;

    const viaScore =
      relationshipWeight(edge1.relationshipType) -
      Math.log2(viaDegree + 1) * 4 +
      (opaqueFlags[viaIdx] === 0 ? 18 : 0);

    for (const [targetIdx, edge2] of strongestEdgeByNeighbor(storage, viaIdx)) {
      if (targetIdx === startIdx || directEdges.has(targetIdx)) continue;
      const score =
        viaScore +
        relationshipWeight(edge2.relationshipType) +
        (opaqueFlags[targetIdx] === 0 ? 22 : 0) +
        (edge1.relationshipType !== edge2.relationshipType ? 14 : 0);
      const existing = bestByTarget.get(targetIdx);
      if (!existing || score > existing.score) {
        bestByTarget.set(targetIdx, { viaIdx, edge1, edge2, score });
      }
    }
  }

  return Array.from(bestByTarget)
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, safeLimit)
    .map(([targetIdx, { viaIdx, edge1, edge2, score }]) => {
      const via = toCsrNodeSummary(storage, viaIdx);
      const target = toCsrNodeSummary(storage, targetIdx);
      return {
        id: `${nodeIds[startIdx]}__${via.id}__${target.id}`,
        via,
        target,
        firstEdge: edge1,
        secondEdge: edge2,
        hasConflict: Boolean(edge1.conflict || edge2.conflict),
        score: Math.round(score * 10) / 10,
        summary: `${formatRelationshipLabel(edge1.relationshipType)} via ${via.label} → ${formatRelationshipLabel(edge2.relationshipType)}`,
      };
    });
}
