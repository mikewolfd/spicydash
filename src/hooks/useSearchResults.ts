import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  InsightDashboard,
  LiveSearchMatch,
  MultiCatalogSearchResponse,
  SearchCorrectionMeta,
  TopicLens,
} from '../types/entities';
import type { NameAnswer } from '../types/nameLookup';
import { VERIFIED_SEARCH_EXAMPLES } from '../data/searchAliases';
import { groupDirectoryMatches } from '../utils/searchMatching';
import { findSitePages } from '../utils/sitePages';
import { classifyFetchError, type SafeErrorInfo } from '../utils/userSafeError';
import { loadSearch, readLoadedSearch } from './searchRequests';
import { useSlowLoading } from './useSlowLoading';

const MIN_QUERY_CHARS = 2;
const RESULTS_STEP = 18;

export interface UseSearchResultsOptions {
  topics?: TopicLens[];
  typeFilter: string;
  onChangeTypeFilter: (filterKey: string) => void;
  exactOnly: boolean;
  onChangeExactOnly: (exact: boolean) => void;
  limit: number;
  onChangeLimit: (limit: number) => void;
}

/**
 * The server keeps only the best few matches of each record type, so the
 * heading names the results and never states a number of matches.
 */
function buildSearchHeadingText(args: {
  trimmedQuery: string;
  isTooShort: boolean;
  searchError: string | null;
  searchLoading: boolean;
  typeFilterLabel: string | null;
  hasResults: boolean;
}): string {
  const quoted = `“${args.trimmedQuery}”`;
  if (!args.trimmedQuery) return 'Search public records';
  if (args.isTooShort) return 'Type at least two characters';
  if (args.searchError) return 'Search unavailable';
  if (args.searchLoading) return `Searching public records for ${quoted}…`;
  if (!args.hasResults) return `No matches for ${quoted}`;
  return args.typeFilterLabel
    ? `${args.typeFilterLabel} results for ${quoted}`
    : `Top results for ${quoted}`;
}

interface SearchMeta {
  liveMatches: LiveSearchMatch[];
  nameAnswers: NameAnswer[];
  identifierNote: string | null;
  correction: SearchCorrectionMeta | null;
  guidanceMessage: string | null;
  suggestedExamples: string[];
  aliasNote: string | null;
  recognizedFormat: MultiCatalogSearchResponse['recognizedFormat'] | null;
  intentNote: MultiCatalogSearchResponse['intentNote'] | null;
}

