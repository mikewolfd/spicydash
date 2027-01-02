import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CivicNavigationActions } from '../context/CivicNavigationContext';
import type {
  CivicDestination,
  EntityArchetypeId,
  FeedStream,
} from '../types/navigation';
import type { InsightDashboard, TopicLens } from '../types/entities';
import type { EntitiesTab } from '../types/spicyEntities';
import {
  type ArchetypeRelState,
  type ExplorerRequest,
  type HomeRouteState,
  type ParsedAppRoute,
  buildAppRouteHash,
  jumpToSectionById,
  parseAppHashRoute,
  parseLegacyEntitiesSearch,
} from '../utils/destinationModel';
import {
  type TrailEntry,
  nextEntryId,
  readSavedHistoryMeta,
  writeHistoryState,
} from './routeHistory';
import {
  deriveImmediateArchetypeTitle,
  resolveBackLabel,
  resolveDocumentTitle,
} from './routeLabels';
import { describeAppView, trackViewOpen } from '../utils/telemetry';
import { useScrollRestoration } from './useScrollRestoration';
import { preserveWidgetParamsOnHash } from './useUrlWidgetParams';

export { resolveBackLabel, resolveDocumentTitle };

export type AppViewState = ParsedAppRoute;

type HomeSection = NonNullable<HomeRouteState['section']>;
type HomeView = Extract<AppViewState, { kind: 'home' }>;

const MAX_TRAIL_LENGTH = 13;
const DEFAULT_RESULTS_LIMIT = 18;
/** A search left alone this long is one the reader looked at. */
const TYPING_PAUSE_MS = 3000;

/** Section of the Dashboards index that a link with a subject group points at. */
export function dashboardGroupSectionId(groupId: string): string {
  return `group-${groupId}`;
}

function readInitialView(): AppViewState {
  if (typeof window === 'undefined') return { kind: 'home' };
  if (!window.location.hash && /\/entities\/?$/i.test(window.location.pathname)) {
    return parseLegacyEntitiesSearch(window.location.search);
  }
  return parseAppHashRoute(window.location.hash) ?? { kind: 'home' };
}

function isSamePage(a: AppViewState, b: AppViewState): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'insight' && b.kind === 'insight') return a.insightId === b.insightId;
  if (a.kind === 'topic' && b.kind === 'topic') return a.topicId === b.topicId;
  if (a.kind === 'source' && b.kind === 'source') return a.sourceId === b.sourceId;
  if (a.kind === 'watch' && b.kind === 'watch') return a.watchKind === b.watchKind && a.slug === b.slug;
  if (a.kind === 'entities' && b.kind === 'entities') {
    return a.tab === b.tab && a.entityId === b.entityId;
  }
  if (a.kind === 'archetype' && b.kind === 'archetype') {
    return a.archetype === b.archetype && a.key === b.key;
  }
  return a.kind !== 'not-found';
}

/** Waits for `find` to return an element, trying once per frame. */
function whenRendered(
  find: () => HTMLElement | null | undefined,
  use: (element: HTMLElement) => void,
  isCurrent: () => boolean,
  maxFrames: number
): void {
  let frames = 0;
  const attempt = () => {
    if (!isCurrent()) return;
    const element = find();
    if (element) {
      use(element);
      return;
    }
    frames += 1;
    if (frames < maxFrames) window.requestAnimationFrame(attempt);
  };
  window.requestAnimationFrame(attempt);
}

/**
 * After a move to another page, puts keyboard and screen-reader focus on the
 * page heading, or on the subject group that a Dashboards link names.
 */
