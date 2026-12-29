import { safeRecordTree } from './entities/publicRecords.ts';
/**
 * The search this site ships with: official IDs, and the names in the published name list
 * (agencies, committees, members of Congress, judges, named laws and the best-linked
 * organizations). It answers until another `SearchEngine` takes its place in
 * `multiCatalogClient.ts` (see docs/SEARCH_ENGINE.md).
 */
import { ALL_ARCHETYPES } from '../data/archetypeRegistry.ts';
import { PUBLISHED_DASHBOARDS } from '../data/dashboardDirectory.ts';
import { RECORD_DEFINITIONS } from '../data/recordDefinitions.ts';
import { DEFINED_RECORD_TYPES, type EntityArchetypeId } from '../types/navigation.ts';
import type { NameAnswer } from '../types/nameLookup.ts';
import type { RecordNames } from '../types/recordLists.ts';
import type {
  CrsTopicsIndexPayload,
  MultiCatalogSearchResponse,
  SearchEngine,
  SitePageMatch,
  TopicLens,
} from '../types/entities.ts';
import { detectQueryIntent } from './resolver.ts';
import { matchesBoundaryAwareQuery, matchesDashboard, normalizeSearchText } from './searchMatching.ts';
import {
  buildUnsupportedQueryMessage,
  lookupSearchAlias,
  normalizeAliasKey,
  parseStructuredQuery,
  suggestTypoCorrection,
  VERIFIED_SEARCH_EXAMPLES,
} from './searchQuery.ts';
import {
  rankSearchMatches,
  searchRecordKey,
  toPublicSearchMatch,
  type RankableSearchMatch,
} from './searchRanking.ts';
import { billWithCongress } from './civicPrimitives.ts';
import { congressionalDay, congressOn, isCongressSettling } from './congressCalendar.ts';
import { findNameAnswers } from './nameLookup.ts';
import { loadSiteFile } from './siteData.ts';
import { matchState, parseStateSearch } from './stateSearch.ts';

const MIN_QUERY_CHARS = 2;
const RESULT_LIMIT = 48;
/** Ranking compares whole results, so very common words are cut to the best-linked records first. */
const CANDIDATE_LIMIT = 400;

/** Other results shown between a state's senators and its representatives. */
const RESULTS_BEFORE_REPRESENTATIVES = 12;

export const SEARCH_COVERAGE_NOTE =
  'Search covers states, agencies, committees, members of Congress, judges, countries, named laws, unions, large nonprofits, the best-linked companies, and official numbers such as H.R. 1. It doesn’t cover bill titles, court case names or other people and companies yet.';

/** One searchable record of the published name list. */
export interface SearchName {
  match: RankableSearchMatch;
  /** Other names, such as a short name or a former name. */
  also?: string[];
  /** Official codes. A search for exactly this text is a search for this record. */
  codes?: string[];
}

/**
 * Former members of Congress and named laws are most of the names, so a search does not load them
 * all. They are filed by the first two letters of each of their words.
 */
const isFiledByWord = ({ match }: SearchName): boolean =>
  match.archetype === 'popular-act' || (match.archetype === 'member-of-congress' && !match.rank?.currentlyServing);

/** Every way that a word can begin, in the letters that `normalizeSearchText` keeps. */
const FIRST_LETTERS = [...'abcdefghijklmnopqrstuvwxyz0123456789'].flatMap((letter, _, letters) => [letter, ...letters.map((next) => letter + next)]);

const wordFileOf = (word: string): string => `name-words/${word.slice(0, 2)}`;

const wordsOfNames = (names: readonly string[]): string[] => names.flatMap((name) => normalizeSearchText(name).split(' ')).filter(Boolean);

/** What the build publishes: the names that every search loads, and the others by word. */
export function fileSearchNames(all: readonly SearchName[]): { always: SearchName[]; byWord: Map<string, SearchName[]> } {
  // An empty list says that no name has such a word. A missing file would be an error on the page.
  const byWord = new Map<string, SearchName[]>(FIRST_LETTERS.map((letters) => [wordFileOf(letters), []]));
  const visible = all.filter(safeRecordTree);
  for (const name of visible.filter(isFiledByWord)) {
    const { match, also = [], codes = [] } = name;
    for (const file of new Set(wordsOfNames([match.title, ...also, ...codes]).map(wordFileOf))) {
      byWord.get(file)!.push(name);
    }
  }
  return { always: visible.filter((name) => !isFiledByWord(name)), byWord };
}

/** The files with every name that can answer a query. A match holds all the words, so the longest one is enough. */
export function wordFilesFor(query: string): string[] {
  const titles = (lookupSearchAlias(query)?.targets ?? []).map((target) => target.preferredTitle);
  const longest = [query, ...titles].flatMap((text) => wordsOfNames([text]).sort((a, b) => b.length - a.length).slice(0, 1));
  return [...new Set(longest.map(wordFileOf))];
}

