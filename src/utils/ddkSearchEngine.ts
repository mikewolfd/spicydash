/**
 * Live `ddk-search-graph-v2` search engine adapter backed by `https://ddk.spicygov.ai/api/search`.
 *
 * Queries the federated DDK search service when available, normalizes records into
 * SpicyGov's `MultiCatalogSearchResponse` contract, guards multi-catalog merges against
 * single-catalog crowding, and degrades cleanly to the static 2-letter `siteSearch`
 * index whenever the remote endpoint is offline, slow, or returns unusable data.
 */
import { DDK_SEARCH_API_URL } from '../config/catalogUrls.ts';
import { ALL_ARCHETYPES } from '../data/archetypeRegistry.ts';
import type {
  LiveSearchMatch,
  MultiCatalogSearchResponse,
  SearchEngine,
} from '../types/entities.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import { strictBrowserFetch } from './api.ts';
import { isPlaceholderEntityKey } from './civicPrimitives.ts';
import { discardBody } from './ddkFetch.ts';
import { buildUnsupportedQueryMessage, parseStructuredQuery, VERIFIED_SEARCH_EXAMPLES } from './searchQuery.ts';
import { searchRecordKey, toPublicSearchMatch, type RankableSearchMatch } from './searchRanking.ts';
import { isPlainRecord } from './entities/transport.ts';
import { SEARCH_COVERAGE_NOTE, siteSearch } from './siteSearch.ts';
import { TtlCache } from './ttlCache.ts';

const MIN_QUERY_CHARS = 2;
const DEFAULT_LIVE_LIMIT = 48;
const DEFAULT_LIVE_TIMEOUT_MS = 2_500;
const DEFAULT_MAX_PER_CATALOG = 18;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const LIVE_CACHE_TTL_MS = 60 * 1000;
const LIVE_CACHE_MAX_ENTRIES = 64;

type SearchCatalog = LiveSearchMatch['catalog'];

interface DatasetRouteSpec {
  archetype: EntityArchetypeId;
  catalog: SearchCatalog;
  coverageLabel: string;
}

const ARCHETYPE_BY_ID = new Map(ALL_ARCHETYPES.map((spec) => [spec.id, spec]));

