import { creditsOf, isPublicRecord, safeRecordTree } from './entities/publicRecords.ts';
/**
 * Live `ddk-search-graph-v2` search engine adapter backed by `https://ddk.spicygov.ai/api/search`.
 *
 * Wired in `src/main.tsx` via `provideSearchEngine()` so Node scripts (`check:search`)
 * stay deterministic offline by default. Normalizes both DDK Viewer envelopes (`results[]`
 * with `locator.primaryKey` and `publication_date`) and raw v2 worker envelopes (`rows[]`),
 * guards multi-catalog merges against single-catalog crowding, pins official-ID/alias/exact
 * static matches ahead of full-text hits, enforces a tight timeout + failure cooldown circuit
 * breaker for UX-54 latency, and degrades seamlessly to static 2-letter `siteSearch` shards.
 */
import { DDK_SEARCH_API_URL } from '../config/catalogUrls.ts';
import { ALL_ARCHETYPES } from '../data/archetypeRegistry.ts';
import type {
  LiveSearchMatch,
  MultiCatalogSearchResponse,
  SearchEngine,
} from '../types/entities.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import { isAllowedDdkEndpointUrl, readBoundedJson, strictBrowserFetch } from './api.ts';
import { isPlaceholderEntityKey } from './civicPrimitives.ts';
import { discardBody } from './ddkFetch.ts';
import { isPlainRecord } from './entities/transport.ts';
import {
  buildUnsupportedQueryMessage,
  normalizeAliasKey,
  parseStructuredQuery,
  VERIFIED_SEARCH_EXAMPLES,
} from './searchQuery.ts';
import { searchRecordKey, toPublicSearchMatch, type RankableSearchMatch } from './searchRanking.ts';
import { SEARCH_COVERAGE_NOTE, siteSearch } from './siteSearch.ts';
import { TtlCache } from './ttlCache.ts';

const MIN_QUERY_CHARS = 2;
const DEFAULT_LIVE_LIMIT = 48;
/** Keeps live remote attempts inside the UX-54 400 ms search box budget. */
export const DEFAULT_LIVE_TIMEOUT_MS = 350;
export const DEFAULT_FAILURE_COOLDOWN_MS = 30_000;
const DEFAULT_MAX_PER_CATALOG = 18;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const LIVE_CACHE_TTL_MS = 60 * 1000;
const LIVE_CACHE_MAX_ENTRIES = 64;
const CORPORATE_SUFFIX_RE = /\s+(?:inc|incorporated|corp|corporation|llc|llp|co|company|ltd)$/;

type SearchCatalog = LiveSearchMatch['catalog'];

interface DatasetRouteSpec {
  archetype: EntityArchetypeId;
  catalog: SearchCatalog;
  coverageLabel: string;
}

const ARCHETYPE_BY_ID = new Map(ALL_ARCHETYPES.map((spec) => [spec.id, spec]));

