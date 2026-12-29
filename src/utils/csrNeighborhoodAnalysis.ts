import { cleanRoleDetail } from './displayNormalization.ts';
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
import { assignBridgeIdentityKeys } from './corridorGrouping.ts';
import {
  relationshipWeight,
  strongestEdgeByNeighbor,
  toCsrNodeSummary,
  type CsrGraphStorage,
} from './csrGraphState.ts';
import { normalizeEntityMatchText } from './entityGraphMatching.ts';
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

interface OutsideTarget {
  idx: number;
  edge2: GraphEdgeRecord;
  score: number;
  crossDomain: boolean;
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
    label: 'Other shared ties',
    description:
      'Linked through names with more than one kind of tie, such as a government job and a board seat.',
  },
  ownership_governance: {
    label: 'Ownership and boards',
    description: 'Shared investors with more than 10%, corporate parents, officers, or directors.',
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

/** A person's own campaign committees are not outside contacts that person brings. */
const OWN_COMMITTEE_RELATIONSHIPS: ReadonlySet<string> = new Set([
  'principal_campaign_committee',
  'authorized_committee',
]);

function isOwnCampaignCommittee(edge: GraphEdgeRecord, connectorId: string): boolean {
  return edge.subjectId === connectorId && OWN_COMMITTEE_RELATIONSHIPS.has(edge.relationshipType);
}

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
  const { nodeDegrees, hubDegreeThreshold } = storage;
  const directBestEdge = strongestEdgeByNeighbor(storage, startIdx);

  const sortedNeighbors = Array.from(directBestEdge.keys()).sort((a, b) => {
    const aHub = nodeDegrees[a] > hubDegreeThreshold ? 1 : 0;
    const bHub = nodeDegrees[b] > hubDegreeThreshold ? 1 : 0;
    if (aHub !== bHub) return aHub - bHub;
    const wa = relationshipWeight(directBestEdge.get(a)!.relationshipType);
    const wb = relationshipWeight(directBestEdge.get(b)!.relationshipType);
    if (wa !== wb) return wb - wa;
    const aBridgeable = nodeDegrees[a] >= 2 ? 1 : 0;
    const bBridgeable = nodeDegrees[b] >= 2 ? 1 : 0;
    if (aBridgeable !== bBridgeable) return bBridgeable - aBridgeable;
    return nodeDegrees[b] - nodeDegrees[a];
  });

  return { directBestEdge, sortedNeighbors };
}

