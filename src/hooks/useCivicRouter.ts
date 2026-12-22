import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CivicNavigationActions } from '../context/CivicNavigationContext';
import { getStableDashboardTitle, isKnownDashboardId } from '../data/dashboardDirectory';
import type {
  CivicDestination,
  EntityArchetypeId,
  FeedStream,
  InsightPillar,
} from '../types/navigation';
import type { InsightDashboard, TopicLens } from '../types/entities';
import { formatDisplayRecordTitle } from '../utils/dataTypeVisuals';
import {
  type ArchetypeRelState,
  type ExplorerRequest,
  type ParsedAppRoute,
  buildAppRouteHash,
  jumpToSectionById,
  parseAppHashRoute,
} from '../utils/destinationModel';
import { preserveWidgetParamsOnHash } from './useUrlWidgetParams';

export type AppViewState = ParsedAppRoute;

interface HistoryEntryMeta {
  civicEntryId: string;
  civicTrail: AppViewState[];
  civicScrollY?: number;
}

let entrySeq = 0;
function nextEntryId(): string {
  entrySeq += 1;
  return `cl-${Date.now()}-${entrySeq}`;
}

function readInitialRouteFromHash() {
  const empty = {
    view: { kind: 'home' } as AppViewState,
    query: '',
    section: null as 'dashboards' | 'activity' | null,
    pillar: 'all' as 'all' | InsightPillar,
    stream: 'all' as FeedStream,
    allDashboards: false,
    allFeed: false,
  };
  if (typeof window === 'undefined') return empty;
  const parsed = parseAppHashRoute(window.location.hash);
  if (!parsed || parsed.kind === 'home') {
    return {
      view: parsed ?? { kind: 'home' as const },
      query: '',
      section: parsed?.kind === 'home' ? parsed.section ?? null : null,
      pillar: parsed?.kind === 'home' ? parsed.pillar ?? 'all' : 'all',
      stream: parsed?.kind === 'home' ? parsed.stream ?? 'all' : 'all',
      allDashboards: parsed?.kind === 'home' ? Boolean(parsed.allDashboards) : false,
      allFeed: parsed?.kind === 'home' ? Boolean(parsed.allFeed) : false,
    };
  }
  return { ...empty, view: parsed, query: parsed.kind === 'results' ? parsed.query : '' };
}

function readHistoryMeta(): HistoryEntryMeta {
  if (typeof window === 'undefined') return { civicEntryId: 'ssr', civicTrail: [] };
  const raw = window.history.state as Partial<HistoryEntryMeta> | null;
  if (raw && typeof raw.civicEntryId === 'string') {
    return {
      civicEntryId: raw.civicEntryId,
      civicTrail: Array.isArray(raw.civicTrail) ? raw.civicTrail : [],
      civicScrollY: typeof raw.civicScrollY === 'number' ? raw.civicScrollY : undefined,
    };
  }
  return { civicEntryId: nextEntryId(), civicTrail: [] };
}

function writeHistoryState(meta: HistoryEntryMeta, hash?: string, replace = false): void {
  if (typeof window === 'undefined') return;
  const targetUrl = hash !== undefined ? hash : window.location.hash || '#/';
  try {
    if (replace) window.history.replaceState(meta, '', targetUrl);
    else window.history.pushState(meta, '', targetUrl);
  } catch {
    // Restricted iframe history API fallback
    if (hash !== undefined && window.location.hash !== hash) window.location.hash = hash;
  }
}

export function resolveDocumentTitle(
  view: AppViewState,
  insightsById: Map<string, InsightDashboard>,
  topicsById: Map<string, TopicLens>,
  overrides: { searchHeading?: string | null; activeArchetypeTitle?: string | null } = {}
): string {
  let name: string;
  switch (view.kind) {
    case 'home':
      name = 'Search across government.';
      break;
    case 'dashboards':
      name = 'Dashboards';
      break;
    case 'topics':
      name = 'Topics';
      break;
    case 'activity':
      name = 'Recent activity';
      break;
    case 'results':
      name =
        overrides.searchHeading ||
        (view.query.trim()
          ? `Searching public records for “${view.query.trim()}”…`
          : 'Search public records');
      break;
    case 'insight':
      name = isKnownDashboardId(view.insightId)
        ? getStableDashboardTitle(view.insightId, insightsById.get(view.insightId)?.title)
        : 'Dashboard not found';
      break;
    case 'topic': {
      const matchedTopic = topicsById.get(view.topicId);
      if (matchedTopic) {
        name = matchedTopic.name;
      } else if (topicsById.size > 0) {
        name = 'Topic not found';
      } else {
        name = view.topicId
          .split('-')
          .filter(Boolean)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
      }
      break;
    }
    case 'archetype':
      name = overrides.activeArchetypeTitle || 'Public record';
      break;
    case 'not-found':
      name = 'Page not found';
      break;
  }
  return `${name} · CivicLedger`;
}