const DATASET_ROUTES: Readonly<Record<string, DatasetRouteSpec>> = {
  'congress_bills': { archetype: 'bill-diff', catalog: 'spicygov', coverageLabel: 'bill titles' },
  'bills': { archetype: 'bill-diff', catalog: 'spicygov', coverageLabel: 'bill titles' },
  'scdb_cases': { archetype: 'court-case', catalog: 'spicygov', coverageLabel: 'court cases' },
  'court_cases': { archetype: 'court-case', catalog: 'spicygov', coverageLabel: 'court cases' },
  'hearing_transcripts': { archetype: 'hearing-video', catalog: 'congressional-tech', coverageLabel: 'hearings' },
  'hearings': { archetype: 'hearing-video', catalog: 'congressional-tech', coverageLabel: 'hearings' },
  'meetings': { archetype: 'hearing-video', catalog: 'congressional-tech', coverageLabel: 'hearings' },
  'oira_reviews': { archetype: 'federal-rule', catalog: 'spicygov', coverageLabel: 'federal rules' },
  'federal_register': { archetype: 'federal-rule', catalog: 'spicyregs', coverageLabel: 'federal rules' },
  'federal-register': { archetype: 'federal-rule', catalog: 'spicyregs', coverageLabel: 'federal rules' },
  'executive_order_observations': { archetype: 'executive-order', catalog: 'spicygov', coverageLabel: 'executive orders' },
  'executive_orders': { archetype: 'executive-order', catalog: 'spicygov', coverageLabel: 'executive orders' },
  'members': { archetype: 'member-of-congress', catalog: 'congressional-tech', coverageLabel: 'entities' },
  'committees': { archetype: 'congressional-committee', catalog: 'congressional-tech', coverageLabel: 'entities' },
  'fjc_judges': { archetype: 'federal-judge', catalog: 'spicyentities', coverageLabel: 'entities' },
  'entities': { archetype: 'corporate-family', catalog: 'spicyentities', coverageLabel: 'entities' },
  'organizations': { archetype: 'corporate-family', catalog: 'spicyentities', coverageLabel: 'entities' },
  'agency-registry-organizations': { archetype: 'federal-agency', catalog: 'refspec', coverageLabel: 'entities' },
  'agency-projection': { archetype: 'federal-agency', catalog: 'refspec', coverageLabel: 'entities' },
  'usc-popular-names': { archetype: 'popular-act', catalog: 'refspec', coverageLabel: 'named laws' },
  'popular_acts': { archetype: 'popular-act', catalog: 'refspec', coverageLabel: 'named laws' },
  'atlas-concepts': { archetype: 'atlas-concept', catalog: 'refspec', coverageLabel: 'policy topics' },
  'gao_reports': { archetype: 'gao-report', catalog: 'spicygov', coverageLabel: 'GAO reports' },
  'crs_reports': { archetype: 'crs-report', catalog: 'spicygov', coverageLabel: 'CRS reports' },
  'dockets': { archetype: 'docket', catalog: 'spicyregs', coverageLabel: 'rulemaking dockets' },
  'fara_foreign_principals': { archetype: 'foreign-principal', catalog: 'spicygov', coverageLabel: 'foreign clients' },
  'fec_committees': { archetype: 'pac-committee', catalog: 'spicygov', coverageLabel: 'political committees' },
  'irs527_form8871': { archetype: 'nonprofit-527', catalog: 'spicygov', coverageLabel: 'nonprofits' },
  'nonprofits': { archetype: 'nonprofit', catalog: 'spicygov', coverageLabel: 'nonprofits' },
  'roll_call_votes': { archetype: 'roll-call-vote', catalog: 'spicygov', coverageLabel: 'votes' },
  'nominations': { archetype: 'nomination', catalog: 'spicygov', coverageLabel: 'nominations' },
  'amendments': { archetype: 'amendment', catalog: 'spicygov', coverageLabel: 'amendments' },
  'fcc_proceedings': { archetype: 'fcc-proceeding', catalog: 'spicygov', coverageLabel: 'FCC proceedings' },
  'gao_decisions': { archetype: 'gao-decision', catalog: 'spicygov', coverageLabel: 'GAO decisions' },
  'grant_opportunities': { archetype: 'grant-opportunity', catalog: 'spicygov', coverageLabel: 'grants' },
  'cfr_parts': { archetype: 'cfr-part', catalog: 'refspec', coverageLabel: 'CFR parts' },
  'sanctions': { archetype: 'sanction', catalog: 'spicygov', coverageLabel: 'sanctions' },
  'agency_lawsuits': { archetype: 'agency-lawsuit', catalog: 'spicygov', coverageLabel: 'lawsuits' },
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
  limit?: number;
  maxPerCatalog?: number;
  fetchImpl?: typeof fetch;
  fallback?: SearchEngine;
  useCache?: boolean;
}

const isRecord = isPlainRecord;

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

function extractKeyText(row: Record<string, unknown>): string {
  const rawKey = row.key;
  if (typeof rawKey === 'string' && rawKey.trim()) return rawKey.trim();
  if (Array.isArray(rawKey)) {
    const parts = rawKey
      .filter((part): part is string | number => typeof part === 'string' || typeof part === 'number')
      .map((part) => String(part).trim())
      .filter(Boolean);
    if (parts.length > 0) return parts.join('::');
  }
  if (typeof row.record_id === 'string' && row.record_id.trim()) return row.record_id.trim();
  if (typeof row.id === 'string' && row.id.trim()) return row.id.trim();
  return '';
}

function extractSnippetText(row: Record<string, unknown>): string {
  if (typeof row.subtitle === 'string' && row.subtitle.trim()) return row.subtitle.trim();
  if (isRecord(row.snippet) && typeof row.snippet.text === 'string') {
    return row.snippet.text.trim();
  }
  if (typeof row.snippet === 'string') return row.snippet.trim();
  if (typeof row.date === 'string' && row.date.trim()) return row.date.trim();
  return '';
}

function formatSnippetSubtitle(raw: string, archetypeLabel: string, dateText: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  const capped = clean.length > 160 ? `${clean.slice(0, 157).trimEnd()}…` : clean;
  if (capped && dateText && !capped.includes(dateText)) {
    return `${dateText} · ${capped}`;
  }
  return capped || dateText || archetypeLabel;
}

