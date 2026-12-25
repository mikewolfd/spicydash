import { RELATIONSHIP_LISTS, relationshipGroupOf } from '../../data/connectionGroups.ts';
import { FLAG_ASSUMED_OPEN, RELATIONSHIP_FAMILY_IDS } from '../../data/spicyEntitiesMeta.ts';
import type {
  CsrGraphIndex,
  EgoGroupCluster,
  EgoNeighborItem,
  EgoNetworkOptions,
  EgoNetworkResult,
  RelationshipFamily,
  RelationshipList,
  SharedNeighborPeer,
} from '../../types/spicyEntities.ts';
import {
  buildAllowedRelTypeBitset,
  DEFAULT_TIER1_HUB_CAP,
  entityKindFromCode,
  forEachValidNeighbor,
  isEdgeTraversable,
} from './graphCore.ts';
import { isUndatedAppointment } from './standing.ts';

interface DirectAgg {
  idx: number;
  relTypes: Set<string>;
  relTypeDirs: Map<string, { out: boolean; in: boolean }>;
  groups: Set<RelationshipList>;
  hasOut: boolean;
  hasIn: boolean;
  hasStrict: boolean;
}

function collectEgoDirectNeighbors(
  graph: CsrGraphIndex,
  centerIdx: number,
  includeAssumedOpen: boolean,
  allowedRelTypes: Uint8Array | null
): Map<number, DirectAgg> {
  const directMap = new Map<number, DirectAgg>();
  const start = graph.adjOffset[centerIdx];
  const end = graph.adjOffset[centerIdx + 1];
  for (let pos = start; pos < end; pos++) {
    const flags = graph.adjFlags[pos];
    if (!isEdgeTraversable(flags, includeAssumedOpen)) continue;
    const relTypeId = graph.adjRelTypeId[pos];
    if (allowedRelTypes !== null && allowedRelTypes[relTypeId] === 0) continue;
    const nb = graph.adjNeighbor[pos];
    if (nb === centerIdx) continue;
    const relType = graph.relTypeVocab[relTypeId] ?? `rel_${relTypeId}`;
    const group = relationshipGroupOf(relType)?.id ?? 'other';
    const dir = graph.adjDir[pos];
    const isAssumed =
      (flags & FLAG_ASSUMED_OPEN) !== 0 ||
      isUndatedAppointment(relType, graph.canonicalNames[centerIdx], graph.canonicalNames[nb]);

    let agg = directMap.get(nb);
    if (!agg) {
      agg = {
        idx: nb,
        relTypes: new Set(),
        relTypeDirs: new Map(),
        groups: new Set(),
        hasOut: false,
        hasIn: false,
        hasStrict: false,
      };
      directMap.set(nb, agg);
    }
    agg.relTypes.add(relType);
    let rtDir = agg.relTypeDirs.get(relType);
    if (!rtDir) {
      rtDir = { out: false, in: false };
      agg.relTypeDirs.set(relType, rtDir);
    }
    if (dir === 1) {
      rtDir.out = true;
      agg.hasOut = true;
    } else {
      rtDir.in = true;
      agg.hasIn = true;
    }
    agg.groups.add(group);
    if (!isAssumed) agg.hasStrict = true;
  }
  return directMap;
}

function buildEgoClusters(
  graph: CsrGraphIndex,
  directMap: Map<number, DirectAgg>,
  nodeDeg: Int32Array,
  maxNeighborsPerCluster: number
): EgoGroupCluster[] {
  const clusterBuckets = new Map<RelationshipList, EgoNeighborItem[]>();
  for (const agg of directMap.values()) {
    const eid = graph.entityIds[agg.idx];
    const relationshipDirections: Record<string, 'outgoing' | 'incoming' | 'both'> = {};
    for (const [rt, dirs] of agg.relTypeDirs.entries()) {
      relationshipDirections[rt] = dirs.out && dirs.in ? 'both' : dirs.out ? 'outgoing' : 'incoming';
    }
    const item: EgoNeighborItem = {
      entityId: eid,
      canonicalName: graph.canonicalNames[agg.idx] || eid,
      entityKind: entityKindFromCode(graph.entityKinds[agg.idx], eid),
      isTier2Ref: eid.startsWith('ref_org:') || eid.startsWith('ref_person:'),
      relationshipTypes: Array.from(agg.relTypes).sort(),
      relationshipDirections,
      groups: Array.from(agg.groups).sort(),
      direction: agg.hasOut && agg.hasIn ? 'both' : agg.hasOut ? 'outgoing' : 'incoming',
      degree: nodeDeg[agg.idx],
      assumedOpenOnly: !agg.hasStrict,
    };
    for (const group of agg.groups) {
      let arr = clusterBuckets.get(group);
      if (!arr) {
        arr = [];
        clusterBuckets.set(group, arr);
      }
      arr.push(item);
    }
  }

  const clusters: EgoGroupCluster[] = [];
  for (const group of RELATIONSHIP_LISTS) {
    const items = clusterBuckets.get(group);
    if (!items || items.length === 0) continue;
    items.sort((a, b) => {
      if (b.degree !== a.degree) return b.degree - a.degree;
      const cmp = a.canonicalName.localeCompare(b.canonicalName);
      return cmp !== 0 ? cmp : a.entityId.localeCompare(b.entityId);
    });
    clusters.push({
      group,
      totalCount: items.length,
      neighbors: items.slice(0, maxNeighborsPerCluster),
    });
  }
  return clusters;
}

