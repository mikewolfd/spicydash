import {
  computeLawAcronym,
  computeOrgInitials,
  containsTokenAtBoundary,
  containsWholePhrase,
  isCommonlyCalled,
  normalizeAliasKey,
  parseStructuredQuery,
} from '../../utils/searchQuery.ts';
import type { RankableSearchMatch } from '../../utils/searchRanking.ts';

/** A match whose collector already knows why it was found, such as a published other name. */
export type ExplainedMatch = RankableSearchMatch & { matchReason?: string };

/** Matches that only share the query's initials, listed when nothing official has them. */
const MAX_INITIALS_MATCHES = 2;

/** The query is a published code, acronym, alias or ID of this record. */
function isOfficialMatch(match: RankableSearchMatch, normQ: string): boolean {
  const { rank } = match;
  return Boolean(
    match.identifierMatched ||
      match.aliasNote ||
      rank?.officialCode ||
      rank?.exactAgencyName ||
      rank?.exactAlternateName ||
      rank?.statedAcronym ||
      (match.archetype === 'popular-act' && isCommonlyCalled(match.title, normQ))
  );
}

const showsQuery = (match: RankableSearchMatch, normQ: string): boolean =>
  containsTokenAtBoundary(match.title, normQ) || containsTokenAtBoundary(match.subtitle, normQ);

/** True when only the initials that we compute from the name spell the query. */
export function isInitialsOnly(match: RankableSearchMatch, query: string): boolean {
  const normQ = normalizeAliasKey(query);
  if (!/^[a-z]{2,8}$/.test(normQ) || isOfficialMatch(match, normQ) || match.rank?.containsNamedPart) return false;
  if (showsQuery(match, normQ)) return false;
  return computeOrgInitials(match.title).includes(normQ) || computeLawAcronym(match.title) === normQ;
}

/**
 * Computed initials are a guess. They are dropped when the query is the official short form
 * of any record; otherwise two are kept, after every result whose title holds the query.
 */
export function limitInitialsMatches(
  ranked: RankableSearchMatch[],
  query: string
): { kept: RankableSearchMatch[]; dropped: RankableSearchMatch[] } {
  const normQ = normalizeAliasKey(query);
  const byInitials = ranked.filter((m) => isInitialsOnly(m, query));
  if (byInitials.length === 0) return { kept: ranked, dropped: [] };
  const listed = ranked.some((m) => isOfficialMatch(m, normQ)) ? [] : byInitials.slice(0, MAX_INITIALS_MATCHES);
  const others = ranked.filter((m) => !byInitials.includes(m));
  const lastTitleMatch = others.reduce(
    (last, m, i) => (containsTokenAtBoundary(m.title, normQ) ? i : last),
    -1
  );
  return {
    kept: [...others.slice(0, lastTitleMatch + 1), ...listed, ...others.slice(lastTitleMatch + 1)],
    dropped: byInitials.filter((m) => !listed.includes(m)),
  };
}

/** Why a result is in the list, in a few plain words, or undefined when no field shows it. */
export function describeMatchReason(match: ExplainedMatch, query: string): string | undefined {
  const normQ = normalizeAliasKey(query);
  if (!normQ) return undefined;
  if (match.aliasNote) return match.aliasNote;
  if (match.identifierMatched) return `Its official code or ID is ${match.identifierMatched}`;
  if (normalizeAliasKey(match.title) === normQ) return 'This is its exact name';
  if (match.matchReason) return match.matchReason;
  if (match.rank?.statedAcronym) return `Its title gives the short form ${query.toUpperCase()}`;
  const parsed = parseStructuredQuery(query);
  if (parsed.kind === 'public_law' && match.rank?.publicLaw === parsed.canonical) return `It became Public Law ${parsed.canonical}`;
  const words = normQ.split(' ');
  if (containsWholePhrase(match.title, normQ)) return `Its name includes “${query}”`;
  if (words.every((word) => containsWholePhrase(match.title, word))) return 'Its name includes every word you typed';
  if (match.archetype === 'popular-act' && isCommonlyCalled(match.title, normQ)) return `Often called ${query.toUpperCase()}`;
  if (isInitialsOnly(match, query)) return `Its initials spell ${query.toUpperCase()}`;
  if (words.every((word) => containsWholePhrase(`${match.title} ${match.subtitle}`, word))) {
    return `Its details mention “${query}”`;
  }
  if (words.every((word) => containsTokenAtBoundary(`${match.title} ${match.subtitle}`, word))) {
    return words.length === 1 ? `One of its words starts with “${query}”` : `Its words start with “${words.join('” and “')}”`;
  }
  return undefined;
}