const DATASET_ROUTES: Readonly<Record<string, DatasetRouteSpec>> = {
  congress_bills: { archetype: 'bill-diff', catalog: 'spicygov', coverageLabel: 'bill titles' },
  bills: { archetype: 'bill-diff', catalog: 'spicygov', coverageLabel: 'bill titles' },
  scdb_cases: { archetype: 'court-case', catalog: 'spicygov', coverageLabel: 'court cases' },
  court_cases: { archetype: 'court-case', catalog: 'spicygov', coverageLabel: 'court cases' },
  hearing_transcripts: { archetype: 'hearing-video', catalog: 'congressional-tech', coverageLabel: 'hearings' },
  hearings: { archetype: 'hearing-video', catalog: 'congressional-tech', coverageLabel: 'hearings' },
  meetings: { archetype: 'hearing-video', catalog: 'congressional-tech', coverageLabel: 'hearings' },
  oira_reviews: { archetype: 'federal-rule', catalog: 'spicygov', coverageLabel: 'federal rules' },
  federal_register: { archetype: 'federal-rule', catalog: 'spicyregs', coverageLabel: 'federal rules' },
  'federal-register': { archetype: 'federal-rule', catalog: 'spicyregs', coverageLabel: 'federal rules' },
  executive_order_observations: { archetype: 'executive-order', catalog: 'spicygov', coverageLabel: 'executive orders' },
  executive_orders: { archetype: 'executive-order', catalog: 'spicygov', coverageLabel: 'executive orders' },
  members: { archetype: 'member-of-congress', catalog: 'congressional-tech', coverageLabel: 'entities' },
  committees: { archetype: 'congressional-committee', catalog: 'congressional-tech', coverageLabel: 'entities' },
  fjc_judges: { archetype: 'federal-judge', catalog: 'spicyentities', coverageLabel: 'entities' },
  entities: { archetype: 'corporate-family', catalog: 'spicyentities', coverageLabel: 'entities' },
  organizations: { archetype: 'corporate-family', catalog: 'spicyentities', coverageLabel: 'entities' },
  'agency-registry-organizations': { archetype: 'federal-agency', catalog: 'refspec', coverageLabel: 'entities' },
  'agency-projection': { archetype: 'federal-agency', catalog: 'refspec', coverageLabel: 'entities' },
  'usc-popular-names': { archetype: 'popular-act', catalog: 'refspec', coverageLabel: 'named laws' },
  popular_acts: { archetype: 'popular-act', catalog: 'refspec', coverageLabel: 'named laws' },
  'atlas-concepts': { archetype: 'atlas-concept', catalog: 'refspec', coverageLabel: 'policy topics' },
  gao_reports: { archetype: 'gao-report', catalog: 'spicygov', coverageLabel: 'GAO reports' },
  crs_reports: { archetype: 'crs-report', catalog: 'spicygov', coverageLabel: 'CRS reports' },
  dockets: { archetype: 'docket', catalog: 'spicyregs', coverageLabel: 'rulemaking dockets' },
  fara_foreign_principals: { archetype: 'foreign-principal', catalog: 'spicygov', coverageLabel: 'foreign clients' },
  fec_committees: { archetype: 'pac-committee', catalog: 'spicygov', coverageLabel: 'political committees' },
  irs527_form8871: { archetype: 'nonprofit-527', catalog: 'spicygov', coverageLabel: 'nonprofits' },
  nonprofits: { archetype: 'nonprofit', catalog: 'spicygov', coverageLabel: 'nonprofits' },
  roll_call_votes: { archetype: 'roll-call-vote', catalog: 'spicygov', coverageLabel: 'votes' },
  nominations: { archetype: 'nomination', catalog: 'spicygov', coverageLabel: 'nominations' },
  amendments: { archetype: 'amendment', catalog: 'spicygov', coverageLabel: 'amendments' },
  fcc_proceedings: { archetype: 'fcc-proceeding', catalog: 'spicygov', coverageLabel: 'FCC proceedings' },
  gao_decisions: { archetype: 'gao-decision', catalog: 'spicygov', coverageLabel: 'GAO decisions' },
  grant_opportunities: { archetype: 'grant-opportunity', catalog: 'spicygov', coverageLabel: 'grants' },
  cfr_parts: { archetype: 'cfr-part', catalog: 'refspec', coverageLabel: 'CFR parts' },
  sanctions: { archetype: 'sanction', catalog: 'spicygov', coverageLabel: 'sanctions' },
  agency_lawsuits: { archetype: 'agency-lawsuit', catalog: 'spicygov', coverageLabel: 'lawsuits' },
};

const VALID_CATALOGS: ReadonlySet<string> = new Set([
  'spicygov',
  'spicyentities',
  'refspec',
  'congressional-tech',
  'spicyregs',
  'curated',
]);

export interface DdkSearchRowCandidate {
  match: RankableSearchMatch;
  score: number;
  coverageLabel: string;
}