export function resolveBackLabel(
  history: AppViewState[],
  insightsById: Map<string, InsightDashboard>,
  topicsById: Map<string, TopicLens>
): string {
  const prev = history[history.length - 1];
  if (!prev || prev.kind === 'home' || prev.kind === 'not-found') return 'Back to home';
  if (prev.kind === 'dashboards') return 'Back to dashboards';
  if (prev.kind === 'topics') return 'Back to topics';
  if (prev.kind === 'activity') return 'Back to recent activity';
  if (prev.kind === 'results') {
    return prev.query ? `Back to “${prev.query}”` : 'Back to search';
  }
  if (prev.kind === 'insight') {
    return isKnownDashboardId(prev.insightId)
      ? `Back to ${getStableDashboardTitle(prev.insightId, insightsById.get(prev.insightId)?.title)}`
      : 'Back to dashboards';
  }
  if (prev.kind === 'topic') {
    const top = topicsById.get(prev.topicId);
    return top ? `Back to ${top.name}` : 'Back to topics';
  }
  return /^(org|person|urn):/.test(prev.key)
    ? 'Back to previous record'
    : `Back to ${prev.key}`;
}

function useScrollRestoration() {
  const entryIdRef = useRef<string>(readHistoryMeta().civicEntryId);
  const scrollByEntryRef = useRef<Map<string, number>>(new Map());
  const pendingRestoreYRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    const meta = readHistoryMeta();
    entryIdRef.current = meta.civicEntryId;
    if (typeof meta.civicScrollY === 'number') {
      scrollByEntryRef.current.set(meta.civicEntryId, meta.civicScrollY);
    }
    writeHistoryState(meta, undefined, true);
  }, []);

  const persistCurrentScroll = useCallback(() => {
    if (typeof window === 'undefined' || pendingRestoreYRef.current !== null) return;
    scrollByEntryRef.current.set(entryIdRef.current, window.scrollY);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        persistCurrentScroll();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [persistCurrentScroll]);

  const startScrollRestoration = useCallback((targetY: number) => {
    if (typeof window === 'undefined') return;
    pendingRestoreYRef.current = targetY;
    let cancelled = false;
    const startedAt = Date.now();
    const cleanup = () => {
      cancelled = true;
      pendingRestoreYRef.current = null;
      observer?.disconnect();
      mutationObserver?.disconnect();
      window.clearInterval(intervalId);
      window.removeEventListener('wheel', cleanup);
      window.removeEventListener('touchstart', cleanup);
      window.removeEventListener('keydown', cleanup);
    };
    const apply = () => {
      if (cancelled) return;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo({ top: Math.min(targetY, maxScroll), behavior: 'auto' });
      const reached = Math.abs(window.scrollY - targetY) <= 4;
      if ((reached && maxScroll >= targetY - 4) || Date.now() - startedAt > 8000) cleanup();
    };
    const observer =
      typeof ResizeObserver !== 'undefined' && document.body ? new ResizeObserver(apply) : null;
    observer?.observe(document.body);
    const mutationObserver =
      typeof MutationObserver !== 'undefined' && document.body
        ? new MutationObserver(apply)
        : null;
    mutationObserver?.observe(document.body, { childList: true, subtree: true });
    const intervalId = window.setInterval(apply, 100);
    window.addEventListener('wheel', cleanup, { passive: true, once: true });
    window.addEventListener('touchstart', cleanup, { passive: true, once: true });
    window.addEventListener('keydown', cleanup, { once: true });
    window.requestAnimationFrame(apply);
  }, []);

  return { entryIdRef, scrollByEntryRef, pendingRestoreYRef, persistCurrentScroll, startScrollRestoration };
}

