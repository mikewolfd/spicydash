import type { GraphNodeSummary } from '../../types/graph.ts';
import type { LiveSearchMatch, MultiCatalogSearchResponse } from '../../types/entities.ts';
import type { SearchAliasTarget } from '../../data/searchAliases.ts';
import { buildDestinationHref } from '../../utils/destinationModel.ts';
import { isIdentifierLikeQuery } from '../../utils/entityLinkResolver.ts';
import { detectRefspecIdentifier } from '../../utils/graphKernel.ts';
import {
  rankSearchMatches,
  searchRecordKey,
  toPublicSearchMatch,
  type RankableSearchMatch,
} from '../../utils/searchRanking.ts';
import { DIRECTORY_RESULT_LIMIT } from '../../utils/searchMatching.ts';
import {
  buildUnsupportedQueryMessage,
  computeOrgInitials,
  lookupSearchAlias,
  normalizeAliasKey,
  parseStructuredQuery,
  stripIntentModifier,
  suggestTypoCorrection,
  VERIFIED_SEARCH_EXAMPLES,
  type IntentModifierMatch,
  type ParsedStructuredQuery,
} from '../../utils/searchQuery.ts';
import { personMatch } from '../directory.ts';
import { searchExtendedRecords } from '../extendedSearchService.ts';
import { logDegradedRead } from '../logger.ts';
import { getAgencyActivitySlices } from './agencyActivitySlices.ts';
import { getExecutiveOrderArchive } from './eoArchive.ts';
import {
  buildAgencyMatch,
  buildPopularActMatch,
  collectAgencyMatches,
  collectCommitteeMatches,
  collectDirectoryNameMatches,
  collectOfficialIdMatches,
  collectOrgInitialsMatches,
  isExecutiveOrderQuery,
  matchDirectExecutiveOrderSearch,
  matchPopularActSearchRows,
  type CollectedMatches,
  type NameHits,
  type SearchDirectory,
} from './graphSearchCollectors.ts';
import { getMultiCatalogData } from './graphStore.ts';
import type { MultiCatalogDataCache } from './graphTypes.ts';

export { matchDirectExecutiveOrderSearch, matchPopularActSearchRows } from './graphSearchCollectors.ts';

const TOPIC_LIMIT = 5;
const RESULT_LIMIT = Math.max(DIRECTORY_RESULT_LIMIT, 48);

export interface DirectorySearchResponse extends MultiCatalogSearchResponse {
  /** Every match per type label, including records that are not listed. */
  matchTypeTotals?: Record<string, number>;
  /** Plain sentences about records this search could not cover. */
  coverageNotes?: string[];
}

/** Record sources outside the shared directory. Tests pass their own. */
export interface SearchSources {
  extended: typeof searchExtendedRecords;
  executiveOrders: typeof getExecutiveOrderArchive;
  agencyActivity: typeof getAgencyActivitySlices;
}

const LIVE_SOURCES: SearchSources = {
  extended: searchExtendedRecords,
  executiveOrders: getExecutiveOrderArchive,
  agencyActivity: getAgencyActivitySlices,
};

export type SearchData = SearchDirectory &
  Pick<MultiCatalogDataCache, 'identifierDefinitions' | 'names' | 'atlas'>;

interface CoreSearchResult {
  matches: RankableSearchMatch[];
  /** Further matches, listed after the ranked ones. */
  more: RankableSearchMatch[];
  /** Every matching record by key, with its type label. */
  found: Map<string, string>;
  detectedIdentifiers: MultiCatalogSearchResponse['detectedIdentifiers'];
  coverageNotes: string[];
  /** Set when an executive order number is outside the archive. */
  orderCoverage?: string;
}

const NUMBER_ONLY_KINDS = new Set<ParsedStructuredQuery['kind']>(['bill_key', 'bill_number', 'rin']);

function searchNames(data: SearchData, q: string): NameHits {
  const hits: NameHits = data.names.search(q);
  // "Johnson & Johnson" and "Johnson and Johnson" are the same name.
  const swapped = (q.includes('&') ? q.replace(/\s*&\s*/g, ' and ') : q.replace(/\band\b/gi, '&'))
    .replace(/\s+/g, ' ')
    .trim();
  if (swapped.toLowerCase() === q.toLowerCase()) return hits;
  for (const [id, hit] of data.names.search(swapped)) {
    if (hit.score > (hits.get(id)?.score ?? 0)) hits.set(id, hit);
  }
  return hits;
}

