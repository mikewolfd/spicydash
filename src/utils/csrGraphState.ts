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
  if (/^[A-Z0-9]{12}$/.test(trimmed) && /\d/.test(trimmed)) return true;
  if (/^[A-Z0-9_-]{6,16}$/.test(trimmed) && /\d/.test(trimmed) && !/[a-z]/.test(trimmed)) {
    return true;
  }
  return false;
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
