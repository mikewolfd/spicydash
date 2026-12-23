import { formatCongressFilter, isPlaceholderEntityKey } from '../utils/civicPrimitives.ts';
import {
  matchesPersonNameWithNicknames,
  normalizeAliasKey,
  parseStructuredQuery,
  type ParsedStructuredQuery,
} from '../utils/searchQuery.ts';
import { searchRecordKey, type RankableSearchMatch } from '../utils/searchRanking.ts';
import { buildDestinationHref } from '../utils/destinationModel.ts';
import { formatUsdCompact } from '../utils/formatters.ts';
import {
  readBoundedParquetSlice,
  readFullTableColumns,
  readRowsByRowGroupKey,
  type ExtendedManifestView,
} from './core/parquetSlice.ts';
import {
  mapBillSearchRows,
  mapCaseSearchRows,
  mapDrugSearchRows,
  mapExecutiveOrderSearchRows,
  mapFaraSearchRows,
  mapGaoSearchRows,
  mapHearingSearchRows,
  latestJudgePosts,
  mapJudgeSearchRows,
  mapMemberSearchRows,
  mapOiraSearchRows,
  mapOrg527SearchRows,
  type ExtendedSearchIndex,
} from './extendedSearchMappers.ts';
import { describeServiceYears } from './directory.ts';
import { GRAPH_CACHE_TTL_MS, GRAPH_RETRY_MS } from './graph/parquetLoaders.ts';
import { RefreshingSnapshot } from './graph/refreshingSnapshot.ts';
import { logDegradedRead } from './logger.ts';
import { getLiveManifest } from './manifestService.ts';
import { engineBillSearchFromEnv, type EngineBill } from './search/spicyEngineBills.ts';

type Row = Record<string, unknown>;
type CategoryId = Exclude<keyof ExtendedSearchIndex, 'fetchedAt'>;

/** What readers call each kind of record when one cannot be searched. */
const CATEGORY_NAMES: Record<CategoryId, string> = {
  bills: 'bills',
  members: 'members of Congress',
  judges: 'federal judges',
  cases: 'Supreme Court cases',
  oiraRules: 'federal rules',
  faraPrincipals: 'foreign agent registrations',
  orgs527: '527 political groups',
  hearings: 'congressional hearings',
  drugs: 'Medicare drugs',
  executiveOrders: 'executive orders',
  gaoRecs: 'GAO reports',
};

const BILL_COLUMNS = [
  'bill_id', 'congress', 'bill_type', 'bill_number', 'title', 'policy_area',
  'sponsor_full_name', 'latest_action_date', 'public_law_number',
];
/** Bill titles are searched in a sample only. Any bill can be found by its number. */
const BILL_TITLE_SAMPLE_ROWS = 2_500;
/** The table starts with the newest bills. `newestBy` lets the reader check which end is newest. */
const NEWEST_BILLS = { fromHead: true, newestBy: 'latest_action_date' };

export interface LoadedSearchIndex {
  records: ExtendedSearchIndex;
  /** Lowercase whole-word text per record, in the same order as `records`. */
  text: Record<CategoryId, string[]>;
  /** Kinds of record whose table could not be read. */
  failed: CategoryId[];
  /** True when a table failed and an earlier copy, or nothing, stands in for it. */
  incomplete: boolean;
  billCoverage: { searched: number; total: number };
}

export interface ExtendedSearchResult {
  matches: RankableSearchMatch[];
  /** Further matches, shown after the ranked ones. */
  more: RankableSearchMatch[];
  /** Every record that matched, by record key, with its type label. Includes ones not listed. */
  found: Map<string, string>;
  /** Plain sentences about what this search could not cover. */
  coverageNotes: string[];
}

function newestFirst<T>(rows: T[], dateOf: (row: T) => string): T[] {
  return [...rows].sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
}

/** Text with a space on both sides so whole words and word starts can be tested quickly. */
function toMatchText(text: string): string {
  return ` ${normalizeAliasKey(text)} `;
}