export interface DdkSearchEngineOptions {
  endpointUrl?: string;
  catalogIds?: string;
  timeoutMs?: number;
  cooldownMs?: number;
  limit?: number;
  maxPerCatalog?: number;
  fetchImpl?: typeof fetch;
  fallback?: SearchEngine;
  useCache?: boolean;
  allowLocalHttp?: boolean;
  now?: () => number;
}

export const isAllowedSearchEndpointUrl = isAllowedDdkEndpointUrl;

function normalizeCatalogName(raw: unknown, fallback: SearchCatalog): SearchCatalog {
  if (typeof raw !== 'string') return fallback;
  const low = raw.trim().toLowerCase().replace(/^urn:([^:]+):.*$/, '$1');
  if (low === 'spicy-regs') return 'spicyregs';
  return VALID_CATALOGS.has(low) ? (low as SearchCatalog) : fallback;
}

function resolveEntityArchetype(dataset: string, key: string): DatasetRouteSpec | null {
  const norm = dataset.trim().toLowerCase();
  const route = DATASET_ROUTES[norm];
  if (!route) return null;
  if (route.archetype === 'corporate-family') {
    if (key.startsWith('person:') || key.startsWith('ref_person:')) {
      return { archetype: 'executive-official', catalog: 'spicyentities', coverageLabel: 'entities' };
    }
    if (key.startsWith('gov_unit:')) {
      return { archetype: 'federal-agency', catalog: 'spicyentities', coverageLabel: 'entities' };
    }
  }
  return route;
}

function joinKeyParts(parts: readonly unknown[]): string {
  return parts
    .filter((part): part is string | number => typeof part === 'string' || typeof part === 'number')
    .map((part) => String(part).trim())
    .filter(Boolean)
    .join('::');
}

function extractKeyText(row: Record<string, unknown>, locator: Record<string, unknown> | null): string {
  const rawKey = row.key;
  if (typeof rawKey === 'string' && rawKey.trim()) return rawKey.trim();
  if (Array.isArray(rawKey)) {
    const joined = joinKeyParts(rawKey);
    if (joined) return joined;
  }
  if (locator && isPlainRecord(locator.primaryKey)) {
    const joined = joinKeyParts(Object.values(locator.primaryKey));
    if (joined) return joined;
  }
  if (typeof row.record_id === 'string' && row.record_id.trim()) return row.record_id.trim();
  if (typeof row.id === 'string' && row.id.trim()) return row.id.trim();
  return '';
}

function extractSnippetText(row: Record<string, unknown>): string {
  if (typeof row.subtitle === 'string' && row.subtitle.trim()) return row.subtitle.trim();
  if (isPlainRecord(row.snippet) && typeof row.snippet.text === 'string') return row.snippet.text.trim();
  if (typeof row.snippet === 'string') return row.snippet.trim();
  return '';
}

function formatSnippetSubtitle(raw: string, archetypeLabel: string, dateText: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  const capped = clean.length > 160 ? `${clean.slice(0, 157).trimEnd()}…` : clean;
  if (capped && dateText && !capped.includes(dateText)) return `${dateText} · ${capped}`;
  return capped || dateText || archetypeLabel;
}

/**
 * Turns a DDK `/api/search` response (Viewer `results[]` with `locator.primaryKey` and
 * `publication_date`, or raw worker `rows[]`) into deduplicated, route-verified match candidates.
 */