function collectTopicMatches(data: SearchData, q: string): CollectedMatches {
  const hits = data.atlas.search(q, 'all', Number.MAX_SAFE_INTEGER, true);
  const listed = hits.slice(0, RESULT_LIMIT).map((hit): RankableSearchMatch => {
    const entries = data.atlas.exact(hit.label);
    const vocabularies = new Set(entries.map((e) => e.scheme)).size;
    return {
      key: hit.label,
      archetype: 'atlas-concept',
      archetypeLabel: 'Policy topic',
      engineGroup: 'legal-policy',
      title: hit.label,
      subtitle:
        vocabularies === 1 ? hit.schemeShortName : `${entries.length} entries across ${vocabularies} vocabularies`,
      catalog: 'refspec',
    };
  });
  return {
    matches: listed.slice(0, TOPIC_LIMIT),
    more: listed.slice(TOPIC_LIMIT),
    found: new Map(hits.map((hit) => [`atlas-concept:${hit.label.toLowerCase()}`, 'Policy topic'])),
  };
}

async function searchExecutiveOrders(
  q: string,
  sources: SearchSources
): Promise<{ match: RankableSearchMatch | null; orderCoverage?: string; notes: string[] }> {
  const { rows: orders, failed } = await sources.executiveOrders();
  if (failed) {
    return { match: null, notes: ['This search could not check executive orders just now. Try again in a minute.'] };
  }
  const match = matchDirectExecutiveOrderSearch(q, orders);
  const { eoNumber } = parseStructuredQuery(q);
  if (match || !eoNumber) return { match, notes: [] };

  const numbers = orders.map((o) => Number(o.eoNumber)).filter((n) => n > 0).sort((a, b) => a - b);
  const years = orders.map((o) => (o.signingDate || o.publicationDate).slice(0, 4)).filter(Boolean).sort();
  if (numbers.length === 0 || years.length === 0) return { match, notes: [] };
  return {
    match,
    notes: [],
    orderCoverage: `Executive Order ${eoNumber} is not in the indexed archive. The archive currently covers Executive Orders ${numbers[0]}–${numbers[numbers.length - 1]} (${years[0]}–${years[years.length - 1]}).`,
  };
}

/** Identifier formats the query fits. An agency-code format counts only if an agency uses the code. */
function detectIdentifiers(data: SearchData, q: string): CoreSearchResult['detectedIdentifiers'] {
  const lower = q.toLowerCase();
  const isAgencyCode = data.agencies.some((ag) =>
    [ag.short_name, ...ag.regulations_gov_codes].some((code) => code.toLowerCase() === lower)
  );
  return detectRefspecIdentifier(q, data.identifierDefinitions)
    .filter(({ name }) => isAgencyCode || !/regulations-gov-agency|agency[_-]code/i.test(name))
    .map(({ name, concept, description }) => ({ name, concept, description }));
}

async function searchExtendedSafely(q: string, sources: SearchSources): ReturnType<typeof searchExtendedRecords> {
  try {
    return await sources.extended(q);
  } catch (err) {
    logDegradedRead('multiCatalog', 'extendedSearch', err);
    return {
      matches: [],
      more: [],
      found: new Map(),
      coverageNotes: ['This search could not check bills, court cases, rules and other records just now. Try again in a minute.'],
    };
  }
}

