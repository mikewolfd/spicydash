import { useCallback, useEffect, useMemo, useState } from 'react';
import { DASHBOARD_DIRECTORY_26, isKnownDashboardId } from '../data/dashboardDirectory';
import type { PrecomputedTrail } from '../types/catalog';
import type { InsightDashboard, TopicLens } from '../types/entities';
import type { StaleDataNotice } from '../types/navigation';
import { fetchLiveCatalogGraph, fetchLiveDdkIndex } from '../utils/ddkBridge';
import type { ParsedAppRoute } from '../utils/destinationModel';
import {
  fetchAllLiveInsights,
  fetchLiveInsightById,
  type LiveInsightsResponse,
  type LiveSingleInsightResponse,
} from '../utils/liveInsightsClient';
import {
  fetchFederationGraph,
  fetchLiveActivity,
  fetchPrecomputedTrails,
  fetchTopicsIndex,
} from '../utils/multiCatalogClient';
import { classifyFetchError } from '../utils/userSafeError';
import { useLazyResource } from './useLazyResource';
import { useSlowLoading } from './useSlowLoading';

const NO_TRAILS: PrecomputedTrail[] = [];

/** The server adds `staleData` to an answer when it serves an earlier release during an outage. */
type MaybeStale<T> = T & { staleData?: StaleDataNotice };

interface LoadedDashboard {
  insight: InsightDashboard;
  staleData?: StaleDataNotice;
}

/** What the current page has to load. Everything else waits until a page needs it. */
export interface PageDataNeeds {
  allDashboards: boolean;
  topics: boolean;
  activity: boolean;
  catalogIndex: boolean;
  dashboardId: string | null;
}

export const NO_DATA_NEEDS: PageDataNeeds = {
  allDashboards: false,
  topics: false,
  activity: false,
  catalogIndex: false,
  dashboardId: null,
};

export function getPageDataNeeds(view: ParsedAppRoute, queryInput: string): PageDataNeeds {
  const isHome = view.kind === 'home';
  return {
    allDashboards: isHome || view.kind === 'dashboards',
    // Topic names feed the page itself or, once the reader types, the search suggestions
    topics:
      isHome ||
      view.kind === 'topics' ||
      view.kind === 'topic' ||
      view.kind === 'results' ||
      view.kind === 'not-found' ||
      queryInput.trim().length > 0,
    activity: isHome || view.kind === 'activity',
    catalogIndex: isHome || view.kind === 'insight',
    dashboardId: view.kind === 'insight' && isKnownDashboardId(view.insightId) ? view.insightId : null,
  };
}

function useTopics(isNeeded: boolean) {
  const topics = useLazyResource(
    isNeeded,
    (_refresh, signal) => fetchTopicsIndex(signal),
    'policy-area topics'
  );
  const topicsById = useMemo(() => {
    const map = new Map<string, TopicLens>();
    for (const t of topics.data?.topics ?? []) {
      map.set(t.slug, {
        id: t.slug,
        name: t.name,
        subtitle: t.definition || `${t.totalBills.toLocaleString('en-US')} bills across ${t.congressSpan}.`,
        keywords: t.keywords,
        insightIds: [],
      });
    }
    return map;
  }, [topics.data]);
  const topicList = useMemo(() => Array.from(topicsById.values()), [topicsById]);
  return { topics, topicsById, topicList };
}