export function buildSearchIndex(
  records: ExtendedSearchIndex,
  failed: CategoryId[],
  totalBills: number,
  incomplete = failed.length > 0
): LoadedSearchIndex {
  const ordered: ExtendedSearchIndex = {
    ...records,
    bills: newestFirst(records.bills, (b) => b.latestDate),
    members: newestFirst(records.members, (m) => m.end),
    oiraRules: newestFirst(records.oiraRules, (r) => r.receivedDate),
    hearings: newestFirst(records.hearings, (h) => h.date),
    executiveOrders: newestFirst(records.executiveOrders, (eo) => eo.signingDate),
    gaoRecs: newestFirst(records.gaoRecs, (g) => g.date),
    drugs: [...records.drugs].sort((a, b) => b.spending - a.spending),
  };
  const categories = Object.keys(CATEGORY_NAMES) as CategoryId[];
  const text = Object.fromEntries(
    categories.map((id) => [id, ordered[id].map((r: { searchText: string }) => toMatchText(r.searchText))])
  ) as Record<CategoryId, string[]>;
  return {
    records: ordered,
    text,
    failed,
    incomplete,
    billCoverage: { searched: records.bills.length, total: totalBills },
  };
}

/** The last post of each judge. Without it judges are still found, only described in less detail. */
async function readJudgePosts(manifest: ExtendedManifestView): Promise<Map<string, string>> {
  try {
    const [appointments, terms, courts] = await Promise.all([
      readFullTableColumns<Row>(manifest, 'fjc_appointments', ['nid', 'service_ordinal', 'court_label_id', 'appointment_title_raw']),
      readFullTableColumns<Row>(manifest, 'fjc_service_terms', ['nid', 'service_ordinal', 'termination_date']),
      readFullTableColumns<Row>(manifest, 'fjc_courts', ['court_label_id', 'court_name_raw']),
    ]);
    return latestJudgePosts(appointments.rows, terms.rows, courts.rows);
  } catch (err) {
    logDegradedRead('extendedSearch', 'judge posts', err);
    return new Map();
  }
}

async function loadSearchIndex(previous: LoadedSearchIndex | null): Promise<LoadedSearchIndex> {
  const manifest = await getLiveManifest();
  const failed: CategoryId[] = [];
  let incomplete = false;

  const load = async <K extends CategoryId>(
    category: K,
    read: () => Promise<{ rows: Row[] }>,
    map: (rows: Row[]) => ExtendedSearchIndex[K]
  ): Promise<ExtendedSearchIndex[K]> => {
    try {
      return map((await read()).rows);
    } catch (err) {
      logDegradedRead('extendedSearch', category, err);
      incomplete = true;
      // An earlier copy of this table is better than an empty category.
      if (previous && !previous.failed.includes(category)) return previous.records[category];
      failed.push(category);
      return [] as unknown as ExtendedSearchIndex[K];
    }
  };
  const all = (table: string, columns: string[]) => () => readFullTableColumns<Row>(manifest, table, columns);

  const judgePosts = await readJudgePosts(manifest);
  const [bills, members, judges, cases, oiraRules, faraPrincipals, orgs527, hearings, drugs, executiveOrders, gaoRecs] =
    await Promise.all([
      load(
        'bills',
        () => readBoundedParquetSlice(manifest, 'congress_bills', BILL_COLUMNS, BILL_TITLE_SAMPLE_ROWS, BILL_TITLE_SAMPLE_ROWS, NEWEST_BILLS),
        mapBillSearchRows
      ),
      load('members', all('members', ['bioguide_id', 'name_official_full', 'name_first', 'name_last', 'first_term_start', 'last_term_end']), mapMemberSearchRows),
      load('judges', all('fjc_judges', ['nid', 'first_name', 'middle_name_raw', 'last_name', 'suffix_raw', 'birth_year_raw']), (rows) => mapJudgeSearchRows(rows, judgePosts)),
      load('cases', all('scdb_cases', ['case_id', 'case_name', 'term', 'us_cite', 'maj_votes', 'min_votes']), mapCaseSearchRows),
      load('oiraRules', all('oira_reviews', ['rin', 'agency_name', 'agency_code', 'title', 'stage', 'received_date']), mapOiraSearchRows),
      load('faraPrincipals', all('fara_foreign_principals', ['registration_number', 'principal_name', 'country', 'relationship_status']), mapFaraSearchRows),
      load('orgs527', all('irs527_form8871', ['ein', 'organization_name', 'mailing_address_state', 'established_date']), mapOrg527SearchRows),
      load('hearings', all('hearing_transcripts', ['package_id', 'title', 'chamber', 'congress', 'held_date', 'date_issued', 'last_modified']), mapHearingSearchRows),
      load('drugs', all('cms_part_d_drug_spending', ['brand_name', 'generic_name', 'manufacturer_name', 'total_spending_usd', 'benefit_year', 'aggregation_level']), mapDrugSearchRows),
      load('executiveOrders', all('executive_order_observations', ['executive_order_number', 'document_number', 'title', 'president_name', 'signing_date', 'publication_date']), mapExecutiveOrderSearchRows),
      load('gaoRecs', all('gao_recommendations', ['publication_number', 'publication_title', 'agency', 'status', 'listed_open', 'publication_date']), mapGaoSearchRows),
    ]);

  return buildSearchIndex(
    { fetchedAt: Date.now(), bills, members, judges, cases, oiraRules, faraPrincipals, orgs527, hearings, drugs, executiveOrders, gaoRecs },
    failed,
    manifest.byTableName.congress_bills?.rowCount ?? 0,
    incomplete
  );
}

