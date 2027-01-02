import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { browserEncoderConfig } from '../config/search';
import { SEARCH_SETTLE_IDLE_MS } from '../config/telemetry';
import type {
  InsightDashboard,
  MultiCatalogSearchResponse,
  SearchCorrectionMeta,
  TopicLens,
} from '../types/entities';
import type { NameAnswer } from '../types/nameLookup';
import { VERIFIED_SEARCH_EXAMPLES } from '../data/searchAliases';
import { groupDirectoryMatches } from '../utils/searchMatching';
import { findSitePages } from '../utils/sitePages';
import {
  isTelemetryEnabled,
  newSearchId,
  registerPendingSearch,
  resetActiveSearchForQuery,
  restoreActiveSearch,
  scrubClientQuery,
  trackSearch,
} from '../utils/telemetry';
import { useProgressivePinnedResults } from './useProgressivePinnedResults';
import { useSearchRequest } from './searchRequests';
import { useSlowLoading } from './useSlowLoading';

const MIN_QUERY_CHARS = 2;
const RESULTS_STEP = 18;

export interface UseSearchResultsOptions {
  topics?: TopicLens[];
  submitted?: boolean;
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
  degraded: boolean;
  typeFilterLabel: string | null;
  hasResults: boolean;
}): string {
  const quoted = `“${args.trimmedQuery}”`;
  if (!args.trimmedQuery) return 'Search public records';
  if (args.isTooShort) return 'Type at least two characters';
  if (args.searchError) return 'Search unavailable';
  if (args.searchLoading) return `Searching public records for ${quoted}…`;
  if (!args.hasResults) return args.degraded ? `Search incomplete for ${quoted}` : `No matches for ${quoted}`;
  return args.typeFilterLabel
    ? `${args.typeFilterLabel} results for ${quoted}`
    : `Top results for ${quoted}`;
}

interface SearchMeta {
  livePending: boolean;
  pendingCatalogs: string[];
  catalogStatus: MultiCatalogSearchResponse['catalogStatus'];
  degraded: boolean;
  unfinishedTables: string[];
  nameAnswers: NameAnswer[];
  identifierNote: string | null;
  correction: SearchCorrectionMeta | null;
  guidanceMessage: string | null;
  suggestedExamples: string[];
  aliasNote: string | null;
  fallbackNotice: MultiCatalogSearchResponse['fallbackNotice'] | null;
  recognizedFormat: MultiCatalogSearchResponse['recognizedFormat'] | null;
  intentNote: MultiCatalogSearchResponse['intentNote'] | null;
}

