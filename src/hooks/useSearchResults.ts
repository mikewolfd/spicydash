import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TOPIC_LENSES } from '../data/insightsAndTopics';
import type {
  InsightDashboard,
  LiveSearchMatch,
  MultiCatalogSearchResponse,
  SearchCorrectionMeta,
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

export interface UseSearchResultsOptions {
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
  return `${count.toLocaleString('en-US')} ${args.totalCount === 1 ? 'match' : 'matches'} for “${args.trimmedQuery}”`;
}

function matchLocalTopicsAndInsights(
  trimmedQuery: string,
  localUnsupported: string | null,
  insights: InsightDashboard[]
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
    matchingTopics: TOPIC_LENSES.filter(
      (t) =>
        aliasTopicIds.has(t.id) ||
        matchesBoundaryAwareQuery(trimmedQuery, { title: t.name, subtitle: t.subtitle, keywords: t.keywords })
    ),
    matchingInsights: insights.filter(
      (ins) => aliasInsightIds.has(ins.id) || matchesDashboard(trimmedQuery, ins)
    ),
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

  const [liveMatches, setLiveMatches] = useState<LiveSearchMatch[]>([]);
  const [totalDirectoryMatches, setTotalDirectoryMatches] = useState(0);
  const [localLimit, setLocalLimit] = useState(options.initialLimit ?? 18);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchSlow, setSearchSlow] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [localExactOnly, setLocalExactOnly] = useState(Boolean(options.initialExactOnly));
  const [detectedIdLabel, setDetectedIdLabel] = useState<string | null>(null);
  const [correction, setCorrection] = useState<SearchCorrectionMeta | null>(null);
  const [guidanceMessage, setGuidanceMessage] = useState<string | null>(null);
  const [suggestedExamples, setSuggestedExamples] = useState<string[]>([
    ...VERIFIED_SEARCH_EXAMPLES,
  ]);
  const [aliasNote, setAliasNote] = useState<string | null>(null);
  const [missingCaseNote, setMissingCaseNote] = useState<string | null>(null);
  const [intentNote, setIntentNote] = useState<
    MultiCatalogSearchResponse['intentNote'] | null
  >(null);
  const [localTypeFilter, setLocalTypeFilter] = useState<string>(
    options.initialTypeFilter || 'all'
  );
  const requestIdRef = useRef(0);
  const prevQueryRef = useRef(trimmedQuery);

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
      if (options.onChangeTypeFilter) {
        options.onChangeTypeFilter(next);
      } else {
        setLocalTypeFilter(next);
      }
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
    setLiveMatches([]);
    setTotalDirectoryMatches(0);
    setDetectedIdLabel(null);
    setSearchError(null);
    setSearchSlow(false);
    setCorrection(null);
    setGuidanceMessage(localUnsupported);
    setAliasNote(null);
    setMissingCaseNote(null);
    setIntentNote(null);
    setSuggestedExamples([...VERIFIED_SEARCH_EXAMPLES]);

    if (!trimmedQuery || trimmedQuery.length < 2 || localUnsupported) {
      setSearchLoading(false);
      return;
    }

    const controller = new AbortController();
    setSearchLoading(true);
    const slowTimer = setTimeout(() => {
      if (requestIdRef.current === requestId) setSearchSlow(true);
    }, 4000);
    const timer = setTimeout(() => {
      fetchMultiCatalogSearch(trimmedQuery, controller.signal, { exact: exactOnly })
        .then((res) => {
          if (requestIdRef.current !== requestId) return;
          setLiveMatches(res.matches);
          setTotalDirectoryMatches(
            typeof res.totalMatches === 'number'
              ? res.totalMatches
              : res.matches.length
          );
          setDetectedIdLabel(
            res.detectedIdentifiers[0]
              ? `${formatIdentifierName(res.detectedIdentifiers[0].name)} (${res.detectedIdentifiers[0].description})`
              : null
          );
          setCorrection(res.correction ?? null);
          setGuidanceMessage(res.guidanceMessage ?? null);
          setAliasNote(res.aliasNote ?? null);
          setMissingCaseNote(res.missingCaseNote ?? null);
          setIntentNote(res.intentNote ?? null);
          if (res.suggestedExamples?.length) {
            setSuggestedExamples(res.suggestedExamples);
          }
        })
        .catch(() => {
          if (controller.signal.aborted || requestIdRef.current !== requestId) return;
          setLiveMatches([]);
          setTotalDirectoryMatches(0);
          setSearchError(
            "Couldn't load search results. Check your connection and try again."
          );
        })
        .finally(() => {
          clearTimeout(slowTimer);
          if (requestIdRef.current === requestId) {
            setSearchLoading(false);
            setSearchSlow(false);
          }
        });
    }, 100);

    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(slowTimer);
    };
  }, [trimmedQuery, retryNonce, exactOnly, localUnsupported]);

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

  const { matchingTopics, matchingInsights } = useMemo(
    () => matchLocalTopicsAndInsights(trimmedQuery, localUnsupported, insights),
    [trimmedQuery, localUnsupported, insights]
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