const SEARCH_INDEX = new RefreshingSnapshot<LoadedSearchIndex>({
  ttlMs: GRAPH_CACHE_TTL_MS,
  retryMs: GRAPH_RETRY_MS,
  load: ({ previous }) => loadSearchIndex(previous),
  isPartial: (index) => index.incomplete,
  onError: (err) => logDegradedRead('extendedSearch', 'index', err),
});

async function getExtendedSearchIndex(): Promise<LoadedSearchIndex> {
  return (await SEARCH_INDEX.get()).value;
}

/** Congress numbers to try for a bill number, up to the one after the current Congress. */
export function candidateCongresses(today: Date): number[] {
  const current = Math.floor((today.getUTCFullYear() - 1789) / 2) + 1;
  return Array.from({ length: current + 1 }, (_, i) => i + 1);
}

function shorten(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 3)}…` : text;
}

function joinDetails(...parts: (string | false | undefined)[]): string {
  return parts.filter(Boolean).join(' · ');
}

function formatCongress(congress: string): string {
  const number = Number(congress);
  return number > 0 ? formatCongressFilter(number) : '';
}

const toMatch: { [K in CategoryId]: (record: ExtendedSearchIndex[K][number]) => RankableSearchMatch } = {
  members: (m) => {
    const today = new Date().toISOString().slice(0, 10);
    const serviceYears = describeServiceYears(m.start, m.end, today);
    return {
      key: m.bioguideId,
      archetype: 'member-of-congress',
      archetypeLabel: 'Member of Congress',
      engineGroup: 'people',
      title: m.name,
      subtitle: serviceYears,
      catalog: 'spicygov',
      rank: { bioguide: m.bioguideId, currentlyServing: m.end > today, serviceYears },
    };
  },
  judges: (j) => ({
    key: j.nid,
    archetype: 'federal-judge',
    archetypeLabel: 'Federal judge',
    engineGroup: 'people',
    title: j.name,
    subtitle: joinDetails(j.post || 'Federal Judicial Center Directory', j.birthYear && `Born ${j.birthYear}`),
    catalog: 'spicygov',
  }),
  bills: (b) => ({
    key: b.billId,
    archetype: 'bill-diff',
    archetypeLabel: 'Congressional bill',
    engineGroup: 'legal-policy',
    title: `${b.code}: ${shorten(b.title, 92)}`,
    subtitle: joinDetails(formatCongress(b.congress), b.policyArea, b.sponsor && `Sponsor: ${b.sponsor}`),
    catalog: 'spicygov',
    rank: { congress: Number(b.congress) || 0, ...(b.publicLaw ? { publicLaw: b.publicLaw } : {}) },
  }),
  cases: (c) => ({
    key: c.caseId,
    archetype: 'court-case',
    archetypeLabel: 'Supreme Court case',
    engineGroup: 'legal-policy',
    title: c.name,
    subtitle: joinDetails(
      c.term && `${c.term} term`,
      c.usCite,
      c.majVotes && c.minVotes && `${c.majVotes}-${c.minVotes} decision`
    ),
    catalog: 'spicygov',
  }),
  oiraRules: (r) => ({
    key: r.rin,
    archetype: 'federal-rule',
    archetypeLabel: 'Federal rule (OIRA)',
    engineGroup: 'legal-policy',
    title: shorten(r.title, 96),
    subtitle: joinDetails(r.agency, `RIN ${r.rin}`, r.stage),
    catalog: 'spicygov',
  }),
  executiveOrders: (eo) => ({
    key: eo.eoNumber || eo.docNumber,
    archetype: 'executive-order',
    archetypeLabel: 'Executive order',
    engineGroup: 'legal-policy',
    title: eo.eoNumber ? `Executive Order ${eo.eoNumber}: ${eo.title}` : eo.title,
    subtitle: joinDetails(eo.president, eo.signingDate && `Signed ${eo.signingDate}`),
    catalog: 'spicygov',
  }),
  faraPrincipals: (fp) => ({
    key: `${fp.regNum}::${fp.filedName}`,
    archetype: 'foreign-principal',
    archetypeLabel: 'Foreign client (FARA registry)',
    engineGroup: 'organizations',
    title: fp.name,
    subtitle: joinDetails(
      fp.country,
      fp.registrationCount === 1
        ? `Justice Department registration ${fp.regNum}`
        : `${fp.registrationCount} Justice Department registrations`,
      fp.ended && 'Ended'
    ),
    catalog: 'spicygov',
  }),
  orgs527: (org) => ({
    key: org.ein,
    archetype: 'nonprofit-527',
    archetypeLabel: 'Political organization (IRS 527)',
    engineGroup: 'organizations',
    title: org.name,
    subtitle: joinDetails(`EIN ${org.ein}`, org.state, org.established && `Established ${org.established}`),
    catalog: 'spicygov',
  }),
  hearings: (h) => ({
    key: h.packageId,
    archetype: 'hearing-video',
    archetypeLabel: 'Congressional hearing',
    engineGroup: 'legal-policy',
    title: shorten(h.title, 96),
    subtitle: joinDetails(
      h.chamber && h.chamber.charAt(0).toUpperCase() + h.chamber.slice(1).toLowerCase(),
      formatCongress(h.congress),
      h.date
    ),
    catalog: 'spicygov',
  }),
  drugs: (d) => ({
    key: d.key,
    archetype: 'atlas-concept',
    archetypeLabel: 'Medicare Part D drug',
    engineGroup: 'legal-policy',
    title: d.generic ? `${d.brand} (${d.generic})` : d.brand,
    subtitle: joinDetails(
      d.manufacturer,
      `${formatUsdCompact(d.spending)} Medicare Part D spending${d.year ? ` (${d.year})` : ''}`
    ),
    catalog: 'spicygov',
    externalUrl: buildDestinationHref({
      kind: 'dashboard',
      insightId: 'medicare-medicaid-drugs',
      explorer: { query: d.brand },
    }),
    externalLabel: 'Inspect in healthcare spending',
  }),
  gaoRecs: (g) => ({
    key: g.pubNum,
    archetype: 'federal-rule',
    archetypeLabel: 'GAO oversight report',
    engineGroup: 'legal-policy',
    title: `${g.pubNum}: ${shorten(g.title, 88)}`,
    subtitle: joinDetails(
      g.agencies.length > 2 ? `${g.agencies.length} agencies` : g.agencies.join(' and '),
      describeOpenRecommendations(g),
      g.date
    ),
    catalog: 'spicygov',
    externalUrl: `https://www.gao.gov/products/${encodeURIComponent(g.pubNum.toLowerCase())}`,
    externalLabel: 'Read on GAO.gov',
  }),
};

