import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CivicNavigationActions } from '../context/CivicNavigationContext';
import type {
  CivicDestination,
  EntityArchetypeId,
  FeedStream,
  InsightPillar,
} from '../types/navigation';
import type { InsightDashboard, TopicLens } from '../types/entities';
import {
  type ExplorerRequest,
  type ParsedAppRoute,
  buildAppRouteHash,
  jumpToSectionById,
  parseAppHashRoute,
} from '../utils/destinationModel';

export type AppViewState = ParsedAppRoute;

function readInitialRouteFromHash(): {
  view: AppViewState;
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
  return {
    view: parsed,
    query: parsed.kind === 'results' ? parsed.query : '',
    section: null,
  };
}

function writeHashForRoute(
  route: AppViewState,
  trail: AppViewState[] = [],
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
    window.location.hash = nextHash; // Restricted iframe history API fallback
  }
}

function resolveDocumentTitle(
  view: AppViewState,
  insightsById: Map<string, InsightDashboard>,
  topicsById: Map<string, TopicLens>
): string {
  const name =
    view.kind === 'results'
      ? `Results for ${view.query}`
      : view.kind === 'insight'
        ? insightsById.get(view.insightId)?.title
        : view.kind === 'topic'
          ? topicsById.get(view.topicId)?.name
          : view.kind === 'archetype'
            ? 'Public record'
            : 'Search across government';
  return `${name || 'Federal data'} · CivicLedger`;
}

function resolveBackLabel(
  history: AppViewState[],
  insightsById: Map<string, InsightDashboard>,
  topicsById: Map<string, TopicLens>
): string {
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
  return /^(org|person|urn):/.test(prev.key)
    ? 'Back to previous record'
    : `Back to ${prev.key}`;
}

function createCivicNavActions(handlers: {
  handleOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  handleOpenDashboardById: (insightId: string, explorer?: ExplorerRequest) => void;
  handleOpenTopic: (topic: TopicLens) => void;
  handleSubmitSearch: (query: string) => void;
  topicsById: Map<string, TopicLens>;
}): CivicNavigationActions {
  return {
    navigateToDestination: (destination: CivicDestination) => {
      if (destination.kind === 'archetype') {
        handlers.handleOpenArchetype(destination.archetype, destination.key);
      } else if (destination.kind === 'dashboard') {
        const exp = destination.explorer
          ? {
              query: destination.explorer.query ?? '',
              filter: destination.explorer.filter ?? 'all',
              tab: destination.explorer.tab,
              sort: destination.explorer.sort,
              dir: destination.explorer.dir,
              page: destination.explorer.page,
            }
          : undefined;
        handlers.handleOpenDashboardById(destination.insightId, exp);
      } else if (destination.kind === 'topic') {
        const top = handlers.topicsById.get(destination.topicId);
        if (top) handlers.handleOpenTopic(top);
      } else if (destination.kind === 'search') {
        handlers.handleSubmitSearch(destination.query);
      } else if (destination.kind === 'jump') {
        jumpToSectionById(destination.sectionId);
      }
    },
    openArchetype: handlers.handleOpenArchetype,
    openDashboard: handlers.handleOpenDashboardById,
    openSearch: handlers.handleSubmitSearch,
    openTopicId: (topicId: string) => {
      const top = handlers.topicsById.get(topicId);
      if (top) handlers.handleOpenTopic(top);
    },
    jumpToSection: (sectionId: string) => jumpToSectionById(sectionId),
  };
}

export interface UseCivicRouterOptions {
  insightsById: Map<string, InsightDashboard>;
  topicsById: Map<string, TopicLens>;
  onCloseDrawer: () => void;
  onResetInsightRetry: () => void;
}

