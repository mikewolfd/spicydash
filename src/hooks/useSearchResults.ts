import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TOPIC_LENSES } from '../data/insightsAndTopics';
import type { InsightDashboard, LiveSearchMatch } from '../types/entities';
import { formatIdentifierName } from '../utils/formatters';
import { fetchMultiCatalogSearch } from '../utils/multiCatalogClient';
import { detectQueryIntent } from '../utils/resolver';
import {
  groupDirectoryMatches,
  matchesBoundaryAwareQuery,
  matchesDashboard,
} from '../utils/searchMatching';

export function useSearchResults(query: string, insights: InsightDashboard[]) {
  const trimmedQuery = query.trim();
  const intent = detectQueryIntent(trimmedQuery);

  const [liveMatches, setLiveMatches] = useState<LiveSearchMatch[]>([]);
  const [totalDirectoryMatches, setTotalDirectoryMatches] = useState(0);
  const [visibleMatchLimit, setVisibleMatchLimit] = useState(18);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [detectedIdLabel, setDetectedIdLabel] = useState<string | null>(null);
  const [activeTypeFilter, setActiveTypeFilter] = useState<string>('all');
  const requestIdRef = useRef(0);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    setActiveTypeFilter('all');
    setVisibleMatchLimit(18);
    setLiveMatches([]);
    setTotalDirectoryMatches(0);
    setDetectedIdLabel(null);
    setSearchError(null);

    if (!trimmedQuery || trimmedQuery.length < 2) {
      setSearchLoading(false);
      return;
    }

    const controller = new AbortController();
    setSearchLoading(true);
    const timer = setTimeout(() => {
      fetchMultiCatalogSearch(trimmedQuery, controller.signal)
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
        })
        .catch((err) => {
          if (controller.signal.aborted || requestIdRef.current !== requestId) return;
          setLiveMatches([]);
          setSearchError(
            err instanceof Error
              ? err.message
              : 'Unable to reach the federal directory search.'
          );
        })
        .finally(() => {
          if (requestIdRef.current === requestId) setSearchLoading(false);
        });
    }, 100);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [trimmedQuery, retryNonce]);

  const matchTypeBuckets = useMemo(
    () => groupDirectoryMatches(liveMatches),
    [liveMatches]
  );

  const filteredLiveMatches =
    activeTypeFilter === 'all'
      ? liveMatches
      : matchTypeBuckets.find((bucket) => bucket.key === activeTypeFilter)?.matches ?? [];

  const paginatedLiveMatches = filteredLiveMatches.slice(0, visibleMatchLimit);

  const traceableMatch = useMemo(
    () =>
      liveMatches.find(
        (m) => m.engineGroup === 'organizations' || m.engineGroup === 'people'
      ),
    [liveMatches]
  );

  const matchingTopics = useMemo(() => {
    if (!trimmedQuery) return [];
    return TOPIC_LENSES.filter((t) =>
      matchesBoundaryAwareQuery(trimmedQuery, {
        title: t.name,
        subtitle: t.subtitle,
        keywords: t.keywords,
      })
    );
  }, [trimmedQuery]);

  const matchingInsights = useMemo(() => {
    if (!trimmedQuery) return insights;
    return insights.filter((ins) => matchesDashboard(trimmedQuery, ins));
  }, [trimmedQuery, insights]);

  const totalCount =
    matchingTopics.length + matchingInsights.length + filteredLiveMatches.length;

  const headingText = trimmedQuery
    ? searchLoading
      ? `Searching public records for “${trimmedQuery}”...`
      : `${(activeTypeFilter === 'all' ? Math.max(totalCount, totalDirectoryMatches + matchingTopics.length + matchingInsights.length) : totalCount).toLocaleString('en-US')} ${totalCount === 1 ? 'match' : 'matches'} for “${trimmedQuery}”`
    : `Browse ${insights.length} research dashboards`;

  const retrySearch = useCallback(() => setRetryNonce((n) => n + 1), []);
  const showMoreMatches = useCallback(
    () => setVisibleMatchLimit((n) => n + 18),
    []
  );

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
    searchError,
    detectedIdLabel,
    activeTypeFilter,
    setActiveTypeFilter,
    retrySearch,
    showMoreMatches,
  };
}
