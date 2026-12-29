import { escapeRegExp } from './civicPrimitives.ts';
import type {
  InsightDashboard,
  LiveSearchMatch,
} from '../types/entities.ts';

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

export function normalizeSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
 * Single keywords that name one subject whatever stands beside them ("epa clean
 * water rules", "medicare fraud"). Ordinary words and names such as "house",
 * "board" or "sam" are left out: they say nothing about the rest of the query.
 */
const DISTINCTIVE_KEYWORDS: ReadonlySet<string> = new Set([
  'epa', 'fec', 'fcc', 'gao', 'cbo', 'irs', 'gsa', 'doj', 'cms', 'sec', 'crs', 'cfr', 'fara',
  'fda', 'ecfs', 'edgar', 'usaspending', 'medicare', 'medicaid', 'bankruptcy', 'lobbying',
]);

/**
 * Shared boundary-aware matcher for dashboards, policy topics, and directory entries.
 *
 * Guarantees:
 * - Short keywords (3 characters or fewer, e.g. "sec", "fec", "epa", "va") ONLY match when
 *   they appear as a standalone word in the user's query — NEVER as a substring of another
 *   word (e.g. "Social Security" will NOT match keyword "sec").
 * - Multi-word queries require a whole-phrase match, or every meaningful query token, or
 *   (for candidates with keywords) a keyword phrase, the full title, a distinctive single
 *   keyword inside the query, or most of the query's meaningful words.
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

  if (keywords.length === 0) return false;

  // 2c. The candidate's full title, a keyword phrase, or a distinctive single keyword
  // stands as whole words inside the query. One ordinary shared word is not enough.
  const isTelling = (kw: string) => kw.includes(' ') || DISTINCTIVE_KEYWORDS.has(kw);
  const phrases = [
    normalizeSearchText(title),
    ...keywords.map(normalizeSearchText).filter(isTelling),
  ];
  if (phrases.some((phrase) => containsWholeWord(normQuery, phrase))) return true;

  // 2d. More than half of the query's meaningful words match.
  const contentTokens = meaningfulTokens.filter((t) => !QUERY_STOP_WORDS.has(t));
  const matched = contentTokens.filter((tok) => matchesWordOrPrefix(combined, tok)).length;
  return matched >= 2 && matched * 2 > contentTokens.length;
}

const QUERY_STOP_WORDS: ReadonlySet<string> = new Set([
  'of', 'the', 'and', 'for', 'in', 'on', 'to', 'by', 'at', 'an', 'with', 'or', 'as', 'from', 'vs',
]);

/** The reason given when a record's text holds the words, whatever its name is. */
export const TEXT_ONLY_MATCH = 'Matched text in public records';