export function useCivicRouter({
  insightsById,
  topicsById,
  onCloseDrawer,
  onResetInsightRetry,
}: UseCivicRouterOptions) {
  const initialRoute = useMemo(() => readInitialRouteFromHash(), []);
  const [view, setView] = useState<AppViewState>(initialRoute.view);
  const [history, setHistory] = useState<AppViewState[]>([]);
  const [queryInput, setQueryInput] = useState(initialRoute.query);
  const [homeFocusSection, setHomeFocusSection] = useState<'dashboards' | 'activity' | null>(
    initialRoute.section
  );
  const [homePillar, setHomePillar] = useState<'all' | InsightPillar>('all');
  const [homeShowAllInsights, setHomeShowAllInsights] = useState(false);
  const [homeStream, setHomeStream] = useState<FeedStream>('all');
  const [homeShowAllFeed, setHomeShowAllFeed] = useState(false);

  const pendingScrollTargetRef = useRef<'dashboards' | 'activity' | null>(initialRoute.section);
  const homeScrollYRef = useRef(0);
  const restoreHomeScrollRef = useRef(false);
  const mainRef = useRef<HTMLDivElement>(null);
  const previousView = useRef(view);

  useEffect(() => {
    const previous = previousView.current;
    const refining =
      (view.kind === 'results' && previous.kind === 'results') ||
      (view.kind === 'insight' && previous.kind === 'insight' && view.insightId === previous.insightId);
    if (view !== previous && !refining && !pendingScrollTargetRef.current) {
      mainRef.current?.focus({ preventScroll: true });
    }
    previousView.current = view;
    document.title = resolveDocumentTitle(view, insightsById, topicsById);
  }, [view, insightsById, topicsById]);

  const scrollToHomeSection = useCallback((section: 'dashboards' | 'activity') => {
    jumpToSectionById(section === 'dashboards' ? 'explore-dashboards' : 'recent-activity');
  }, []);

  const pushView = useCallback(
    (next: AppViewState) => {
      if (view.kind === 'home') homeScrollYRef.current = window.scrollY;
      if (buildAppRouteHash(next) === window.location.hash) return;
      const trail = [...history.slice(-12), view];
      setHistory(trail);
      setView(next);
      writeHashForRoute(next, trail);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [view, history]
  );

  useEffect(() => {
    function handleHashRouteChange() {
      const parsed = parseAppHashRoute(window.location.hash);
      if (!parsed) return;
      onCloseDrawer();
      setHistory(window.history.state?.civicTrail ?? []);
      if (parsed.kind === 'home') {
        setHomeFocusSection(parsed.section ?? null);
        if (parsed.section) pendingScrollTargetRef.current = parsed.section;
        setView({ kind: 'home' });
        if (parsed.section) requestAnimationFrame(() => scrollToHomeSection(parsed.section!));
        return;
      }
      if (parsed.kind === 'results') setQueryInput(parsed.query);
      if (parsed.kind === 'insight') onResetInsightRetry();
      setView(parsed);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    window.addEventListener('hashchange', handleHashRouteChange);
    window.addEventListener('popstate', handleHashRouteChange);
    return () => {
      window.removeEventListener('hashchange', handleHashRouteChange);
      window.removeEventListener('popstate', handleHashRouteChange);
    };
  }, [scrollToHomeSection, onCloseDrawer, onResetInsightRetry]);

  useEffect(() => {
    if (view.kind !== 'home') return;
    if (pendingScrollTargetRef.current) {
      const section = pendingScrollTargetRef.current;
      pendingScrollTargetRef.current = null;
      restoreHomeScrollRef.current = false;
      requestAnimationFrame(() => scrollToHomeSection(section));
    } else if (restoreHomeScrollRef.current) {
      restoreHomeScrollRef.current = false;
      const savedY = homeScrollYRef.current;
      requestAnimationFrame(() => window.scrollTo({ top: savedY, behavior: 'auto' }));
    }
  }, [view.kind, scrollToHomeSection]);

  const handleGoHome = useCallback(() => {
    setHistory([]);
    setQueryInput('');
    setHomeFocusSection(null);
    pendingScrollTargetRef.current = null;
    restoreHomeScrollRef.current = false;
    homeScrollYRef.current = 0;
    setView({ kind: 'home' });
    onCloseDrawer();
    writeHashForRoute({ kind: 'home' });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [onCloseDrawer]);

  const handleGoToSection = useCallback(
    (section: 'dashboards' | 'activity') => {
      onCloseDrawer();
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
    },
    [view.kind, onCloseDrawer, scrollToHomeSection]
  );

  const handleSubmitSearch = useCallback(
    (rawQuery: string) => {
      const cleaned = rawQuery.trim();
      setQueryInput(cleaned);
      pushView({ kind: 'results', query: cleaned });
    },
    [pushView]
  );

  const handleOpenDashboardById = useCallback(
    (insightId: string, explorer?: ExplorerRequest) => {
      onCloseDrawer();
      onResetInsightRetry();
      pushView({ kind: 'insight', insightId, explorer });
    },
    [onCloseDrawer, onResetInsightRetry, pushView]
  );

  const handleOpenInsight = useCallback(
    (insight: InsightDashboard, explorer?: ExplorerRequest) => {
      handleOpenDashboardById(insight.id, explorer);
    },
    [handleOpenDashboardById]
  );

  const handleOpenTopic = useCallback(
    (topic: TopicLens) => {
      onCloseDrawer();
      pushView({ kind: 'topic', topicId: topic.id });
    },
    [onCloseDrawer, pushView]
  );

  const handleOpenArchetype = useCallback(
    (archetype: EntityArchetypeId, key: string) => {
      onCloseDrawer();
      pushView({ kind: 'archetype', archetype, key });
    },
    [onCloseDrawer, pushView]
  );

  const handleBack = useCallback(() => {
    onCloseDrawer();
    if (history.length > 0) {
      restoreHomeScrollRef.current = history.at(-1)?.kind === 'home';
      window.history.back();
    } else {
      handleGoHome();
    }
  }, [history, onCloseDrawer, handleGoHome]);

  const replaceResultsQuery = useCallback(
    (val: string) => {
      setQueryInput(val);
      const next: AppViewState = { kind: 'results', query: val };
      setView(next);
      writeHashForRoute(next, history, true);
    },
    [history]
  );

  const updateActiveExplorer = useCallback(
    (explorer: ExplorerRequest) => {
      setView((current) => {
        if (current.kind !== 'insight') return current;
        const next: AppViewState = { ...current, explorer };
        writeHashForRoute(next, history, true);
        return next;
      });
    },
    [history]
  );

  const navActions = useMemo(
    () =>
      createCivicNavActions({
        handleOpenArchetype,
        handleOpenDashboardById,
        handleOpenTopic,
        handleSubmitSearch,
        topicsById,
      }),
    [handleOpenArchetype, handleOpenDashboardById, handleOpenTopic, handleSubmitSearch, topicsById]
  );

  const backLabel = useMemo(
    () => resolveBackLabel(history, insightsById, topicsById),
    [history, insightsById, topicsById]
  );

  return {
    view,
    queryInput,
    setQueryInput,
    homeFocusSection,
    homePillar,
    setHomePillar,
    homeShowAllInsights,
    setHomeShowAllInsights,
    homeStream,
    setHomeStream,
    homeShowAllFeed,
    setHomeShowAllFeed,
    mainRef,
    backLabel,
    navActions,
    handleGoHome,
    handleGoToSection,
    handleSubmitSearch,
    handleOpenInsight,
    handleOpenTopic,
    handleOpenArchetype,
    handleBack,
    replaceResultsQuery,
    updateActiveExplorer,
  };
}
