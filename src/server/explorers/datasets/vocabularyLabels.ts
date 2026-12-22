import type { RefspecAtlasConceptRow } from '../../graph/graphTypes.ts';

function firstCode(notationsJson: string): string {
  try {
    const codes: unknown = JSON.parse(notationsJson);
    return Array.isArray(codes) && codes.length > 0 ? String(codes[0]).trim().toUpperCase() : '';
  } catch {
    // Expected: codes are optional: a concept without a readable code cannot be looked up by code.
    return '';
  }
}

/** Official names by code, for one vocabulary published in the reference catalog. */
export function vocabularyLabelsByCode(
  concepts: Pick<RefspecAtlasConceptRow, 'scheme' | 'pref_label' | 'notations_json'>[],
  scheme: string
): Map<string, string> {
  const labels = new Map<string, string>();
  for (const concept of concepts) {
    if (concept.scheme !== scheme) continue;
    const code = firstCode(concept.notations_json);
    if (code && concept.pref_label) labels.set(code, concept.pref_label);
  }
  return labels;
}
