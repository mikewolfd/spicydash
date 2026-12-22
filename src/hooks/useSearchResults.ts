import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  InsightDashboard,
  LiveSearchMatch,
  MultiCatalogSearchResponse,
  SearchCorrectionMeta,
  TopicLens,
} from '../types/entities';
import { formatIdentifierName } from '../utils/formatters';
import { detectQueryIntent } from '../utils/resolver';
import {
  buildUnsupportedQueryMessage,
  lookupSearchAlias,
  parseStructuredQuery,
  VERIFIED_SEARCH_EXAMPLES,
} from '../utils/searchIntelligence';
import {
  groupDirectoryMatches,
  matchesBoundaryAwareQuery,
  matchesDashboard,
} from '../utils/searchMatching';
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
  insightCount: number;
  searchError: string | null;
  isUnsupported: boolean;
  searchLoading: boolean;
  typeFilterLabel: string | null;
  hasResults: boolean;
}): string {
  const quoted = `“${args.trimmedQuery}”`;
  if (!args.trimmedQuery) return `Browse ${args.insightCount} research dashboards`;
  if (args.isTooShort) return 'Type at least two characters';
  if (args.searchError) return 'Search unavailable';
  if (args.searchLoading) return `Searching public records for ${quoted}…`;
  if (args.isUnsupported || !args.hasResults) return `No matches for ${quoted}`;
  return args.typeFilterLabel
    ? `${args.typeFilterLabel} results for ${quoted}`
    : `Top results for ${quoted}`;
}

function matchLocalTopicsAndInsights(
  trimmedQuery: string,
  canSearch: boolean,
  insights: InsightDashboard[],
  topics: TopicLens[]
) {
  if (!trimmedQuery) return { matchingTopics: [], matchingInsights: insights };
  if (!canSearch) return { matchingTopics: [], matchingInsights: [] };
  const alias = lookupSearchAlias(trimmedQuery);
  const aliasTopicIds = new Set(
    alias?.targets.map((t) => t.topicId).filter((x): x is string => Boolean(x)) ?? []
  );
  const aliasInsightIds = new Set(
    alias?.targets.map((t) => t.insightId).filter((x): x is string => Boolean(x)) ?? []
  );
  return {
    matchingTopics: topics.filter(
      (t) =>
        aliasTopicIds.has(t.id) ||
        matchesBoundaryAwareQuery(trimmedQuery, { title: t.name, subtitle: t.subtitle, keywords: t.keywords })
    ),
    matchingInsights: insights.filter(
      (ins) => aliasInsightIds.has(ins.id) || matchesDashboard(trimmedQuery, ins)
    ),
  };
}

interface SearchMeta {
  liveMatches: LiveSearchMatch[];
  detectedIdLabel: string | null;
  correction: SearchCorrectionMeta | null;
  guidanceMessage: string | null;
  suggestedExamples: string[];
  aliasNote: string | null;
  missingCaseNote: string | null;
  intentNote: MultiCatalogSearchResponse['intentNote'] | null;
}

function mapResponseToMeta(
  res: MultiCatalogSearchResponse | undefined,
  localGuidance: string | null
): SearchMeta {
  const detected = res?.detectedIdentifiers?.[0];
  return {
    liveMatches: res?.matches ?? [],
    detectedIdLabel: detected
      ? `${formatIdentifierName(detected.name)} (${detected.description})`
      : null,
    correction: res?.correction ?? null,
    guidanceMessage: res?.guidanceMessage ?? localGuidance,
    suggestedExamples: res?.suggestedExamples?.length
      ? res.suggestedExamples
      : [...VERIFIED_SEARCH_EXAMPLES],
    aliasNote: res?.aliasNote ?? null,
    missingCaseNote: res?.missingCaseNote ?? null,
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
  const intent = detectQueryIntent(trimmedQuery);
  const localUnsupported = buildUnsupportedQueryMessage(parseStructuredQuery(trimmedQuery));
  const isTooShort = trimmedQuery.length > 0 && trimmedQuery.length < MIN_QUERY_CHARS;
  const canSearch = trimmedQuery.length >= MIN_QUERY_CHARS && !localUnsupported;

  const { response, error, loading: searchLoading, retry: retrySearch } = useSearchRequest(
    canSearch ? trimmedQuery : null,
    exactOnly
  );
  const searchSlow = useSlowLoading(searchLoading);
  const meta = useMemo(
    () => mapResponseToMeta(response, localUnsupported),
    [response, localUnsupported]
  );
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
  const { matchingTopics, matchingInsights } = useMemo(
    () => matchLocalTopicsAndInsights(trimmedQuery, canSearch, insights, topics ?? []),
    [trimmedQuery, canSearch, insights, topics]
  );
  const hasResults = matchingTopics.length + matchingInsights.length + liveMatches.length > 0;

  const headingText = buildSearchHeadingText({
    trimmedQuery,
    isTooShort,
    insightCount: insights.length,
    searchError: error?.userMessage ?? null,
    isUnsupported: Boolean(localUnsupported),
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
    intent,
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