function useHeadingFocusOnNav(args: {
  view: AppViewState;
  mainRef: React.RefObject<HTMLDivElement | null>;
  pendingScrollTargetRef: React.RefObject<'dashboards' | 'activity' | null>;
  lastNavWasPopRef: React.RefObject<boolean>;
  onLeaveResults: () => void;
  onLeaveArchetype: () => void;
}) {
  const previousView = useRef(args.view);
  const mountedRef = useRef(false);
  const navSeqRef = useRef(0);
  const focusedNavSeqRef = useRef(-1);
  useEffect(() => {
    const previous = previousView.current;
    const isInitial = !mountedRef.current;
    mountedRef.current = true;
    const refining =
      (args.view.kind === 'results' && previous.kind === 'results') ||
      (args.view.kind === 'insight' && previous.kind === 'insight' && args.view.insightId === previous.insightId) ||
      (args.view.kind === 'archetype' && previous.kind === 'archetype' && args.view.archetype === previous.archetype && args.view.key === previous.key) ||
      (args.view.kind === 'home' && previous.kind === 'home');

    if (!isInitial && !refining && !args.pendingScrollTargetRef.current && !args.lastNavWasPopRef.current) {
      navSeqRef.current += 1;
      const seq = navSeqRef.current;
      let attempts = 0;
      const focusHeading = () => {
        if (focusedNavSeqRef.current === seq || navSeqRef.current !== seq) return;
        const h1 = args.mainRef.current?.querySelector('h1');
        if (h1 instanceof HTMLElement) {
          if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
          h1.focus({ preventScroll: true });
          focusedNavSeqRef.current = seq;
          return;
        }
        attempts += 1;
        if (attempts < 24) window.requestAnimationFrame(focusHeading);
      };
      window.requestAnimationFrame(focusHeading);
    }
    if (args.view.kind !== 'results' && previous.kind === 'results') args.onLeaveResults();
    if (args.view.kind !== 'archetype' && previous.kind === 'archetype') args.onLeaveArchetype();
    previousView.current = args.view;
    args.lastNavWasPopRef.current = false;
  }, [args.view, args.mainRef, args.pendingScrollTargetRef, args.lastNavWasPopRef, args.onLeaveResults, args.onLeaveArchetype]);
}

function deriveImmediateArchetypeTitle(
  archetype: EntityArchetypeId,
  key: string,
  displayName?: string
): string | null {
  const explicit = displayName?.trim();
  if (explicit && !/^(?:open|view|show)\b/i.test(explicit)) {
    return formatDisplayRecordTitle(explicit);
  }
  const trimmedKey = key.trim();
  if (
    trimmedKey &&
    !/^(?:org|person|urn|bill|plaw|cfr|usc|fec|ein|cik|npi|ccn|rin):/i.test(trimmedKey) &&
    !/^\d{4,}$/.test(trimmedKey) &&
    !/^[a-f0-9]{12,}$/i.test(trimmedKey) &&
    archetype !== 'executive-order'
  ) {
    return formatDisplayRecordTitle(trimmedKey);
  }
  if (archetype === 'executive-order' && /^\d+$/.test(trimmedKey)) {
    return `Executive Order ${trimmedKey}`;
  }
  return null;
}

