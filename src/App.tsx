import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { Header } from './components/Header';
import { SearchHomeView } from './components/SearchHomeView';
import { SearchResultsView } from './components/SearchResultsView';
import { TopicLensView } from './components/TopicLensView';
import { LiveErrorPanel } from './components/blocks/LiveErrorPanel';
import {
  CivicNavigationActions,
  CivicNavigationProvider,
} from './context/CivicNavigationContext';
import {
  buildAppRouteHash,
  jumpToSectionById,
  parseAppHashRoute,
} from './utils/destinationModel';
import { ALL_22_ARCHETYPES } from './data/archetypeRegistry';
import { DASHBOARD_DIRECTORY_30 } from './data/dashboardDirectory';
import { TOPIC_LENSES } from './data/insightsAndTopics';
import {
  CivicDestination,
  DdkTableRef,
  EntityArchetypeId,
  FederationGraphPayload,
  FeedStream,
  InsightDashboard,
  InsightPillar,
  LiveActivityFeedPayload,
  LiveCatalogGraph,
  LiveDdkIndex,
  PrecomputedTrail,
  TopicLens,
} from './types/civic';
import {
  DDK_CATALOG_WEB_URL,
  DDK_POINTER_URL,
  exportTableRowsToCsv,
  fetchLiveCatalogGraph,
  fetchLiveDdkIndex,
} from './utils/ddkBridge';
import {
  fetchAllLiveInsights,
  fetchLiveInsightById,
} from './utils/liveInsightsClient';
import {
  fetchFederationGraph,
  fetchLiveActivity,
  fetchPrecomputedTrails,
} from './utils/multiCatalogClient';
import { getTrailsForContext } from './utils/precomputedTrails';
import { triggerFileDownload } from './utils/downloadFile';

const InsightDashboardView = lazy(() => import('./components/InsightDashboardView').then(module => ({ default: module.InsightDashboardView })));
const DdkEtlDrawer = lazy(() => import('./components/DdkEtlDrawer').then(module => ({ default: module.DdkEtlDrawer })));
const LiveArchetypeView = lazy(() => import('./components/LiveArchetypeView').then(module => ({ default: module.LiveArchetypeView })));

type ViewState =
  | { kind: 'home' }
  | { kind: 'results'; query: string }
  | { kind: 'insight'; insightId: string }
  | { kind: 'topic'; topicId: string }
  | { kind: 'archetype'; archetype: EntityArchetypeId; key: string };

function readInitialRouteFromHash(): {
  view: ViewState;
  query: string;
  section: 'dashboards' | 'activity' | null;
} {
  if (typeof window === 'undefined') {
    return { view: { kind: 'home' }, query: '', section: null };
  }
  const parsed = parseAppHashRoute(window.location.hash);
  if (!parsed || parsed.kind === 'home') {
    return {
      view: { kind: 'home' },
      query: '',
      section: parsed?.kind === 'home' ? parsed.section ?? null : null,
    };
  }
  if (parsed.kind === 'results') {
    return {
      view: { kind: 'results', query: parsed.query },
      query: parsed.query,
      section: null,
    };
  }
  if (parsed.kind === 'insight') {
    return {
      view: { kind: 'insight', insightId: parsed.insightId },
      query: '',
      section: null,
    };
  }
  if (parsed.kind === 'topic') {
    return {
      view: { kind: 'topic', topicId: parsed.topicId },
      query: '',
      section: null,
    };
  }
  return {
    view: { kind: 'archetype', archetype: parsed.archetype, key: parsed.key },
    query: '',
    section: null,
  };
}

function writeHashForRoute(
  route:
    | { kind: 'home'; section?: 'dashboards' | 'activity' }
    | { kind: 'results'; query: string }
    | { kind: 'insight'; insightId: string }
    | { kind: 'topic'; topicId: string }
    | { kind: 'archetype'; archetype: EntityArchetypeId; key: string },
  trail: ViewState[] = [],
  replace = false
) {
  if (typeof window === 'undefined') return;
  const nextHash = buildAppRouteHash(route);
  if (window.location.hash === nextHash) return;
  try {
    if (replace) {
      window.history.replaceState({ civicTrail: trail }, '', nextHash);
    } else {
      window.history.pushState({ civicTrail: trail }, '', nextHash);
    }
  } catch {
    window.location.hash = nextHash;
  }
}