function describeOpenRecommendations(g: ExtendedSearchIndex['gaoRecs'][number]): string {
  if (g.openCount === 0) return 'No longer on GAO’s open recommendations list';
  const open = `${g.openCount} open ${g.openCount === 1 ? 'recommendation' : 'recommendations'}`;
  return g.partlyAddressedCount > 0 ? `${open} (${g.partlyAddressedCount} partly addressed)` : open;
}

function emptyResult(): ExtendedSearchResult {
  return { matches: [], more: [], found: new Map(), coverageNotes: [] };
}

function addMatches(result: ExtendedSearchResult, matches: RankableSearchMatch[], limit: number): void {
  for (const m of matches) result.found.set(searchRecordKey(m), m.archetypeLabel);
  result.matches.push(...matches.slice(0, limit));
  result.more.push(...matches.slice(limit, limit + MORE_PER_CATEGORY));
}

function describeFailures(failed: CategoryId[]): string[] {
  if (failed.length === 0) return [];
  const names = failed.map((id) => CATEGORY_NAMES[id]);
  const list =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return [`This search could not check ${list} just now. Try again in a minute.`];
}

function describeBillSearchLimit({ searched, total }: LoadedSearchIndex['billCoverage']): string[] {
  if (searched === 0 || searched >= total) return [];
  return [
    `Bill titles are only partly searchable: ${searched.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} bills were checked. Any bill can be found by its number, such as H.R. 1.`,
  ];
}

/** Further matches kept per kind of record, so short lists can be shown in full. */
const MORE_PER_CATEGORY = 40;

