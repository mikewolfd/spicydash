/**
 * Entry point for search helpers used by pages, scripts and older callers.
 * Query parsing lives in `searchQuery.ts`, ranking in `searchRanking.ts`.
 */
import type { LiveSearchMatch } from '../types/entities.ts';
import { normalizeAliasKey } from './searchQuery.ts';
import { rankSearchMatches, type RankableSearchMatch, type SearchRankSignals } from './searchRanking.ts';

export * from './searchQuery.ts';

/** Reads ranking facts from the fixed subtitle wording of results that carry none. */
function inferRankSignals(query: string, match: LiveSearchMatch): SearchRankSignals {
  const { subtitle } = match;
  const linked = subtitle.match(/(\d[\d,]*)\s+linked\s+records?/i);
  const shortName = subtitle.match(/(?:Short name|Also known as|Doing business as)\s+[“"]([^”"]+)[”"]/i);
  const bioguide = /^[A-Z]\d{6}$/i.test(match.key) ? match.key : undefined;
  return {
    ...(linked ? { linkedRecords: Number(linked[1].replace(/,/g, '')) } : {}),
    ...(shortName && normalizeAliasKey(shortName[1]) === normalizeAliasKey(query)
      ? { exactAlternateName: true }
      : {}),
    ...(match.archetypeLabel === 'SAM.gov registrant' ? { registry: 'sam' as const } : {}),
    ...(match.archetypeLabel === 'SEC registrant' ? { registry: 'sec' as const } : {}),
    ...(match.archetype === 'member-of-congress' && bioguide ? { bioguide } : {}),
  };
}

/**
 * Ranks results that may not carry `rank` facts. Server search sets the facts and
 * calls `rankSearchMatches` directly; prefer that in new code.
 */
export function rankAndDedupeSearchMatches(
  rawQuery: string,
  matches: RankableSearchMatch[]
): RankableSearchMatch[] {
  return rankSearchMatches(
    rawQuery,
    matches.map((m) => (m.rank ? m : { ...m, rank: inferRankSignals(rawQuery, m) }))
  );
}
