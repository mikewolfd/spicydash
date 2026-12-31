import { DDK_SEARCH_API_URL } from '../config/catalogUrls.ts';
import { browserEncoderConfig } from '../config/search.ts';
import type { LiveSearchMatch, MultiCatalogSearchResponse, SearchEngine, SearchOptions } from '../types/entities.ts';
import { isAllowedDdkEndpointUrl, readBoundedJson } from './api.ts';
import type { BrowserEncoderOptions, encodeBrowserQuery } from './browserQueryEncoder.ts';
import { discardBody } from './ddkFetch.ts';
import type { DdkSearchRowCandidate } from './ddkSearchMerge.ts';
import { fetchDdkSearchResource, isBrowserEncoderConfigured } from './ddkSearchTransport.ts';
import { isPlainRecord } from './entities/transport.ts';
import { isStructuredSearchCode } from './searchQuery.ts';
import { TtlCache } from './ttlCache.ts';

export const DEFAULT_LIVE_TIMEOUT_MS = 5_000;
export const DEFAULT_FAILURE_COOLDOWN_MS = 10_000;
export const DEFAULT_RETRY_DELAY_MS = 1_000;
const BRIEF_OUTAGE = new Set([500, 502, 503]);
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const HEAVY = new Set(['spicygov', 'spicyentities']);
const CODE_ORDER = ['spicygov', 'spicyregs', 'congressional-tech', 'spicyentities', 'refspec', 'eavs-clc'] as const;
const GENERAL_ORDER = ['refspec', 'congressional-tech', 'spicyregs', 'spicygov', 'eavs-clc', 'spicyentities'] as const;
const ENTITY_ORDER = ['congressional-tech', 'spicyentities', 'refspec', 'spicyregs', 'spicygov', 'eavs-clc'] as const;
const TITLES = 'all-titles';
const TITLE_SPACE = 'champion-bge-4l-h384-e256-int8body-emb4-256d-v1';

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
  hybrid: boolean;
  limit: number;
  vector?: { queryVector: number[]; queryVectorSpace: string };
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
  const literal = exact || /["“”]|^['‘].*['’]$/.test(query);
  return hybrid && !literal && !code ? [TITLES, ...order] : [...order];
}

function sourceTimeout(source: Source, timeoutMs?: number) {
  const budget = source === TITLES ? 2_500 : HEAVY.has(source) ? 9_000 : DEFAULT_LIVE_TIMEOUT_MS;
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
  source: Source, request: LiveQuery, options: DdkSearchEngineOptions, deadline: AbortSignal
) {
  const endpoint = options.endpointUrl ?? DDK_SEARCH_API_URL;
  if (!isAllowedDdkEndpointUrl(endpoint, options.allowLocalHttp)) throw new Error('Disallowed live search endpoint URL.');
  const { query, exact, collapseGroups, hybrid, limit, vector } = request;
  const useSuperIndex = source === TITLES;
  const scope = useSuperIndex ? { catalogId: 'spicygov' } : { catalogIds: [source] };
  const params = { page: 1, limit, collapseGroups, useSuperIndex,
    ...(exact ? { searchMode: 'literal' } : hybrid ? { mode: 'hybrid' } : {}) };
  const target = new URL(endpoint);
  for (const [key, value] of Object.entries({ ...scope, q: query, ...params })) {
    target.searchParams.set(key, String(value));
  }
  const ask = async () => {
    if (vector && (!useSuperIndex || (vector.queryVectorSpace === TITLE_SPACE && vector.queryVector.length === 256))) {
      try {
        const response = await fetchDdkSearchResource(endpoint, deadline, options.fetchImpl, {
          ...scope, query, ...params, ...vector,
        });
        if (response.redirected || ![400, 405, 413, 415, 422, 501].includes(response.status)) return response;
        await discardBody(response);
      } catch (error) {
        // Expected: an older endpoint may allow cross-origin GET only.
        if (deadline.aborted || !(error instanceof TypeError)) throw error;
      }
    }
    deadline.throwIfAborted();
    return fetchDdkSearchResource(target.href, deadline, options.fetchImpl);
  };
  let res = await ask();
  if (!res.redirected && BRIEF_OUTAGE.has(res.status)) {
    await discardBody(res);
    await waitForRetry(options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS, deadline);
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

function recordFailure(err: unknown, state: CatalogState, options: DdkSearchEngineOptions) {
  const status = isPlainRecord(err) ? Number(err.status) : 0;
  const timedOut = (err instanceof Error && err.name === 'TimeoutError') || status === 504 || status === 408;
  if (timedOut || err instanceof TypeError || status === 429 || BRIEF_OUTAGE.has(status) ||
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
    const sources = searchSources(query, exact, hybrid, options.catalogIds);
    const encode = Boolean(submitted && !exact && hybrid && isBrowserEncoderConfigured(config, options.browserEncoder?.allowLocalHttp));
    const key = JSON.stringify([query.toLowerCase(), exact, collapseGroups, encode]);
    const request: LiveQuery = { query, limit, exact, collapseGroups, hybrid };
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
    if (encode && config) {
      const vector = await encodeQuery(query, signal ?? new AbortController().signal);
      signal?.throwIfAborted();
      if (vector) request.vector = { queryVector: Array.from(vector), queryVectorSpace: config.vectorSpace };
    }
    await runCatalogQueue(queue, async (source) => {
      const state = stateFor(source);
      const startedAt = now();
      const fetchBatch = async () => {
        const timeout = AbortSignal.timeout(sourceTimeout(source, options.timeoutMs));
        const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
        const payload = await requestCatalog(source, request, options, deadline);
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
        status[source] = recordFailure(err, state, options);
        console.warn('[ddkSearchEngine] catalog search unavailable', {
          source, durationMs: now() - startedAt, errorClass: err instanceof Error ? err.name : 'UnknownError',
        });
      }
      snapshot();
    }, signal);
  };
}
