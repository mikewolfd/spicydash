import type { InsightDashboard, LiveSearchMatch } from '../types/civic.ts';

export const DIRECTORY_RESULT_LIMIT = 24;

// A filter always shows the same matches it counted. Different display roles
// can share a profile route, such as an organization and a political committee.
export function groupDirectoryMatches(matches: LiveSearchMatch[]) {
  const buckets = new Map<string, {
    key: string; label: string; isIdentifier: boolean;
    archetype: LiveSearchMatch['archetype']; matches: LiveSearchMatch[];
  }>();
  for (const m of matches) {
    const isIdentifier = Boolean(m.identifierMatched);
    const label = isIdentifier ? 'Official ID' : m.archetypeLabel;
    const bucket = buckets.get(label) ?? { key: label, label, archetype: m.archetype, isIdentifier, matches: [] as LiveSearchMatch[] };
    bucket.matches.push(m);
    buckets.set(label, bucket);
  }
  return [...buckets.values()];
}

export function matchesDashboard(query: string, insight: InsightDashboard) {
  return matchesBoundaryAwareQuery(query, {
    title: insight.title,
    subtitle: insight.cardSummary,
    keywords: insight.searchKeywords,
  });
}

/**
 * Boundary-aware search matching shared across live suggestions, search results,
 * and server multi-catalog lookup.
 *
 * Eliminates false substring collisions such as "Social Security" matching the
 * short acronym keyword "sec" (SEC ownership / bankruptcy dashboards).
 */

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeSearchText(raw: string): string[] {
  const norm = normalizeSearchText(raw);
  return norm ? norm.split(' ') : [];
}

/**
 * Checks whether `needle` appears in `haystack` on whole-word boundaries.
 */
export function containsWholeWord(haystack: string, needle: string): boolean {
  const cleanHaystack = normalizeSearchText(haystack);
  const cleanNeedle = normalizeSearchText(needle);
  if (!cleanHaystack || !cleanNeedle) return false;
  const re = new RegExp(`(?:^|\\s)${escapeRegExp(cleanNeedle)}(?:\\s|$)`);
  return re.test(cleanHaystack);
}

/**
 * Checks whether `haystack` contains a word that starts with `token` (for tokens >= 4 chars)
 * or matches `token` as a whole word (for short tokens <= 3 chars like "sec", "epa", "fcc", "va").
 */
export function matchesWordOrPrefix(haystack: string, token: string): boolean {
  const cleanHaystack = normalizeSearchText(haystack);
  const cleanToken = normalizeSearchText(token);
  if (!cleanHaystack || !cleanToken) return false;
  if (cleanToken.length <= 3) {
    return containsWholeWord(cleanHaystack, cleanToken);
  }
  const re = new RegExp(`(?:^|\\s)${escapeRegExp(cleanToken)}`);
  return re.test(cleanHaystack);
}

/**
 * Shared boundary-aware matcher for dashboards, policy topics, and directory entries.
 *
 * Guarantees:
 * - Short keywords (<= 4 chars, e.g. "sec", "fec", "epa", "fda", "va") ONLY match when
 *   they appear as a standalone word in the user's query — NEVER as a substring of another
 *   word (e.g. "Social Security" will NOT match keyword "sec").
 * - Multi-word queries require either a whole-phrase boundary match OR every meaningful
 *   query token matching at a word boundary across the candidate's title/headline/keywords.
 */
export function matchesBoundaryAwareQuery(
  rawQuery: string,
  candidate: {
    title?: string;
    subtitle?: string;
    keywords?: string[];
  }
): boolean {
  const normQuery = normalizeSearchText(rawQuery);
  if (!normQuery) return false;

  const queryTokens = normQuery.split(' ').filter(Boolean);
  if (queryTokens.length === 0) return false;

  const title = candidate.title ?? '';
  const subtitle = candidate.subtitle ?? '';
  const keywords = candidate.keywords ?? [];

  // 1. Direct phrase match at word boundaries in title, subtitle, or any keyword
  if (queryTokens.length === 1) {
    const q = queryTokens[0];
    if (matchesWordOrPrefix(title, q) || matchesWordOrPrefix(subtitle, q)) {
      return true;
    }
    for (const kw of keywords) {
      if (matchesWordOrPrefix(kw, q)) return true;
    }
    return false;
  }

  // Multi-word query:
  // 2a. Exact phrase match at word boundary in title/subtitle/keywords
  if (
    containsWholeWord(title, normQuery) ||
    containsWholeWord(subtitle, normQuery) ||
    keywords.some((kw) => containsWholeWord(kw, normQuery))
  ) {
    return true;
  }

  // 2b. Every query token matches at a word boundary in the combined searchable text
  const combined = `${title} ${subtitle} ${keywords.join(' ')}`;
  const meaningfulTokens = queryTokens.filter((t) => t.length >= 2);
  if (
    meaningfulTokens.length > 0 &&
    meaningfulTokens.every((tok) => matchesWordOrPrefix(combined, tok))
  ) {
    return true;
  }

  // 2c. A keyword matches as a complete whole-word phrase INSIDE the user's query
  // (e.g., query "epa clean water rules" matches keyword "epa" or "clean water"),
  // strictly requiring word boundaries so "sec" never matches "social security".
  for (const kw of keywords) {
    const normKw = normalizeSearchText(kw);
    if (!normKw || normKw.length < 2) continue;
    if (containsWholeWord(normQuery, normKw)) {
      return true;
    }
  }

  return false;
}