export function normalizeDdkSearchResponse(
  payload: unknown,
  fallbackCatalog: SearchCatalog = 'spicygov'
): { candidates: DdkSearchRowCandidate[]; coverageLabels: string[]; degraded: boolean; withheld?: Set<string> } {
  if (!isPlainRecord(payload)) return { candidates: [], coverageLabels: [], degraded: false };
  const rawList = Array.isArray(payload.results)
    ? payload.results
    : Array.isArray(payload.rows)
      ? payload.rows
      : [];
  const publicResponse = isPublicRecord(payload);
  const topCatalog = normalizeCatalogName(payload.catalog, fallbackCatalog);
  const skipped = Array.isArray(payload.skippedCatalogs) && payload.skippedCatalogs.length > 0;
  const degraded = Boolean(payload.degraded || payload.unread || skipped);
  const candidates: DdkSearchRowCandidate[] = [];
  const coverage = new Set<string>();
  const withheld = new Set<string>();

  for (let i = 0; i < rawList.length; i++) {
    const row = rawList[i];
    if (!isPlainRecord(row)) continue;
    const locator = isPlainRecord(row.locator) ? row.locator : null;
    const dataset =
      typeof locator?.dataset === 'string'
        ? locator.dataset
        : typeof row.dataset === 'string'
          ? row.dataset
          : typeof row.collection === 'string'
            ? row.collection
            : '';
    const key = extractKeyText(row, locator);
    if (!dataset || !key || isPlaceholderEntityKey(key)) continue;

    if (!publicResponse || !safeRecordTree(row)) {
      withheld.add(key);
      continue;
    }
    const route = resolveEntityArchetype(dataset, key);
    if (!route) continue;
    const spec = ARCHETYPE_BY_ID.get(route.archetype);
    if (!spec) continue;

    const title =
      typeof row.title === 'string' && row.title.trim()
        ? row.title.trim()
        : typeof row.name === 'string' && row.name.trim()
          ? row.name.trim()
          : '';
    if (!title) continue;

    const dateText =
      typeof row.publication_date === 'string'
        ? row.publication_date.trim()
        : typeof row.date === 'string'
          ? row.date.trim()
          : '';
    const catalog = normalizeCatalogName(
      locator?.catalogId ?? row.catalog ?? row.catalogId,
      route.catalog || topCatalog
    );
    const rawScore =
      typeof row.score === 'number' && Number.isFinite(row.score)
        ? row.score
        : Math.max(0, 1 - i / Math.max(rawList.length, 1));
    const subtitle = formatSnippetSubtitle(extractSnippetText(row), spec.label, dateText);
    const matchReason =
      isPlainRecord(row.snippet) && typeof row.snippet.text === 'string'
        ? 'Matched text in public records'
        : 'Matched live public records';

    const credits = creditsOf(row, payload.attr_groups);
    coverage.add(route.coverageLabel);
    candidates.push({
      score: rawScore,
      coverageLabel: route.coverageLabel,
      match: {
        key,
        archetype: spec.id,
        archetypeLabel: spec.label,
        engineGroup: spec.engineGroup,
        title,
        subtitle,
        catalog,
        matchReason,
        ...(credits.length && { credits }),
        rank: { listPlace: i },
      },
    });
  }

  return { candidates: candidates.filter(({ match }) => !withheld.has(match.key)), coverageLabels: [...coverage], degraded,
    ...(withheld.size && { withheld }) };
}

function isPinnedFallbackMatch(match: LiveSearchMatch, normQ: string): boolean {
  if (match.identifierMatched || match.aliasNote) return true;
  if (!normQ) return false;
  const titleNorm = normalizeAliasKey(match.title);
  if (titleNorm === normQ) return true;
  const base = titleNorm.replace(/^the\s+/, '').replace(CORPORATE_SUFFIX_RE, '').trim();
  return base === normQ;
}

/**
 * Merges static fallback matches with live DDK hits without letting one high-volume
 * catalog drown out smaller catalogs or displacing official-ID, alias, or exact-name hits.
 */
