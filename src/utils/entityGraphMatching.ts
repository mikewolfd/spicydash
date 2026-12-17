import type { GraphEdgeRecord } from '../types/civic.ts';

export function normalizeEntityMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Matches edges strictly tied to the resolved subject identity by exact ID,
 * exact colon-delimited ID suffix, or unambiguous exact normalized label.
 * Never uses loose substring matching and never falls back to arbitrary
 * representative edges by relationship type.
 */
export function matchEntityGraphEdges(
  edges: GraphEdgeRecord[],
  key: string,
  options?: { isRelTypeKey?: boolean; maxRows?: number }
): GraphEdgeRecord[] {
  const trimmed = key.trim();
  if (!trimmed) return [];
  const lowerKey = trimmed.toLowerCase();
  const normKey = normalizeEntityMatchText(trimmed);
  const maxRows = options?.maxRows ?? 100;

  if (options?.isRelTypeKey) {
    return edges.filter((e) => e.relationshipType === trimmed).slice(0, maxRows);
  }

  const hasColon = lowerKey.includes(':');
  const suffixToken = !hasColon && lowerKey.length >= 4 ? `:${lowerKey}` : '';

  const matched: GraphEdgeRecord[] = [];
  for (const e of edges) {
    const subjId = e.subjectId.toLowerCase();
    const objId = e.objectId.toLowerCase();

    const exactIdMatch = subjId === lowerKey || objId === lowerKey;
    const suffixIdMatch =
      Boolean(suffixToken) &&
      (subjId.endsWith(suffixToken) || objId.endsWith(suffixToken));
    const exactLabelMatch =
      normKey.length >= 3 &&
      (normalizeEntityMatchText(e.subjectLabel) === normKey ||
        normalizeEntityMatchText(e.objectLabel) === normKey);

    if (exactIdMatch || suffixIdMatch || exactLabelMatch) {
      matched.push(e);
      if (matched.length >= maxRows) break;
    }
  }

  return matched;
}