/** Matches listed per kind of record, in display order. Totals always count every match. */
const LISTED_PER_CATEGORY: [CategoryId, number][] = [
  ['members', 6],
  ['judges', 4],
  ['bills', 5],
  ['cases', 6],
  ['oiraRules', 4],
  ['executiveOrders', 3],
  ['faraPrincipals', 3],
  ['orgs527', 3],
  ['hearings', 3],
  ['drugs', 3],
  ['gaoRecs', 3],
];

type BillRecord = ExtendedSearchIndex['bills'][number];

/** 0 when the query is the whole title, 1 when the title starts with it, 2 when it has it as a phrase. */
function titleFit(title: string, normQ: string): number {
  const text = toMatchText(title).replace(/^ the /, ' ');
  if (text === ` ${normQ} `) return 0;
  if (text.startsWith(` ${normQ} `)) return 1;
  return text.includes(` ${normQ} `) ? 2 : 3;
}

/**
 * The engine's bills, then bills that only our own index found, such as by the start of a word.
 * A bill in both keeps our record, which also has its sponsor and policy area. The engine scores
 * dozens of short titles the same, so the closest titles come first, and the newest among those.
 */
function joinBills(
  normQ: string,
  engineBills: EngineBill[],
  ownHits: BillRecord[],
  ownBills: BillRecord[]
): BillRecord[] {
  const ownById = new Map(ownBills.map((b) => [b.billId, b]));
  const listed = new Set(engineBills.map((b) => b.billId));
  const ordered = [...engineBills].sort(
    (a, b) => titleFit(a.title, normQ) - titleFit(b.title, normQ) || Number(b.congress) - Number(a.congress)
  );
  return [
    ...ordered.map(
      (b) => ownById.get(b.billId) ?? { ...b, policyArea: '', sponsor: '', latestDate: '', publicLaw: '', searchText: '' }
    ),
    ...ownHits.filter((b) => !listed.has(b.billId)),
  ];
}

/**
 * Finds records in which every word of the query appears, as a word or the start of one.
 * `engineBills` is null when only our own bill titles were searched.
 */
export function searchIndexByWords(
  index: LoadedSearchIndex,
  rawQuery: string,
  engineBills: EngineBill[] | null = null
): ExtendedSearchResult {
  const result = emptyResult();
  const normQ = normalizeAliasKey(rawQuery);
  const terms = normQ.split(' ').filter((t) => t.length >= 2);
  if (terms.length === 0) return result;
  const patterns = terms.map((t) => (t.length <= 3 || /^\d+$/.test(t) ? ` ${t} ` : ` ${t}`));

  const engineIds = new Set(engineBills?.map((b) => b.billId));

  const collect = <K extends CategoryId>(category: K, limit: number) => {
    const records: ExtendedSearchIndex[K][number][] = index.records[category];
    const ownHits = records.filter((record, i) => {
      if (patterns.every((p) => index.text[category][i].includes(p))) {
        return !('rin' in record && isPlaceholderEntityKey(record.rin));
      }
      return category === 'members' && 'name' in record && matchesPersonNameWithNicknames(record.name, rawQuery);
    });
    const hits =
      category === 'bills' && engineBills
        ? (joinBills(normQ, engineBills, ownHits as BillRecord[], index.records.bills) as typeof ownHits)
        : ownHits;
    // Titles that begin with the query come first; the order above decides the rest.
    const matches = hits.map((record, place) => {
      const found = toMatch[category](record);
      const isOrdered = category === 'bills' && engineBills !== null;
      const match = isOrdered ? { ...found, rank: { ...found.rank, listPlace: place } } : found;
      const isCut = 'title' in record && match.title.endsWith('…');
      const isIn = (text: string) => patterns.every((p) => toMatchText(text).includes(p));
      // A long title is shortened for the list; say so when the words are in the part left out.
      if (isCut && isIn(record.title) && !isIn(match.title)) {
        return { ...match, matchReason: `Full title contains “${rawQuery.trim()}”` };
      }
      // The engine also finds other forms of a word, such as "treating" for "treatment".
      return category === 'bills' && engineIds.has(match.key) && !isIn(match.title)
        ? { ...match, matchReason: 'Title has a form of each word' }
        : match;
    });
    const leads = (m: RankableSearchMatch) => normalizeAliasKey(m.title).startsWith(normQ);
    addMatches(result, [...matches.filter(leads), ...matches.filter((m) => !leads(m))], limit);
  };
  for (const [category, limit] of LISTED_PER_CATEGORY) collect(category, limit);

  const listsBills = result.matches.some((m) => m.archetype === 'bill-diff');
  result.coverageNotes = [
    ...describeFailures(engineBills ? index.failed.filter((id) => id !== 'bills') : index.failed),
    ...(!engineBills && (listsBills || result.found.size === 0) ? describeBillSearchLimit(index.billCoverage) : []),
  ];
  return result;
}

