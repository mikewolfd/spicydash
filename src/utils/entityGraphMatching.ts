import type { GraphEdgeRecord } from '../types/graph.ts';

export function normalizeEntityMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface EntityGraphMatchCandidate {
  id: string;
  label: string;
  kind: string;
}

export interface EntityGraphMatchResult {
  /** Relationship records of the one matching entity, up to `maxRows`. */
  edges: GraphEdgeRecord[];
  /** Every matching relationship record, including those beyond `maxRows`. */
  total: number;
  /** Filled when the key fits several different records. `edges` is then empty. */
  candidates: EntityGraphMatchCandidate[];
}

const NO_MATCH: EntityGraphMatchResult = { edges: [], total: 0, candidates: [] };

type EndpointTest = (id: string, label: string) => boolean;

function collectCandidates(edges: GraphEdgeRecord[], matches: EndpointTest): EntityGraphMatchCandidate[] {
  const found = new Map<string, EntityGraphMatchCandidate>();
  for (const e of edges) {
    if (!found.has(e.subjectId) && matches(e.subjectId, e.subjectLabel)) {
      found.set(e.subjectId, { id: e.subjectId, label: e.subjectLabel, kind: e.subjectKind });
    }
    if (!found.has(e.objectId) && matches(e.objectId, e.objectLabel)) {
      found.set(e.objectId, { id: e.objectId, label: e.objectLabel, kind: e.objectKind });
    }
  }
  return Array.from(found.values());
}

/**
 * Finds the relationship records of one entity by exact ID, then by the exact last
 * part of a namespaced ID, then by exact name. When the ID part or the name belongs
 * to several records, nothing is merged: the candidates are returned for a choice.
 */
export function resolveEntityGraphMatch(
  edges: GraphEdgeRecord[],
  key: string,
  options?: { isRelTypeKey?: boolean; maxRows?: number }
): EntityGraphMatchResult {
  const trimmed = key.trim();
  if (!trimmed) return NO_MATCH;
  const maxRows = options?.maxRows ?? 100;

  if (options?.isRelTypeKey) {
    const matched = edges.filter((e) => e.relationshipType === trimmed);
    return { edges: matched.slice(0, maxRows), total: matched.length, candidates: [] };
  }

  const lowerKey = trimmed.toLowerCase();
  const normKey = normalizeEntityMatchText(trimmed);
  const tests: EndpointTest[] = [(id) => id.toLowerCase() === lowerKey];
  if (!lowerKey.includes(':') && lowerKey.length >= 4) {
    tests.push((id) => id.toLowerCase().endsWith(`:${lowerKey}`));
  }
  if (normKey.length >= 3) {
    tests.push((_id, label) => normalizeEntityMatchText(label) === normKey);
  }

  for (const matches of tests) {
    const candidates = collectCandidates(edges, matches);
    if (candidates.length > 1) return { edges: [], total: 0, candidates };
    if (candidates.length === 1) {
      const { id } = candidates[0];
      const matched = edges.filter((e) => e.subjectId === id || e.objectId === id);
      return { edges: matched.slice(0, maxRows), total: matched.length, candidates: [] };
    }
  }
  return NO_MATCH;
}

/** Relationship records for one entity. Use `resolveEntityGraphMatch` for the true total. */
export function matchEntityGraphEdges(
  edges: GraphEdgeRecord[],
  key: string,
  options?: { isRelTypeKey?: boolean; maxRows?: number }
): GraphEdgeRecord[] {
  return resolveEntityGraphMatch(edges, key, options).edges;
}
