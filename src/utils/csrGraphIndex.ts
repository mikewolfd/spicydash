import type {
  GraphEdgeRecord,
  GraphNodeSummary,
  GraphPathResult,
  NotableTwoHopPath,
} from '../types/civic.ts';
import { formatRelationshipLabel } from './formatters.ts';
import { BoundedLruCache } from './parquetRangeReader.ts';

/**
 * Super-hub degree threshold: intermediate nodes with more connections than
 * this (e.g. generic umbrella committees or massive agencies) are skipped by
 * default during multi-hop expansion so paths surface meaningful specific ties.
 */
export const DEFAULT_HUB_DEGREE_THRESHOLD = 300;

const HIGH_SIGNAL_REL_WEIGHT: Record<string, number> = {
  former_official_of: 30,
  director_of: 28,
  ten_percent_owner_of: 26,
  officer_of: 24,
  connected_organization: 22,
  ultimate_parent: 20,
  joint_fundraising_participant: 20,
  sponsored_by: 18,
  principal_campaign_committee: 14,
  testified_representing: 12,
  committee_member: 10,
};

/**
 * Returns true if a label looks like an opaque machine ID (e.g. SAM.gov 12-char
 * UEI `RGUXEPAQY1D9`, `org:8a64e8c2...`, or hex hash) rather than a readable name.
 */
