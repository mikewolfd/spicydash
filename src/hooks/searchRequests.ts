import { useCallback, useEffect, useMemo, useState } from 'react';
import { classifyFetchError, type SafeErrorInfo } from '../utils/userSafeError';
import type { MultiCatalogSearchResponse } from '../types/entities';
import { fetchMultiCatalogSearch, recheckSearchResponse } from '../utils/multiCatalogClient';
import { TtlCache } from '../utils/ttlCache';

/** One store for the search box suggestions and the results page, so the same words are asked once. */
const searchResponses = new TtlCache<MultiCatalogSearchResponse>({
  ttlMs: 30_000,
  maxEntries: 40,
});

function searchKey(query: string, exact: boolean): string {
  return `${query.trim().toLowerCase()}|${exact ? 'exact' : 'corrected'}`;
}

export function readLoadedSearch(
  query: string,
  exact = false
): MultiCatalogSearchResponse | undefined {
  const answer = searchResponses.get(searchKey(query, exact));
  return answer && recheckSearchResponse(answer);
}

type ShowAnswer = (response: MultiCatalogSearchResponse) => void;
interface PendingSearch {
  controller: AbortController;
  preview?: MultiCatalogSearchResponse;
  listeners: Set<ShowAnswer>;
  result: Promise<MultiCatalogSearchResponse>;
}

const pending = new TtlCache<PendingSearch>({ ttlMs: 30_000, maxEntries: 40 });

function startSearch(key: string, query: string, exact: boolean, forceRetry = false): PendingSearch {
  const controller = new AbortController();
  const request: PendingSearch = {
    controller,
    listeners: new Set(),
    result: fetchMultiCatalogSearch(query, {
      exact,
      ...(forceRetry ? { forceRetry: true } : {}),
      signal: controller.signal,
      onLocal(answer) {
        request.preview = answer;
        for (const show of request.listeners) show(answer);
      },
    }).then((answer) => {
      controller.signal.throwIfAborted();
      if (pending.get(key) === request && !answer.degraded) searchResponses.set(key, answer);
      return answer;
    }).finally(() => {
      if (pending.get(key) === request) pending.delete(key);
    }),
  };
  pending.set(key, request);
  return request;
}

// The search box and results page can join or leave in either order. Only the
// last reader cancels the live fetch. Never let its cleanup evict a newer retry.
export async function loadSearch(
  query: string,
  exact = false,
  onLocal?: ShowAnswer,
  signal?: AbortSignal,
  forceRetry = false
) {
  signal?.throwIfAborted();
  const loaded = forceRetry ? undefined : readLoadedSearch(query, exact);
  if (loaded) return loaded;
  const key = searchKey(query, exact);
  const request = pending.get(key) ?? startSearch(key, query, exact, forceRetry);
  const show = (answer: MultiCatalogSearchResponse) => onLocal?.(answer);
  request.listeners.add(show);
  return new Promise<MultiCatalogSearchResponse>((resolve, reject) => {
    const cancel = () => {
      request.listeners.delete(show);
      if (!request.listeners.size) {
        if (pending.get(key) === request) pending.delete(key);
        request.controller.abort();
      }
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', cancel, { once: true });
    request.result.then(resolve, reject).finally(() => signal?.removeEventListener('abort', cancel));
    if (request.preview) show(recheckSearchResponse(request.preview));
  });
}

interface SearchOutcome {
  key: string;
  response?: MultiCatalogSearchResponse;
  error?: SafeErrorInfo;
}

/**
 * Runs the search for `query`, or nothing when it is null. The answer is tied
 * to its request, so a new query is "loading" from its very first render.
 */
export function useSearchRequest(query: string | null, exact: boolean, mode: 'results' | 'suggestions', enabled = true) {
  const [retryState, setRetryState] = useState<{ query: string | null; exact: boolean; nonce: number }>({
    query: null,
    exact: false,
    nonce: 0,
  });
  const [settled, setSettled] = useState<SearchOutcome | null>(null);
  const retryNonce = retryState.query === query && retryState.exact === exact ? retryState.nonce : 0;
  const forceRetry = retryNonce > 0;
  const requestKey = query === null ? '' : `${exact ? 1 : 0}:${retryNonce}:${query}`;
  const loaded = useMemo(
    () => (query === null || forceRetry ? undefined : readLoadedSearch(query, exact)),
    [query, exact, enabled, forceRetry]
  );

  useEffect(() => {
    if (!enabled || query === null || loaded) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => {
      const show = (response: MultiCatalogSearchResponse) => {
        if (!signal.aborted) setSettled({ key: requestKey, response });
      };
      loadSearch(query, exact, show, signal, forceRetry).then(show).catch((err: unknown) => {
        if (signal.aborted) return;
        const subject = mode === 'results' ? 'search results' : 'instant suggestions';
        console.warn('[searchRequests] search failed:', err);
        setSettled({ key: requestKey, error: classifyFetchError(err, subject) });
      });
    }, mode === 'results' ? 100 : 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, exact, loaded, requestKey, mode, enabled, forceRetry]);

  const outcome: SearchOutcome | null = loaded
    ? { key: requestKey, response: loaded }
    : settled?.key === requestKey
      ? settled
      : null;
  return {
    response: outcome?.response && recheckSearchResponse(outcome.response),
    error: outcome?.error ?? null,
    loading: enabled && query !== null && outcome === null,
    retry: useCallback(
      () =>
        setRetryState((prev) => ({
          query,
          exact,
          nonce: prev.query === query && prev.exact === exact ? prev.nonce + 1 : 1,
        })),
      [query, exact]
    ),
  };
}
