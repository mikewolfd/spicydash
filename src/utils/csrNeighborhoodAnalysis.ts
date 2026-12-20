import type {
  GraphEdgeRecord,
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  KeystoneBridgeItem,
  NetworkBridgeEvidence,
  NetworkClusterId,
  NetworkClusterSummary,
  WeightedNetworkLink,
} from '../types/graph.ts';
import { normalizeBridgeIdentityKey } from './corridorGrouping.ts';
import {
  HIGH_SIGNAL_REL_WEIGHT,
  normalizeCsrNameKey,
  toCsrNodeSummary,
  type CsrGraphStorage,
} from './csrGraphState.ts';
import { formatRelationshipLabel } from './formatters.ts';

type CivicDomain =
  | 'public_service'
  | 'ownership_governance'
  | 'political_network'
  | 'testimony';

interface TargetAccum {
  targetIdx: number;
  isClosedTriangle: boolean;
  adamicAdarScore: number;
  bridgesByName: Map<string, NetworkBridgeEvidence>;
  domainCounts: Record<CivicDomain, number>;
  crossDomainCount: number;
  conflictCount: number;
}

const CLUSTER_META: Record<
  NetworkClusterId,
  { label: string; description: string }
> = {
  revolving_door: {
    label: 'Revolving door and service',
    description: 'Shared former officials, appointees, or public-service personnel.',
  },
  cross_sector: {
    label: 'Cross-sector bridges',
    description:
      'Intermediaries spanning two domains, such as government service plus corporate governance or testimony.',
  },
  ownership_governance: {
    label: 'Ownership and boards',
    description: 'Shared 10%+ investors, corporate parents, officers, or directors.',
  },
  political_network: {
    label: 'Committees and campaigns',
    description: 'Shared committee members, PAC sponsors, or campaign committees.',
  },
  testimony: {
    label: 'Congressional testimony',
    description: 'Shared witnesses representing or testifying across entities.',
  },
};

function classifyRelDomain(relType: string): CivicDomain {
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
}

function collectDirectNeighbors(
  storage: CsrGraphStorage,
  startIdx: number
): {
  directBestEdge: Map<number, GraphEdgeRecord>;
  sortedNeighbors: number[];
} {
  const { offsets, neighbors, edgeIndices, edges, nodeDegrees, hubDegreeThreshold } = storage;
  const directBestEdge = new Map<number, GraphEdgeRecord>();
  const startBegin = offsets[startIdx];
  const startEnd = offsets[startIdx + 1];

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

  const sortedNeighbors = Array.from(directBestEdge.keys()).sort((a, b) => {
    const aHub = nodeDegrees[a] > hubDegreeThreshold ? 1 : 0;
    const bHub = nodeDegrees[b] > hubDegreeThreshold ? 1 : 0;
    if (aHub !== bHub) return aHub - bHub;
    const wa = HIGH_SIGNAL_REL_WEIGHT[directBestEdge.get(a)!.relationshipType] ?? 8;
    const wb = HIGH_SIGNAL_REL_WEIGHT[directBestEdge.get(b)!.relationshipType] ?? 8;
    if (wa !== wb) return wb - wa;
    const aBridgeable = nodeDegrees[a] >= 2 ? 1 : 0;
    const bBridgeable = nodeDegrees[b] >= 2 ? 1 : 0;
    if (aBridgeable !== bBridgeable) return bBridgeable - aBridgeable;
    return nodeDegrees[b] - nodeDegrees[a];
  });

  return { directBestEdge, sortedNeighbors };
}

function dedupeBridgeRoleNotes(edge1: GraphEdgeRecord, edge2: GraphEdgeRecord): string | undefined {
  const roleNotes = [edge1.roleDetail?.trim(), edge2.roleDetail?.trim()].filter(
    (x): x is string => Boolean(x)
  );
  const deduped = roleNotes.filter((note, idx) => {
    const low = note.toLowerCase();
    return !roleNotes.some(
      (o, jIdx) =>
        idx !== jIdx &&
        o.length >= note.length &&
        o.toLowerCase().includes(low) &&
        (o.length > note.length || jIdx < idx)
    );
  });
  return deduped.join(' · ') || undefined;
}