async function runCoreCatalogSearch(
  data: SearchData,
  q: string,
  sources: SearchSources
): Promise<CoreSearchResult> {
  const parsed = parseStructuredQuery(q);
  const result: CoreSearchResult = {
    matches: [],
    more: [],
    found: new Map(),
    detectedIdentifiers: detectIdentifiers(data, q),
    coverageNotes: [],
  };
  const add = (part: CollectedMatches) => {
    result.matches.push(...part.matches);
    result.more.push(...part.more);
    for (const [key, label] of part.found) result.found.set(key, label);
  };

  const isNumberOnly = NUMBER_ONLY_KINDS.has(parsed.kind);
  const byId = isNumberOnly ? null : collectOfficialIdMatches(data, parsed);
  const hasIdMatch = Boolean(byId?.matches.length);
  const idLike =
    isNumberOnly || hasIdMatch || isIdentifierLikeQuery(q) || ['ein', 'executive_order', 'usc'].includes(parsed.kind);

  // Bills, rules, tax IDs and lawmaker IDs are looked up even though no names are searched.
  if (!idLike || isNumberOnly || parsed.kind === 'ein' || (parsed.kind === 'bioguide' && !hasIdMatch)) {
    const extended = await searchExtendedSafely(q, sources);
    add(extended);
    result.coverageNotes.push(...extended.coverageNotes);
    if (isNumberOnly) return result;
  }

  const nameHits: NameHits = idLike ? new Map() : searchNames(data, q);
  if (byId) add(byId);
  add(collectAgencyMatches(data, q, idLike, nameHits));
  add(collectDirectoryNameMatches(data, q, nameHits));
  if (!idLike) add(collectOrgInitialsMatches(data, q));
  add(matchPopularActSearchRows(data.popularActs, q, idLike));
  add(collectCommitteeMatches(data, q, idLike));
  add(collectTopicMatches(data, q));

  if (isExecutiveOrderQuery(q)) {
    const { match, orderCoverage, notes } = await searchExecutiveOrders(q, sources);
    if (match) add({ matches: [match], more: [], found: new Map([[searchRecordKey(match), match.archetypeLabel]]) });
    result.orderCoverage = orderCoverage;
    result.coverageNotes.push(...notes);
  }
  return result;
}

/** Finds an alias target by its key or exact name, without running another search. */
async function resolveAliasTarget(
  data: SearchData,
  target: SearchAliasTarget,
  sources: SearchSources
): Promise<RankableSearchMatch | undefined> {
  const name = normalizeAliasKey(target.preferredTitle);
  const isNamed = (title: string) => normalizeAliasKey(title) === name;
  switch (target.archetype) {
    case 'bill-diff':
      return {
        key: target.entityKey ?? target.query,
        archetype: 'bill-diff',
        archetypeLabel: 'Congressional bill',
        engineGroup: 'legal-policy',
        title: target.preferredTitle,
        subtitle: target.sourceNote,
        catalog: 'spicygov',
        ...(target.publicLaw ? { rank: { publicLaw: target.publicLaw } } : {}),
      };
    case 'federal-agency': {
      const agency = data.agencies.find((ag) => isNamed(ag.name));
      return agency && buildAgencyMatch(agency, new Map(data.agencies.map((ag) => [ag.resource_iri, ag.name])));
    }
    case 'popular-act': {
      const act = data.popularActs.find((a) => isNamed(a.name));
      return act && buildPopularActMatch(act);
    }
    case 'member-of-congress': {
      const person = data.people.byExternal.get((target.entityKey ?? '').toLowerCase());
      return person && personMatch(person);
    }
    case 'court-case': {
      const { matches } = await searchExtendedSafely(target.query, sources);
      return matches.find((m) => m.archetype === 'court-case');
    }
    default:
      return undefined; // Topics and dashboards are matched in the browser.
  }
}

async function resolveAliasTargets(
  data: SearchData,
  targets: readonly SearchAliasTarget[],
  sources: SearchSources
): Promise<RankableSearchMatch[]> {
  const resolved = await Promise.all(
    targets.map(async (target) => {
      const match = await resolveAliasTarget(data, target, sources);
      return match && { ...match, aliasNote: target.sourceNote };
    })
  );
  return resolved.filter((m): m is NonNullable<typeof m> => m !== undefined);
}

/** Keeps the documented alias targets first, in their reviewed order. */
function promoteTargets(ranked: RankableSearchMatch[], targets: RankableSearchMatch[]): RankableSearchMatch[] {
  const keys = targets.map(searchRecordKey);
  const promoted = targets.map(
    (target, i) => {
      const listed = ranked.find((m) => searchRecordKey(m) === keys[i]);
      return { ...(listed ?? target), aliasNote: target.aliasNote };
    }
  );
  return [...promoted, ...ranked.filter((m) => !keys.includes(searchRecordKey(m)))];
}