async function loadNamesIn(files: readonly string[]): Promise<SearchName[]> {
  const lists = await Promise.all(files.map((file) => loadSiteFile<SearchName[]>(file)));
  return [...new Map(lists.flat().filter(safeRecordTree).map((name) => [searchRecordKey(name.match), name])).values()];
}

const readNames = new WeakMap<RecordNames, SearchName[]>();

/** The names in the file of record names, as search uses them. */
export function namesOfRecords(file: RecordNames): SearchName[] {
  const known = readNames.get(file);
  if (known) return known;
  const names = DEFINED_RECORD_TYPES.flatMap((archetype) => {
    const { label, engineGroup } = RECORD_DEFINITIONS[archetype];
    return (file[archetype] ?? []).map(([key, title, subtitle]): SearchName => ({
      match: { key, archetype, archetypeLabel: label, engineGroup, title, subtitle, catalog: 'spicygov' },
    }));
  });
  readNames.set(file, names);
  return names;
}

type SitePages = Pick<MultiCatalogSearchResponse, 'topics' | 'dashboards'>;

/** Topic and dashboard pages that fit the query. The ones a nickname stands for are promoted. */
export function matchSitePages(rawQuery: string, topics: readonly TopicLens[]): SitePages {
  const query = rawQuery.trim();
  if (query.length < MIN_QUERY_CHARS || buildUnsupportedQueryMessage(parseStructuredQuery(query))) {
    return { topics: [], dashboards: [] };
  }
  const targets = lookupSearchAlias(query)?.targets ?? [];
  const pick = <T extends { id: string }>(
    pages: readonly T[],
    isPromoted: (page: T) => boolean,
    isMatch: (page: T) => boolean
  ): SitePageMatch[] =>
    pages.flatMap((page) => {
      if (isPromoted(page)) return [{ id: page.id, promoted: true }];
      return isMatch(page) ? [{ id: page.id }] : [];
    });
  return {
    topics: pick(
      topics,
      (topic) => targets.some((t) => t.topicId === topic.id),
      ({ name, subtitle, keywords }) => matchesBoundaryAwareQuery(query, { title: name, subtitle, keywords })
    ),
    dashboards: pick(
      PUBLISHED_DASHBOARDS,
      (dashboard) => targets.some((t) => t.insightId === dashboard.id),
      (dashboard) => matchesDashboard(query, dashboard)
    ),
  };
}

/** The official ID format of the query, or nothing when it is a plain search. */
export function describeQueryFormat(query: string): MultiCatalogSearchResponse['recognizedFormat'] {
  const { kind, label, normalized } = detectQueryIntent(query);
  return kind === 'general' || kind === 'placeholder' ? undefined : { label, value: normalized };
}

const nameText = new WeakMap<SearchName, string>();

function textOf(name: SearchName): string {
  let text = nameText.get(name);
  if (text === undefined) {
    text = [name.match.title, ...(name.also ?? [])].map((n) => ` ${normalizeSearchText(n)} `).join('|');
    nameText.set(name, text);
  }
  return text;
}

/** Names that hold every word of the query. The last word may be unfinished. */
export function matchNames(names: readonly SearchName[], rawQuery: string): RankableSearchMatch[] {
  const query = normalizeSearchText(rawQuery);
  if (query.length < MIN_QUERY_CHARS) return [];
  const words = query.split(' ');
  const wanted = words.map((word, i) => (i === words.length - 1 && word.length > 2 ? ` ${word}` : ` ${word} `));
  const code = rawQuery.trim().toLowerCase();
  const hits: RankableSearchMatch[] = [];
  for (const name of names) {
    const { match } = name;
    if (name.codes?.some((c) => c.toLowerCase() === code)) {
      const identifier = rawQuery.trim().toUpperCase();
      hits.push({
        ...match,
        identifierMatched: identifier,
        matchReason: `Its official code or short name is “${identifier}”`,
        rank: { ...match.rank, officialCode: true },
      });
      continue;
    }
    const text = textOf(name);
    if (!wanted.every((word) => text.includes(word))) continue;
    const title = ` ${normalizeSearchText(match.title)} `;
    const other = wanted.every((word) => title.includes(word))
      ? undefined
      : name.also?.find((alias) => wanted.every((word) => ` ${normalizeSearchText(alias)} `.includes(word)));
    hits.push({
      ...match,
      matchReason: other ? `Also known as “${other}”` : 'Name',
      rank: { ...match.rank, exactAlternateName: Boolean(other) && normalizeAliasKey(other ?? '') === normalizeAliasKey(rawQuery) },
    });
  }
  if (hits.length <= CANDIDATE_LIMIT) return hits;
  const weight = (m: RankableSearchMatch) => (m.rank?.linkedRecords ?? 0) + (m.rank?.currentlyServing ? 1000 : 0);
  return hits.sort((a, b) => weight(b) - weight(a)).slice(0, CANDIDATE_LIMIT);
}