function scanTwoHopCorridors(
  storage: CsrGraphStorage,
  startIdx: number,
  directBestEdge: Map<number, GraphEdgeRecord>,
  sortedNeighbors: number[]
): {
  targets: Map<number, TargetAccum>;
  keystoneCandidates: KeystoneBridgeItem[];
  scannedNeighbors: number;
  skippedSuperHubs: number;
} {
  const {
    offsets,
    neighbors,
    edgeIndices,
    edges,
    nodeIds,
    nodeLabels,
    nodeKinds,
    nodeDegrees,
    opaqueFlags,
    hubDegreeThreshold,
  } = storage;

  const MAX_SCAN_NEIGHBORS = 600;
  const MAX_SECOND_HOPS = 250;
  let scannedNeighbors = 0;
  let skippedSuperHubs = 0;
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
        acc.bridgesByName.set(viaNameKey, {
          id: nodeIds[viaIdx],
          label: nodeLabels[viaIdx],
          kind: nodeKinds[viaIdx],
          degree: viaDeg,
          relToAnchor: formatRelationshipLabel(edge1.relationshipType),
          relToTarget: formatRelationshipLabel(edge2.relationshipType),
          roleDetail: dedupeBridgeRoleNotes(edge1, edge2),
          conflict,
        });
      } else {
        const existingBridge = acc.bridgesByName.get(viaNameKey)!;
        if (nodeLabels[viaIdx].length > existingBridge.label.length) {
          existingBridge.label = nodeLabels[viaIdx];
        }
        if (conflict) existingBridge.conflict = true;
      }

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
      keystoneCandidates.push(
        buildKeystoneCandidate(storage, viaIdx, edge1, aaContribution, outsideTargetsForBridge)
      );
    }
  }

  return { targets, keystoneCandidates, scannedNeighbors, skippedSuperHubs };
}