const STRONG_MATCH_TYPES = new Set(['federal-agency', 'popular-act', 'member-of-congress', 'atlas-concept']);

/** True when a result answers the query as typed, so no spelling suggestion is needed. */
function hasStrongMatch(query: string, ranked: RankableSearchMatch[]): boolean {
  const normQ = normalizeAliasKey(query);
  return ranked.some((m) => {
    const title = normalizeAliasKey(m.title);
    const base = title.replace(/^the\s+/, '').replace(/\s+(?:inc|corp|corporation|llc|co|company|ltd)$/, '');
    return (
      Boolean(m.identifierMatched || m.aliasNote || m.rank?.exactAlternateName) ||
      title === normQ ||
      base === normQ ||
      computeOrgInitials(m.title).includes(normQ) ||
      STRONG_MATCH_TYPES.has(m.archetype)
    );
  });
}

interface AnsweredSearch {
  ranked: RankableSearchMatch[];
  core: CoreSearchResult;
}

async function answerQuery(
  data: SearchData,
  query: string,
  sources: SearchSources,
  aliasTargets: readonly SearchAliasTarget[] = []
): Promise<AnsweredSearch> {
  const targets = await resolveAliasTargets(data, aliasTargets, sources);
  const core = await runCoreCatalogSearch(data, query, sources);
  for (const target of targets) core.found.set(searchRecordKey(target), target.archetypeLabel);
  const ranked = promoteTargets(rankSearchMatches(query, [...targets, ...core.matches]), targets);
  if (ranked.length < RESULT_LIMIT) {
    const listed = new Set(ranked.flatMap((m) => [m, ...(m.groupedSamRegistrations ?? [])]).map(searchRecordKey));
    const more = rankSearchMatches(query, core.more).filter((m) => !listed.has(searchRecordKey(m)));
    ranked.push(...more.slice(0, RESULT_LIMIT - ranked.length));
  }
  return { core, ranked };
}

async function answerWithCorrectedSpelling(
  data: SearchData,
  query: string,
  sources: SearchSources
): Promise<(AnsweredSearch & { corrected: string }) | null> {
  const suggestion = suggestTypoCorrection(query, false, data.agencies.map((a) => a.name));
  if (!suggestion) return null;
  const target = lookupSearchAlias(suggestion.corrected)?.targets[0];
  const answer = await answerQuery(data, target?.query ?? suggestion.corrected, sources, target ? [target] : []);
  return answer.ranked.length > 0 ? { ...answer, corrected: suggestion.corrected } : null;
}

function buildIntentNote(intent: IntentModifierMatch): MultiCatalogSearchResponse['intentNote'] {
  if (!intent.destination) return undefined;
  const { insightId, tab, query, actionLabel } = intent.destination;
  const href = buildDestinationHref({ kind: 'dashboard', insightId, explorer: { query, tab } });
  return href ? { modifier: intent.modifier, label: actionLabel, href } : undefined;
}

function countByType(found: Map<string, string>): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const label of found.values()) totals[label] = (totals[label] ?? 0) + 1;
  return totals;
}

function emptyResponse(query: string, guidanceMessage?: string): DirectorySearchResponse {
  return {
    query,
    detectedIdentifiers: [],
    totalMatches: 0,
    matches: [],
    ...(guidanceMessage ? { guidanceMessage } : {}),
    suggestedExamples: [...VERIFIED_SEARCH_EXAMPLES],
  };
}

async function searchGaoReportNumber(q: string, sources: SearchSources): Promise<DirectorySearchResponse> {
  const reportNumber = q.toUpperCase();
  const slices = await sources.agencyActivity();
  const report = slices.gaoReportsByNumber.get(reportNumber);
  if (!report?.url) {
    return emptyResponse(
      q,
      slices.gaoFailed ? 'GAO reports could not be searched just now. Try again in a minute.' : undefined
    );
  }
  const match: LiveSearchMatch = {
    key: reportNumber,
    archetype: 'federal-rule',
    archetypeLabel: 'GAO oversight report',
    engineGroup: 'legal-policy',
    title: report.title ? `${reportNumber}: ${report.title}` : reportNumber,
    subtitle: ['U.S. Government Accountability Office', report.publishedDate && `Published ${report.publishedDate}`]
      .filter(Boolean)
      .join(' · '),
    catalog: 'spicygov',
    externalUrl: report.url,
    externalLabel: 'Read on GAO.gov',
  };
  return {
    query: q,
    totalMatches: 1,
    detectedIdentifiers: [
      {
        name: 'gao_report_number',
        concept: 'urn:ref:concept:gao-report',
        description: 'U.S. Government Accountability Office report publication number',
      },
    ],
    matches: [match],
  };
}