/** Record types whose official ID is the page's own key. */
const ID_PAGES: Partial<Record<ReturnType<typeof parseStructuredQuery>['kind'], EntityArchetypeId | EntityArchetypeId[]>> = {
  bill_key: 'bill-diff',
  rin: 'federal-rule',
  executive_order: 'executive-order',
  bioguide: 'member-of-congress',
  fec_committee: 'pac-committee',
  // The IRS gives the same kind of number to both.
  ein: ['nonprofit', 'nonprofit-527'],
  npi: 'healthcare-provider',
};

/** Congresses to look in for a bill number without one, likeliest first. A new Congress has few bills in its first weeks. */
export function recentCongresses(today: Date): number[] {
  const day = congressionalDay(today);
  const current = congressOn(day);
  return isCongressSettling(day) ? [current - 1, current, current - 2] : [current, current - 1, current - 2];
}

/**
 * The record that an official ID names. Reading its source here would make every search wait,
 * so a number that was never given out opens a page that says so.
 */
function matchOfficialId(rawQuery: string, names: readonly SearchName[]): RankableSearchMatch[] {
  const parsed = parseStructuredQuery(rawQuery);
  if (parsed.kind === 'bill_number') {
    return recentCongresses(new Date()).flatMap((c) =>
      matchOfficialId(`${c}-${parsed.billChamber}-${parsed.billNumber}`, names)
    );
  }
  const archetypes = [parsed.definedType ?? ID_PAGES[parsed.kind] ?? []].flat();
  const key = parsed.definedKey ?? parsed.eoNumber ?? parsed.canonical ?? rawQuery.trim();
  // Letters in a U.S. Code citation keep their case.
  const number = parsed.kind === 'usc' && parsed.canonical ? parsed.canonical : key.toUpperCase();
  if (names.some(({ codes }) => codes?.some((c) => c.toLowerCase() === key.toLowerCase()))) return [];
  return ALL_ARCHETYPES.filter(({ id }) => archetypes.includes(id)).map(({ id, label, engineGroup }) => ({
    key,
    archetype: id,
    archetypeLabel: label,
    engineGroup,
    title: id === 'bill-diff' ? billWithCongress(key) : `${label} ${number}`,
    subtitle: 'Opens the record with this official number',
    catalog: 'spicygov',
    identifierMatched: number,
    rank: { officialCode: true },
  }));
}

/** The bill behind each public law number, e.g. "119-21". */
export type PublicLawFile = Record<string, { billId: string; title: string }>;

async function matchPublicLaw(query: string): Promise<RankableSearchMatch[]> {
  const parsed = parseStructuredQuery(query);
  if (parsed.kind !== 'public_law') return [];
  const law = (await loadSiteFile<PublicLawFile>('public-laws'))[parsed.canonical];
  if (!law) return [];
  const [match] = matchOfficialId(law.billId, []);
  if (!match) return [];
  return [{
    ...match,
    title: law.title || match.title,
    subtitle: `Public Law ${parsed.canonical} · ${billWithCongress(law.billId)}`,
    identifierMatched: `Public Law ${parsed.canonical}`,
    rank: { publicLaw: parsed.canonical },
  }];
}

function matchAliasTargets(names: readonly SearchName[], query: string): RankableSearchMatch[] {
  return (lookupSearchAlias(query)?.targets ?? []).flatMap((target) => {
    const wanted = normalizeAliasKey(target.preferredTitle);
    const found = names.find(
      ({ match }) =>
        match.archetype === target.archetype &&
        (match.key === target.entityKey || normalizeAliasKey(match.title) === wanted)
    );
    return found ? [{ ...found.match, aliasNote: target.sourceNote }] : [];
  });
}

/** Joins lists in order, keeping the first copy of each record. */
function joinMatches(...lists: RankableSearchMatch[][]): RankableSearchMatch[] {
  const taken = new Set<string>();
  return lists.flat().filter((match) => {
    const key = searchRecordKey(match);
    if (taken.has(key)) return false;
    taken.add(key);
    return true;
  });
}

export function answer(query: string, names: readonly SearchName[]): RankableSearchMatch[] {
  const ranked = rankSearchMatches(query, matchNames(names, query));
  const place = parseStructuredQuery(query).kind === 'general' ? parseStateSearch(query) : null;
  if (place) {
    const { first, then } = matchState(place, names.map(({ match }) => match));
    return joinMatches(first, ranked.slice(0, RESULTS_BEFORE_REPRESENTATIVES), then);
  }
  return joinMatches(matchOfficialId(query, names), matchAliasTargets(names, query), ranked).slice(0, RESULT_LIMIT);
}