function useFocusAfterNavigation(args: {
  view: AppViewState;
  mainRef: React.RefObject<HTMLDivElement | null>;
  pendingScrollTargetRef: React.RefObject<HomeSection | null>;
  lastNavWasPopRef: React.RefObject<boolean>;
}) {
  const { view, mainRef, pendingScrollTargetRef, lastNavWasPopRef } = args;
  const previousViewRef = useRef<AppViewState | null>(null);
  const navSeqRef = useRef(0);
  useEffect(() => {
    const previous = previousViewRef.current;
    const wasPop = lastNavWasPopRef.current;
    previousViewRef.current = view;
    lastNavWasPopRef.current = false;
    if (previous && isSamePage(view, previous)) return;

    navSeqRef.current += 1;
    const seq = navSeqRef.current;
    const isCurrent = () => navSeqRef.current === seq;
    if (wasPop || pendingScrollTargetRef.current) return;
    if (view.kind === 'dashboards' && view.groupId) {
      const sectionId = dashboardGroupSectionId(view.groupId);
      whenRendered(
        () => document.getElementById(sectionId),
        () => jumpToSectionById(sectionId),
        isCurrent,
        300
      );
      return;
    }
    if (!previous) return;
    whenRendered(
      () => mainRef.current?.querySelector('h1'),
      (heading) => {
        if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      },
      isCurrent,
      24
    );
  }, [view, mainRef, pendingScrollTargetRef, lastNavWasPopRef]);
}

function createCivicNavActions(handlers: {
  handleOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  handleOpenDashboardById: (insightId: string, explorer?: ExplorerRequest) => void;
  handleOpenTopicId: (topicId: string) => void;
  handleSubmitSearch: (query: string) => void;
  jumpToSection: (sectionId: string, filterRole?: string) => void;
}): CivicNavigationActions {
  return {
    navigateToDestination: (destination: CivicDestination) => {
      switch (destination.kind) {
        case 'archetype':
          handlers.handleOpenArchetype(destination.archetype, destination.key, destination.label);
          break;
        case 'dashboard':
          handlers.handleOpenDashboardById(
            destination.insightId,
            destination.explorer
              ? {
                  ...destination.explorer,
                  query: destination.explorer.query ?? '',
                  filter: destination.explorer.filter ?? 'all',
                }
              : undefined
          );
          break;
        case 'topic':
          handlers.handleOpenTopicId(destination.topicId);
          break;
        case 'search':
          handlers.handleSubmitSearch(destination.query);
          break;
        case 'jump':
          handlers.jumpToSection(destination.sectionId, destination.filterRole);
          break;
        case 'external':
        case 'none':
          break;
      }
    },
    openArchetype: handlers.handleOpenArchetype,
    openDashboard: handlers.handleOpenDashboardById,
    openSearch: handlers.handleSubmitSearch,
    openTopicId: handlers.handleOpenTopicId,
    jumpToSection: handlers.jumpToSection,
  };
}

/**
 * Handlers that change part of the current page's address (filters, paging)
 * without adding a history entry. Each one computes the next view once, from
 * the latest view, so two changes in one event never undo each other.
 */
function createRouteUpdaters(args: {
  setQueryInput: (query: string) => void;
  getView: () => AppViewState;
  applyInPlace: (next: AppViewState) => void;
  /** Shows the search after a changed query: a new page after a finished search, or the same one while typing. */
  applyQuery: (next: AppViewState) => void;
}) {
  const { setQueryInput, getView, applyInPlace, applyQuery } = args;
  const updateHome = (patch: Partial<HomeRouteState>) => {
    const current = getView();
    if (current.kind !== 'home') return;
    const merged = { ...current, ...patch };
    const next: HomeView = { kind: 'home' };
    if (merged.section) next.section = merged.section;
    if (merged.allDashboards) next.allDashboards = true;
    applyInPlace(next);
  };
  return {
    setHomeShowAllInsights: (allDashboards: boolean) => updateHome({ allDashboards }),
    setActivityStream: (stream: FeedStream) => {
      if (getView().kind !== 'activity') return;
      applyInPlace(stream === 'all' ? { kind: 'activity' } : { kind: 'activity', stream });
    },
    setDashboardGroup: (groupId: string) => {
      if (getView().kind === 'dashboards') applyInPlace({ kind: 'dashboards', groupId });
    },
    replaceResultsQuery: (query: string) => {
      setQueryInput(query);
      const current = getView();
      // Filters and paging belong to one query; they survive only while its words stay the same
      const keepsFilters =
        current.kind === 'results' && query.trim() === current.query.trim();
      if (keepsFilters) applyInPlace({ ...current, query });
      else applyQuery({ kind: 'results', query });
    },
    updateResultsState: (patch: { typeFilter?: string; exact?: boolean; limit?: number }) => {
      const current = getView();
      if (current.kind !== 'results') return;
      const { typeFilter, exact, limit } = { ...current, ...patch };
      applyInPlace({
        kind: 'results',
        query: current.query,
        ...(typeFilter && typeFilter !== 'all' ? { typeFilter } : {}),
        ...(exact ? { exact: true } : {}),
        ...(limit && limit > DEFAULT_RESULTS_LIMIT ? { limit } : {}),
      });
    },
    updateActiveExplorer: (explorer: ExplorerRequest) => {
      const current = getView();
      if (current.kind === 'insight') applyInPlace({ ...current, explorer });
    },
    updateArchetypeRelState: (relState: ArchetypeRelState) => {
      const current = getView();
      if (current.kind !== 'archetype') return;
      const next: ArchetypeRelState = {};
      if (relState.role && relState.role !== 'all') next.role = relState.role;
      if (relState.rq?.trim()) next.rq = relState.rq.trim();
      if (relState.page && relState.page > 1) next.page = relState.page;
      applyInPlace({
        kind: 'archetype',
        archetype: current.archetype,
        key: current.key,
        ...(Object.keys(next).length > 0 ? { relState: next } : {}),
      });
    },
  };
}

