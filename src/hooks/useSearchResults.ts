import { useCallback, useMemo, useState } from 'react';
import { browserEncoderConfig } from '../config/search';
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
  const filteredLiveMatches = activeBucket ? activeBucket.matches : liveMatches;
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
