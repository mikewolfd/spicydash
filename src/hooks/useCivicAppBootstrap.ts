import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DASHBOARD_DIRECTORY_30 } from '../data/dashboardDirectory';
import type {
  FederationGraphPayload,
  LiveCatalogGraph,
  LiveDdkIndex,
  PrecomputedTrail,
} from '../types/catalog';
import type {
  InsightDashboard,
  LiveActivityFeedPayload,
} from '../types/entities';
import {
  fetchLiveCatalogGraph,
  fetchLiveDdkIndex,
} from '../utils/ddkBridge';
import {
  fetchAllLiveInsights,
  fetchLiveInsightById,
} from '../utils/liveInsightsClient';
import {
  fetchFederationGraph,
  fetchLiveActivity,
  fetchPrecomputedTrails,
} from '../utils/multiCatalogClient';
import { classifyFetchError } from '../utils/userSafeError';
import { useSlowLoading } from './useSlowLoading';

export function useCivicAppBootstrap(activeInsightId: string | null, drawerOpen: boolean) {
  const [liveDdkIndex, setLiveDdkIndex] = useState<LiveDdkIndex | null>(null);
  const [liveInsights, setLiveInsights] = useState<InsightDashboard[]>(
    () => DASHBOARD_DIRECTORY_30
  );
  const [insightsLoading, setInsightsLoading] = useState(true);
  const insightsSlow = useSlowLoading(insightsLoading);
  const [insightsError, setInsightsError] = useState<string | null>(null);
  const [insightsRetryable, setInsightsRetryable] = useState(true);
  const [failedInsightCount, setFailedInsightCount] = useState(0);
  const [insightsRetryNonce, setInsightsRetryNonce] = useState(0);

  const [activeInsightLoading, setActiveInsightLoading] = useState(false);
  const activeInsightSlow = useSlowLoading(activeInsightLoading);
  const [activeInsightError, setActiveInsightError] = useState<string | null>(null);
  const [activeInsightRetryable, setActiveInsightRetryable] = useState(true);
  const [activeInsightRetryNonce, setActiveInsightRetryNonce] = useState(0);

  const [activityFeed, setActivityFeed] = useState<LiveActivityFeedPayload | null>(null);
  const [activityLoading, setActivityLoading] = useState(true);
  const activitySlow = useSlowLoading(activityLoading);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [activityRetryable, setActivityRetryable] = useState(true);
  const [activityRetryNonce, setActivityRetryNonce] = useState(0);

  const [allPrecomputedTrails, setAllPrecomputedTrails] = useState<PrecomputedTrail[]>([]);
  const [liveCatalogGraph, setLiveCatalogGraph] = useState<LiveCatalogGraph | null>(null);
  const [catalogGraphLoading, setCatalogGraphLoading] = useState(false);
  const graphFetchStartedRef = useRef(false);

  const [federationGraph, setFederationGraph] = useState<FederationGraphPayload | null>(null);
  const [federationLoading, setFederationLoading] = useState(false);
  const federationFetchStartedRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchLiveDdkIndex()
      .then((index) => {
        if (!controller.signal.aborted) setLiveDdkIndex(index);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          console.warn('[useCivicAppBootstrap] live DDK catalog index unavailable:', err);
        }
      });
    fetchPrecomputedTrails(undefined, controller.signal)
      .then((bundle) => {
        if (!controller.signal.aborted && bundle.trails && bundle.trails.length > 0) {
          setAllPrecomputedTrails(bundle.trails);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          console.warn('[useCivicAppBootstrap] precomputed trails unavailable:', err);
        }
      });
    return () => {
      controller.abort();
    };
  }, [insightsRetryNonce]);

  useEffect(() => {
    let active = true;
    setInsightsLoading(true);
    setInsightsError(null);
    fetchAllLiveInsights(insightsRetryNonce > 0)
      .then((envelope) => {
        if (!active) return;
        const liveById = new Map(envelope.insights.map((ins) => [ins.id, ins]));
        setLiveInsights((prev) =>
          prev.map((entry) => liveById.get(entry.id) ?? entry)
        );
        setFailedInsightCount(envelope.failedIds?.length ?? 0);
      })
      .catch((err) => {
        if (!active) return;
        const info = classifyFetchError(err, 'dashboards');
        setInsightsError(info.userMessage);
        setInsightsRetryable(info.retryable);
      })
      .finally(() => {
        if (active) setInsightsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [insightsRetryNonce]);

  useEffect(() => {
    const controller = new AbortController();
    setActivityLoading(true);
    setActivityError(null);
    fetchLiveActivity(activityRetryNonce > 0, controller.signal)
      .then((payload) => {
        if (!controller.signal.aborted) setActivityFeed(payload);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          const info = classifyFetchError(err, 'recent federal activity');
          setActivityError(info.userMessage);
          setActivityRetryable(info.retryable);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setActivityLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [activityRetryNonce]);

  const insightsById = useMemo(
    () => new Map(liveInsights.map((i) => [i.id, i])),
    [liveInsights]
  );

  useEffect(() => {
    if (!activeInsightId) {
      setActiveInsightError(null);
      setActiveInsightLoading(false);
      return;
    }
    const existing = insightsById.get(activeInsightId);
    if (existing && existing.dataSource === 'live') {
      setActiveInsightError(null);
      setActiveInsightLoading(false);
      return;
    }

    let active = true;
    setActiveInsightLoading(true);
    setActiveInsightError(null);
    fetchLiveInsightById(activeInsightId, activeInsightRetryNonce > 0)
      .then((payload) => {
        if (!active) return;
        setLiveInsights((prev) => {
          const exists = prev.some((item) => item.id === payload.insight.id);
          return exists
            ? prev.map((item) =>
                item.id === payload.insight.id ? payload.insight : item
              )
            : [...prev, payload.insight];
        });
      })
      .catch((err) => {
        if (!active) return;
        const info = classifyFetchError(err, 'this dashboard');
        setActiveInsightError(info.userMessage);
        setActiveInsightRetryable(info.retryable);
      })
      .finally(() => {
        if (active) setActiveInsightLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeInsightId, insightsById, activeInsightRetryNonce]);

  useEffect(() => {
    if (!drawerOpen || liveCatalogGraph || graphFetchStartedRef.current) {
      return;
    }
    graphFetchStartedRef.current = true;
    setCatalogGraphLoading(true);
    fetchLiveCatalogGraph(liveDdkIndex?.catalogDdkUrl)
      .then((graph) => setLiveCatalogGraph(graph))
      .catch((err) => {
        console.warn('[useCivicAppBootstrap] live catalog graph fetch failed:', err);
        graphFetchStartedRef.current = false;
      })
      .finally(() => setCatalogGraphLoading(false));
  }, [drawerOpen, liveCatalogGraph, liveDdkIndex?.catalogDdkUrl]);

  useEffect(() => {
    if (!drawerOpen || federationGraph || federationFetchStartedRef.current) {
      return;
    }
    federationFetchStartedRef.current = true;
    setFederationLoading(true);
    fetchFederationGraph()
      .then((fed) => setFederationGraph(fed))
      .catch((err) => {
        console.warn('[useCivicAppBootstrap] federation graph fetch failed:', err);
        federationFetchStartedRef.current = false;
      })
      .finally(() => setFederationLoading(false));
  }, [drawerOpen, federationGraph]);

  const retryInsights = useCallback(() => setInsightsRetryNonce((n) => n + 1), []);
  const retryActivity = useCallback(() => setActivityRetryNonce((n) => n + 1), []);
  const retryActiveInsight = useCallback(() => setActiveInsightRetryNonce((n) => n + 1), []);
  const resetActiveInsightRetry = useCallback(() => setActiveInsightRetryNonce(0), []);

  return {
    liveDdkIndex,
    liveInsights,
    insightsById,
    insightsLoading,
    insightsSlow,
    insightsError,
    insightsRetryable,
    failedInsightCount,
    retryInsights,
    activeInsightLoading,
    activeInsightSlow,
    activeInsightError,
    activeInsightRetryable,
    retryActiveInsight,
    resetActiveInsightRetry,
    activityFeed,
    activityLoading,
    activitySlow,
    activityError,
    activityRetryable,
    retryActivity,
    allPrecomputedTrails,
    liveCatalogGraph,
    catalogGraphLoading,
    federationGraph,
    federationLoading,
  };
}