function computeSharedPeers(
  graph: CsrGraphIndex,
  centerIdx: number,
  directMap: Map<number, DirectAgg>,
  nodeDeg: Int32Array,
  includeAssumedOpen: boolean,
  allowedRelTypes: Uint8Array | null,
  hubCap: number,
  maxConnectorsForShared: number,
  maxTwoHopVisits: number,
  maxSharedPeers: number
): {
  sharedPeers: SharedNeighborPeer[];
  hubNeighborsSkippedForShared: number;
  sharedPeersTruncated: boolean;
} {
  interface PeerAcc {
    sharedCount: number;
    adamicAdarScore: number;
    connectors: number[];
    groups: Set<RelationshipList>;
  }

  const peerMap = new Map<number, PeerAcc>();
  let hubNeighborsSkippedForShared = 0;
  let sharedPeersTruncated = false;

  const eligibleConnectors: [number, DirectAgg][] = [];
  for (const entry of directMap.entries()) {
    if (nodeDeg[entry[0]] > hubCap) {
      hubNeighborsSkippedForShared++;
      continue;
    }
    eligibleConnectors.push(entry);
  }
  eligibleConnectors.sort((a, b) => nodeDeg[a[0]] - nodeDeg[b[0]] || a[0] - b[0]);

  let connectorsExpanded = 0;
  let twoHopVisits = 0;
  for (const [connectorIdx, connectorAgg] of eligibleConnectors) {
    if (connectorsExpanded >= maxConnectorsForShared || twoHopVisits >= maxTwoHopVisits) {
      sharedPeersTruncated = true;
      break;
    }
    connectorsExpanded++;
    const aaContribution = 1 / Math.log2(Math.max(nodeDeg[connectorIdx], 2));
    forEachValidNeighbor(graph, connectorIdx, includeAssumedOpen, allowedRelTypes, (peerIdx, _edgeIdx, relTypeId) => {
      if (twoHopVisits >= maxTwoHopVisits) {
        sharedPeersTruncated = true;
        return;
      }
      twoHopVisits++;
      if (peerIdx === centerIdx) return;
      const relType = graph.relTypeVocab[relTypeId] ?? `rel_${relTypeId}`;
      const group = relationshipGroupOf(relType)?.id ?? 'other';
      let acc = peerMap.get(peerIdx);
      if (!acc) {
        acc = { sharedCount: 0, adamicAdarScore: 0, connectors: [], groups: new Set() };
        peerMap.set(peerIdx, acc);
      }
      acc.sharedCount++;
      acc.adamicAdarScore += aaContribution;
      if (acc.connectors.length < 4) acc.connectors.push(connectorIdx);
      acc.groups.add(group);
      for (const connectorGroup of connectorAgg.groups) acc.groups.add(connectorGroup);
    });
  }

  const rankedPeers: SharedNeighborPeer[] = Array.from(peerMap.entries()).map(([peerIdx, acc]) => {
    const eid = graph.entityIds[peerIdx];
    return {
      entityId: eid,
      canonicalName: graph.canonicalNames[peerIdx] || eid,
      entityKind: entityKindFromCode(graph.entityKinds[peerIdx], eid),
      isTier2Ref: eid.startsWith('ref_org:') || eid.startsWith('ref_person:'),
      sharedCount: acc.sharedCount,
      adamicAdarScore: Math.round(acc.adamicAdarScore * 1000) / 1000,
      isDirectNeighbor: directMap.has(peerIdx),
      degree: nodeDeg[peerIdx],
      sharedConnectors: acc.connectors
        .sort((a, b) => nodeDeg[a] - nodeDeg[b] || graph.canonicalNames[a].localeCompare(graph.canonicalNames[b]))
        .map((cIdx) => ({
          entityId: graph.entityIds[cIdx],
          canonicalName: graph.canonicalNames[cIdx] || graph.entityIds[cIdx],
          degree: nodeDeg[cIdx],
        })),
      sharedGroups: Array.from(acc.groups).sort(),
    };
  });

  rankedPeers.sort((a, b) => {
    if (b.sharedCount !== a.sharedCount) return b.sharedCount - a.sharedCount;
    const da = b.adamicAdarScore - a.adamicAdarScore;
    if (Math.abs(da) > 1e-9) return da;
    const cmp = a.canonicalName.localeCompare(b.canonicalName);
    return cmp !== 0 ? cmp : a.entityId.localeCompare(b.entityId);
  });

  return {
    sharedPeers: rankedPeers.slice(0, maxSharedPeers),
    hubNeighborsSkippedForShared,
    sharedPeersTruncated,
  };
}

