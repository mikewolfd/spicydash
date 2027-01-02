import { DDK_SEARCH_API_URL } from '../config/catalogUrls.ts';
import { browserEncoderConfig } from '../config/search.ts';
import type { LiveSearchMatch, MultiCatalogSearchResponse, SearchEngine, SearchOptions } from '../types/entities.ts';
import { isAllowedDdkEndpointUrl, readBoundedJson } from './api.ts';
import type { BrowserEncoderOptions, encodeBrowserQuery } from './browserQueryEncoder.ts';
import { discardBody } from './ddkFetch.ts';
import type { DdkSearchRowCandidate } from './ddkSearchMerge.ts';
import {
  fetchDdkSearchResource, isBrowserEncoderConfigured, searchRejection, sendSearch, stripRejectedSearchFlags,
} from './ddkSearchTransport.ts';
import { isPlainRecord } from './entities/transport.ts';
import { hasQuotedPhrase, normalizeQuotedQuery } from './searchDisplayHygiene.ts';
import { isStructuredSearchCode } from './searchQuery.ts';
import { TtlCache } from './ttlCache.ts';

export const DEFAULT_LIVE_TIMEOUT_MS = 6_000;
export const DEFAULT_FAILURE_COOLDOWN_MS = 10_000;
export const DEFAULT_RETRY_DELAY_MS = 1_000;
const BRIEF_OUTAGE = new Set([500, 502, 503]);
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const HEAVY = new Set(['spicygov', 'spicyentities']);
const CODE_ORDER = ['spicygov', 'spicyregs', 'congressional-tech', 'spicyentities', 'refspec', 'eavs-clc'] as const;
const GENERAL_ORDER = ['refspec', 'congressional-tech', 'spicyregs', 'spicygov', 'eavs-clc', 'spicyentities'] as const;
const ENTITY_ORDER = ['congressional-tech', 'spicyentities', 'refspec', 'spicyregs', 'spicygov', 'eavs-clc'] as const;
const TITLES = 'all-titles';
// Fast Search's PPLX-PCA256 basis digest identifies the projection, not the downloaded model.
const TITLE_SPACE = {
  vectorSpaceId: 'champion-bge-4l-h384-e256-int8body-emb4-256d-v1',
  dim: 256,
  metric: 'cosine',
  projectionBasis: 'univ_query_pca_256d_l2',
  pcaBasisSha256: '3e3e14e55314bc03d0244f9f8caaaf86f75af58f015999a376b840ee1e168ccb',
} as const;

type Catalog = Exclude<LiveSearchMatch['catalog'], 'curated'>;
type Source = Catalog | typeof TITLES;
export interface DdkSearchEngineOptions {
  endpointUrl?: string;
  catalogIds?: string;
  timeoutMs?: number;
  cooldownMs?: number;
  retryDelayMs?: number;
  limit?: number;
  maxPerCatalog?: number;
  mode?: 'hybrid' | 'lexical';
  browserEncoder?: BrowserEncoderOptions;
  fetchImpl?: typeof fetch;
  fallback?: SearchEngine;
  useCache?: boolean;
  allowLocalHttp?: boolean;
  now?: () => number;
}

export interface LiveBatch {
  candidates: DdkSearchRowCandidate[];
  coverageLabels: string[];
  degraded: boolean;
  unfinishedTables?: string[];
  withheld?: Set<string>;
}

type Status = NonNullable<MultiCatalogSearchResponse['catalogStatus']>;
export interface SearchProgress {
  batches: LiveBatch[];
  pendingCatalogs: string[];
  catalogStatus: Status;
}

interface CatalogState {
  cache?: TtlCache<LiveBatch>;
  cooldownUntil: number;
}

interface LiveQuery {
  query: string;
  exact: boolean;
  collapseGroups: boolean;
  limit: number;
  vector?: { queryVector: number[]; queryVectorSpace: { vectorSpaceId: string; dim: number } };
}

function searchSources(query: string, exact: boolean, hybrid: boolean, catalogIds?: string): Source[] {
  const code = isStructuredSearchCode(query);
  const entity = /\b(?:inc|corp|llc|company|foundation|university|department|association)\b/i.test(query);
  const order = code ? CODE_ORDER : entity ? ENTITY_ORDER : GENERAL_ORDER;
  if (catalogIds && catalogIds !== 'all') {
    const selected = new Set(catalogIds.split(',').map((id) => id.trim()));
    return order.filter((id) => selected.has(id));
  }
  // Faceted searches go directly to the selected dataset in ddkFacetsClient.
  const literal = exact || hasQuotedPhrase(query) || /^['‘].*['’]$/.test(query);
  return hybrid && !literal && !code ? [TITLES, ...order] : [...order];
}

function sourceTimeout(source: Source, timeoutMs?: number) {
  const budget = source === TITLES ? DEFAULT_LIVE_TIMEOUT_MS : DEFAULT_LIVE_TIMEOUT_MS;
  return Math.min(timeoutMs ?? budget, budget);
}

