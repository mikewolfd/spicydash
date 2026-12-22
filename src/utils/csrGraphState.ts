import type {
  GraphEdgeRecord,
  GraphNodeSummary,
} from '../types/graph.ts';

/**
 * Super-hub degree threshold: intermediate nodes with more connections than
 * this (e.g. generic umbrella committees or massive agencies) are skipped by
 * default during multi-hop expansion so paths surface meaningful specific ties.
 */
export const DEFAULT_HUB_DEGREE_THRESHOLD = 300;

export const HIGH_SIGNAL_REL_WEIGHT: Record<string, number> = {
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

export interface CsrGraphStorage {
  edges: GraphEdgeRecord[];
  nodeCount: number;
  edgeCount: number;
  hubDegreeThreshold: number;
  nodeIds: string[];
  nodeLabels: string[];
  nodeKinds: string[];
  nodeLowerLabels: string[];
  /** Number of distinct records each node is linked to. Repeat filings about one pair count once. */
  nodeDegrees: Int32Array;
  opaqueFlags: Uint8Array;
  offsets: Int32Array;
  neighbors: Int32Array;
  edgeIndices: Int32Array;
  nodeIndexById: Map<string, number>;
  nodeIndexByExactLabel: Map<string, number[]>;
  readableNodesByDegree: number[];
  opaqueNodesByDegree: number[];
  aliasMap: Map<string, string>;
}

/**
 * Published identifier shapes. Names with digits such as 23ANDME, 7-ELEVEN or
 * YVETTE4CONGRESS must not match, so each entry is one documented format.
 */
const OPAQUE_ID_FORMATS: readonly RegExp[] = [
  /^(?:org|person|urn):/i,
  /^\d{4,}$/, // bare registry numbers (SEC CIK, LDA, NPI)
  /^[hsj][a-z]{3}\d{2}$/i, // congressional committee codes
  /^(?=.*\d)[0-9a-f]{12,}$/i, // hashes
  /^(?=.*[A-Z])(?=.*\d)[A-HJ-NP-Z1-9][A-HJ-NP-Z0-9]{11}$/, // SAM.gov UEI: 12 characters, never O or I
  /^C\d{8}$/, // FEC committee
  /^[HSP]\d[A-Z]{2}\d{5}$/, // FEC candidate
  /^[A-Z]\d{6}$/, // Bioguide
  /^\d{4}-[A-Z]{2}\d{2}$/, // RIN
];

/**
 * Returns true if a label is a machine ID (e.g. SAM.gov UEI `RGUXEPAQY1D9`,
 * `org:8a64e8c2...`, or a hash) rather than a readable name.
 */
export function isOpaqueIdentifierLabel(label: string): boolean {
  const trimmed = label.trim();
  if (!trimmed) return true;
  return OPAQUE_ID_FORMATS.some((format) => format.test(trimmed));
}

export function relationshipWeight(relationshipType: string): number {
  return HIGH_SIGNAL_REL_WEIGHT[relationshipType] ?? 8;
}

/**
 * The strongest relationship between one node and each of its neighbours, so a
 * label never depends on the order of rows in the source file.
 */
export function strongestEdgeByNeighbor(
  storage: CsrGraphStorage,
  nodeIdx: number
): Map<number, GraphEdgeRecord> {
  const { offsets, neighbors, edgeIndices, edges } = storage;
  const best = new Map<number, GraphEdgeRecord>();
  for (let slot = offsets[nodeIdx]; slot < offsets[nodeIdx + 1]; slot++) {
    const neighbor = neighbors[slot];
    if (neighbor === nodeIdx) continue;
    const edge = edges[edgeIndices[slot]];
    const existing = best.get(neighbor);
    if (
      !existing ||
      relationshipWeight(edge.relationshipType) > relationshipWeight(existing.relationshipType)
    ) {
      best.set(neighbor, edge);
    }
  }
  return best;
}

export function toCsrNodeSummary(
  storage: CsrGraphStorage,
  idx: number
): GraphNodeSummary {
  return {
    id: storage.nodeIds[idx],
    label: storage.nodeLabels[idx],
    kind: storage.nodeKinds[idx],
    degree: storage.nodeDegrees[idx],
  };
}

export function normalizeCsrNameKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