function createCivicNavActions(handlers: {
  handleOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  handleOpenDashboardById: (insightId: string, explorer?: ExplorerRequest) => void;
  handleOpenTopic: (topic: TopicLens) => void;
  handleSubmitSearch: (query: string) => void;
  topicsById: Map<string, TopicLens>;
}): CivicNavigationActions {
  return {
    navigateToDestination: (destination: CivicDestination) => {
      if (destination.kind === 'archetype') {
        handlers.handleOpenArchetype(destination.archetype, destination.key, destination.label);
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
        else {
          handlers.handleOpenTopic({
            id: destination.topicId,
            name: destination.label || destination.topicId,
            subtitle: '',
            keywords: [],
            insightIds: [],
          });
        }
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
      handlers.handleOpenTopic(
        top ?? {
          id: topicId,
          name: topicId,
          subtitle: '',
          keywords: [],
          insightIds: [],
        }
      );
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

function createRouteUpdaters(args: {
  setQueryInput: React.Dispatch<React.SetStateAction<string>>;
  setView: React.Dispatch<React.SetStateAction<AppViewState>>;
  replaceRouteInPlace: (next: AppViewState) => void;
}) {
  const replaceResultsQuery = (val: string) => {
    args.setQueryInput(val);
    args.setView((current) => {
      const next: AppViewState = { kind: 'results', query: val };
      if (current.kind === 'results' && val.trim() === current.query.trim()) {
        if (current.typeFilter) next.typeFilter = current.typeFilter;
        if (current.exact) next.exact = current.exact;
        if (current.limit) next.limit = current.limit;
      }
      args.replaceRouteInPlace(next);
      return next;
    });
  };
  const updateResultsState = (patch: { typeFilter?: string; exact?: boolean; limit?: number }) => {
    args.setView((current) => {
      if (current.kind !== 'results') return current;
      const typeFilter = patch.typeFilter !== undefined ? patch.typeFilter : current.typeFilter;
      const exact = patch.exact !== undefined ? patch.exact : current.exact;
      const limit = patch.limit !== undefined ? patch.limit : current.limit;
      const next: AppViewState = {
        kind: 'results',
        query: current.query,
        ...(typeFilter && typeFilter !== 'all' ? { typeFilter } : {}),
        ...(exact ? { exact: true } : {}),
        ...(limit && limit > 18 ? { limit } : {}),
      };
      args.replaceRouteInPlace(next);
      return next;
    });
  };
  const updateActiveExplorer = (explorer: ExplorerRequest) => {
    args.setView((current) => {
      if (current.kind !== 'insight') return current;
      const next: AppViewState = { ...current, explorer };
      args.replaceRouteInPlace(next);
      return next;
    });
  };
  const updateArchetypeRelState = (relState: ArchetypeRelState) => {
    args.setView((current) => {
      if (current.kind !== 'archetype') return current;
      const norm: ArchetypeRelState = {
        ...(relState.role && relState.role !== 'all' ? { role: relState.role } : {}),
        ...(relState.rq && relState.rq.trim() ? { rq: relState.rq.trim() } : {}),
        ...(relState.page && relState.page > 1 ? { page: relState.page } : {}),
      };
      const next: AppViewState = {
        kind: 'archetype',
        archetype: current.archetype,
        key: current.key,
        ...(norm.role || norm.rq || norm.page ? { relState: norm } : {}),
      };
      args.replaceRouteInPlace(next);
      return next;
    });
  };
  return { replaceResultsQuery, updateResultsState, updateActiveExplorer, updateArchetypeRelState };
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
  const [homeFocusSection, setHomeFocusSection] = useState<'dashboards' | 'activity' | null>(initialRoute.section);
  const [homePillar, setHomePillarState] = useState<'all' | InsightPillar>(initialRoute.pillar);
  const [homeShowAllInsights, setHomeShowAllInsightsState] = useState(initialRoute.allDashboards);
  const [homeStream, setHomeStreamState] = useState<FeedStream>(initialRoute.stream);
  const [homeShowAllFeed, setHomeShowAllFeedState] = useState(initialRoute.allFeed);
  const [searchHeading, setSearchHeading] = useState<string | null>(null);
  const [activeArchetypeTitle, setActiveArchetypeTitle] = useState<string | null>(null);
  const pendingScrollTargetRef = useRef<'dashboards' | 'activity' | null>(initialRoute.section);
  const lastNavWasPopRef = useRef(false);
  const mainRef = useRef<HTMLDivElement>(null);
  const scroll = useScrollRestoration();
  const clearSearchHeading = useCallback(() => setSearchHeading(null), []);
  const clearArchetypeTitle = useCallback(() => setActiveArchetypeTitle(null), []);

  useHeadingFocusOnNav({ view, mainRef, pendingScrollTargetRef, lastNavWasPopRef, onLeaveResults: clearSearchHeading, onLeaveArchetype: clearArchetypeTitle });

  useEffect(() => {
    document.title = resolveDocumentTitle(view, insightsById, topicsById, { searchHeading, activeArchetypeTitle });
  }, [view, insightsById, topicsById, searchHeading, activeArchetypeTitle]);

  const scrollToHomeSection = useCallback((section: 'dashboards' | 'activity') => {
    jumpToSectionById(section === 'dashboards' ? 'explore-dashboards' : 'recent-activity');
  }, []);

  const replaceRouteInPlace = useCallback(
    (next: AppViewState) => {
      const nextHash = preserveWidgetParamsOnHash(buildAppRouteHash(next), window.location.hash);
      writeHistoryState({ civicEntryId: scroll.entryIdRef.current, civicTrail: history, civicScrollY: window.scrollY }, nextHash, true);
    },
    [history, scroll.entryIdRef]
  );

  const pushView = useCallback(
    (next: AppViewState) => {
      const nextHash = buildAppRouteHash(next);
      if (nextHash === window.location.hash) return;
      scroll.persistCurrentScroll();
      const outgoingY = window.scrollY;
      scroll.scrollByEntryRef.current.set(scroll.entryIdRef.current, outgoingY);
      writeHistoryState({ civicEntryId: scroll.entryIdRef.current, civicTrail: history, civicScrollY: outgoingY }, undefined, true);
      const trail = [...history.slice(-12), view];
      const newEntryId = nextEntryId();
      scroll.entryIdRef.current = newEntryId;
      scroll.scrollByEntryRef.current.set(newEntryId, 0);
      lastNavWasPopRef.current = false;
      scroll.pendingRestoreYRef.current = null;
      setHistory(trail);
      setView(next);
      writeHistoryState({ civicEntryId: newEntryId, civicTrail: trail, civicScrollY: 0 }, nextHash, false);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [view, history, scroll]
  );

  const lastPopHashRef = useRef('');
  const lastPopAtRef = useRef(0);

  useEffect(() => {
    function handleHistoryNav(isPop: boolean) {
      const currentHash = window.location.hash || '';
      if (!isPop && currentHash === lastPopHashRef.current && Date.now() - lastPopAtRef.current < 250) {
        // Ignore the trailing hashchange Chrome fires right after popstate
        return;
      }
      if (isPop) {
        lastPopHashRef.current = currentHash;
        lastPopAtRef.current = Date.now();
      }
      const parsed = parseAppHashRoute(currentHash);
      if (!parsed) return;
      const meta = readHistoryMeta();
      scroll.entryIdRef.current = meta.civicEntryId;
      const savedY = scroll.scrollByEntryRef.current.get(meta.civicEntryId) ?? (typeof meta.civicScrollY === 'number' ? meta.civicScrollY : null);
      lastNavWasPopRef.current = isPop;
      onCloseDrawer();
      setHistory(meta.civicTrail);
      if (parsed.kind === 'home') {
        setHomeFocusSection(parsed.section ?? null);
        setHomePillarState(parsed.pillar ?? 'all');
        setHomeStreamState(parsed.stream ?? 'all');
        setHomeShowAllInsightsState(Boolean(parsed.allDashboards));
        setHomeShowAllFeedState(Boolean(parsed.allFeed));
        if (parsed.section && (!isPop || savedY === null)) pendingScrollTargetRef.current = parsed.section;
        setView(parsed);
        if (isPop && savedY !== null) scroll.startScrollRestoration(savedY);
        else if (parsed.section) window.requestAnimationFrame(() => scrollToHomeSection(parsed.section!));
        return;
      }
      if (parsed.kind === 'results') setQueryInput(parsed.query);
      if (parsed.kind === 'insight') onResetInsightRetry();
      if (parsed.kind === 'archetype') {
        setActiveArchetypeTitle(deriveImmediateArchetypeTitle(parsed.archetype, parsed.key));
      }
      setView(parsed);
      if (isPop && savedY !== null) scroll.startScrollRestoration(savedY);
      else if (!isPop) window.scrollTo({ top: 0, behavior: 'auto' });
    }
    const onPopState = () => handleHistoryNav(true);
    const onHashChange = () => handleHistoryNav(false);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [scrollToHomeSection, onCloseDrawer, onResetInsightRetry, scroll]);

  useEffect(() => {
    if (view.kind !== 'home' || !pendingScrollTargetRef.current) return;
    const section = pendingScrollTargetRef.current;
    pendingScrollTargetRef.current = null;
    window.requestAnimationFrame(() => scrollToHomeSection(section));
  }, [view.kind, scrollToHomeSection]);

  const updateHomeState = useCallback(
    (patch: Partial<{ pillar: 'all' | InsightPillar; stream: FeedStream; allDashboards: boolean; allFeed: boolean }>) => {
      const nextPillar = patch.pillar ?? homePillar;
      const nextStream = patch.stream ?? homeStream;
      const nextAllDashboards = patch.allDashboards ?? homeShowAllInsights;
      const nextAllFeed = patch.allFeed ?? homeShowAllFeed;
      setHomePillarState(nextPillar);
      setHomeStreamState(nextStream);
      setHomeShowAllInsightsState(nextAllDashboards);
      setHomeShowAllFeedState(nextAllFeed);
      const next: AppViewState = {
        kind: 'home',
        ...(homeFocusSection ? { section: homeFocusSection } : {}),
        ...(nextPillar !== 'all' ? { pillar: nextPillar } : {}),
        ...(nextStream !== 'all' ? { stream: nextStream } : {}),
        ...(nextAllDashboards ? { allDashboards: true } : {}),
        ...(nextAllFeed ? { allFeed: true } : {}),
      };
      setView(next);
      replaceRouteInPlace(next);
    },
    [homeFocusSection, homePillar, homeStream, homeShowAllInsights, homeShowAllFeed, replaceRouteInPlace]
  );

  const handleGoHome = useCallback(() => {
    setHistory([]);
    setQueryInput('');
    setHomeFocusSection(null);
    setHomePillarState('all');
    setHomeStreamState('all');
    setHomeShowAllInsightsState(false);
    setHomeShowAllFeedState(false);
    pendingScrollTargetRef.current = null;
    scroll.pendingRestoreYRef.current = null;
    const newEntryId = nextEntryId();
    scroll.entryIdRef.current = newEntryId;
    scroll.scrollByEntryRef.current.set(newEntryId, 0);
    setView({ kind: 'home' });
    onCloseDrawer();
    writeHistoryState({ civicEntryId: newEntryId, civicTrail: [], civicScrollY: 0 }, '#/', false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [onCloseDrawer, scroll]);

  const handleGoToSection = useCallback(
    (section: 'dashboards' | 'topics' | 'activity' | 'search') => {
      onCloseDrawer();
      setHomeFocusSection(null);
      pendingScrollTargetRef.current = null;
      if (section === 'dashboards') {
        pushView({ kind: 'dashboards' });
      } else if (section === 'topics') {
        pushView({ kind: 'topics' });
      } else if (section === 'activity') {
        pushView({ kind: 'activity' });
      } else {
        pushView({ kind: 'results', query: queryInput.trim() });
      }
    },
    [onCloseDrawer, pushView, queryInput]
  );

  const handleSubmitSearch = useCallback((rawQuery: string) => { const cleaned = rawQuery.trim(); setQueryInput(cleaned); pushView({ kind: 'results', query: cleaned }); }, [pushView]);
  const handleOpenDashboardById = useCallback((insightId: string, explorer?: ExplorerRequest) => { onCloseDrawer(); onResetInsightRetry(); pushView({ kind: 'insight', insightId, explorer }); }, [onCloseDrawer, onResetInsightRetry, pushView]);
  const handleOpenInsight = useCallback((insight: InsightDashboard, explorer?: ExplorerRequest) => handleOpenDashboardById(insight.id, explorer), [handleOpenDashboardById]);
  const handleOpenTopic = useCallback((topic: TopicLens) => { onCloseDrawer(); pushView({ kind: 'topic', topicId: topic.id }); }, [onCloseDrawer, pushView]);
  const handleOpenArchetype = useCallback((archetype: EntityArchetypeId, key: string, displayName?: string) => {
    onCloseDrawer();
    setActiveArchetypeTitle(deriveImmediateArchetypeTitle(archetype, key, displayName));
    pushView({ kind: 'archetype', archetype, key });
  }, [onCloseDrawer, pushView]);
  const handleBack = useCallback(() => { onCloseDrawer(); if (history.length > 0) window.history.back(); else handleGoHome(); }, [history, onCloseDrawer, handleGoHome]);
  const updaters = useMemo(() => createRouteUpdaters({ setQueryInput, setView, replaceRouteInPlace }), [replaceRouteInPlace]);
  const navActions = useMemo(() => createCivicNavActions({ handleOpenArchetype, handleOpenDashboardById, handleOpenTopic, handleSubmitSearch, topicsById }), [handleOpenArchetype, handleOpenDashboardById, handleOpenTopic, handleSubmitSearch, topicsById]);
  const backLabel = useMemo(() => resolveBackLabel(history, insightsById, topicsById), [history, insightsById, topicsById]);

  return {
    view, queryInput, setQueryInput, homeFocusSection, homePillar,
    setHomePillar: (pillar: 'all' | InsightPillar) => updateHomeState({ pillar }),
    homeShowAllInsights,
    setHomeShowAllInsights: (allDashboards: boolean) => updateHomeState({ allDashboards }),
    homeStream,
    setHomeStream: (stream: FeedStream) => updateHomeState({ stream }),
    homeShowAllFeed,
    setHomeShowAllFeed: (allFeed: boolean) => updateHomeState({ allFeed }),
    mainRef, backLabel, navActions, handleGoHome, handleGoToSection,
    handleSubmitSearch, handleOpenInsight, handleOpenTopic, handleOpenArchetype, handleBack,
    ...updaters, setSearchHeading, activeArchetypeTitle, setActiveArchetypeTitle,
  };
}