function waitForRetry(delayMs: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (delayMs <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** The cold deadline includes loading the optional JavaScript chunk itself. */
function lazyQueryEncoder(options?: BrowserEncoderOptions) {
  let encode: typeof encodeBrowserQuery | undefined;
  return async (query: string, signal: AbortSignal) => {
    try {
      if (encode) return await encode(query, signal);
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(2500)]);
      const expired = new Promise<null>((resolve) => {
        deadline.addEventListener('abort', () => resolve(null), { once: true });
      });
      const module = await Promise.race([import('./browserQueryEncoder.ts'), expired]);
      if (!module || deadline.aborted) return null;
      encode ??= options ? module.createBrowserQueryEncoder(options) : module.encodeBrowserQuery;
      return await encode(query, deadline);
    } catch {
      // Expected: blocked or unavailable optional chunks leave encoding to the service.
      return null;
    }
  };
}

/** Ask one manifest for the shared title index. It is a search option, not a catalog ID. */
async function requestCatalog(
  source: Source, request: LiveQuery, options: DdkSearchEngineOptions, deadline: AbortSignal, rejectSpace: () => void
) {
  const endpoint = options.endpointUrl ?? DDK_SEARCH_API_URL;
  if (!isAllowedDdkEndpointUrl(endpoint, options.allowLocalHttp)) throw new Error('Disallowed live search endpoint URL.');
  const { query, exact, collapseGroups, limit, vector } = request;
  const useSuperIndex = source === TITLES;
  const catalogIds = useSuperIndex ? 'all' : [source];
  // The viewer derives hybrid mode from the vector pair. Only workers accept "mode".
  const params = { catalogIds, page: 1, limit, collapseGroups, useSuperIndex,
    ...(exact && { searchMode: 'literal' }) };
  const target = new URL(endpoint);
  for (const [key, value] of Object.entries({ q: query, ...params })) target.searchParams.set(key, String(value));
  let body = vector && (!useSuperIndex || vector.queryVectorSpace === TITLE_SPACE)
    ? { ...params, query, ...vector } : undefined;
  const fallback = () => {
    // A transient failure on the fallback can retry that GET, never the rejected POST.
    body = undefined;
    return fetchDdkSearchResource(target.href, deadline, options.fetchImpl);
  };
  const ask = async (): Promise<Response> => {
    if (!body) return fallback();
    let response: Response;
    try {
      response = await sendSearch(endpoint, deadline, options.fetchImpl, body);
    } catch (error) {
      // Expected: some older viewers only allow cross-origin GET.
      if (deadline.aborted || !(error instanceof TypeError)) throw error;
      return fallback();
    }
    if (response.redirected || ![400, 405, 413, 415, 422, 501].includes(response.status)) return response;
    if (response.status === 400) {
      const message = await searchRejection(response);
      // Each retry removes an option that was actually sent, including from a later GET.
      if (stripRejectedSearchFlags(message, target, body)) return ask();
      if (message && !/queryVector|vector space/i.test(message)) return response;
      if (/queryVectorSpace.*descriptor/i.test(message)) rejectSpace();
    }
    if (response.status === 501 && useSuperIndex && !/hybrid|vector/i.test(await searchRejection(response))) return response;
    await discardBody(response);
    return fallback();
  };
  let res = await ask();
  if (!res.redirected && BRIEF_OUTAGE.has(res.status)) {
    await discardBody(res);
    // Grouping can fail even when the catalog can still return individual rows.
    // Keep the retry local to this source, including any subsequent GET fallback.
    if (res.status === 503 && !useSuperIndex && target.searchParams.get('collapseGroups') === 'true') {
      target.searchParams.set('collapseGroups', 'false');
      if (body) body.collapseGroups = false;
    }
    const ceiling = Math.max(0, Math.min(DEFAULT_RETRY_DELAY_MS, options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS));
    await waitForRetry(Math.round(ceiling * (0.5 + Math.random() * 0.5)), deadline);
    res = await ask();
  }
  if (res.redirected || !res.ok) {
    await discardBody(res);
    const redirected = res.redirected || (res.status >= 300 && res.status < 400);
    throw Object.assign(new Error('Live search unavailable'), { redirected, status: res.status });
  }
  const payload = await readBoundedJson(res, MAX_RESPONSE_BYTES, 'Live search response');
  deadline.throwIfAborted();
  return payload;
}

function recordFailure(err: unknown, source: Source, state: CatalogState, options: DdkSearchEngineOptions) {
  const status = isPlainRecord(err) ? Number(err.status) : 0;
  const timedOut = (err instanceof Error && err.name === 'TimeoutError') || status === 504 || status === 408;
  const titlesUnavailable = source === TITLES && (status === 400 || status === 501);
  if (titlesUnavailable || timedOut || err instanceof TypeError || status === 429 || BRIEF_OUTAGE.has(status) ||
      (isPlainRecord(err) && err.redirected === true)) {
    state.cooldownUntil = (options.now ?? Date.now)() + (options.cooldownMs ?? DEFAULT_FAILURE_COOLDOWN_MS);
  }
  return timedOut ? 'timeout' : 'error';
}

