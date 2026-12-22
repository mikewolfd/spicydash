import type { LiveSearchMatch } from '../types/entities.ts';
import { normalizeAliasKey } from '../utils/searchQuery.ts';
import { rankSearchMatches, type RankableSearchMatch, type SearchRankSignals } from '../utils/searchRanking.ts';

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

/** Ranks sample results that carry no `rank` facts. The server sets the facts itself. */
export function rankSearchFixtures(
  rawQuery: string,
  matches: RankableSearchMatch[]
): RankableSearchMatch[] {
  return rankSearchMatches(
    rawQuery,
    matches.map((m) => (m.rank ? m : { ...m, rank: inferRankSignals(rawQuery, m) }))
  );
}