/** Everything that search loads whatever the query is. */
async function loadCommonLists(): Promise<{ names: SearchName[]; topics: TopicLens[] }> {
  const [listed, records, { topics }] = await Promise.all([
    loadSiteFile<SearchName[]>('names'),
    loadSiteFile<RecordNames>('record-names'),
    loadSiteFile<CrsTopicsIndexPayload>('topics'),
  ]);
  return {
    names: [...listed, ...namesOfRecords(records)],
    topics: topics.map((t) => ({ id: t.slug, name: t.name, subtitle: t.definition ?? '', keywords: t.keywords })),
  };
}

type Answers = SitePages & { matches: RankableSearchMatch[]; nameAnswers: NameAnswer[] };

/** All that the site has for a query as it is written. A corrected query goes the same way. */
async function findAnswers(query: string, common: ReturnType<typeof loadCommonLists>): Promise<Answers> {
  const [{ names, topics }, filed, nameAnswers, laws] = await Promise.all([common, loadNamesIn(wordFilesFor(query)), findNameAnswers(query), matchPublicLaw(query)]);
  return { matches: joinMatches(laws, answer(query, [...names, ...filed])), nameAnswers, ...matchSitePages(query, topics) };
}

const hasAnswers = ({ matches, topics, dashboards, nameAnswers }: Answers): boolean =>
  [matches, topics, dashboards, nameAnswers].some((list) => list.length > 0);

/** Names that a misspelled query is compared with. People are left out: a guess could name somebody else. */
const isCorrectable = ({ match }: SearchName): boolean => match.archetype === 'federal-agency' || match.archetype === 'popular-act';

/** The files of every long word, since any one of them can be the misspelled one. Short ones, such as "act", are in thousands of names. */
export const wordFilesOfAll = (query: string): string[] => [...new Set(wordsOfNames([query]).filter((word) => word.length > 3).map(wordFileOf))];

/** "Voting Rights Act of 1965" is searched for as "voting rights act", and few people name the amendments. */
const withoutYear = (name: string): string => name.replace(/(?: amendments)? of \d{4}$/i, '');

/** The closest name to a query that found nothing. */
export function correctQuery(query: string, names: readonly SearchName[]): string | undefined {
  const known = names.filter(isCorrectable).flatMap(({ match, also = [] }) => [match.title, ...also].flatMap((name) => [name, withoutYear(name)]));
  return suggestTypoCorrection(query, false, known)?.corrected;
}

export const siteSearch: SearchEngine = {
  async search(rawQuery, { exact }) {
    const query = rawQuery.trim();
    const empty: MultiCatalogSearchResponse = { query, matches: [], topics: [], dashboards: [] };
    if (query.length < MIN_QUERY_CHARS) return empty;
    const guidanceMessage = buildUnsupportedQueryMessage(parseStructuredQuery(query));
    if (guidanceMessage) {
      const nameAnswers = await findNameAnswers(query);
      // "01001" has the form of a ZIP code, which search does not cover, but it is also a known code.
      if (nameAnswers.length > 0) return { ...empty, nameAnswers };
      return { ...empty, guidanceMessage, suggestedExamples: [...VERIFIED_SEARCH_EXAMPLES] };
    }
    const common = loadCommonLists();
    const recognizedFormat = describeQueryFormat(query);
    let found = await findAnswers(query, common);
    let correction: MultiCatalogSearchResponse['correction'];
    if (!hasAnswers(found) && !exact && !recognizedFormat) {
      const correctedQuery = correctQuery(query, [...(await common).names, ...(await loadNamesIn(wordFilesOfAll(query)))]);
      const corrected = correctedQuery ? await findAnswers(correctedQuery, common) : undefined;
      if (correctedQuery && corrected && hasAnswers(corrected)) {
        found = corrected;
        correction = { originalQuery: query, correctedQuery, reason: 'Nothing matched the words as typed.' };
      }
    }
    const { matches, nameAnswers, ...pages } = found;
    return {
      query,
      matches: matches.filter(safeRecordTree).map(toPublicSearchMatch),
      ...pages,
      ...(nameAnswers.length > 0 ? { nameAnswers } : {}),
      ...(recognizedFormat ? { recognizedFormat } : {}),
      ...(correction ? { correction } : {}),
      // An answer has already shown the reader that the search understood.
      ...(correction || nameAnswers.length > 0 ? {} : { aliasNote: SEARCH_COVERAGE_NOTE }),
      suggestedExamples: [...VERIFIED_SEARCH_EXAMPLES],
    };
  },
};