function mapResponseToMeta(res: MultiCatalogSearchResponse | undefined): SearchMeta {
  return {
    livePending: Boolean(res?.livePending),
    pendingCatalogs: res?.pendingCatalogs ?? [],
    catalogStatus: res?.catalogStatus,
    degraded: Boolean(res?.degraded && !res.livePending),
    unfinishedTables: res?.unfinishedTables ?? [],
    nameAnswers: res?.nameAnswers ?? [],
    identifierNote: res?.identifierNote ?? null,
    correction: res?.correction ?? null,
    guidanceMessage: res?.guidanceMessage ?? null,
    suggestedExamples: res?.suggestedExamples?.length
      ? res.suggestedExamples
      : [...VERIFIED_SEARCH_EXAMPLES],
    aliasNote: res?.aliasNote ?? null,
    fallbackNotice: res?.fallbackNotice ?? null,
    recognizedFormat: res?.recognizedFormat ?? null,
    intentNote: res?.intentNote ?? null,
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
  const [expandedQuery, setExpandedQuery] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<'relevance' | 'newest'>('relevance');
  const collapseGroups = expandedQuery !== trimmedQuery;
  if (expandedQuery !== null && collapseGroups) setExpandedQuery(null);

  const { response, error, loading, requestKey, retry: retrySearch } = useSearchRequest(
    trimmedQuery.length >= MIN_QUERY_CHARS ? trimmedQuery : null,
    exactOnly, 'results', true,
    { collapseGroups, submitted: Boolean(browserEncoderConfig && options.submitted && !exactOnly) }
  );
  const pinned = useProgressivePinnedResults(requestKey, response, limit);
  const meta = useMemo(() => mapResponseToMeta(response), [response]);
  const { correction } = meta;
  const liveMatches = pinned.matches;

  const matchTypeBuckets = useMemo(() => groupDirectoryMatches(liveMatches), [liveMatches]);
  // A type filter from the address that matches nothing here falls back to all types
  const activeBucket = matchTypeBuckets.find((bucket) => bucket.key === typeFilter);
  const filteredLiveMatches = useMemo(() => {
    const base = activeBucket ? activeBucket.matches : liveMatches;
    if (sortOrder !== 'newest') return base;
    return [...base].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  }, [activeBucket, liveMatches, sortOrder]);
  const paginatedLiveMatches = filteredLiveMatches.slice(0, limit);

  const traceableMatch = useMemo(
    () =>
      liveMatches.find(
        (m) => !m.externalUrl && (m.engineGroup === 'organizations' || m.engineGroup === 'people')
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
  const totalResultCount =
    matchingTopics.length + matchingInsights.length + liveMatches.length + meta.nameAnswers.length;

  const initialMountQueryRef = useRef(trimmedQuery);
  if (trimmedQuery !== initialMountQueryRef.current && initialMountQueryRef.current !== '') {
    initialMountQueryRef.current = '';
  }
  const searchTimingRef = useRef({ requestKey: '', startedAt: Date.now() });
  if (searchTimingRef.current.requestKey !== requestKey) {
    searchTimingRef.current = { requestKey, startedAt: Date.now() };
  }
  const lastEmittedRef = useRef<{ queryNorm: string; searchId: string; settledAt: number } | null>(null);
  if (trimmedQuery.length < MIN_QUERY_CHARS) {
    lastEmittedRef.current = null;
  }

  useLayoutEffect(() => {
    const queryNorm = scrubClientQuery(trimmedQuery);
    const last = lastEmittedRef.current;
    if (last && queryNorm === last.queryNorm) {
      restoreActiveSearch(last.queryNorm, last.searchId, last.settledAt);
    } else {
      resetActiveSearchForQuery(trimmedQuery);
    }
  }, [trimmedQuery]);

  const settled =
    trimmedQuery.length >= MIN_QUERY_CHARS &&
    !loading &&
    !meta.livePending &&
    (Boolean(response) || Boolean(error));
  const hasLiveCatalog = Boolean(
    meta.catalogStatus &&
      Object.values(meta.catalogStatus).some((s) => s === 'complete' || s === 'partial')
  );
  const enginePath = hasLiveCatalog ? 'ddk-search' : 'static-index';
  const searchStatus = error
    ? 'error'
    : meta.degraded
      ? 'degraded'
      : totalResultCount === 0
        ? 'zero'
        : 'ok';
  const immediateSearch =
    Boolean(options.submitted) ||
    (trimmedQuery.length >= MIN_QUERY_CHARS && trimmedQuery === initialMountQueryRef.current);

  useLayoutEffect(() => {
    if (!settled || !isTelemetryEnabled()) {
      registerPendingSearch(null);
      return undefined;
    }
    const queryNorm = scrubClientQuery(trimmedQuery);
    if (!queryNorm || lastEmittedRef.current?.queryNorm === queryNorm) {
      registerPendingSearch(null);
      return undefined;
    }
    const settledAt = Date.now();
    const latencyMs = Math.max(0, settledAt - searchTimingRef.current.startedAt);
    const searchId = newSearchId();
    const emit = () => {
      if (lastEmittedRef.current?.queryNorm === queryNorm) return;
      lastEmittedRef.current = { queryNorm, searchId, settledAt };
      trackSearch({
        surface: 'search',
        route_template: '/#/search',
        query_norm: queryNorm,
        engine_path: enginePath,
        status: searchStatus,
        search_id: searchId,
        latency_ms: latencyMs,
        result_count: totalResultCount,
        startedAt: settledAt,
      });
    };
    if (immediateSearch) {
      emit();
      return undefined;
    }
    registerPendingSearch(emit);
    const timer = setTimeout(() => {
      registerPendingSearch(null);
      emit();
    }, SEARCH_SETTLE_IDLE_MS);
    return () => {
      clearTimeout(timer);
      registerPendingSearch(null);
    };
  }, [settled, trimmedQuery, enginePath, searchStatus, totalResultCount, immediateSearch]);

  const searchLoading = loading || pinned.waiting || (meta.livePending && !hasResults);
  const searchSlow = useSlowLoading(searchLoading);
  const headingText = buildSearchHeadingText({
    trimmedQuery,
    isTooShort,
    searchError: error?.userMessage ?? null,
    searchLoading,
    degraded: meta.degraded,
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
    liveMatches,
    progressive: pinned.progressive,
    newMatchCount: pinned.newCount,
    applyRanking: pinned.applyRanking,
    collapseGroups,
    onExpandCollapsedGroups: () => setExpandedQuery(trimmedQuery),
    onResetCollapsedGroups: () => setExpandedQuery(null),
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
    sortOrder,
    setSortOrder,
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