/** Loads one dashboard for its own page, unless the full set already has it. */
function useSingleDashboard(
  dashboardId: string | null,
  insightsById: Map<string, InsightDashboard>,
  onLoaded: (loaded: LoadedDashboard) => void
) {
  const [retryNonce, setRetryNonce] = useState(0);
  const [failure, setFailure] = useState<{ id: string; message: string; retryable: boolean } | null>(null);
  const isLoaded = dashboardId !== null && insightsById.get(dashboardId)?.dataSource === 'live';
  const isMissing = dashboardId !== null && !isLoaded;

  useEffect(() => {
    if (!isMissing) return;
    let active = true;
    setFailure(null);
    fetchLiveInsightById(dashboardId, retryNonce > 0)
      .then((payload: MaybeStale<LiveSingleInsightResponse>) => {
        if (active) onLoaded({ insight: payload.insight, staleData: payload.staleData });
      })
      .catch((err: unknown) => {
        if (!active) return;
        console.warn(`[useCivicAppBootstrap] dashboard ${dashboardId} failed:`, err);
        const info = classifyFetchError(err, 'this dashboard');
        setFailure({ id: dashboardId, message: info.userMessage, retryable: info.retryable });
      });
    return () => {
      active = false;
    };
  }, [dashboardId, isMissing, retryNonce, onLoaded]);

  const error = isMissing && failure?.id === dashboardId ? failure : null;
  const loading = isMissing && !error;
  return {
    activeInsightLoading: loading,
    activeInsightSlow: useSlowLoading(loading),
    activeInsightError: error?.message ?? null,
    activeInsightRetryable: error?.retryable ?? true,
    retryActiveInsight: useCallback(() => setRetryNonce((n) => n + 1), []),
    resetActiveInsightRetry: useCallback(() => setRetryNonce(0), []),
  };
}

export function useCivicAppBootstrap(needs: PageDataNeeds, drawerOpen: boolean) {
  const catalogIndex = useLazyResource(
    needs.catalogIndex || drawerOpen,
    () => fetchLiveDdkIndex(),
    'the data catalog'
  );
  const dashboards = useLazyResource<MaybeStale<LiveInsightsResponse>>(
    needs.allDashboards,
    (refresh) => fetchAllLiveInsights(refresh),
    'dashboards'
  );
  const activity = useLazyResource(
    needs.activity,
    (refresh, signal) => fetchLiveActivity(refresh, signal),
    'recent federal activity'
  );
  const { topics, topicsById, topicList } = useTopics(needs.topics);
  const trails = useLazyResource(
    drawerOpen,
    (_refresh, signal) => fetchPrecomputedTrails(undefined, signal),
    'table guides'
  );
  const catalogGraph = useLazyResource(
    drawerOpen,
    () => fetchLiveCatalogGraph(),
    'table relationships'
  );
  const federation = useLazyResource(
    drawerOpen,
    (_refresh, signal) => fetchFederationGraph(signal),
    'connected catalogs'
  );

  const [singleDashboards, setSingleDashboards] = useState<LoadedDashboard[]>([]);
  const addSingleDashboard = useCallback((loaded: LoadedDashboard) => {
    setSingleDashboards((prev) => [
      ...prev.filter((item) => item.insight.id !== loaded.insight.id),
      loaded,
    ]);
  }, []);
  const liveInsights = useMemo(() => {
    const live = new Map(
      [
        ...singleDashboards.map((loaded) => loaded.insight),
        ...(dashboards.data?.insights ?? []),
      ].map((ins) => [ins.id, ins])
    );
    return DASHBOARD_DIRECTORY_26.map((entry) => live.get(entry.id) ?? entry);
  }, [singleDashboards, dashboards.data]);
  const insightsById = useMemo(
    () => new Map(liveInsights.map((i) => [i.id, i])),
    [liveInsights]
  );
  const activeInsight = useSingleDashboard(needs.dashboardId, insightsById, addSingleDashboard);
  // The full set wins over a dashboard loaded alone, so its notice does too
  const isInFullSet = dashboards.data?.insights.some((ins) => ins.id === needs.dashboardId);
  const dashboardStaleData =
    (isInFullSet
      ? dashboards.data?.staleData
      : singleDashboards.find((loaded) => loaded.insight.id === needs.dashboardId)?.staleData) ??
    null;

  return {
    liveDdkIndex: catalogIndex.data,
    liveInsights,
    insightsById,
    dashboards,
    failedInsightCount: dashboards.data?.failedIds?.length ?? 0,
    ...activeInsight,
    dashboardStaleData,
    activity,
    topics,
    topicsById,
    topicList,
    allPrecomputedTrails: trails.data?.trails ?? NO_TRAILS,
    liveCatalogGraph: catalogGraph.data,
    catalogGraphLoading: catalogGraph.loading,
    federationGraph: federation.data,
    federationLoading: federation.loading,
  };
}

export type CivicAppData = ReturnType<typeof useCivicAppBootstrap>;
