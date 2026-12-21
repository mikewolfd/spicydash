import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  InsightDashboard,
  LiveSearchMatch,
  MultiCatalogSearchResponse,
  SearchCorrectionMeta,
  TopicLens,
} from '../types/entities';
import { formatIdentifierName } from '../utils/formatters';
import { fetchMultiCatalogSearch } from '../utils/multiCatalogClient';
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
import { TtlCache } from '../utils/ttlCache';
import { classifyFetchError } from '../utils/userSafeError';
import { useSlowLoading } from './useSlowLoading';

const searchResultCache = new TtlCache<MultiCatalogSearchResponse>({
  ttlMs: 5 * 60 * 1000,
  maxEntries: 20,
});

function getSearchCacheKey(query: string, exact: boolean): string {
  return `${query.toLowerCase()}|${exact ? '1' : '0'}`;
}

export interface UseSearchResultsOptions {
  topics?: TopicLens[];
  initialTypeFilter?: string;
  onChangeTypeFilter?: (filterKey: string) => void;
  initialExactOnly?: boolean;
  onChangeExactOnly?: (exact: boolean) => void;
  initialLimit?: number;
  onChangeLimit?: (limit: number) => void;
}

function buildSearchHeadingText(args: {
  trimmedQuery: string;
  insightCount: number;
  searchError: string | null;
  localUnsupported: string | null;
  searchLoading: boolean;
  effectiveTypeFilter: string;
  totalCount: number;
  totalDirectoryMatches: number;
  topicCount: number;
  matchingInsightCount: number;
}): string {
  // Never show contradictory match counts beside an error alert (UX-23)
  if (!args.trimmedQuery) return `Browse ${args.insightCount} research dashboards`;
  if (args.searchError) return 'Search unavailable';
  if (args.localUnsupported) return `Nothing matched “${args.trimmedQuery}”`;
  if (args.searchLoading) return `Searching public records for “${args.trimmedQuery}”…`;
  const count =
    args.effectiveTypeFilter === 'all'
      ? Math.max(args.totalCount, args.totalDirectoryMatches + args.topicCount + args.matchingInsightCount)
      : args.totalCount;
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'match' : 'matches'} for “${args.trimmedQuery}”`;
}

function matchLocalTopicsAndInsights(
  trimmedQuery: string,
  localUnsupported: string | null,
  insights: InsightDashboard[],
  topics: TopicLens[]
) {
  if (!trimmedQuery) return { matchingTopics: [], matchingInsights: insights };
  if (localUnsupported) return { matchingTopics: [], matchingInsights: [] };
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

interface SearchMetaState {
  liveMatches: LiveSearchMatch[];
  totalDirectoryMatches: number;
  detectedIdLabel: string | null;
  correction: SearchCorrectionMeta | null;
  guidanceMessage: string | null;
  suggestedExamples: string[];
  aliasNote: string | null;
  missingCaseNote: string | null;
  intentNote: MultiCatalogSearchResponse['intentNote'] | null;
}

function emptySearchMeta(guidanceMessage: string | null = null): SearchMetaState {
  return {
    liveMatches: [],
    totalDirectoryMatches: 0,
    detectedIdLabel: null,
    correction: null,
    guidanceMessage,
    suggestedExamples: [...VERIFIED_SEARCH_EXAMPLES],
    aliasNote: null,
    missingCaseNote: null,
    intentNote: null,
  };
}

function mapResponseToMeta(res: MultiCatalogSearchResponse): SearchMetaState {
  return {
    liveMatches: res.matches,
    totalDirectoryMatches:
      typeof res.totalMatches === 'number' ? res.totalMatches : res.matches.length,
    detectedIdLabel: res.detectedIdentifiers[0]
      ? `${formatIdentifierName(res.detectedIdentifiers[0].name)} (${res.detectedIdentifiers[0].description})`
      : null,
    correction: res.correction ?? null,
    guidanceMessage: res.guidanceMessage ?? null,
    suggestedExamples: res.suggestedExamples?.length
      ? res.suggestedExamples
      : [...VERIFIED_SEARCH_EXAMPLES],
    aliasNote: res.aliasNote ?? null,
    missingCaseNote: res.missingCaseNote ?? null,
    intentNote: res.intentNote ?? null,
  };
}

export function useSearchResults(
  query: string,
  insights: InsightDashboard[],
  options: UseSearchResultsOptions = {}
) {
  const trimmedQuery = query.trim();
  const intent = detectQueryIntent(trimmedQuery);
  const parsed = parseStructuredQuery(trimmedQuery);
  const localUnsupported = buildUnsupportedQueryMessage(parsed);

  const initialExact = Boolean(options.initialExactOnly);
  const [meta, setMeta] = useState<SearchMetaState>(() => {
    const cached =
      trimmedQuery.length >= 2 && !localUnsupported
        ? searchResultCache.get(getSearchCacheKey(trimmedQuery, initialExact))
        : undefined;
    return cached ? mapResponseToMeta(cached) : emptySearchMeta(localUnsupported);
  });
  const [localLimit, setLocalLimit] = useState(options.initialLimit ?? 18);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchSlow = useSlowLoading(searchLoading);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchRetryable, setSearchRetryable] = useState(true);
  const [retryNonce, setRetryNonce] = useState(0);
  const [localExactOnly, setLocalExactOnly] = useState(initialExact);
  const [localTypeFilter, setLocalTypeFilter] = useState<string>(
    options.initialTypeFilter || 'all'
  );
  const requestIdRef = useRef(0);
  const prevQueryRef = useRef(trimmedQuery);
  const prevRetryNonceRef = useRef(retryNonce);

  const activeTypeFilter =
    options.onChangeTypeFilter !== undefined
      ? options.initialTypeFilter || 'all'
      : localTypeFilter;
  const visibleMatchLimit =
    options.onChangeLimit !== undefined ? options.initialLimit ?? 18 : localLimit;
  const exactOnly =
    options.onChangeExactOnly !== undefined
      ? Boolean(options.initialExactOnly)
      : localExactOnly;

  const setActiveTypeFilter = useCallback(
    (next: string) => {
      if (options.onChangeTypeFilter) options.onChangeTypeFilter(next);
      else setLocalTypeFilter(next);
    },
    [options.onChangeTypeFilter]
  );

  useEffect(() => {
    const queryChanged = prevQueryRef.current !== trimmedQuery;
    prevQueryRef.current = trimmedQuery;
    if (queryChanged) {
      if (!options.onChangeExactOnly) setLocalExactOnly(false);
      if (!options.onChangeLimit) setLocalLimit(18);
      if (!options.onChangeTypeFilter) setLocalTypeFilter('all');
    }
  }, [trimmedQuery, options.onChangeTypeFilter, options.onChangeExactOnly, options.onChangeLimit]);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    const isRetry = prevRetryNonceRef.current !== retryNonce;
    prevRetryNonceRef.current = retryNonce;

    if (!trimmedQuery || trimmedQuery.length < 2 || localUnsupported) {
      setMeta(emptySearchMeta(localUnsupported));
      setSearchError(null);
      setSearchRetryable(true);
      setSearchLoading(false);
      return;
    }

    const cacheKey = getSearchCacheKey(trimmedQuery, exactOnly);
    const cached = !isRetry ? searchResultCache.get(cacheKey) : undefined;
    if (cached) {
      setSearchError(null);
      setSearchRetryable(true);
      setSearchLoading(false);
      setMeta(mapResponseToMeta(cached));
      return;
    }

    setMeta(emptySearchMeta(localUnsupported));
    setSearchError(null);
    setSearchRetryable(true);

    const controller = new AbortController();
    setSearchLoading(true);
    const timer = setTimeout(() => {
      fetchMultiCatalogSearch(trimmedQuery, controller.signal, { exact: exactOnly })
        .then((res) => {
          if (requestIdRef.current !== requestId) return;
          searchResultCache.set(cacheKey, res);
          setMeta(mapResponseToMeta(res));
        })
        .catch((err) => {
          if (controller.signal.aborted || requestIdRef.current !== requestId) return;
          const info = classifyFetchError(err, 'search results');
          setMeta(emptySearchMeta(localUnsupported));
          setSearchError(info.userMessage);
          setSearchRetryable(info.retryable);
        })
        .finally(() => {
          if (requestIdRef.current === requestId) setSearchLoading(false);
        });
    }, 100);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [trimmedQuery, retryNonce, exactOnly, localUnsupported]);

  const {
    liveMatches,
    totalDirectoryMatches,
    detectedIdLabel,
    correction,
    guidanceMessage,
    suggestedExamples,
    aliasNote,
    missingCaseNote,
    intentNote,
  } = meta;

  const matchTypeBuckets = useMemo(
    () => groupDirectoryMatches(liveMatches),
    [liveMatches]
  );

  // If a restored URL filter no longer matches any bucket once results arrive, fall back to 'all'
  const effectiveTypeFilter =
    activeTypeFilter === 'all' ||
    matchTypeBuckets.some((b) => b.key === activeTypeFilter)
      ? activeTypeFilter
      : 'all';

  const filteredLiveMatches =
    effectiveTypeFilter === 'all'
      ? liveMatches
      : matchTypeBuckets.find((bucket) => bucket.key === effectiveTypeFilter)?.matches ?? [];

  const paginatedLiveMatches = filteredLiveMatches.slice(0, visibleMatchLimit);

  const traceableMatch = useMemo(
    () =>
      liveMatches.find(
        (m) => m.engineGroup === 'organizations' || m.engineGroup === 'people'
      ),
    [liveMatches]
  );

  const topicsList = options.topics ?? [];
  const { matchingTopics, matchingInsights } = useMemo(
    () => matchLocalTopicsAndInsights(trimmedQuery, localUnsupported, insights, topicsList),
    [trimmedQuery, localUnsupported, insights, topicsList]
  );

  const totalCount =
    matchingTopics.length + matchingInsights.length + filteredLiveMatches.length;

  const headingText = buildSearchHeadingText({
    trimmedQuery,
    insightCount: insights.length,
    searchError,
    localUnsupported,
    searchLoading,
    effectiveTypeFilter,
    totalCount,
    totalDirectoryMatches,
    topicCount: matchingTopics.length,
    matchingInsightCount: matchingInsights.length,
  });

  const retrySearch = useCallback(() => setRetryNonce((n) => n + 1), []);
  const searchOriginalQuery = useCallback(() => {
    if (options.onChangeExactOnly) options.onChangeExactOnly(true);
    else setLocalExactOnly(true);
  }, [options.onChangeExactOnly]);
  const showMoreMatches = useCallback(() => {
    const nextLimit = visibleMatchLimit + 18;
    if (options.onChangeLimit) options.onChangeLimit(nextLimit);
    else setLocalLimit(nextLimit);
  }, [options.onChangeLimit, visibleMatchLimit]);

  return {
    trimmedQuery,
    intent,
    liveMatches,
    totalDirectoryMatches,
    matchTypeBuckets,
    filteredLiveMatches,
    paginatedLiveMatches,
    traceableMatch,
    matchingTopics,
    matchingInsights,
    totalCount,
    headingText,
    searchLoading,
    searchSlow,
    searchError,
    searchRetryable,
    detectedIdLabel,
    correction,
    guidanceMessage,
    suggestedExamples,
    aliasNote,
    missingCaseNote,
    intentNote,
    activeTypeFilter: effectiveTypeFilter,
    setActiveTypeFilter,
    retrySearch,
    searchOriginalQuery,
    showMoreMatches,
  };
}