type KeyedReader = (table: string, keyColumn: string, keys: string[], columns: string[]) => Promise<Row[]>;

async function readKeyedRows(table: string, keyColumn: string, keys: string[], columns: string[]): Promise<Row[]> {
  const manifest: ExtendedManifestView = await getLiveManifest();
  return (await readRowsByRowGroupKey<Row>(manifest, table, keyColumn, keys, columns)).rows;
}

/** Every bill with this number, from all Congresses, newest first. */
export async function findBillsByNumber(
  parsed: ParsedStructuredQuery,
  read: KeyedReader = readKeyedRows,
  today = new Date()
): Promise<ExtendedSearchResult> {
  const keys =
    parsed.kind === 'bill_key'
      ? [parsed.canonical.toLowerCase()]
      : candidateCongresses(today).map((c) => `${c}-${parsed.billChamber}-${parsed.billNumber}`);
  const result = emptyResult();
  try {
    const bills = mapBillSearchRows(await read('congress_bills', 'bill_id', keys, BILL_COLUMNS));
    bills.sort((a, b) => Number(b.congress) - Number(a.congress));
    const matches = bills.map((b) => ({ ...toMatch.bills(b), identifierMatched: parsed.canonical }));
    addMatches(result, matches, matches.length);
  } catch (err) {
    logDegradedRead('extendedSearch', 'congress_bills:keyed', err);
    result.coverageNotes = describeFailures(['bills']);
  }
  return result;
}

/** Looks up records by an official number. Returns null when the query is not one. */
async function searchByOfficialNumber(parsed: ParsedStructuredQuery): Promise<ExtendedSearchResult | null> {
  if (parsed.kind === 'bill_key' || parsed.kind === 'bill_number') return findBillsByNumber(parsed);

  const einDigits = parsed.kind === 'ein' ? parsed.canonical.replace(/\D/g, '') : '';
  const isRin = parsed.kind === 'rin';
  const isMember = parsed.kind === 'bioguide';
  const isLaw = parsed.kind === 'public_law';
  if (!einDigits && !isRin && !isMember && !isLaw) return null;

  const index = await getExtendedSearchIndex();
  const { bills, oiraRules, members, orgs527 } = index.records;
  const result = emptyResult();
  const matches: RankableSearchMatch[] = isRin
    ? oiraRules.filter((r) => r.rin.toUpperCase() === parsed.canonical).map(toMatch.oiraRules)
    : isMember
      ? members.filter((m) => m.bioguideId.toUpperCase() === parsed.canonical).map(toMatch.members)
      : isLaw
        ? bills.filter((b) => b.publicLaw === parsed.canonical).map(toMatch.bills)
      : orgs527.filter((o) => o.ein.replace(/\D/g, '') === einDigits).map(toMatch.orgs527);
  const identifierMatched = isLaw ? `Public Law ${parsed.canonical}` : parsed.canonical;
  addMatches(result, matches.map((m) => ({ ...m, identifierMatched })), matches.length);
  const category: CategoryId = isRin ? 'oiraRules' : isMember ? 'members' : isLaw ? 'bills' : 'orgs527';
  result.coverageNotes = describeFailures(index.failed.filter((id) => id === category));
  return result;
}

const UNSEARCHABLE_KINDS = new Set<ParsedStructuredQuery['kind']>(['empty', 'placeholder', 'zip', 'phone', 'sql_noise']);

const findEngineBills = engineBillSearchFromEnv();

/**
 * Searches bills, members, judges, Supreme Court cases, rules, executive orders,
 * FARA principals, 527 groups, hearings, Medicare drugs and GAO reports.
 */
export async function searchExtendedRecords(rawQuery: string): Promise<ExtendedSearchResult> {
  const trimmed = rawQuery.trim();
  const parsed = parseStructuredQuery(trimmed);
  if (trimmed.length < 2 || UNSEARCHABLE_KINDS.has(parsed.kind)) return emptyResult();
  const byNumber = await searchByOfficialNumber(parsed);
  if (byNumber) return byNumber;
  const [index, engineBills] = await Promise.all([getExtendedSearchIndex(), findEngineBills?.(trimmed) ?? null]);
  return searchIndexByWords(index, trimmed, engineBills);
}
