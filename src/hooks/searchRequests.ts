import { useCallback, useEffect, useMemo, useState } from 'react';
import { classifyFetchError, type SafeErrorInfo } from '../utils/userSafeError';
import type { MultiCatalogSearchResponse } from '../types/entities';
import { fetchMultiCatalogSearch } from '../utils/multiCatalogClient';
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
  return searchResponses.get(searchKey(query, exact));
}

type ShowAnswer = (response: MultiCatalogSearchResponse) => void;
interface PendingPreview {
  answer?: MultiCatalogSearchResponse;
  listeners: Set<ShowAnswer>;
}

// A reader may submit a suggestion after the local answer and before DDK finishes.
// Replay that preview to the results page, but cache only the final answer.
const previews = new TtlCache<PendingPreview>({ ttlMs: 30_000, maxEntries: 40 });

export function loadSearch(query: string, exact = false, onLocal?: ShowAnswer): Promise<MultiCatalogSearchResponse> {
  const key = searchKey(query, exact);
  const result = searchResponses.getOrLoad(key, async () => {
    const preview: PendingPreview = { listeners: new Set() };
    previews.set(key, preview);
    try {
      return await fetchMultiCatalogSearch(query, {
        exact,
        onLocal(answer) {
          preview.answer = answer;
          for (const show of preview.listeners) show(answer);
        },
      });
    } finally {
      previews.delete(key);
    }
  });
  const preview = previews.get(key);
  if (onLocal && preview) {
    if (preview.answer) onLocal(preview.answer);
    else preview.listeners.add(onLocal);
  }
  return result;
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
  const [retryNonce, setRetryNonce] = useState(0);
  const [settled, setSettled] = useState<SearchOutcome | null>(null);
  const requestKey = query === null ? '' : `${exact ? 1 : 0}:${retryNonce}:${query}`;
  const loaded = useMemo(
    () => (query === null ? undefined : readLoadedSearch(query, exact)),
    [query, exact, enabled]
  );

  useEffect(() => {
    if (!enabled || query === null || loaded) return;
    let active = true;
    const timer = setTimeout(() => {
      const show = (response: MultiCatalogSearchResponse) => {
        if (active) setSettled({ key: requestKey, response });
      };
      loadSearch(query, exact, show).then(show).catch((err: unknown) => {
        const subject = mode === 'results' ? 'search results' : 'instant suggestions';
        console.warn('[searchRequests] search failed:', err);
        if (active) setSettled({ key: requestKey, error: classifyFetchError(err, subject) });
      });
    }, mode === 'results' ? 100 : 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, exact, loaded, requestKey, mode, enabled]);

  const outcome: SearchOutcome | null = loaded
    ? { key: requestKey, response: loaded }
    : settled?.key === requestKey
      ? settled
      : null;
  return {
    response: outcome?.response,
    error: outcome?.error ?? null,
    loading: enabled && query !== null && outcome === null,
    retry: useCallback(() => setRetryNonce((n) => n + 1), []),
  };
}