/**
 * Extract 1-hop neighborhood clusters by group and top 2-hop shared-neighbor peers directly from
 * a loaded CsrGraphIndex, honoring conflict/cycle guards and hub/visit caps.
 */
export function extractEgoNetwork(
  graph: CsrGraphIndex,
  options: EgoNetworkOptions
): EgoNetworkResult {
  const t0 = performance.now();
  const includeAssumedOpen = Boolean(options.includeAssumedOpen);
  const maxNeighborsPerCluster = Math.max(1, Math.min(50, Math.trunc(options.maxNeighborsPerCluster ?? 12)));
  const maxSharedPeers = Math.max(1, Math.min(30, Math.trunc(options.maxSharedPeers ?? 10)));
  const hubCap = Math.max(1, Math.trunc(options.hubCap ?? DEFAULT_TIER1_HUB_CAP));
  const maxConnectorsForShared = Math.max(1, Math.min(5000, Math.trunc(options.maxConnectorsForShared ?? 500)));
  const maxTwoHopVisits = Math.max(10, Math.min(200_000, Math.trunc(options.maxTwoHopVisits ?? 50_000)));
  const families: RelationshipFamily[] = (options.relationshipFamilies ?? []).filter((f) =>
    RELATIONSHIP_FAMILY_IDS.has(f)
  );
  const mode = includeAssumedOpen ? 'links_with_assumed_open' : 'strict_links';

  const centerIdx = graph.entityToIdx.get(options.entityId);
  if (centerIdx === undefined) {
    return {
      found: false,
      centerEntityId: options.entityId,
      centerName: options.entityId,
      centerKind: entityKindFromCode(1, options.entityId),
      totalDirectNeighbors: 0,
      hubCap,
      hubNeighborsSkippedForShared: 0,
      sharedPeersTruncated: false,
      mode,
      relationshipFamilies: families,
      elapsedMs: performance.now() - t0,
      clusters: [],
      sharedPeers: [],
    };
  }

  const allowedRelTypes = buildAllowedRelTypeBitset(graph.relTypeVocab, families, options.relationshipGroups);
  const nodeDeg = includeAssumedOpen ? graph.linkDegree : graph.strictDegree;
  const directMap = collectEgoDirectNeighbors(graph, centerIdx, includeAssumedOpen, allowedRelTypes);
  const clusters = buildEgoClusters(graph, directMap, nodeDeg, maxNeighborsPerCluster);
  const { sharedPeers, hubNeighborsSkippedForShared, sharedPeersTruncated } = computeSharedPeers(
    graph,
    centerIdx,
    directMap,
    nodeDeg,
    includeAssumedOpen,
    allowedRelTypes,
    hubCap,
    maxConnectorsForShared,
    maxTwoHopVisits,
    maxSharedPeers
  );

  const centerId = graph.entityIds[centerIdx];
  return {
    found: true,
    centerEntityId: centerId,
    centerName: graph.canonicalNames[centerIdx] || centerId,
    centerKind: entityKindFromCode(graph.entityKinds[centerIdx], centerId),
    totalDirectNeighbors: directMap.size,
    hubCap,
    hubNeighborsSkippedForShared,
    sharedPeersTruncated,
    mode,
    relationshipFamilies: families,
    elapsedMs: performance.now() - t0,
    clusters,
    sharedPeers,
  };
}