/**
 * Turns a DDK `/api/search` response (`ddk-search-graph-v2` `rows[]` or Viewer `results[]`)
 * into deduplicated, route-verified SpicyGov match candidates. Unmapped tables are skipped
 * rather than synthesizing broken `#/entity/...` routes.
 */
export function normalizeDdkSearchResponse(
  payload: unknown,
  fallbackCatalog: SearchCatalog = 'spicygov'
): { candidates: DdkSearchRowCandidate[]; coverageLabels: string[]; degraded: boolean } {
  if (!isRecord(payload)) return { candidates: [], coverageLabels: [], degraded: false };
  const rawList = Array.isArray(payload.rows)
    ? payload.rows
    : Array.isArray(payload.results)
      ? payload.results
      : [];
  const topCatalog = normalizeCatalogName(payload.catalog, fallbackCatalog);
  const degraded = Boolean(payload.degraded || payload.unread);
  const candidates: DdkSearchRowCandidate[] = [];
  const coverage = new Set<string>();

  for (let i = 0; i < rawList.length; i++) {
    const row = rawList[i];
    if (!isRecord(row)) continue;
    const dataset = typeof row.dataset === 'string'
      ? row.dataset
      : typeof row.collection === 'string'
        ? row.collection
        : '';
    const key = extractKeyText(row);
    if (!dataset || !key || isPlaceholderEntityKey(key)) continue;

    const route = resolveEntityArchetype(dataset, key);
    if (!route) continue;
    const spec = ARCHETYPE_BY_ID.get(route.archetype);
    if (!spec) continue;

    const title = typeof row.title === 'string' && row.title.trim()
      ? row.title.trim()
      : typeof row.name === 'string' && row.name.trim()
        ? row.name.trim()
        : '';
    if (!title) continue;

    const dateText = typeof row.date === 'string' ? row.date.trim() : '';
    const catalog = normalizeCatalogName(row.catalog ?? row.catalogId, route.catalog || topCatalog);
    const rawScore = typeof row.score === 'number' && Number.isFinite(row.score)
      ? row.score
      : Math.max(0, 1 - i / Math.max(rawList.length, 1));
    const subtitle = formatSnippetSubtitle(extractSnippetText(row), spec.label, dateText);
    const matchReason = isRecord(row.snippet) && typeof row.snippet.text === 'string'
      ? 'Matched text in public records'
      : 'Matched live public records';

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
        rank: { listPlace: i },
      },
    });
  }

  return { candidates, coverageLabels: [...coverage], degraded };
}

/**
 * Merges static fallback matches with live DDK hits without letting one high-volume
 * catalog drown out smaller catalogs or displacing exact official-ID / alias hits.
 */
export function mergeSearchMatchesSafely(
  fallbackMatches: readonly LiveSearchMatch[],
  liveCandidates: readonly DdkSearchRowCandidate[],
  options: { limit?: number; maxPerCatalog?: number } = {}
): LiveSearchMatch[] {
  const limit = Math.max(1, options.limit ?? DEFAULT_LIVE_LIMIT);
  const maxPerCatalog = Math.max(4, options.maxPerCatalog ?? DEFAULT_MAX_PER_CATALOG);
  const seen = new Set<string>();
  const merged: LiveSearchMatch[] = [];
  const catalogCounts = new Map<string, number>();

  const pushIfNew = (match: LiveSearchMatch, enforceCap: boolean): boolean => {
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
    merged.push(match);
    return true;
  };

  // Pin exact official-ID and alias matches from local resolution ahead of full-text hits.
  const pinnedFallback = fallbackMatches.filter((m) => Boolean(m.identifierMatched || m.aliasNote));
  const restFallback = fallbackMatches.filter((m) => !m.identifierMatched && !m.aliasNote);
  for (const m of pinnedFallback) {
    if (merged.length >= limit) break;
    pushIfNew(m, false);
  }

  // Group live hits by catalog ordered by descending score, then interleave round-robin
  // so one massive catalog cannot crowd out hits from smaller sibling catalogs.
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
  // If caps left room, backfill remaining live candidates by rank so valid hits are not lost.
  for (const item of sortedLive) {
    if (merged.length >= limit) break;
    pushIfNew(toPublicSearchMatch(item.match), false);
  }
  return merged;
}