function dedupeBridgeRoleNotes(edge1: GraphEdgeRecord, edge2: GraphEdgeRecord): string | undefined {
  const roleNotes = [cleanRoleDetail(edge1.roleDetail), cleanRoleDetail(edge2.roleDetail)].filter(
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

/** What `otherId` is to the name at the other end. Without a side, a company that Lilly part owns reads as Lilly's shareholder. */
const labelOfOtherEnd = (edge: GraphEdgeRecord, otherId: string): string =>
  formatRelationshipLabel(edge.relationshipType, edge.subjectId === otherId ? 'object' : 'subject');

function emptyTargetAccum(targetIdx: number, isClosedTriangle: boolean): TargetAccum {
  return {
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
}

/** Counts one connector toward a target, once per person or organization. */
function addBridgeToTarget(
  storage: CsrGraphStorage,
  acc: TargetAccum,
  viaIdx: number,
  viaIdentityKey: string,
  edge1: GraphEdgeRecord,
  edge2: GraphEdgeRecord
): void {
  const { nodeIds, nodeLabels, nodeKinds, nodeDegrees } = storage;
  const conflict = Boolean(edge1.conflict || edge2.conflict);
  const existing = acc.bridgesByName.get(viaIdentityKey);
  if (existing) {
    if (nodeLabels[viaIdx].length > existing.label.length) existing.label = nodeLabels[viaIdx];
    if (conflict) existing.conflict = true;
    return;
  }
  const domain1 = classifyRelDomain(edge1.relationshipType);
  const domain2 = classifyRelDomain(edge2.relationshipType);
  acc.adamicAdarScore += 1 / Math.log2(nodeDegrees[viaIdx] + 1);
  acc.domainCounts[domain1] += 1;
  acc.domainCounts[domain2] += 1;
  if (domain1 !== domain2) acc.crossDomainCount += 1;
  if (conflict) acc.conflictCount += 1;
  acc.bridgesByName.set(viaIdentityKey, {
    id: nodeIds[viaIdx],
    label: nodeLabels[viaIdx],
    kind: nodeKinds[viaIdx],
    degree: nodeDegrees[viaIdx],
    relToAnchor: labelOfOtherEnd(edge1, nodeIds[viaIdx]),
    relToTarget: labelOfOtherEnd(edge2, nodeIds[viaIdx]),
    targetToBridge: labelOfOtherEnd(edge2, nodeIds[acc.targetIdx]),
    roleDetail: dedupeBridgeRoleNotes(edge1, edge2),
    conflict,
  });
}

function scanTwoHopCorridors(
  storage: CsrGraphStorage,
  startIdx: number,
  directBestEdge: Map<number, GraphEdgeRecord>,
  sortedNeighbors: number[],
  identityKeys: Map<string, string>
): {
  targets: Map<number, TargetAccum>;
  keystoneCandidates: KeystoneBridgeItem[];
  scannedNeighbors: number;
  skippedSuperHubs: number;
} {
  const { nodeIds, nodeDegrees, opaqueFlags, hubDegreeThreshold } = storage;
  let scannedNeighbors = 0;
  let skippedSuperHubs = 0;
  const targets = new Map<number, TargetAccum>();
  const keystoneCandidates: KeystoneBridgeItem[] = [];

  for (const viaIdx of sortedNeighbors) {
    if (nodeDegrees[viaIdx] > hubDegreeThreshold) {
      skippedSuperHubs += 1;
      continue;
    }
    scannedNeighbors += 1;
    if (nodeDegrees[viaIdx] < 2) continue;

    const edge1 = directBestEdge.get(viaIdx)!;
    const domain1 = classifyRelDomain(edge1.relationshipType);
    const viaIdentityKey = identityKeys.get(nodeIds[viaIdx]) ?? nodeIds[viaIdx];
    const outsideTargets: OutsideTarget[] = [];

    for (const [targetIdx, edge2] of strongestEdgeByNeighbor(storage, viaIdx)) {
      if (targetIdx === startIdx || opaqueFlags[targetIdx] === 1) continue;
      const isClosedTriangle = directBestEdge.has(targetIdx);
      const acc = targets.get(targetIdx) ?? emptyTargetAccum(targetIdx, isClosedTriangle);
      targets.set(targetIdx, acc);
      addBridgeToTarget(storage, acc, viaIdx, viaIdentityKey, edge1, edge2);

      if (!isClosedTriangle && !isOwnCampaignCommittee(edge2, nodeIds[viaIdx])) {
        const crossDomain = domain1 !== classifyRelDomain(edge2.relationshipType);
        outsideTargets.push({
          idx: targetIdx,
          edge2,
          score: relationshipWeight(edge2.relationshipType) + (crossDomain ? 12 : 0),
          crossDomain,
        });
      }
    }

    if (opaqueFlags[viaIdx] === 0 && outsideTargets.length >= 2) {
      keystoneCandidates.push(buildKeystoneCandidate(storage, viaIdx, edge1, outsideTargets));
    }
  }

  return { targets, keystoneCandidates, scannedNeighbors, skippedSuperHubs };
}

function buildKeystoneCandidate(
  storage: CsrGraphStorage,
  viaIdx: number,
  edge1: GraphEdgeRecord,
  outsideTargets: OutsideTarget[]
): KeystoneBridgeItem {
  const { nodeIds, nodeLabels, nodeKinds, nodeDegrees } = storage;
  outsideTargets.sort(
    (a, b) => b.score - a.score || nodeDegrees[b.idx] - nodeDegrees[a.idx]
  );
  const hasCross = outsideTargets.some((t) => t.crossDomain);
  const hasConf =
    Boolean(edge1.conflict) ||
    outsideTargets.some((t) => Boolean(t.edge2.conflict));
  const brokerageScore =
    (outsideTargets.length / Math.log2(nodeDegrees[viaIdx] + 1)) * (hasCross ? 1.25 : 1);

  const seenConnNames = new Set<string>();
  const topConnections: KeystoneBridgeItem['topConnections'] = [];
  for (const item of outsideTargets) {
    const lbl = nodeLabels[item.idx];
    const nk = normalizeEntityMatchText(lbl);
    if (seenConnNames.has(nk)) continue;
    seenConnNames.add(nk);
    topConnections.push({
      id: nodeIds[item.idx],
      label: lbl,
      kind: nodeKinds[item.idx],
      relationshipLabel: labelOfOtherEnd(item.edge2, nodeIds[item.idx]),
    });
    if (topConnections.length >= 4) break;
  }

  return {
    node: toCsrNodeSummary(storage, viaIdx),
    roleAtAnchor: labelOfOtherEnd(edge1, nodeIds[viaIdx]),
    outsideReachCount: outsideTargets.length,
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
  const targetKeys = assignBridgeIdentityKeys(
    Array.from(targets.keys(), (idx) => toCsrNodeSummary(storage, idx))
  );
  const bestAccByTargetName = new Map<string, TargetAccum>();
  for (const acc of targets.values()) {
    const targetId = storage.nodeIds[acc.targetIdx];
    const key = targetKeys.get(targetId) ?? targetId;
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
    (acc.crossDomainCount > 0 ? 20 : 0);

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
      .sort((a, b) => a.degree - b.degree)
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
    return `Closest indirect tie: ${topLink.sharedBridgeCount} shared connectors link ${anchor.label} with ${topLink.target.label} (${topLink.clusterLabel.toLowerCase()}).`;
  }
  if (topKeystone) {
    return `${topKeystone.node.label} (${topKeystone.roleAtAnchor.toLowerCase()}) also links ${anchor.label} to ${topKeystone.outsideReachCount.toLocaleString('en-US')} other people and organizations.`;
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
  const identityKeys = assignBridgeIdentityKeys(
    sortedNeighbors.map((idx) => toCsrNodeSummary(storage, idx))
  );
  const { targets, keystoneCandidates, scannedNeighbors, skippedSuperHubs } =
    scanTwoHopCorridors(storage, startIdx, directBestEdge, sortedNeighbors, identityKeys);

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
    const nk = identityKeys.get(kb.node.id) ?? kb.node.id;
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