function buildKeystoneCandidate(
  storage: CsrGraphStorage,
  viaIdx: number,
  edge1: GraphEdgeRecord,
  aaContribution: number,
  outsideTargetsForBridge: {
    idx: number;
    edge2: GraphEdgeRecord;
    score: number;
    crossDomain: boolean;
  }[]
): KeystoneBridgeItem {
  const { nodeIds, nodeLabels, nodeKinds, nodeDegrees } = storage;
  outsideTargetsForBridge.sort(
    (a, b) => b.score - a.score || nodeDegrees[b.idx] - nodeDegrees[a.idx]
  );
  const hasCross = outsideTargetsForBridge.some((t) => t.crossDomain);
  const hasConf =
    Boolean(edge1.conflict) ||
    outsideTargetsForBridge.some((t) => Boolean(t.edge2.conflict));
  const brokerageScore =
    outsideTargetsForBridge.length *
    aaContribution *
    (hasCross ? 1.25 : 1) *
    (hasConf ? 1.15 : 1);

  const seenConnNames = new Set<string>();
  const topConnections: KeystoneBridgeItem['topConnections'] = [];
  for (const item of outsideTargetsForBridge) {
    const lbl = nodeLabels[item.idx];
    const nk = normalizeCsrNameKey(lbl);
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

  return {
    node: toCsrNodeSummary(storage, viaIdx),
    roleAtAnchor: formatRelationshipLabel(edge1.relationshipType),
    outsideReachCount: outsideTargetsForBridge.length,
    brokerageScore: Math.round(brokerageScore * 100) / 100,
    crossDomain: hasCross,
    hasConflict: hasConf,
    topConnections,
  };
}

function resolveTargetClusterId(acc: TargetAccum): NetworkClusterId {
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
}

function rankWeightedLinksAndClusters(
  storage: CsrGraphStorage,
  targets: Map<number, TargetAccum>,
  maxLinks: number
): {
  strongestLinks: WeightedNetworkLink[];
  clusters: NetworkClusterSummary[];
  weightedPartnersCount: number;
  multiBridgePartnersCount: number;
  closedTrianglesCount: number;
} {
  const bestAccByTargetName = new Map<string, TargetAccum>();
  for (const acc of targets.values()) {
    const key =
      normalizeCsrNameKey(storage.nodeLabels[acc.targetIdx]) ||
      storage.nodeIds[acc.targetIdx];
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
  const multiBridgePartnersCount = dedupedAccs.filter((a) => a.bridgesByName.size >= 2).length;
  const closedTrianglesCount = dedupedAccs.filter((a) => a.isClosedTriangle).length;

  const rankScore = (acc: TargetAccum): number =>
    acc.adamicAdarScore * 100 +
    (acc.bridgesByName.size >= 2 ? 60 : 0) +
    (acc.isClosedTriangle ? 25 : 0) +
    (acc.crossDomainCount > 0 ? 20 : 0) +
    (acc.conflictCount > 0 ? 15 : 0);

  dedupedAccs.sort(
    (a, b) =>
      rankScore(b) - rankScore(a) ||
      b.bridgesByName.size - a.bridgesByName.size ||
      b.adamicAdarScore - a.adamicAdarScore
  );

  const topAccs = dedupedAccs.slice(0, maxLinks);
  const maxAa = Math.max(...topAccs.map((a) => a.adamicAdarScore), 0.001);

  const strongestLinks: WeightedNetworkLink[] = topAccs.map((acc) => {
    const clusterId = resolveTargetClusterId(acc);
    const bridges = Array.from(acc.bridgesByName.values())
      .sort((a, b) => Number(b.conflict) - Number(a.conflict) || a.degree - b.degree)
      .slice(0, 8);
    return {
      target: toCsrNodeSummary(storage, acc.targetIdx),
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

  return {
    strongestLinks,
    clusters,
    weightedPartnersCount: dedupedAccs.length,
    multiBridgePartnersCount,
    closedTrianglesCount,
  };
}

function buildNeighborhoodNarrative(
  anchor: GraphNodeSummary,
  scannedNeighbors: number,
  strongestLinks: WeightedNetworkLink[],
  keystoneBridges: KeystoneBridgeItem[]
): string {
  const topLink = strongestLinks[0];
  const topKeystone = keystoneBridges[0];
  if (topLink && topLink.sharedBridgeCount >= 2) {
    return `Most shared connections: ${topLink.sharedBridgeCount} shared ${topLink.sharedBridgeCount === 1 ? 'connector' : 'connectors'} link ${anchor.label} with ${topLink.target.label} (${topLink.clusterLabel.toLowerCase()}).`;
  }
  if (topKeystone) {
    return `Widest outside reach: ${topKeystone.node.label} (${topKeystone.roleAtAnchor.toLowerCase()}) connects ${anchor.label} to ${topKeystone.outsideReachCount} outside ${topKeystone.outsideReachCount === 1 ? 'entity' : 'entities'}.`;
  }
  if (topLink) {
    return `Top indirect link connects ${anchor.label} with ${topLink.target.label} via ${topLink.bridges[0]?.label ?? 'a shared record'}.`;
  }
  return `Checked ${scannedNeighbors.toLocaleString('en-US')} direct connections around ${anchor.label}.`;
}

/**
 * Graph-theory ego-network intelligence over a compiled CSR graph storage.
 */
export function computeCsrNeighborhoodAnalysis(
  storage: CsrGraphStorage,
  startIdx: number,
  maxLinks: number,
  maxKeystones: number
): GraphNeighborhoodAnalysis {
  const anchor = toCsrNodeSummary(storage, startIdx);
  const { directBestEdge, sortedNeighbors } = collectDirectNeighbors(storage, startIdx);
  const { targets, keystoneCandidates, scannedNeighbors, skippedSuperHubs } =
    scanTwoHopCorridors(storage, startIdx, directBestEdge, sortedNeighbors);

  const {
    strongestLinks,
    clusters,
    weightedPartnersCount,
    multiBridgePartnersCount,
    closedTrianglesCount,
  } = rankWeightedLinksAndClusters(storage, targets, maxLinks);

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

  return {
    found: true,
    anchor,
    narrativeHighlight: buildNeighborhoodNarrative(
      anchor,
      scannedNeighbors,
      strongestLinks,
      keystoneBridges
    ),
    summary: {
      directConnections: directBestEdge.size,
      weightedPartnersCount,
      multiBridgePartnersCount,
      closedTrianglesCount,
      keystoneCount: keystoneBridges.length,
      scannedNeighbors,
      skippedSuperHubs,
      hubDegreeThreshold: storage.hubDegreeThreshold,
    },
    clusters,
    strongestLinks,
    keystoneBridges,
  };
}
