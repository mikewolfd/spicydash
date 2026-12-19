import type {
  GraphEdgeRecord,
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  GraphPathResult,
  KeystoneBridgeItem,
  NetworkBridgeEvidence,
  NetworkClusterId,
  NetworkClusterSummary,
  NotableTwoHopPath,
  WeightedNetworkLink,
} from '../types/civic.ts';
import { normalizeBridgeIdentityKey } from './corridorGrouping.ts';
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
  analyzeNeighborhood(
    nodeQuery: string,
    options?: { maxLinks?: number; maxKeystones?: number }
  ): GraphNeighborhoodAnalysis;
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
  const neighborhoodCache = new BoundedLruCache<GraphNeighborhoodAnalysis>(256);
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

  type CivicDomain =
    | 'public_service'
    | 'ownership_governance'
    | 'political_network'
    | 'testimony';

  const classifyRelDomain = (relType: string): CivicDomain => {
    switch (relType) {
      case 'former_official_of':
      case 'appointed_to':
        return 'public_service';
      case 'ten_percent_owner_of':
      case 'director_of':
      case 'officer_of':
      case 'ultimate_parent':
        return 'ownership_governance';
      case 'testified_representing':
        return 'testimony';
      default:
        return 'political_network';
    }
  };

  const CLUSTER_META: Record<
    NetworkClusterId,
    { label: string; description: string }
  > = {
    revolving_door: {
      label: 'Revolving door & service',
      description: 'Shared former officials, appointees, or public-service personnel.',
    },
    cross_sector: {
      label: 'Cross-sector bridges',
      description:
        'Intermediaries spanning two domains, such as government service plus corporate governance or testimony.',
    },
    ownership_governance: {
      label: 'Ownership & boards',
      description: 'Shared 10%+ investors, corporate parents, officers, or directors.',
    },
    political_network: {
      label: 'Committees & campaigns',
      description: 'Shared committee members, PAC sponsors, or campaign committees.',
    },
    testimony: {
      label: 'Congressional testimony',
      description: 'Shared witnesses representing or testifying across entities.',
    },
  };

  const normalizeNameKey = (label: string): string =>
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  /**
   * Graph-theory ego-network intelligence:
   * - Weighted 2-hop projection scored by Adamic-Adar specificity sum(1 / log2(deg(w) + 1))
   * - Multi-bridge corridor grouping (deduplicated by bridge identity & normalized name)
   * - Closed 3-node triangle detection (target also has a direct 1-hop edge with anchor)
   * - Structural-hole / cross-sector domain detection
   * - Local brokerage centrality for keystone connectors
   */
  const analyzeNeighborhood = (
    nodeQuery: string,
    opts?: { maxLinks?: number; maxKeystones?: number }
  ): GraphNeighborhoodAnalysis => {
    const maxLinks = Math.max(4, Math.min(24, opts?.maxLinks ?? 12));
    const maxKeystones = Math.max(3, Math.min(10, opts?.maxKeystones ?? 6));
    const startIdx = resolveNodeIndex(nodeQuery);

    if (startIdx < 0) {
      return {
        found: false,
        anchor: { id: nodeQuery, label: nodeQuery, kind: 'unknown', degree: 0 },
        narrativeHighlight:
          'This record is not indexed in the entity relationship graph.',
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

    const cacheKey = `${startIdx}:${maxLinks}:${maxKeystones}`;
    const cached = neighborhoodCache.get(cacheKey);
    if (cached) return cached;

    const anchor = toSummary(startIdx);
    const startBegin = offsets[startIdx];
    const startEnd = offsets[startIdx + 1];

    // 1. Collect unique direct neighbors and best incident edge per neighbor
    const directBestEdge = new Map<number, GraphEdgeRecord>();
    for (let slot = startBegin; slot < startEnd; slot++) {
      const nb = neighbors[slot];
      if (nb === startIdx) continue;
      const e = edges[edgeIndices[slot]];
      const existing = directBestEdge.get(nb);
      if (
        !existing ||
        (HIGH_SIGNAL_REL_WEIGHT[e.relationshipType] ?? 8) >
          (HIGH_SIGNAL_REL_WEIGHT[existing.relationshipType] ?? 8) ||
        (e.conflict && !existing.conflict)
      ) {
        directBestEdge.set(nb, e);
      }
    }

    const directNeighbors = Array.from(directBestEdge.keys());
    // Prioritize non-super-hub neighbors with higher-signal relationships when capping massive nodes
    const sortedNeighbors = directNeighbors.slice().sort((a, b) => {
      const aHub = nodeDegrees[a] > hubDegreeThreshold ? 1 : 0;
      const bHub = nodeDegrees[b] > hubDegreeThreshold ? 1 : 0;
      if (aHub !== bHub) return aHub - bHub;
      const wa = HIGH_SIGNAL_REL_WEIGHT[directBestEdge.get(a)!.relationshipType] ?? 8;
      const wb = HIGH_SIGNAL_REL_WEIGHT[directBestEdge.get(b)!.relationshipType] ?? 8;
      if (wa !== wb) return wb - wa;
      // Prefer moderate-degree specific bridges over 1-degree dead ends
      const aBridgeable = nodeDegrees[a] >= 2 ? 1 : 0;
      const bBridgeable = nodeDegrees[b] >= 2 ? 1 : 0;
      if (aBridgeable !== bBridgeable) return bBridgeable - aBridgeable;
      return nodeDegrees[b] - nodeDegrees[a];
    });

    const MAX_SCAN_NEIGHBORS = 600;
    const MAX_SECOND_HOPS = 250;
    let scannedNeighbors = 0;
    let skippedSuperHubs = 0;

    interface TargetAccum {
      targetIdx: number;
      isClosedTriangle: boolean;
      adamicAdarScore: number;
      bridgesByName: Map<string, NetworkBridgeEvidence>;
      domainCounts: Record<CivicDomain, number>;
      crossDomainCount: number;
      conflictCount: number;
    }

    const targets = new Map<number, TargetAccum>();
    const keystoneCandidates: KeystoneBridgeItem[] = [];

    for (let i = 0; i < sortedNeighbors.length && i < MAX_SCAN_NEIGHBORS; i++) {
      const viaIdx = sortedNeighbors[i];
      const viaDeg = nodeDegrees[viaIdx];
      if (viaDeg > hubDegreeThreshold) {
        skippedSuperHubs += 1;
        continue;
      }
      scannedNeighbors += 1;
      if (viaDeg < 2) continue;

      const edge1 = directBestEdge.get(viaIdx)!;
      const domain1 = classifyRelDomain(edge1.relationshipType);
      const aaContribution = 1 / Math.log2(viaDeg + 1);
      const viaNameKey =
        normalizeBridgeIdentityKey(nodeLabels[viaIdx], nodeKinds[viaIdx]) ||
        nodeIds[viaIdx];

      const viaBegin = offsets[viaIdx];
      const viaEnd = offsets[viaIdx + 1];
      const secondCap = Math.min(viaEnd - viaBegin, MAX_SECOND_HOPS);

      // Deduplicate targets reached via this specific bridge `viaIdx`
      const viaSeenTargets = new Set<number>();
      const outsideTargetsForBridge: {
        idx: number;
        edge2: GraphEdgeRecord;
        score: number;
        crossDomain: boolean;
      }[] = [];

      for (let j = 0; j < secondCap; j++) {
        const slot2 = viaBegin + j;
        const targetIdx = neighbors[slot2];
        if (targetIdx === startIdx || targetIdx === viaIdx) continue;
        if (viaSeenTargets.has(targetIdx)) continue;
        if (opaqueFlags[targetIdx] === 1) continue;
        viaSeenTargets.add(targetIdx);

        const edge2 = edges[edgeIndices[slot2]];
        const domain2 = classifyRelDomain(edge2.relationshipType);
        const crossDomain = domain1 !== domain2;
        const isClosedTriangle = directBestEdge.has(targetIdx);
        const conflict = Boolean(edge1.conflict || edge2.conflict);

        let acc = targets.get(targetIdx);
        if (!acc) {
          acc = {
            targetIdx,
            isClosedTriangle,
            adamicAdarScore: 0,
            bridgesByName: new Map(),
            domainCounts: {
              public_service: 0,
              ownership_governance: 0,
              political_network: 0,
              testimony: 0,
            },
            crossDomainCount: 0,
            conflictCount: 0,
          };
          targets.set(targetIdx, acc);
        }

        if (!acc.bridgesByName.has(viaNameKey)) {
          acc.adamicAdarScore += aaContribution;
          acc.domainCounts[domain1] += 1;
          acc.domainCounts[domain2] += 1;
          if (crossDomain) acc.crossDomainCount += 1;
          if (conflict) acc.conflictCount += 1;
          const roleNotes = [edge1.roleDetail?.trim(), edge2.roleDetail?.trim()].filter(
            (x): x is string => Boolean(x)
          );
          const dedupedNote = roleNotes.filter((note, idx) => {
            const low = note.toLowerCase();
            return !roleNotes.some(
              (o, jIdx) =>
                idx !== jIdx &&
                o.length >= note.length &&
                o.toLowerCase().includes(low) &&
                (o.length > note.length || jIdx < idx)
            );
          });
          acc.bridgesByName.set(viaNameKey, {
            id: nodeIds[viaIdx],
            label: nodeLabels[viaIdx],
            kind: nodeKinds[viaIdx],
            degree: viaDeg,
            relToAnchor: formatRelationshipLabel(edge1.relationshipType),
            relToTarget: formatRelationshipLabel(edge2.relationshipType),
            roleDetail: dedupedNote.join(' · ') || undefined,
            conflict,
          });
        } else {
          // Prefer the fuller display name (e.g. "JASON C. SCISM" over "JASON SCISM")
          const existingBridge = acc.bridgesByName.get(viaNameKey)!;
          if (nodeLabels[viaIdx].length > existingBridge.label.length) {
            existingBridge.label = nodeLabels[viaIdx];
          }
          if (conflict) existingBridge.conflict = true;
        }

        // For keystone brokerage, track outside readable targets not already direct 1-hop neighbors
        if (!isClosedTriangle) {
          const w2 = HIGH_SIGNAL_REL_WEIGHT[edge2.relationshipType] ?? 8;
          outsideTargetsForBridge.push({
            idx: targetIdx,
            edge2,
            score: w2 + (crossDomain ? 12 : 0) + (conflict ? 20 : 0),
            crossDomain,
          });
        }
      }

      if (opaqueFlags[viaIdx] === 0 && outsideTargetsForBridge.length >= 2) {
        outsideTargetsForBridge.sort(
          (a, b) => b.score - a.score || nodeDegrees[b.idx] - nodeDegrees[a.idx]
        );
        const hasCross = outsideTargetsForBridge.some((t) => t.crossDomain);
        const hasConf =
          Boolean(edge1.conflict) ||
          outsideTargetsForBridge.some((t) => Boolean(t.edge2.conflict));
        // Local brokerage centrality: distinct outside entities reached weighted by specificity
        const brokerageScore =
          outsideTargetsForBridge.length * aaContribution *
          (hasCross ? 1.25 : 1) *
          (hasConf ? 1.15 : 1);

        // Deduplicate topConnections by normalized label
        const seenConnNames = new Set<string>();
        const topConnections: KeystoneBridgeItem['topConnections'] = [];
        for (const item of outsideTargetsForBridge) {
          const lbl = nodeLabels[item.idx];
          const nk = normalizeNameKey(lbl);
          if (seenConnNames.has(nk)) continue;
          seenConnNames.add(nk);
          topConnections.push({
            id: nodeIds[item.idx],
            label: lbl,
            kind: nodeKinds[item.idx],
            relationshipLabel: formatRelationshipLabel(item.edge2.relationshipType),
          });
          if (topConnections.length >= 4) break;
        }

        keystoneCandidates.push({
          node: toSummary(viaIdx),
          roleAtAnchor: formatRelationshipLabel(edge1.relationshipType),
          outsideReachCount: outsideTargetsForBridge.length,
          brokerageScore: Math.round(brokerageScore * 100) / 100,
          crossDomain: hasCross,
          hasConflict: hasConf,
          topConnections,
        });
      }
    }

    // 2. Rank weighted 2-hop linkages & classify clusters
    const resolveClusterId = (acc: TargetAccum): NetworkClusterId => {
      const bridgeCount = acc.bridgesByName.size;
      if (acc.crossDomainCount > 0 && acc.crossDomainCount >= Math.ceil(bridgeCount * 0.5)) {
        return 'cross_sector';
      }
      const dc = acc.domainCounts;
      const entries: [CivicDomain, number][] = [
        ['public_service', dc.public_service],
        ['ownership_governance', dc.ownership_governance],
        ['political_network', dc.political_network],
        ['testimony', dc.testimony],
      ];
      entries.sort((a, b) => b[1] - a[1]);
      const topDomain = entries[0][0];
      if (topDomain === 'public_service') return 'revolving_door';
      if (topDomain === 'ownership_governance') return 'ownership_governance';
      if (topDomain === 'testimony') return 'testimony';
      return 'political_network';
    };

    const allTargetAccs = Array.from(targets.values());
    // Deduplicate targets with identical normalized labels (keeping the stronger record)
    const bestAccByTargetName = new Map<string, TargetAccum>();
    for (const acc of allTargetAccs) {
      const key = normalizeNameKey(nodeLabels[acc.targetIdx]) || nodeIds[acc.targetIdx];
      const existing = bestAccByTargetName.get(key);
      if (
        !existing ||
        acc.bridgesByName.size > existing.bridgesByName.size ||
        (acc.bridgesByName.size === existing.bridgesByName.size &&
          acc.adamicAdarScore > existing.adamicAdarScore)
      ) {
        bestAccByTargetName.set(key, acc);
      }
    }

    const dedupedAccs = Array.from(bestAccByTargetName.values());
    const multiBridgePartnersCount = dedupedAccs.filter(
      (a) => a.bridgesByName.size >= 2
    ).length;
    const closedTrianglesCount = dedupedAccs.filter(
      (a) => a.isClosedTriangle
    ).length;

    const rankScore = (acc: TargetAccum): number => {
      // Multi-bridge Adamic-Adar weight dominates; closed triangles and cross-domain ties boost priority
      const bridgeCount = acc.bridgesByName.size;
      return (
        acc.adamicAdarScore * 100 +
        (bridgeCount >= 2 ? 60 : 0) +
        (acc.isClosedTriangle ? 25 : 0) +
        (acc.crossDomainCount > 0 ? 20 : 0) +
        (acc.conflictCount > 0 ? 15 : 0)
      );
    };

    dedupedAccs.sort(
      (a, b) =>
        rankScore(b) - rankScore(a) ||
        b.bridgesByName.size - a.bridgesByName.size ||
        b.adamicAdarScore - a.adamicAdarScore
    );

    const topAccs = dedupedAccs.slice(0, maxLinks);
    const maxAa = Math.max(
      ...topAccs.map((a) => a.adamicAdarScore),
      0.001
    );

    const strongestLinks: WeightedNetworkLink[] = topAccs.map((acc) => {
      const clusterId = resolveClusterId(acc);
      const bridges = Array.from(acc.bridgesByName.values())
        .sort(
          (a, b) =>
            Number(b.conflict) - Number(a.conflict) || a.degree - b.degree
        )
        .slice(0, 8);
      return {
        target: toSummary(acc.targetIdx),
        clusterId,
        clusterLabel: CLUSTER_META[clusterId].label,
        sharedBridgeCount: acc.bridgesByName.size,
        adamicAdarScore: Math.round(acc.adamicAdarScore * 100) / 100,
        relativeStrength: Math.max(
          8,
          Math.min(100, Math.round((acc.adamicAdarScore / maxAa) * 100))
        ),
        isClosedTriangle: acc.isClosedTriangle,
        crossDomain: acc.crossDomainCount > 0,
        hasConflict: acc.conflictCount > 0,
        bridges,
      };
    });

    // Cluster summaries over the returned strongestLinks so counts always match the filter chips
    const clusterMap = new Map<NetworkClusterId, NetworkClusterSummary>();
    for (const link of strongestLinks) {
      let c = clusterMap.get(link.clusterId);
      if (!c) {
        c = {
          id: link.clusterId,
          label: CLUSTER_META[link.clusterId].label,
          description: CLUSTER_META[link.clusterId].description,
          count: 0,
          totalSharedBridges: 0,
        };
        clusterMap.set(link.clusterId, c);
      }
      c.count += 1;
      c.totalSharedBridges += link.sharedBridgeCount;
    }
    const clusters = Array.from(clusterMap.values()).sort(
      (a, b) => b.totalSharedBridges - a.totalSharedBridges || b.count - a.count
    );

    // Deduplicate keystone bridges by normalized name
    keystoneCandidates.sort(
      (a, b) =>
        b.brokerageScore - a.brokerageScore ||
        b.outsideReachCount - a.outsideReachCount
    );
    const seenKeystoneNames = new Set<string>();
    const keystoneBridges: KeystoneBridgeItem[] = [];
    for (const kb of keystoneCandidates) {
      const nk =
        normalizeBridgeIdentityKey(kb.node.label, kb.node.kind) || kb.node.id;
      if (seenKeystoneNames.has(nk)) continue;
      seenKeystoneNames.add(nk);
      keystoneBridges.push(kb);
      if (keystoneBridges.length >= maxKeystones) break;
    }

    // Build one honest, data-grounded plain-English takeaway
    let narrativeHighlight = `Scanned ${scannedNeighbors.toLocaleString('en-US')} direct connections around ${anchor.label}.`;
    const topLink = strongestLinks[0];
    const topKeystone = keystoneBridges[0];
    if (topLink && topLink.sharedBridgeCount >= 2) {
      narrativeHighlight = `Strongest corridor: ${topLink.sharedBridgeCount} shared ${topLink.sharedBridgeCount === 1 ? 'connector' : 'connectors'} link ${anchor.label} with ${topLink.target.label} (${topLink.clusterLabel.toLowerCase()}).`;
    } else if (topKeystone) {
      narrativeHighlight = `Top keystone connector: ${topKeystone.node.label} (${topKeystone.roleAtAnchor.toLowerCase()}) links ${anchor.label} to ${topKeystone.outsideReachCount} outside ${topKeystone.outsideReachCount === 1 ? 'entity' : 'entities'}.`;
    } else if (topLink) {
      narrativeHighlight = `Top indirect link connects ${anchor.label} with ${topLink.target.label} via ${topLink.bridges[0]?.label ?? 'a shared record'}.`;
    }

    const analysis: GraphNeighborhoodAnalysis = {
      found: true,
      anchor,
      narrativeHighlight,
      summary: {
        directConnections: directNeighbors.length,
        weightedPartnersCount: dedupedAccs.length,
        multiBridgePartnersCount,
        closedTrianglesCount,
        keystoneCount: keystoneBridges.length,
        scannedNeighbors,
        skippedSuperHubs,
        hubDegreeThreshold,
      },
      clusters,
      strongestLinks,
      keystoneBridges,
    };

    neighborhoodCache.set(cacheKey, analysis);
    return analysis;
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
    analyzeNeighborhood,
    getNodeById: (id: string) => {
      const idx = nodeIndexById.get(id.trim().toLowerCase());
      return idx !== undefined ? toSummary(idx) : null;
    },
  };
}