export function mergeSearchMatchesSafely(
  fallbackMatches: readonly LiveSearchMatch[],
  liveCandidates: readonly DdkSearchRowCandidate[],
  options: { limit?: number; maxPerCatalog?: number; query?: string } = {}
): LiveSearchMatch[] {
  const limit = Math.max(1, options.limit ?? DEFAULT_LIVE_LIMIT);
  const maxPerCatalog = Math.max(4, options.maxPerCatalog ?? DEFAULT_MAX_PER_CATALOG);
  const normQ = options.query ? normalizeAliasKey(options.query) : '';
  const seen = new Set<string>();
  const merged: LiveSearchMatch[] = [];
  const catalogCounts = new Map<string, number>();

  const activeCredits = new Map(liveCandidates.flatMap(({ match }) => match.credits?.length ? [[match.key, match.credits] as const] : []));
  const pushIfNew = (match: LiveSearchMatch, enforceCap: boolean): boolean => {
    if (!safeRecordTree(match)) return false;
    const recKey = searchRecordKey(match);
    if (seen.has(recKey)) return false;
    if (enforceCap) {
      const count = catalogCounts.get(match.catalog) ?? 0;
      if (count >= maxPerCatalog) return false;
      catalogCounts.set(match.catalog, count + 1);
    } else {
      catalogCounts.set(match.catalog, (catalogCounts.get(match.catalog) ?? 0) + 1);
    }
    seen.add(recKey);
    const credits = activeCredits.get(match.key);
    merged.push(credits ? { ...match, credits } : match);
    return true;
  };

  const pinnedFallback = fallbackMatches.filter((m) => isPinnedFallbackMatch(m, normQ));
  const restFallback = fallbackMatches.filter((m) => !isPinnedFallbackMatch(m, normQ));
  for (const m of pinnedFallback) {
    if (merged.length >= limit) break;
    pushIfNew(m, false);
  }

  const byCatalog = new Map<string, DdkSearchRowCandidate[]>();
  const sortedLive = [...liveCandidates].sort(
    (a, b) => b.score - a.score || (a.match.rank?.listPlace ?? 0) - (b.match.rank?.listPlace ?? 0)
  );
  for (const item of sortedLive) {
    const bucket = byCatalog.get(item.match.catalog) ?? [];
    bucket.push(item);
    byCatalog.set(item.match.catalog, bucket);
  }
  const queues = [...byCatalog.entries()]
    .sort((a, b) => (b[1][0]?.score ?? 0) - (a[1][0]?.score ?? 0))
    .map(([, items]) => items);

  let progressed = true;
  for (let round = 0; progressed && merged.length < limit; round++) {
    progressed = false;
    for (const queue of queues) {
      if (merged.length >= limit) break;
      const item = queue[round];
      if (!item) continue;
      progressed = true;
      pushIfNew(toPublicSearchMatch(item.match), true);
    }
  }

  for (const m of restFallback) {
    if (merged.length >= limit) break;
    pushIfNew(m, false);
  }
  for (const item of sortedLive) {
    if (merged.length >= limit) break;
    pushIfNew(toPublicSearchMatch(item.match), false);
  }
  return merged;
}

/** Builds a plain-English coverage line describing which live record kinds answered. */
export function buildLiveCoverageNote(coverageLabels: readonly string[], degraded: boolean): string {
  const ordered = ['bill titles', 'court cases', 'hearings', 'entities', 'federal rules', 'named laws'];
  const extra = coverageLabels.filter((label) => !ordered.includes(label)).sort();
  const included = [...ordered.filter((label) => coverageLabels.includes(label)), ...extra];
  if (included.length === 0) return SEARCH_COVERAGE_NOTE;
  const listText =
    included.length === 1
      ? included[0]
      : `${included.slice(0, -1).join(', ')} and ${included[included.length - 1]}`;
  const partial = degraded ? ' Some sources answered only in part.' : '';
  return `Live search included ${listText}, along with official numbers, agencies, committees, lawmakers, judges, named laws and organizations.${partial}`;
}