export async function searchCatalogData(
  data: SearchData,
  rawQuery: string,
  options: { exact?: boolean } = {},
  sources: SearchSources = LIVE_SOURCES
): Promise<DirectorySearchResponse> {
  const q = rawQuery.trim().slice(0, 120);
  const parsed = parseStructuredQuery(q);
  if (parsed.kind === 'empty') return emptyResponse('');
  const unsupportedMessage = buildUnsupportedQueryMessage(parsed);
  if (unsupportedMessage) return emptyResponse(q, unsupportedMessage);
  if (/^GAO-\d{2}-\d{2,7}[A-Z0-9-]*$/i.test(q)) return searchGaoReportNumber(q, sources);

  const alias = lookupSearchAlias(q);
  const intent = alias ? null : stripIntentModifier(q);
  let answer = await answerQuery(data, intent?.strippedQuery ?? q, sources, alias?.targets);
  let correction: MultiCatalogSearchResponse['correction'];

  if (!options.exact && !alias && !answer.core.orderCoverage && !hasStrongMatch(q, answer.ranked)) {
    const corrected = await answerWithCorrectedSpelling(data, q, sources);
    if (corrected) {
      answer = corrected;
      correction = {
        originalQuery: q,
        correctedQuery: corrected.corrected,
        reason: `Showing results for “${corrected.corrected}” instead of “${q}”.`,
      };
    }
  }

  const { ranked, core } = answer;
  const intentNote = intent && ranked.length > 0 && !correction ? buildIntentNote(intent) : undefined;
  const coverageNotes = [...core.coverageNotes];
  if (intent && !intent.destination && /^contracts?$/.test(intent.modifier)) {
    coverageNotes.unshift(`Single contracts are not on this site yet; the awards dashboard adds up contracts, grants, and loans for each recipient. Showing records that match “${intent.strippedQuery}”.`);
  }
  const matches = ranked.slice(0, RESULT_LIMIT).map(toPublicSearchMatch);
  if (intentNote && matches[0]) {
    matches[0] = { ...matches[0], intentAction: { label: intentNote.label, href: intentNote.href } };
  }
  // The notice under the search heading shows `aliasNote`; with no results the guidance card does.
  const notice = [alias?.sourceNote, ...(matches.length > 0 ? coverageNotes : [])].filter(Boolean).join(' ');
  const guidance = core.orderCoverage ?? (matches.length === 0 ? coverageNotes.join(' ') : '');

  return {
    query: q,
    detectedIdentifiers: core.detectedIdentifiers,
    totalMatches: Math.max(core.found.size, ranked.length),
    matchTypeTotals: countByType(core.found),
    matches,
    ...(coverageNotes.length > 0 ? { coverageNotes } : {}),
    ...(correction ? { correction } : {}),
    ...(notice ? { aliasNote: notice } : {}),
    ...(guidance ? { guidanceMessage: guidance } : {}),
    ...(intentNote ? { intentNote } : {}),
    ...(matches.length === 0 ? { suggestedExamples: [...VERIFIED_SEARCH_EXAMPLES] } : {}),
  };
}

export async function searchMultiCatalog(
  rawQuery: string,
  options: { exact?: boolean } = {}
): Promise<DirectorySearchResponse> {
  return searchCatalogData(await getMultiCatalogData(), rawQuery, options);
}

export async function searchGraphNodes(
  rawQuery: string,
  limit = 10
): Promise<GraphNodeSummary[]> {
  const data = await getMultiCatalogData();
  return data.csrIndex.searchNodes(rawQuery.trim().slice(0, 120), limit);
}