export default function App() {
  const initialRoute = useMemo(() => readInitialRouteFromHash(), []);
  const [view, setView] = useState<ViewState>(initialRoute.view);
  const [history, setHistory] = useState<ViewState[]>([]);
  const [queryInput, setQueryInput] = useState(initialRoute.query);
  const [liveDdkIndex, setLiveDdkIndex] = useState<LiveDdkIndex | null>(null);
  const [homeFocusSection, setHomeFocusSection] = useState<
    'dashboards' | 'activity' | null
  >(initialRoute.section);
  const [homePillar, setHomePillar] = useState<'all' | InsightPillar>('all');
  const [homeShowAllInsights, setHomeShowAllInsights] = useState(false);
  const [homeStream, setHomeStream] = useState<FeedStream>('all');
  const [homeShowAllFeed, setHomeShowAllFeed] = useState(false);
  const pendingScrollTargetRef = useRef<'dashboards' | 'activity' | null>(
    initialRoute.section
  );
  const homeScrollYRef = useRef(0);
  const restoreHomeScrollRef = useRef(false);

  // Clean number-free directory paints immediately; live Parquet and graph figures hydrate by ID
  const [liveInsights, setLiveInsights] = useState<InsightDashboard[]>(
    () => DASHBOARD_DIRECTORY_30
  );
  const [insightsLoading, setInsightsLoading] = useState(true);
  const [insightsError, setInsightsError] = useState<string | null>(null);
  const [failedInsightCount, setFailedInsightCount] = useState(0);
  const [insightsRetryNonce, setInsightsRetryNonce] = useState(0);

  // Strictly live single-insight fetch state
  const [activeInsightLoading, setActiveInsightLoading] = useState(false);
  const [activeInsightError, setActiveInsightError] = useState<string | null>(
    null
  );
  const [activeInsightRetryNonce, setActiveInsightRetryNonce] = useState(0);

  // Strictly live homepage activity feed state
  const [activityFeed, setActivityFeed] =
    useState<LiveActivityFeedPayload | null>(null);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [activityRetryNonce, setActivityRetryNonce] = useState(0);

  // Strictly live precomputed trails state
  const [allPrecomputedTrails, setAllPrecomputedTrails] = useState<
    PrecomputedTrail[]
  >([]);

  const [liveCatalogGraph, setLiveCatalogGraph] =
    useState<LiveCatalogGraph | null>(null);
  const [catalogGraphLoading, setCatalogGraphLoading] = useState(false);
  const graphFetchStartedRef = useRef(false);
  const [federationGraph, setFederationGraph] =
    useState<FederationGraphPayload | null>(null);
  const [federationLoading, setFederationLoading] = useState(false);
  const federationFetchStartedRef = useRef(false);
  const [etlDrawer, setEtlDrawer] = useState<{
    open: boolean;
    tableName?: string;
    trailId?: string;
    record?: { title: string; tables: DdkTableRef[] };
  }>({ open: false });

  useEffect(() => {
    let active = true;
    fetchLiveDdkIndex()
      .then((index) => {
        if (active) setLiveDdkIndex(index);
      })
      .catch(() => {
        // Non-blocking catalog metadata counter
      });
    fetchPrecomputedTrails()
      .then((bundle) => {
        if (active && bundle.trails && bundle.trails.length > 0) {
          setAllPrecomputedTrails(bundle.trails);
        }
      })
      .catch(() => {
        // Explicit zero fallback: leave trails empty if unreachable
      });
    return () => {
      active = false;
    };
  }, [insightsRetryNonce]);

  // Hydrate all 30 High-Level Insight dashboards strictly from live DDK Parquet & graph tables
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
        setInsightsError(
          err instanceof Error
            ? err.message
            : 'Unable to load live insight dashboards from the public DDK catalog.'
        );
      })
      .finally(() => {
        if (active) setInsightsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [insightsRetryNonce]);

  // Hydrate live homepage federal activity feed & real starter chips
  useEffect(() => {
    let active = true;
    setActivityLoading(true);
    setActivityError(null);
    fetchLiveActivity(activityRetryNonce > 0)
      .then((payload) => {
        if (active) setActivityFeed(payload);
      })
      .catch((err) => {
        if (active) {
          setActivityError(
            err instanceof Error
              ? err.message
              : 'Unable to load recent live federal activity.'
          );
        }
      })
      .finally(() => {
        if (active) setActivityLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activityRetryNonce]);

  const insightsById = useMemo(
    () => new Map(liveInsights.map((i) => [i.id, i])),
    [liveInsights]
  );

  // Fast-path: if the user opens an insight before the full 30-dashboard batch finishes, fetch that single live insight immediately
  useEffect(() => {
    if (view.kind !== 'insight') {
      setActiveInsightError(null);
      setActiveInsightLoading(false);
      return;
    }
    const existing = insightsById.get(view.insightId);
    if (
      existing &&
      existing.dataSource === 'live' &&
      activeInsightRetryNonce === 0
    ) {
      setActiveInsightError(null);
      setActiveInsightLoading(false);
      return;
    }

    let active = true;
    setActiveInsightLoading(true);
    setActiveInsightError(null);
    fetchLiveInsightById(view.insightId, activeInsightRetryNonce > 0)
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
        setActiveInsightError(
          err instanceof Error
            ? err.message
            : 'Unable to compute this live dashboard from the public DDK catalog.'
        );
      })
      .finally(() => {
        if (active) setActiveInsightLoading(false);
      });
    return () => {
      active = false;
    };
  }, [view, insightsById, activeInsightRetryNonce]);

  // Lazily fetch catalog.ddk.json relationship & concept graph when drawer opens
  useEffect(() => {
    if (!etlDrawer.open || liveCatalogGraph || graphFetchStartedRef.current) {
      return;
    }
    graphFetchStartedRef.current = true;
    setCatalogGraphLoading(true);
    fetchLiveCatalogGraph(liveDdkIndex?.catalogDdkUrl)
      .then((graph) => {
        setLiveCatalogGraph(graph);
      })
      .catch(() => {
        graphFetchStartedRef.current = false;
      })
      .finally(() => {
        setCatalogGraphLoading(false);
      });
  }, [etlDrawer.open, liveCatalogGraph, liveDdkIndex?.catalogDdkUrl]);

  // Lazily fetch 5-catalog DDK Federation Record Graph when drawer opens
  useEffect(() => {
    if (
      !etlDrawer.open ||
      federationGraph ||
      federationFetchStartedRef.current
    ) {
      return;
    }
    federationFetchStartedRef.current = true;
    setFederationLoading(true);
    fetchFederationGraph()
      .then((fed) => {
        setFederationGraph(fed);
      })
      .catch(() => {
        federationFetchStartedRef.current = false;
      })
      .finally(() => {
        setFederationLoading(false);
      });
  }, [etlDrawer.open, federationGraph]);

  const topicsById = useMemo(
    () => new Map(TOPIC_LENSES.map((t) => [t.id, t])),
    []
  );

  const mainRef = useRef<HTMLDivElement>(null);
  const previousView = useRef(view);
  useEffect(() => {
    if (view !== previousView.current && !(view.kind === 'results' && previousView.current.kind === 'results') && !pendingScrollTargetRef.current) {
      mainRef.current?.focus({ preventScroll: true });
    }
    previousView.current = view;
    const name = view.kind === 'results' ? 'Results for ' + view.query
      : view.kind === 'insight' ? insightsById.get(view.insightId)?.title
      : view.kind === 'topic' ? topicsById.get(view.topicId)?.name
      : view.kind === 'archetype' ? 'Public record' : 'Search across government';
    document.title = (name || 'Federal data') + ' · CivicLedger';
  }, [view, insightsById, topicsById]);

  const pushView = useCallback(
    (next: ViewState) => {
      if (view.kind === 'home') {
        homeScrollYRef.current = window.scrollY;
      }
      if (buildAppRouteHash(next) === window.location.hash) return;
      const trail = [...history.slice(-12), view];
      setHistory(trail);
      setView(next);
      writeHashForRoute(next, trail);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [view, history]
  );

  const scrollToHomeSection = useCallback(
    (section: 'dashboards' | 'activity') => {
      const targetId =
        section === 'dashboards' ? 'explore-dashboards' : 'recent-activity';
      jumpToSectionById(targetId);
    },
    []
  );

  // Sync browser Back/Forward and direct hash changes with React view state
  useEffect(() => {
    function handleHashRouteChange() {
      const parsed = parseAppHashRoute(window.location.hash);
      if (!parsed) return; // Keep current view for plain same-page section anchors (#agency-oira-rules)
      setEtlDrawer({ open: false });
      setHistory(window.history.state?.civicTrail ?? []);
      if (parsed.kind === 'home') {
        setHomeFocusSection(parsed.section ?? null);
        if (parsed.section) {
          pendingScrollTargetRef.current = parsed.section;
        }
        setView({ kind: 'home' });
        if (parsed.section) {
          requestAnimationFrame(() => scrollToHomeSection(parsed.section!));
        }
        return;
      }
      if (parsed.kind === 'results') {
        setQueryInput(parsed.query);
        setView({ kind: 'results', query: parsed.query });
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }
      if (parsed.kind === 'insight') {
        setActiveInsightRetryNonce(0);
        setView({ kind: 'insight', insightId: parsed.insightId });
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }
      if (parsed.kind === 'topic') {
        setView({ kind: 'topic', topicId: parsed.topicId });
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }
      setView({
        kind: 'archetype',
        archetype: parsed.archetype,
        key: parsed.key,
      });
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    window.addEventListener('hashchange', handleHashRouteChange);
    window.addEventListener('popstate', handleHashRouteChange);
    return () => {
      window.removeEventListener('hashchange', handleHashRouteChange);
      window.removeEventListener('popstate', handleHashRouteChange);
    };
  }, [scrollToHomeSection]);

  useEffect(() => {
    if (view.kind !== 'home') return;
    if (pendingScrollTargetRef.current) {
      const section = pendingScrollTargetRef.current;
      pendingScrollTargetRef.current = null;
      restoreHomeScrollRef.current = false;
      requestAnimationFrame(() => {
        scrollToHomeSection(section);
      });
      return;
    }
    if (restoreHomeScrollRef.current) {
      restoreHomeScrollRef.current = false;
      const savedY = homeScrollYRef.current;
      requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: 'auto' });
      });
    }
  }, [view.kind, scrollToHomeSection]);

  function handleGoHome() {
    setHistory([]);
    setQueryInput('');
    setHomeFocusSection(null);
    pendingScrollTargetRef.current = null;
    restoreHomeScrollRef.current = false;
    homeScrollYRef.current = 0;
    setView({ kind: 'home' });
    setEtlDrawer({ open: false });
    writeHashForRoute({ kind: 'home' });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function handleGoToSection(section: 'dashboards' | 'activity') {
    setEtlDrawer({ open: false });
    setHomeFocusSection(section);
    restoreHomeScrollRef.current = false;
    writeHashForRoute({ kind: 'home', section });
    if (view.kind === 'home') {
      scrollToHomeSection(section);
    } else {
      pendingScrollTargetRef.current = section;
      setHistory([]);
      setView({ kind: 'home' });
    }
  }

  function handleSubmitSearch(rawQuery: string) {
    const cleaned = rawQuery.trim();
    setQueryInput(cleaned);
    pushView({ kind: 'results', query: cleaned });
  }

  function handleOpenInsight(insight: InsightDashboard) {
    setEtlDrawer({ open: false });
    setActiveInsightRetryNonce(0);
    pushView({ kind: 'insight', insightId: insight.id });
  }

  function handleOpenDashboardById(insightId: string) {
    setEtlDrawer({ open: false });
    setActiveInsightRetryNonce(0);
    pushView({ kind: 'insight', insightId });
  }

  function handleOpenTopic(topic: TopicLens) {
    setEtlDrawer({ open: false });
    pushView({ kind: 'topic', topicId: topic.id });
  }

  function handleOpenArchetype(archetype: EntityArchetypeId, key: string) {
    setEtlDrawer({ open: false });
    pushView({ kind: 'archetype', archetype, key });
  }

  const navActions: CivicNavigationActions = {
    navigateToDestination: (destination: CivicDestination) => {
      if (destination.kind === 'archetype') {
        handleOpenArchetype(destination.archetype, destination.key);
        return;
      }
      if (destination.kind === 'dashboard') {
        handleOpenDashboardById(destination.insightId);
        return;
      }
      if (destination.kind === 'topic') {
        const top = topicsById.get(destination.topicId);
        if (top) {
          handleOpenTopic(top);
        }
        return;
      }
      if (destination.kind === 'search') {
        handleSubmitSearch(destination.query);
        return;
      }
      if (destination.kind === 'jump') {
        jumpToSectionById(destination.sectionId);
      }
    },
    openArchetype: handleOpenArchetype,
    openDashboard: handleOpenDashboardById,
    openSearch: handleSubmitSearch,
    openTopicId: (topicId: string) => {
      const top = topicsById.get(topicId);
      if (top) {
        handleOpenTopic(top);
      }
    },
    jumpToSection: (sectionId: string) => {
      jumpToSectionById(sectionId);
    },
  };

  function handleBack() {
    setEtlDrawer({ open: false });
    if (history.length > 0) {
      restoreHomeScrollRef.current = history.at(-1)?.kind === 'home';
      window.history.back();
    } else handleGoHome();
  }

  const activeInsight =
    view.kind === 'insight'
      ? (() => {
          const found = insightsById.get(view.insightId) ?? null;
          return found && found.dataSource === 'live' ? found : null;
        })()
      : null;
  const activeTopic =
    view.kind === 'topic' ? topicsById.get(view.topicId) ?? null : null;

  const backLabel = useMemo(() => {
    const prev = history[history.length - 1];
    if (!prev || prev.kind === 'home') return 'Back to Search';
    if (prev.kind === 'results') {
      return prev.query ? `Back to “${prev.query}”` : 'Back to Results';
    }
    if (prev.kind === 'insight') {
      const ins = insightsById.get(prev.insightId);
      return ins ? `Back to ${ins.title}` : 'Back';
    }
    if (prev.kind === 'topic') {
      const top = topicsById.get(prev.topicId);
      return top ? `Back to ${top.name}` : 'Back';
    }
    return /^(org|person|urn):/.test(prev.key) ? 'Back to previous record' : `Back to ${prev.key}`;
  }, [history, insightsById, topicsById]);

  const drawerContext = useMemo<{
    title: string;
    tables: DdkTableRef[];
    trails: PrecomputedTrail[];
    onExportCsv?: () => void;
  } | null>(() => {
    if (activeInsight) {
      const primaryTable = activeInsight.tables[0];
      const trails =
        activeInsight.precomputedTrails &&
        activeInsight.precomputedTrails.length > 0
          ? activeInsight.precomputedTrails
          : getTrailsForContext(allPrecomputedTrails, {
              insightId: activeInsight.id,
              limit: 2,
            });
      return {
        title: activeInsight.title,
        tables: activeInsight.ddkTables,
        trails,
        onExportCsv: primaryTable
          ? () => {
              const headers = primaryTable.columns.map((c) => c.label);
              const rows = primaryTable.rows.map((r) =>
                primaryTable.columns.map((c) => r.cells[c.key] ?? '')
              );
              const csv = exportTableRowsToCsv(activeInsight.id, headers, rows);
              triggerFileDownload(
                csv,
                `${activeInsight.id}-insight.csv`,
                'text/csv;charset=utf-8'
              );
            }
          : undefined,
      };
    }
    if (activeTopic) {
      return {
        title: activeTopic.name,
        tables: Array.from(new Map(liveInsights.filter(i => activeTopic.insightIds.includes(i.id))
          .flatMap(i => i.ddkTables).map(table => [table.tableName, table])).values()),
        trails: [],
      };
    }
    if (view.kind === 'archetype' && etlDrawer.record) {
      return {
        ...etlDrawer.record,
        trails: getTrailsForContext(allPrecomputedTrails, {
          archetype: view.archetype,
          limit: 2,
        }),
      };
    }
    return null;
  }, [activeInsight, activeTopic, view, allPrecomputedTrails, etlDrawer.record, liveInsights]);

  return (
    <CivicNavigationProvider actions={navActions}>
      <div className="min-h-screen flex flex-col bg-[#fcfcf7] text-[#1a211d]">
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-white focus:p-3 focus:underline"
          onClick={e => { e.preventDefault(); mainRef.current?.focus(); }}>Skip to content</a>
        <Header
          activeSection={
            view.kind === 'insight'
              ? 'dashboards'
              : view.kind === 'home'
                ? homeFocusSection ?? 'home'
                : 'other'
          }
          onGoHome={handleGoHome}
          onGoToSection={handleGoToSection}
        />

        <div ref={mainRef} id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
          {view.kind === 'home' && (
            <SearchHomeView
              query={queryInput}
              onQueryChange={setQueryInput}
              onSubmitSearch={handleSubmitSearch}
              onOpenInsight={handleOpenInsight}
              onOpenTopic={handleOpenTopic}
              onOpenArchetype={handleOpenArchetype}
              liveDdkIndex={liveDdkIndex}
              insights={liveInsights}
              insightsLoading={insightsLoading}
              insightsError={insightsError}
              failedInsightCount={failedInsightCount}
              onRetryInsights={() => setInsightsRetryNonce((n) => n + 1)}
              activityFeed={activityFeed}
              activityLoading={activityLoading}
              activityError={activityError}
              onRetryActivity={() => setActivityRetryNonce((n) => n + 1)}
              activePillar={homePillar}
              onChangePillar={setHomePillar}
              showAllInsights={homeShowAllInsights}
              onChangeShowAllInsights={setHomeShowAllInsights}
              activeStream={homeStream}
              onChangeStream={setHomeStream}
              showAllFeed={homeShowAllFeed}
              onChangeShowAllFeed={setHomeShowAllFeed}
            />
          )}

          {view.kind === 'results' && (
            <SearchResultsView
              query={queryInput}
              onQueryChange={(val) => {
                setQueryInput(val);
                const next = { kind: 'results' as const, query: val };
                setView(next);
                writeHashForRoute(next, history, true);
              }}
              onSubmitSearch={handleSubmitSearch}
              onOpenInsight={handleOpenInsight}
              onOpenTopic={handleOpenTopic}
              onOpenArchetype={handleOpenArchetype}
              onReset={() => {
                setQueryInput('');
                setView({ kind: 'results', query: '' });
                writeHashForRoute({ kind: 'results', query: '' }, history, true);
              }}
              insights={liveInsights}
            />
          )}

          {view.kind === 'archetype' && (
            <Suspense fallback={<p role="status" className="p-6 text-secondary">Loading record…</p>}>
              <LiveArchetypeView
                key={buildAppRouteHash(view)}
                archetype={view.archetype}
                entityKey={view.key}
                onBack={handleBack}
                backLabel={backLabel}
                onOpenArchetype={handleOpenArchetype}
                onOpenCatalogDrawer={({ title, ddkTables }) =>
                  setEtlDrawer({ open: true, tableName: ddkTables[0]?.tableName, record: { title, tables: ddkTables } })
                }
              />
            </Suspense>
          )}

          {view.kind === 'insight' && activeInsight && (
            <Suspense fallback={<p role="status" className="p-6 text-secondary">Loading dashboard…</p>}>
              <InsightDashboardView
                insight={activeInsight}
                searchQuery={queryInput}
                onSearchQueryChange={setQueryInput}
                onSubmitSearch={handleSubmitSearch}
                onOpenInsight={handleOpenInsight}
                onOpenTopic={handleOpenTopic}
                onOpenArchetype={handleOpenArchetype}
                onBack={handleBack}
                backLabel={backLabel}
                onOpenCatalogDrawer={(tableName, trailId) =>
                  setEtlDrawer({ open: true, tableName, trailId })
                }
                liveDdkIndex={liveDdkIndex}
                allInsights={liveInsights}
              />
            </Suspense>
          )}

          {view.kind === 'insight' && !activeInsight && (
            <main className="mx-auto max-w-[1160px] px-4 sm:px-6 pt-8 pb-20">
              <button
                type="button"
                onClick={handleBack}
                className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-[#4f6055] hover:text-[#245c3a] cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>{backLabel}</span>
              </button>
              {activeInsightLoading ? (
                <div className="rounded-xl border border-[#dfe5dc] bg-white p-10 text-center">
                  <p className="font-editorial text-2xl text-[#1a211d]">
                    Loading dashboard...
                  </p>
                  <p className="mt-1.5 text-xs text-[#4f6055]">
                    Querying public DDK Parquet tables for source federal
                    records.
                  </p>
                </div>
              ) : (
                <LiveErrorPanel
                  title="Could not load this dashboard"
                  detail={
                    activeInsightError ??
                    'The public DDK catalog did not return this dashboard.'
                  }
                  onRetry={() => setActiveInsightRetryNonce((n) => n + 1)}
                  retryLabel="Retry dashboard"
                />
              )}
            </main>
          )}

          {view.kind === 'topic' && activeTopic && (
            <TopicLensView
              topic={activeTopic}
              searchQuery={queryInput}
              onSearchQueryChange={setQueryInput}
              onSubmitSearch={handleSubmitSearch}
              onOpenInsight={handleOpenInsight}
              onOpenTopic={handleOpenTopic}
              onOpenArchetype={handleOpenArchetype}
              onBack={handleBack}
              backLabel={backLabel}
              onOpenCatalogDrawer={(tableName) =>
                setEtlDrawer({ open: true, tableName })
              }
              liveDdkIndex={liveDdkIndex}
              insights={liveInsights}
            />
          )}
        </div>

        <footer className="border-t border-[#dfe5dc] bg-[#fcfcf7]">
          <div className="mx-auto flex max-w-[1160px] flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-4 sm:px-6 py-6 text-xs text-[#4f6055]">
            <div className="flex items-center gap-1.5">
              <span aria-hidden="true" className="text-[#245c3a]">
                ✳
              </span>
              <span>
                <strong className="font-semibold text-[#1a211d]">
                  CivicLedger
                </strong>
                . Public federal records search and research dashboards.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <a
                href={DDK_CATALOG_WEB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#245c3a] hover:underline"
              >
                <span>Data catalog</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              {liveDdkIndex?.catalogDdkUrl ? (
                <a
                  href={liveDdkIndex.catalogDdkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`SpicyGov catalog.ddk.json (release ${liveDdkIndex.releaseShortId})`}
                  className="inline-flex items-center gap-1 font-mono text-[#4f6055] hover:text-[#245c3a] hover:underline"
                >
                  <span>Catalog JSON</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              ) : (
                <a
                  href={DDK_POINTER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[#4f6055] hover:text-[#245c3a]"
                >
                  <span>Release pointer</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </footer>

        {etlDrawer.open && drawerContext && (
          <Suspense fallback={<p role="status" className="p-6 text-secondary">Loading source tables…</p>}>
            <DdkEtlDrawer
              title={drawerContext.title}
              tables={drawerContext.tables}
              initialTableName={etlDrawer.tableName}
              initialTrailId={etlDrawer.trailId}
              precomputedTrails={drawerContext.trails}
              liveDdkIndex={liveDdkIndex}
              liveCatalogGraph={liveCatalogGraph}
              catalogGraphLoading={catalogGraphLoading}
              federationGraph={federationGraph}
              federationLoading={federationLoading}
              onExportCsv={drawerContext.onExportCsv}
              onClose={() => setEtlDrawer({ open: false })}
            />
          </Suspense>
        )}
      </div>
    </CivicNavigationProvider>
  );
}