export function createDdkSearchEngine(options: DdkSearchEngineOptions = {}): SearchEngine {
  const endpointUrl = options.endpointUrl ?? DDK_SEARCH_API_URL;
  const allowLocalHttp = options.allowLocalHttp ?? false;
  const catalogIds = options.catalogIds ?? 'all';
  const timeoutMs = options.timeoutMs ?? DEFAULT_LIVE_TIMEOUT_MS;
  const cooldownMs = options.cooldownMs ?? DEFAULT_FAILURE_COOLDOWN_MS;
  const limit = options.limit ?? DEFAULT_LIVE_LIMIT;
  const maxPerCatalog = options.maxPerCatalog ?? DEFAULT_MAX_PER_CATALOG;
  const fetchImpl = options.fetchImpl;
  const fallback = options.fallback ?? siteSearch;
  const now = options.now ?? (() => Date.now());
  const cache =
    options.useCache === false
      ? null
      : new TtlCache<ReturnType<typeof normalizeDdkSearchResponse>>({
          ttlMs: LIVE_CACHE_TTL_MS,
          maxEntries: LIVE_CACHE_MAX_ENTRIES,
        });
  let cooldownUntil = 0;

  const fetchLive = async (query: string, exact: boolean) => {
    if (!isAllowedSearchEndpointUrl(endpointUrl, allowLocalHttp)) {
      throw new Error('Disallowed live search endpoint URL.');
    }
    const target = new URL(endpointUrl);
    target.searchParams.set('catalogIds', catalogIds);
    target.searchParams.set('q', query);
    target.searchParams.set('limit', String(limit));
    target.searchParams.set('page', '1');
    if (exact) target.searchParams.set('searchMode', 'literal');
    const res = await strictBrowserFetch(
      target.href,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      },
      fetchImpl
    );
    if (res.redirected || (res.status >= 300 && res.status < 400)) {
      await discardBody(res);
      throw new Error('Live search redirected unexpectedly.');
    }
    if (!res.ok) {
      await discardBody(res);
      throw new Error(`HTTP ${res.status}`);
    }
    const payload = await readBoundedJson(res, MAX_RESPONSE_BYTES, 'Live search response');
    return normalizeDdkSearchResponse(payload);
  };

  return {
    async search(rawQuery, searchOptions): Promise<MultiCatalogSearchResponse> {
      const query = rawQuery.trim();
      const exact = Boolean(searchOptions?.exact);
      if (query.length < MIN_QUERY_CHARS || buildUnsupportedQueryMessage(parseStructuredQuery(query))) {
        const local = await fallback.search(rawQuery, { exact });
        return { ...local, matches: local.matches.filter(safeRecordTree) };
      }

      const fallbackPromise = fallback.search(rawQuery, { exact });
      let live: ReturnType<typeof normalizeDdkSearchResponse> | null = null;
      if (now() >= cooldownUntil) {
        const startedAt = now();
        try {
          const cacheKey = `${catalogIds}:${exact ? 'exact' : 'std'}:${query.toLowerCase()}`;
          live = cache
            ? await cache.getOrLoad(cacheKey, () => fetchLive(query, exact))
            : await fetchLive(query, exact);
        } catch (err) {
          cooldownUntil = now() + cooldownMs;
          console.warn('[ddkSearchEngine] live search unavailable, using built-in index', {
            source: 'ddk-search-graph-v2',
            op: 'search',
            durationMs: now() - startedAt,
            errorClass: err instanceof Error ? err.name : 'UnknownError',
          });
        }
      }

      const fallbackResult = await fallbackPromise;
      const local = { ...fallbackResult, matches: fallbackResult.matches.filter((m) =>
        safeRecordTree(m) && !live?.withheld?.has(m.key) && !m.groupedSamRegistrations?.some((item) => live?.withheld?.has(item.key))) };
      if (!live || live.candidates.length === 0) return local;

      const matches = mergeSearchMatchesSafely(local.matches, live.candidates, {
        limit,
        maxPerCatalog,
        query,
      });
      const keepLocalNote = Boolean(local.correction || local.nameAnswers?.length);
      const aliasNote = keepLocalNote
        ? local.aliasNote
        : buildLiveCoverageNote(live.coverageLabels, live.degraded);
      const { aliasNote: _dropped, ...localWithoutNote } = local;
      return {
        ...localWithoutNote,
        query,
        matches,
        ...(aliasNote ? { aliasNote } : {}),
        suggestedExamples: local.suggestedExamples ?? [...VERIFIED_SEARCH_EXAMPLES],
      };
    },
  };
}

export const ddkSearchEngine: SearchEngine = createDdkSearchEngine();