export function isOpaqueIdentifierLabel(label: string): boolean {
  const trimmed = label.trim();
  if (!trimmed) return true;
  if (/^(org|person|urn):/i.test(trimmed)) return true;
  if (/^\d{4,}$/.test(trimmed)) return true;
  if (/^[hsj][a-z]{3}\d{2}$/i.test(trimmed)) return true;
  if (/^[0-9a-f]{12,}$/i.test(trimmed)) return true;
  // SAM.gov UEI: 12 uppercase alphanumeric chars with no spaces and at least one digit
  if (/^[A-Z0-9]{12}$/.test(trimmed) && /\d/.test(trimmed)) return true;
  // FEC / Bioguide / compact alphanumeric codes with no spaces
  if (/^[A-Z0-9_-]{6,16}$/.test(trimmed) && /\d/.test(trimmed) && !/[a-z]/.test(trimmed)) {
    return true;
  }
  return false;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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
  getNodeById(id: string): GraphNodeSummary | null;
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
      // Upgrade opaque label if a human-readable label appears on another edge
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

  // Pass 1: assign dense integer node indices and count degrees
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

  // Pass 2: fill CSR adjacency arrays
  const totalSlots = offsets[nodeCount];
  const neighbors = new Int32Array(totalSlots);
  const edgeIndices = new Int32Array(totalSlots);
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

  // Exact label index (sorted by readability first, then degree descending)
  const nodeIndexByExactLabel = new Map<string, number[]>();
  for (let u = 0; u < nodeCount; u++) {
    const key = nodeLowerLabels[u];
    const bucket = nodeIndexByExactLabel.get(key);
    if (bucket) {
      bucket.push(u);
    } else {
      nodeIndexByExactLabel.set(key, [u]);
    }
  }
  for (const bucket of nodeIndexByExactLabel.values()) {
    if (bucket.length > 1) {
      bucket.sort((a, b) => {
        if (opaqueFlags[a] !== opaqueFlags[b]) return opaqueFlags[a] - opaqueFlags[b];
        return nodeDegrees[b] - nodeDegrees[a];
      });
    }
  }

  // Pre-sorted list of human-readable node indices by degree descending for fast autocomplete
  const readableNodesByDegree: number[] = [];
  const opaqueNodesByDegree: number[] = [];
  for (let u = 0; u < nodeCount; u++) {
    if (opaqueFlags[u] === 0) {
      readableNodesByDegree.push(u);
    } else {
      opaqueNodesByDegree.push(u);
    }
  }
  readableNodesByDegree.sort((a, b) => nodeDegrees[b] - nodeDegrees[a]);
  opaqueNodesByDegree.sort((a, b) => nodeDegrees[b] - nodeDegrees[a]);

  const aliasMap = new Map<string, string>();
  if (options.aliases) {
    for (const [k, v] of options.aliases.entries()) {
      aliasMap.set(k.trim().toLowerCase(), v.trim().toLowerCase());
    }
  }

  const notableCache = new BoundedLruCache<NotableTwoHopPath[]>(512);
  const buildTimeMs = Date.now() - startMs;

  const toSummary = (idx: number): GraphNodeSummary => ({
    id: nodeIds[idx],
    label: nodeLabels[idx],
    kind: nodeKinds[idx],
    degree: nodeDegrees[idx],
  });

  const resolveNodeIndex = (rawQuery: string): number => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return -1;
    const lower = trimmed.toLowerCase();

    // 1. Direct ID match
    const byId = nodeIndexById.get(lower);
    if (byId !== undefined) return byId;

    // 2. Alias match (e.g. "epa" -> "urn:ref:federal-register-agency:145" or "environmental protection agency")
    const aliasTarget = aliasMap.get(lower);
    if (aliasTarget) {
      const aliasById = nodeIndexById.get(aliasTarget);
      if (aliasById !== undefined) return aliasById;
      const aliasByLabel = nodeIndexByExactLabel.get(aliasTarget);
      if (aliasByLabel && aliasByLabel.length > 0) return aliasByLabel[0];
    }

    // 3. Exact label match
    const exactBucket = nodeIndexByExactLabel.get(lower);
    if (exactBucket && exactBucket.length > 0) return exactBucket[0];

    // 4. Word-boundary / prefix match on human-readable labels ONLY (never substring inside opaque UEIs!)
    const queryLooksOpaque = isOpaqueIdentifierLabel(trimmed);
    const wordBoundaryRe = new RegExp(`\\b${escapeRegExp(lower)}\\b`, 'i');

    let bestIdx = -1;
    let bestScore = -1;

    if (!queryLooksOpaque) {
      for (let i = 0; i < readableNodesByDegree.length; i++) {
        const u = readableNodesByDegree[i];
        const lbl = nodeLowerLabels[u];
        let matchScore = 0;
        if (lbl.startsWith(lower)) {
          matchScore = 300;
        } else if (wordBoundaryRe.test(lbl)) {
          matchScore = 200;
        } else if (lower.length >= 5 && lbl.includes(lower)) {
          matchScore = 100;
        } else {
          continue;
        }
        const score = matchScore + Math.min(50, Math.log2(nodeDegrees[u] + 1) * 6);
        if (score > bestScore) {
          bestScore = score;
          bestIdx = u;
        }
      }
    } else {
      for (let i = 0; i < opaqueNodesByDegree.length; i++) {
        const u = opaqueNodesByDegree[i];
        if (nodeLowerLabels[u] === lower || nodeIds[u].toLowerCase() === lower) {
          return u;
        }
      }
    }

    return bestIdx;
  };

  const searchNodes = (rawQuery: string, limit = 10): GraphNodeSummary[] => {
    const trimmed = rawQuery.trim();
    const safeLimit = Math.max(1, Math.min(30, limit));
    if (!trimmed) {
      // Return highest-signal non-super-hub readable entities when input is focused empty
      const picks: GraphNodeSummary[] = [];
      for (let i = 0; i < readableNodesByDegree.length && picks.length < safeLimit; i++) {
        const u = readableNodesByDegree[i];
        if (nodeDegrees[u] <= hubDegreeThreshold && nodeDegrees[u] >= 2) {
          picks.push(toSummary(u));
        }
      }
      return picks;
    }

    const lower = trimmed.toLowerCase();
    const queryLooksOpaque = isOpaqueIdentifierLabel(trimmed);
    const wordRe = new RegExp(`\\b${escapeRegExp(lower)}`, 'i');
    const scored: { idx: number; score: number }[] = [];
    const seen = new Set<number>();

    const aliasTarget = aliasMap.get(lower);
    if (aliasTarget) {
      const aId = nodeIndexById.get(aliasTarget) ?? nodeIndexByExactLabel.get(aliasTarget)?.[0];
      if (aId !== undefined) {
        scored.push({ idx: aId, score: 1000 });
        seen.add(aId);
      }
    }

    const exactId = nodeIndexById.get(lower);
    if (exactId !== undefined && !seen.has(exactId)) {
      scored.push({ idx: exactId, score: 950 });
      seen.add(exactId);
    }

    const exactLabels = nodeIndexByExactLabel.get(lower);
    if (exactLabels) {
      for (const u of exactLabels.slice(0, 3)) {
        if (!seen.has(u)) {
          scored.push({ idx: u, score: 900 + Math.min(40, nodeDegrees[u]) });
          seen.add(u);
        }
      }
    }

    // Search readable nodes first
    for (let i = 0; i < readableNodesByDegree.length; i++) {
      const u = readableNodesByDegree[i];
      if (seen.has(u)) continue;
      const lbl = nodeLowerLabels[u];
      let base = 0;
      if (lbl.startsWith(lower)) {
        base = 500;
      } else if (wordRe.test(lbl)) {
        base = 350;
      } else if (lower.length >= 4 && lbl.includes(lower)) {
        base = 200;
      } else {
        continue;
      }
      scored.push({
        idx: u,
        score: base + Math.min(80, Math.log2(nodeDegrees[u] + 1) * 10),
      });
      seen.add(u);
      if (scored.length >= safeLimit * 8) break;
    }

    // Only search opaque IDs if the user typed an ID-like string or has very few readable hits
    if (queryLooksOpaque || (lower.length >= 6 && scored.length < safeLimit)) {
      for (let i = 0; i < opaqueNodesByDegree.length; i++) {
        const u = opaqueNodesByDegree[i];
        if (seen.has(u)) continue;
        if (
          nodeLowerLabels[u].startsWith(lower) ||
          nodeIds[u].toLowerCase().startsWith(lower)
        ) {
          scored.push({
            idx: u,
            score: 120 + Math.min(30, Math.log2(nodeDegrees[u] + 1) * 5),
          });
          seen.add(u);
          if (scored.length >= safeLimit * 10) break;
        }
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, safeLimit).map((item) => toSummary(item.idx));
  };

  /**
   * Bidirectional BFS directly over flat Int32Array CSR adjacency.
   * Expands the smaller frontier at each step up to maxHops.
   */
  const runBidirectionalBfs = (
    startIdx: number,
    targetIdx: number,
    maxHops: number,
    skipSuperHubs: boolean
  ): number[] | null => {
    if (startIdx === targetIdx) return [];

    // parentNode[u] = predecessor node; parentEdge[u] = source edge index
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
        // Skip expanding through super-hubs when skipSuperHubs is active (unless u is an endpoint)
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
  };

  const findBidirectionalShortestPath = (
    fromQuery: string,
    toQuery: string,
    maxHops = 4
  ): GraphPathResult => {
    const safeHops = Math.max(1, Math.min(4, maxHops));
    const startIdx = resolveNodeIndex(fromQuery);
    const targetIdx = resolveNodeIndex(toQuery);

    if (startIdx < 0 || targetIdx < 0) {
      const missingName = startIdx < 0 ? fromQuery : toQuery;
      return {
        fromId: startIdx >= 0 ? nodeIds[startIdx] : fromQuery,
        fromLabel: startIdx >= 0 ? nodeLabels[startIdx] : fromQuery,
        toId: targetIdx >= 0 ? nodeIds[targetIdx] : toQuery,
        toLabel: targetIdx >= 0 ? nodeLabels[targetIdx] : toQuery,
        found: false,
        hopCount: 0,
        edges: [],
        note: `"${missingName}" was not found in the pre-compiled people and organizations connection graph. Pick a suggested name from the dropdown.`,
      };
    }

    if (startIdx === targetIdx) {
      return {
        fromId: nodeIds[startIdx],
        fromLabel: nodeLabels[startIdx],
        toId: nodeIds[targetIdx],
        toLabel: nodeLabels[targetIdx],
        found: true,
        hopCount: 0,
        edges: [],
        note: 'Start and target resolve to the same public-record entity.',
      };
    }

    // Pass 1: hub-filtered bidirectional BFS for high-signal specific paths
    let pathEdgeIndices = runBidirectionalBfs(startIdx, targetIdx, safeHops, true);
    let usedHubFallback = false;

    // Pass 2: if no non-hub path exists, allow high-degree hubs and disclose it
    if (!pathEdgeIndices) {
      pathEdgeIndices = runBidirectionalBfs(startIdx, targetIdx, safeHops, false);
      usedHubFallback = Boolean(pathEdgeIndices);
    }

    if (!pathEdgeIndices) {
      return {
        fromId: nodeIds[startIdx],
        fromLabel: nodeLabels[startIdx],
        toId: nodeIds[targetIdx],
        toLabel: nodeLabels[targetIdx],
        found: false,
        hopCount: 0,
        edges: [],
        note: `No connection found within ${safeHops} steps across ${nodeCount.toLocaleString('en-US')} indexed entities.`,
      };
    }

    const pathEdges = pathEdgeIndices.map((idx) => edges[idx]);
    return {
      fromId: nodeIds[startIdx],
      fromLabel: nodeLabels[startIdx],
      toId: nodeIds[targetIdx],
      toLabel: nodeLabels[targetIdx],
      found: true,
      hopCount: pathEdges.length,
      edges: pathEdges,
      note: usedHubFallback
        ? `Connected in ${pathEdges.length} ${pathEdges.length === 1 ? 'step' : 'steps'} (via a high-volume institutional hub).`
        : `Verified in ${pathEdges.length} ${pathEdges.length === 1 ? 'step' : 'steps'} across pre-compiled public records.`,
    };
  };

  /**
   * Computes and caches top hub-filtered 2-hop notable connections for a node.
   * Suppresses super-hub bridges (> hubDegreeThreshold) and ranks by conflict
   * flags, high-signal civic relationship types, specificity, and readability.
   */
  const getNotableTwoHopConnections = (
    nodeQuery: string,
    limit = 6
  ): NotableTwoHopPath[] => {
    const startIdx = resolveNodeIndex(nodeQuery);
    if (startIdx < 0) return [];
    const safeLimit = Math.max(1, Math.min(16, limit));
    const cacheKey = `${startIdx}:${safeLimit}`;
    const cached = notableCache.get(cacheKey);
    if (cached) return cached;

    // Collect direct 1-hop neighbors so 2-hop results emphasize genuinely new indirect discoveries
    const directNeighbors = new Set<number>([startIdx]);
    const startBegin = offsets[startIdx];
    const startEnd = offsets[startIdx + 1];
    for (let slot = startBegin; slot < startEnd; slot++) {
      directNeighbors.add(neighbors[slot]);
    }

    const bestByTarget = new Map<number, NotableTwoHopPath>();
    // Cap bridge scans for massive nodes so computation always stays < 1ms
    const maxFirstHops = Math.min(startEnd - startBegin, 180);

    for (let k = 0; k < maxFirstHops; k++) {
      const slot1 = startBegin + k;
      const viaIdx = neighbors[slot1];
      if (viaIdx === startIdx) continue;
      const viaDegree = nodeDegrees[viaIdx];
      // Skip super-hubs as bridges (e.g. "U.S. House" connecting everyone to everyone)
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
        // Prefer specific bridges over broad ones
        score -= Math.log2(viaDegree + 1) * 4;
        // Strongly prefer readable names on bridge and target
        if (opaqueFlags[viaIdx] === 0) score += 18;
        if (opaqueFlags[targetIdx] === 0) score += 22;
        // Bonus when crossing two different relationship types (e.g. former_official + testified_representing)
        if (edge1.relationshipType !== edge2.relationshipType) score += 14;

        const existing = bestByTarget.get(targetIdx);
        if (!existing || score > existing.score) {
          const viaSummary = toSummary(viaIdx);
          const targetSummary = toSummary(targetIdx);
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

    const ranked = Array.from(bestByTarget.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, safeLimit);

    notableCache.set(cacheKey, ranked);
    return ranked;
  };

  return {
    nodeCount,
    edgeCount,
    hubDegreeThreshold,
    buildTimeMs,
    resolveNode: (q: string) => {
      const idx = resolveNodeIndex(q);
      return idx >= 0 ? toSummary(idx) : null;
    },
    searchNodes,
    findBidirectionalShortestPath,
    getNotableTwoHopConnections,
    getNodeById: (id: string) => {
      const idx = nodeIndexById.get(id.trim().toLowerCase());
      return idx !== undefined ? toSummary(idx) : null;
    },
  };
}