export interface UseCivicRouterOptions {
  insightsById: Map<string, InsightDashboard>;
  topicsById: Map<string, TopicLens>;
  onCloseDrawer: () => void;
  onResetInsightRetry: () => void;
}

/** The latest values, readable from event handlers that must not be rebuilt on every render. */
function useLatest<T>(value: T): React.RefObject<T> {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/**
 * Where the reader is and how they got there: the current view, the Back trail
 * and the name shown for the current page. `navRef` always holds the newest
 * values, so handlers that run before the next render still see them.
 */
function useNavigationState() {
  const [view, setView] = useState<AppViewState>(readInitialView);
  const [trail, setTrail] = useState<TrailEntry[]>(
    () => readSavedHistoryMeta()?.civicTrail ?? []
  );
  const [pageTitle, setPageTitleState] = useState<string | null>(() =>
    view.kind === 'archetype' ? deriveImmediateArchetypeTitle(view.archetype, view.key) : null
  );
  const navRef = useRef({ view, trail, pageTitle });

  const setPageTitle = useCallback((title: string | null) => {
    navRef.current.pageTitle = title;
    setPageTitleState(title);
  }, []);
  const showView = useCallback((next: AppViewState) => {
    navRef.current.view = next;
    setView(next);
  }, []);
  const showTrail = useCallback((next: TrailEntry[]) => {
    navRef.current.trail = next;
    setTrail(next);
  }, []);
  /** The trail to save when the reader moves on from the current page. */
  const trailWithCurrentPage = useCallback((): TrailEntry[] => {
    const current = navRef.current;
    const entry: TrailEntry = current.pageTitle
      ? { ...current.view, pageTitle: current.pageTitle }
      : current.view;
    return [...current.trail, entry].slice(-MAX_TRAIL_LENGTH);
  }, []);

  return { view, trail, pageTitle, navRef, setPageTitle, showView, showTrail, trailWithCurrentPage };
}

/**
 * Follows moves this app did not start itself: Back and Forward, plain
 * <a href="#/..."> links and typed addresses. Browsers report one move with
 * both popstate and hashchange.
 */
function useAddressChanges(args: {
  nav: ReturnType<typeof useNavigationState>;
  scroll: ReturnType<typeof useScrollRestoration>;
  pendingScrollTargetRef: React.RefObject<HomeSection | null>;
  lastNavWasPopRef: React.RefObject<boolean>;
  onArrive: (next: AppViewState) => void;
}) {
  const { scroll, pendingScrollTargetRef, lastNavWasPopRef, onArrive } = args;
  const { navRef, setPageTitle, showView, showTrail, trailWithCurrentPage } = args.nav;
  useEffect(() => {
    function handleAddressChange() {
      const parsed = parseAppHashRoute(window.location.hash || '');
      if (!parsed) return;
      const saved = readSavedHistoryMeta();
      const isKnownOtherEntry = saved !== null && saved.civicEntryId !== scroll.entryIdRef.current;
      if (!isKnownOtherEntry && buildAppRouteHash(parsed) === buildAppRouteHash(navRef.current.view)) {
        // Second event for a move already handled, or a link to the page already open
        if (!saved) {
          writeHistoryState(
            { civicEntryId: scroll.entryIdRef.current, civicTrail: navRef.current.trail },
            undefined,
            true
          );
        }
        return;
      }

      scroll.leaveEntry();
      let savedY: number | null = null;
      if (isKnownOtherEntry) {
        savedY = scroll.enterEntry(saved.civicEntryId) ?? saved.civicScrollY ?? null;
        showTrail(saved.civicTrail);
      } else {
        // A plain link made this entry, so nothing is saved on it yet
        const nextTrail = trailWithCurrentPage();
        const entryId = nextEntryId();
        scroll.enterEntry(entryId, 0);
        showTrail(nextTrail);
        writeHistoryState(
          { civicEntryId: entryId, civicTrail: nextTrail, civicScrollY: 0 },
          undefined,
          true
        );
      }

      lastNavWasPopRef.current = isKnownOtherEntry;
      onArrive(parsed);
      if (parsed.kind === 'home' && parsed.section && savedY === null) {
        pendingScrollTargetRef.current = parsed.section;
      }
      // A filter change on the same page keeps the name already shown
      if (!isSamePage(parsed, navRef.current.view)) {
        setPageTitle(
          parsed.kind === 'archetype'
            ? deriveImmediateArchetypeTitle(parsed.archetype, parsed.key)
            : null
        );
      }
      showView(parsed);
      if (savedY !== null) scroll.startRestoration(savedY);
      else if (!pendingScrollTargetRef.current) window.scrollTo({ top: 0, behavior: 'auto' });
    }
    window.addEventListener('popstate', handleAddressChange);
    window.addEventListener('hashchange', handleAddressChange);
    return () => {
      window.removeEventListener('popstate', handleAddressChange);
      window.removeEventListener('hashchange', handleAddressChange);
    };
  }, [
    navRef,
    scroll,
    setPageTitle,
    showTrail,
    showView,
    trailWithCurrentPage,
    pendingScrollTargetRef,
    lastNavWasPopRef,
    onArrive,
  ]);
}

function useTrackViewOpen(view: AppViewState): void {
  const lastTrackedViewKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const info = describeAppView(view);
    const key = `${info.routeTemplate}\0${info.itemId}`;
    if (lastTrackedViewKeyRef.current === key) return;
    const isInitial = lastTrackedViewKeyRef.current === null;
    lastTrackedViewKeyRef.current = key;
    trackViewOpen({
      surface: info.surface,
      route_template: info.routeTemplate,
      item_id: info.itemId,
      ...(isInitial ? {} : { referrer_kind: 'internal' }),
    });
  }, [view]);
}