function mapResponseToMeta(res: MultiCatalogSearchResponse | undefined): SearchMeta {
  return {
    liveMatches: res?.matches ?? [],
    nameAnswers: res?.nameAnswers ?? [],
    identifierNote: res?.identifierNote ?? null,
    correction: res?.correction ?? null,
    guidanceMessage: res?.guidanceMessage ?? null,
    suggestedExamples: res?.suggestedExamples?.length
      ? res.suggestedExamples
      : [...VERIFIED_SEARCH_EXAMPLES],
    aliasNote: res?.aliasNote ?? null,
    recognizedFormat: res?.recognizedFormat ?? null,
    intentNote: res?.intentNote ?? null,
  };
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
function useSearchRequest(query: string | null, exact: boolean) {
  const [retryNonce, setRetryNonce] = useState(0);
  const [settled, setSettled] = useState<SearchOutcome | null>(null);
  const requestKey = query === null ? '' : `${exact ? 1 : 0}:${retryNonce}:${query}`;
  const loaded = useMemo(
    () => (query === null ? undefined : readLoadedSearch(query, exact)),
    [query, exact]
  );

  useEffect(() => {
    if (query === null || loaded) return;
    let active = true;
    const timer = setTimeout(() => {
      loadSearch(query, exact)
        .then((response) => {
          if (active) setSettled({ key: requestKey, response });
        })
        .catch((err: unknown) => {
          console.warn('[useSearchResults] search failed:', err);
          if (active) setSettled({ key: requestKey, error: classifyFetchError(err, 'search results') });
        });
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, exact, loaded, requestKey]);

  const outcome: SearchOutcome | null = loaded
    ? { key: requestKey, response: loaded }
    : settled?.key === requestKey
      ? settled
      : null;
  return {
    response: outcome?.response,
    error: outcome?.error ?? null,
    loading: query !== null && outcome === null,
    retry: useCallback(() => setRetryNonce((n) => n + 1), []),
  };
}

export function useSearchResults(
  query: string,
  insights: InsightDashboard[],
  options: UseSearchResultsOptions
) {
  const { typeFilter, onChangeTypeFilter, exactOnly, onChangeExactOnly, limit, onChangeLimit } = options;
  const trimmedQuery = query.trim();
  const isTooShort = trimmedQuery.length > 0 && trimmedQuery.length < MIN_QUERY_CHARS;

  const { response, error, loading: searchLoading, retry: retrySearch } = useSearchRequest(
    trimmedQuery.length >= MIN_QUERY_CHARS ? trimmedQuery : null,
    exactOnly
  );
  const searchSlow = useSlowLoading(searchLoading);
  const meta = useMemo(() => mapResponseToMeta(response), [response]);
  const { liveMatches, correction } = meta;

  const matchTypeBuckets = useMemo(() => groupDirectoryMatches(liveMatches), [liveMatches]);
  // A type filter from the address that matches nothing here falls back to all types
  const activeBucket = matchTypeBuckets.find((bucket) => bucket.key === typeFilter);
  const filteredLiveMatches = activeBucket ? activeBucket.matches : liveMatches;
  const paginatedLiveMatches = filteredLiveMatches.slice(0, limit);

  const traceableMatch = useMemo(
    () =>
      liveMatches.find(
        (m) => m.engineGroup === 'organizations' || m.engineGroup === 'people'
      ),
    [liveMatches]
  );

  const topics = options.topics;
  const matchingTopics = useMemo(
    () => findSitePages(response?.topics, topics ?? []),
    [response, topics]
  );
  // Without a query the page lists every dashboard
  const matchingInsights = useMemo(
    () => (trimmedQuery ? findSitePages(response?.dashboards, insights) : insights),
    [trimmedQuery, response, insights]
  );
  const hasResults =
    matchingTopics.length + matchingInsights.length + liveMatches.length + meta.nameAnswers.length > 0;

  const headingText = buildSearchHeadingText({
    trimmedQuery,
    isTooShort,
    searchError: error?.userMessage ?? null,
    searchLoading,
    typeFilterLabel: activeBucket?.label ?? null,
    hasResults,
  });

  // The exact search answers without its correction, so remember it for the way back
  const [setAside, setSetAside] = useState<SearchCorrectionMeta | null>(null);
  const searchOriginalQuery = useCallback(() => {
    setSetAside(correction);
    onChangeExactOnly(true);
  }, [correction, onChangeExactOnly]);
  const showCorrectedResults = useCallback(() => onChangeExactOnly(false), [onChangeExactOnly]);

  return {
    ...meta,
    trimmedQuery,
    isTooShort,
    matchTypeBuckets,
    filteredLiveMatches,
    paginatedLiveMatches,
    traceableMatch,
    matchingTopics,
    matchingInsights,
    hasResults,
    headingText,
    searchLoading,
    searchSlow,
    searchError: error?.userMessage ?? null,
    searchRetryable: error?.retryable ?? true,
    activeTypeFilter: activeBucket?.key ?? 'all',
    setActiveTypeFilter: onChangeTypeFilter,
    retrySearch,
    searchOriginalQuery,
    showCorrectedResults,
    correctedQuery:
      setAside && setAside.originalQuery.toLowerCase() === trimmedQuery.toLowerCase()
        ? setAside.correctedQuery
        : null,
    showMoreMatches: useCallback(() => onChangeLimit(limit + RESULTS_STEP), [onChangeLimit, limit]),
  };
}