/** Builds a clear plain-English coverage line describing which live record kinds answered. */
export function buildLiveCoverageNote(coverageLabels: readonly string[], degraded: boolean): string {
  const ordered = ['bill titles', 'court cases', 'hearings', 'entities', 'federal rules', 'named laws'];
  const extra = coverageLabels.filter((label) => !ordered.includes(label)).sort();
  const included = [...ordered.filter((label) => coverageLabels.includes(label)), ...extra];
  if (included.length === 0) return SEARCH_COVERAGE_NOTE;
  const listText = included.length === 1
    ? included[0]
    : `${included.slice(0, -1).join(', ')} and ${included[included.length - 1]}`;
  const partial = degraded ? ' Some sources answered only in part.' : '';
  return `Live search included ${listText}, along with official numbers, agencies, committees, lawmakers, judges, named laws and organizations.${partial}`;
}

async function readBoundedJson(res: Response, maxBytes: number): Promise<unknown> {
  if (!res.body) {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) throw new Error('Live search response exceeded size limit.');
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(ab)) as unknown;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('Live search response exceeded size limit.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(joined)) as unknown;
}

export function createDdkSearchEngine(options: DdkSearchEngineOptions = {}): SearchEngine {
  const endpointUrl = options.endpointUrl ?? DDK_SEARCH_API_URL;
  const catalogIds = options.catalogIds ?? 'all';
  const timeoutMs = options.timeoutMs ?? DEFAULT_LIVE_TIMEOUT_MS;
  const limit = options.limit ?? DEFAULT_LIVE_LIMIT;
  const maxPerCatalog = options.maxPerCatalog ?? DEFAULT_MAX_PER_CATALOG;
  const fetchImpl = options.fetchImpl;
  const fallback = options.fallback ?? siteSearch;
  const cache = options.useCache === false
    ? null
    : new TtlCache<ReturnType<typeof normalizeDdkSearchResponse>>({
        ttlMs: LIVE_CACHE_TTL_MS,
        maxEntries: LIVE_CACHE_MAX_ENTRIES,
      });

  const fetchLive = async (query: string) => {
    const target = new URL(endpointUrl);
    target.searchParams.set('catalogIds', catalogIds);
    target.searchParams.set('q', query);
    target.searchParams.set('limit', String(limit));
    target.searchParams.set('page', '1');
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
    const payload = await readBoundedJson(res, MAX_RESPONSE_BYTES);
    return normalizeDdkSearchResponse(payload);
  };

  return {
    async search(rawQuery, searchOptions): Promise<MultiCatalogSearchResponse> {
      const query = rawQuery.trim();
      if (query.length < MIN_QUERY_CHARS || buildUnsupportedQueryMessage(parseStructuredQuery(query))) {
        return fallback.search(rawQuery, searchOptions);
      }

      const fallbackPromise = fallback.search(rawQuery, searchOptions);
      let live: ReturnType<typeof normalizeDdkSearchResponse> | null = null;
      const startedAt = Date.now();
      try {
        live = cache
          ? await cache.getOrLoad(`${catalogIds}:${query.toLowerCase()}`, () => fetchLive(query))
          : await fetchLive(query);
      } catch (err) {
        console.warn('[ddkSearchEngine] live search unavailable, using built-in index', {
          source: 'ddk-search-graph-v2',
          op: 'search',
          durationMs: Date.now() - startedAt,
          errorClass: err instanceof Error ? err.name : 'UnknownError',
        });
      }

      const local = await fallbackPromise;
      if (!live || live.candidates.length === 0) return local;

      const matches = mergeSearchMatchesSafely(local.matches, live.candidates, {
        limit,
        maxPerCatalog,
      });
      return {
        ...local,
        query,
        matches,
        aliasNote: buildLiveCoverageNote(live.coverageLabels, live.degraded),
        suggestedExamples: local.suggestedExamples ?? [...VERIFIED_SEARCH_EXAMPLES],
      };
    },
  };
}

export const ddkSearchEngine: SearchEngine = createDdkSearchEngine();