function buildEntitiesViewState(next: {
  tab: EntitiesTab;
  entityId?: string;
  src?: string;
  dst?: string;
}): AppViewState {
  return {
    kind: 'entities',
    tab: next.tab,
    ...(next.entityId?.trim() ? { entityId: next.entityId.trim() } : {}),
    ...(next.src?.trim() ? { src: next.src.trim() } : {}),
    ...(next.dst?.trim() ? { dst: next.dst.trim() } : {}),
  };
}

export function useCivicRouter({
  insightsById,
  topicsById,
  onCloseDrawer,
  onResetInsightRetry,
}: UseCivicRouterOptions) {
  const nav = useNavigationState();
  const { view, trail, pageTitle, navRef, setPageTitle, showView, showTrail, trailWithCurrentPage } = nav;
  const [queryInput, setQueryInput] = useState(view.kind === 'results' ? view.query : '');
  const [submittedQuery, setSubmittedQuery] = useState<string | null>(null);
  const callbacksRef = useLatest({ onCloseDrawer, onResetInsightRetry, queryInput });
  const pendingScrollTargetRef = useRef<HomeSection | null>(
    view.kind === 'home' ? view.section ?? null : null
  );
  const lastNavWasPopRef = useRef(false);
  /** When the search words last changed by typing. 0 after a search was sent or opened. */
  const lastTypedRef = useRef(0);
  const mainRef = useRef<HTMLDivElement>(null);
  const scroll = useScrollRestoration();

  useFocusAfterNavigation({ view, mainRef, pendingScrollTargetRef, lastNavWasPopRef });
  useTrackViewOpen(view);

  useEffect(() => {
    document.title = resolveDocumentTitle(view, insightsById, topicsById, { pageTitle });
  }, [view, insightsById, topicsById, pageTitle]);

  const applyInPlace = useCallback(
    (next: AppViewState) => {
      showView(next);
      writeHistoryState(
        {
          civicEntryId: scroll.entryIdRef.current,
          civicTrail: navRef.current.trail,
          civicScrollY: window.scrollY,
        },
        preserveWidgetParamsOnHash(buildAppRouteHash(next), window.location.hash),
        true
      );
    },
    [navRef, scroll, showView]
  );

  const pushView = useCallback(
    (next: AppViewState, title: string | null = null) => {
      const nextHash = buildAppRouteHash(next);
      if (nextHash === window.location.hash) return;
      const outgoingY = scroll.leaveEntry();
      writeHistoryState(
        {
          civicEntryId: scroll.entryIdRef.current,
          civicTrail: navRef.current.trail,
          civicScrollY: outgoingY,
        },
        undefined,
        true
      );
      const nextTrail = trailWithCurrentPage();
      const entryId = nextEntryId();
      scroll.enterEntry(entryId, 0);
      lastNavWasPopRef.current = false;
      showTrail(nextTrail);
      setPageTitle(title);
      // The words belong to the search page. On a record they would read as a search of that record.
      if (next.kind !== 'results') setQueryInput('');
      showView(next);
      writeHistoryState({ civicEntryId: entryId, civicTrail: nextTrail, civicScrollY: 0 }, nextHash);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [navRef, scroll, setPageTitle, showTrail, showView, trailWithCurrentPage]
  );

  useAddressChanges({
    nav,
    scroll,
    pendingScrollTargetRef,
    lastNavWasPopRef,
    onArrive: useCallback(
      (next: AppViewState) => {
        callbacksRef.current.onCloseDrawer();
        setQueryInput(next.kind === 'results' ? next.query : '');
        setSubmittedQuery(null);
        lastTypedRef.current = 0;
        if (next.kind === 'insight') callbacksRef.current.onResetInsightRetry();
      },
      [callbacksRef]
    ),
  });

  useEffect(() => {
    if (view.kind !== 'home' || !pendingScrollTargetRef.current) return;
    pendingScrollTargetRef.current = null;
    window.requestAnimationFrame(() => jumpToSectionById('explore-dashboards'));
  }, [view]);

  const handleGoHome = useCallback(() => {
    scroll.leaveEntry();
    const entryId = nextEntryId();
    scroll.enterEntry(entryId, 0);
    pendingScrollTargetRef.current = null;
    lastNavWasPopRef.current = false;
    setQueryInput('');
    setSubmittedQuery(null);
    showTrail([]);
    setPageTitle(null);
    showView({ kind: 'home' });
    callbacksRef.current.onCloseDrawer();
    writeHistoryState({ civicEntryId: entryId, civicTrail: [], civicScrollY: 0 }, '#/');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [callbacksRef, scroll, setPageTitle, showTrail, showView]);

  const openView = useCallback(
    (next: AppViewState, title?: string | null) => {
      callbacksRef.current.onCloseDrawer();
      pendingScrollTargetRef.current = null;
      pushView(next, title);
    },
    [callbacksRef, pushView]
  );

  const handleGoToSection = useCallback(
    (section: 'dashboards' | 'entities' | 'topics' | 'activity' | 'search') => {
      openView(
        section === 'search'
          ? { kind: 'results', query: callbacksRef.current.queryInput.trim() }
          : section === 'entities'
            ? { kind: 'entities', tab: 'dossier' }
            : { kind: section }
      );
    },
    [callbacksRef, openView]
  );
  const handleNavigateEntities = useCallback(
    (
      next: { tab: EntitiesTab; entityId?: string; src?: string; dst?: string },
      replace = false
    ) => {
      const route = buildEntitiesViewState(next);
      if (replace) applyInPlace(route);
      else openView(route);
    },
    [applyInPlace, openView]
  );
  const handleSubmitSearch = useCallback(
    (rawQuery: string) => {
      const query = rawQuery.trim();
      setQueryInput(query);
      setSubmittedQuery(query);
      lastTypedRef.current = 0;
      openView({ kind: 'results', query });
    },
    [openView]
  );
  const handleOpenDashboardById = useCallback(
    (insightId: string, explorer?: ExplorerRequest) => {
      callbacksRef.current.onResetInsightRetry();
      openView({ kind: 'insight', insightId, explorer });
    },
    [callbacksRef, openView]
  );
  const handleOpenInsight = useCallback(
    (insight: InsightDashboard, explorer?: ExplorerRequest) =>
      handleOpenDashboardById(insight.id, explorer),
    [handleOpenDashboardById]
  );
  const handleOpenTopicId = useCallback(
    (topicId: string, name?: string) => openView({ kind: 'topic', topicId }, name),
    [openView]
  );
  const handleOpenTopic = useCallback(
    (topic: TopicLens) => handleOpenTopicId(topic.id, topic.name),
    [handleOpenTopicId]
  );
  const handleOpenArchetype = useCallback(
    (archetype: EntityArchetypeId, key: string, displayName?: string) =>
      openView(
        { kind: 'archetype', archetype, key },
        deriveImmediateArchetypeTitle(archetype, key, displayName)
      ),
    [openView]
  );
  const handleBack = useCallback(() => {
    callbacksRef.current.onCloseDrawer();
    if (navRef.current.trail.length > 0) window.history.back();
    else handleGoHome();
  }, [callbacksRef, navRef, handleGoHome]);

  const applyQuery = useCallback(
    (next: AppViewState) => {
      const { view: current } = navRef.current;
      const isFinished = Date.now() - lastTypedRef.current > TYPING_PAUSE_MS;
      setSubmittedQuery(null);
      lastTypedRef.current = Date.now();
      // Back then returns to each search the reader looked at, not to every letter typed.
      if (isFinished && current.kind === 'results' && current.query.trim()) pushView(next);
      else applyInPlace(next);
    },
    [applyInPlace, navRef, pushView]
  );
  const updaters = useMemo(
    () => createRouteUpdaters({ setQueryInput, getView: () => navRef.current.view, applyInPlace, applyQuery }),
    [applyInPlace, applyQuery, navRef]
  );
  const jumpToSection = useCallback(
    (sectionId: string, filterRole?: string) => {
      if (filterRole) updaters.updateArchetypeRelState({ role: filterRole });
      jumpToSectionById(sectionId);
    },
    [updaters]
  );
  const navActions = useMemo(
    () =>
      createCivicNavActions({
        handleOpenArchetype,
        handleOpenDashboardById,
        handleOpenTopicId,
        handleSubmitSearch,
        jumpToSection,
      }),
    [handleOpenArchetype, handleOpenDashboardById, handleOpenTopicId, handleSubmitSearch, jumpToSection]
  );
  const backLabel = useMemo(
    () => resolveBackLabel(trail, insightsById, topicsById),
    [trail, insightsById, topicsById]
  );
  const home: HomeRouteState = view.kind === 'home' ? view : {};

  return {
    view,
    queryInput,
    submittedQuery,
    setQueryInput,
    homeShowAllInsights: Boolean(home.allDashboards),
    mainRef,
    backLabel,
    navActions,
    pageTitle,
    setPageTitle,
    handleGoHome,
    handleGoToSection,
    handleNavigateEntities,
    handleSubmitSearch,
    handleOpenInsight,
    handleOpenTopic,
    handleOpenArchetype,
    handleBack,
    ...updaters,
  };
}