/** Keep a slot free for fast sources while a large catalog is still reading. */
async function runCatalogQueue(queue: Source[], load: (source: Source) => Promise<void>, signal?: AbortSignal) {
  let heavyActive = 0;
  async function worker() {
    while (queue.length) {
      signal?.throwIfAborted();
      const fast = heavyActive ? queue.findIndex((id) => !HEAVY.has(id)) : 0;
      const [source] = queue.splice(Math.max(0, fast), 1);
      if (HEAVY.has(source)) heavyActive++;
      try {
        await load(source);
      } finally {
        if (HEAVY.has(source)) heavyActive--;
      }
    }
  }
  await Promise.all([worker(), worker()]);
}

export function createSearchFanout(
  options: DdkSearchEngineOptions, normalize: (payload: unknown, catalog?: Catalog) => LiveBatch,
  rememberWithheld: (ids?: Set<string>) => void
) {
  const states = new Map<Source, CatalogState>();
  const now = options.now ?? Date.now;
  const hybrid = options.mode !== 'lexical';
  const config = options.browserEncoder?.config ?? browserEncoderConfig;
  const encodeQuery = lazyQueryEncoder(options.browserEncoder);
  let unsupportedSpaceUntil = 0;
  function stateFor(source: Source) {
    let state = states.get(source);
    if (!state) {
      state = { cooldownUntil: 0, cache: options.useCache === false ? undefined
        : new TtlCache<LiveBatch>({ ttlMs: 60_000, maxEntries: 16 }) };
      states.set(source, state);
    }
    return state;
  }

  return async function fanout(
    query: string, limit: number, { exact, submitted, signal, forceRetry, collapseGroups = true }: SearchOptions,
    publish: (progress: SearchProgress) => void
  ) {
    const cleanedQuery = normalizeQuotedQuery(query);
    const sources = searchSources(cleanedQuery, exact, hybrid, options.catalogIds);
    const encode = Boolean(submitted && !exact && hybrid &&
      isBrowserEncoderConfigured(config, options.browserEncoder?.allowLocalHttp));
    const key = JSON.stringify([cleanedQuery.toLowerCase(), exact, collapseGroups, encode]);
    const request: LiveQuery = { query: cleanedQuery, limit, exact, collapseGroups };
    const results = new Map<Source, LiveBatch>();
    const status: Status = {};
    const queue: Source[] = [];
    function snapshot() {
      // Stable source order makes ties independent of network completion order.
      publish({
        batches: sources.flatMap((id) => results.get(id) ?? []),
        pendingCatalogs: sources.filter((id) => status[id] === 'pending'),
        catalogStatus: { ...status },
      });
    }
    function accept(source: Source, batch: LiveBatch) {
      rememberWithheld(batch.withheld);
      results.set(source, batch);
      status[source] = batch.degraded ? 'partial' : 'complete';
    }
    for (const source of sources) {
      const state = stateFor(source);
      const cached = forceRetry ? undefined : state.cache?.get(key);
      if (cached) accept(source, cached);
      else if (!forceRetry && now() < state.cooldownUntil) status[source] = 'cooldown';
      else {
        status[source] = 'pending';
        queue.push(source);
      }
    }
    snapshot();
    if (!queue.length) return;
    if (encode && config && (forceRetry || now() >= unsupportedSpaceUntil)) {
      const vector = await encodeQuery(query, signal ?? new AbortController().signal);
      signal?.throwIfAborted();
      if (vector) {
        const queryVectorSpace = config.vectorSpace === TITLE_SPACE.vectorSpaceId
          ? TITLE_SPACE : { vectorSpaceId: config.vectorSpace, dim: vector.length };
        if (queryVectorSpace.dim === vector.length) request.vector = { queryVector: Array.from(vector), queryVectorSpace };
      }
    }
    await runCatalogQueue(queue, async (source) => {
      const state = stateFor(source);
      const startedAt = now();
      const fetchBatch = async () => {
        const timeout = AbortSignal.timeout(sourceTimeout(source, options.timeoutMs));
        const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
        const payload = await requestCatalog(source, request, options, deadline, () => {
          // A viewer-level schema rejection applies to every catalog in this queue.
          request.vector = undefined;
          unsupportedSpaceUntil = now() + 60_000;
        });
        return normalize(payload, source === TITLES ? undefined : source);
      };
      try {
        // Independent abort signals must never share a cancellable fetch.
        const batch = state.cache && !signal
          ? await state.cache.getOrLoad(key, fetchBatch, forceRetry) : await fetchBatch();
        signal?.throwIfAborted();
        state.cooldownUntil = 0;
        if (batch.degraded) state.cache?.delete(key);
        else if (signal) state.cache?.set(key, batch);
        accept(source, batch);
      } catch (err) {
        signal?.throwIfAborted();
        status[source] = recordFailure(err, source, state, options);
        console.warn('[ddkSearchEngine] catalog search unavailable', {
          source, durationMs: now() - startedAt, errorClass: err instanceof Error ? err.name : 'UnknownError',
        });
      }
      snapshot();
    }, signal);
  };
}
