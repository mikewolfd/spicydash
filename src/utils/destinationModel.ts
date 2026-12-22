import type {
  CivicDestination,
  EntityArchetypeId,
  ExplorerRequest,
  FeedStream,
  InsightPillar,
} from '../types/navigation.ts';

export type { CivicDestination, ExplorerRequest };

export interface HomeRouteState {
  section?: 'dashboards' | 'activity';
  pillar?: 'all' | InsightPillar;
  stream?: FeedStream;
  allDashboards?: boolean;
  allFeed?: boolean;
}

export interface ArchetypeRelState {
  role?: string;
  rq?: string;
  page?: number;
}

export type ParsedAppRoute =
  | ({ kind: 'home' } & HomeRouteState)
  | { kind: 'dashboards'; groupId?: string }
  | { kind: 'topics' }
  | { kind: 'activity'; stream?: FeedStream }
  | {
      kind: 'results';
      query: string;
      typeFilter?: string;
      exact?: boolean;
      limit?: number;
    }
  | { kind: 'insight'; insightId: string; explorer?: ExplorerRequest }
  | { kind: 'topic'; topicId: string }
  | {
      kind: 'archetype';
      archetype: EntityArchetypeId;
      key: string;
      relState?: ArchetypeRelState;
    }
  | { kind: 'not-found'; path: string };

const VALID_PILLARS: ReadonlySet<string> = new Set<InsightPillar>([
  'fiscal',
  'money',
  'ethics',
  'legislation',
  'rulemaking',
  'healthcare',
  'reference',
  'courts',
]);

const VALID_STREAMS: ReadonlySet<string> = new Set<FeedStream>([
  'all',
  'legislation',
  'rulemaking',
  'courts',
  'money',
  'oversight',
]);

const VALID_ARCHETYPES: ReadonlySet<string> = new Set<EntityArchetypeId>([
  'member-of-congress',
  'federal-judge',
  'executive-official',
  'lobbyist-witness',
  'corporate-insider',
  'healthcare-provider',
  'corporate-family',
  'court',
  'nonprofit-527',
  'pac-committee',
  'hospital-research',
  'federal-agency',
  'foreign-principal',
  'congressional-committee',
  'popular-act',
  'usc-section',
  'bill-diff',
  'federal-rule',
  'executive-order',
  'court-case',
  'hearing-video',
  'atlas-concept',
  'place-district',
]);

function appendExplorerParams(
  base: string,
  explorer?: Partial<ExplorerRequest>
): string {
  if (!explorer) return base;
  const params = new URLSearchParams();
  if (explorer.query && explorer.query.trim()) params.set('q', explorer.query.trim());
  if (explorer.filter && explorer.filter !== 'all') params.set('filter', explorer.filter);
  if (explorer.tab) params.set('tab', explorer.tab);
  if (explorer.sort) params.set('sort', explorer.sort);
  if (explorer.dir && explorer.sort) params.set('dir', explorer.dir);
  if (explorer.page && explorer.page > 1) params.set('page', String(explorer.page));
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

/**
 * Generates the canonical href for any link-like destination so rendered anchors,
 * modifier-clicks (Cmd/Ctrl/Shift/middle-click), and SPA click handlers always agree.
 * Returns undefined for `search` and `none` (searches are buttons, never anchors).
 */
export function buildDestinationHref(
  destination: CivicDestination
): string | undefined {
  switch (destination.kind) {
    case 'archetype':
      return `#/entity/${encodeURIComponent(destination.archetype)}/${encodeURIComponent(destination.key)}`;
    case 'dashboard':
      return appendExplorerParams(
        `#/dashboard/${encodeURIComponent(destination.insightId)}`,
        destination.explorer
      );
    case 'topic':
      return `#/topic/${encodeURIComponent(destination.topicId)}`;
    case 'external':
      return destination.url;
    case 'jump':
      return `#${destination.sectionId}`;
    case 'search':
    case 'none':
      return undefined;
  }
}

/**
 * Builds the canonical URL hash string for any App view state.
 */
export function buildAppRouteHash(route: ParsedAppRoute): string {
  switch (route.kind) {
    case 'home': {
      const params = new URLSearchParams();
      if (route.pillar && route.pillar !== 'all') params.set('pillar', route.pillar);
      if (route.stream && route.stream !== 'all') params.set('stream', route.stream);
      if (route.allDashboards) params.set('allDashboards', '1');
      if (route.allFeed) params.set('allFeed', '1');
      const qs = params.toString();
      if (qs) {
        if (route.section) params.set('section', route.section);
        return `#/?${params.toString()}`;
      }
      if (route.section === 'dashboards') return '#/dashboards';
      if (route.section === 'activity') return '#/activity';
      return '#/';
    }
    case 'dashboards':
      return route.groupId
        ? `#/dashboards?group=${encodeURIComponent(route.groupId)}`
        : '#/dashboards';
    case 'topics':
      return '#/topics';
    case 'activity':
      return route.stream && route.stream !== 'all'
        ? `#/activity?stream=${encodeURIComponent(route.stream)}`
        : '#/activity';
    case 'results': {
      const params = new URLSearchParams();
      if (route.query.trim()) params.set('q', route.query.trim());
      if (route.typeFilter && route.typeFilter !== 'all') {
        params.set('type', route.typeFilter);
      }
      if (route.exact) params.set('exact', '1');
      if (route.limit && route.limit > 18) params.set('limit', String(route.limit));
      const qs = params.toString().replace(/\+/g, '%20');
      return qs ? `#/search?${qs}` : '#/search';
    }
    case 'insight': {
      const base = `#/dashboard/${encodeURIComponent(route.insightId)}`;
      if (!route.explorer) return base;
      const params = new URLSearchParams();
      params.set('q', route.explorer.query.trim());
      if (route.explorer.filter && route.explorer.filter !== 'all') {
        params.set('filter', route.explorer.filter);
      }
      if (route.explorer.tab) params.set('tab', route.explorer.tab);
      if (route.explorer.sort) params.set('sort', route.explorer.sort);
      if (route.explorer.dir && route.explorer.sort) params.set('dir', route.explorer.dir);
      if (route.explorer.page && route.explorer.page > 1) {
        params.set('page', String(route.explorer.page));
      }
      return `${base}?${params.toString()}`;
    }
    case 'topic':
      return `#/topic/${encodeURIComponent(route.topicId)}`;
    case 'archetype': {
      const base = `#/entity/${encodeURIComponent(route.archetype)}/${encodeURIComponent(route.key)}`;
      const rs = route.relState;
      if (!rs) return base;
      const params = new URLSearchParams();
      if (rs.role && rs.role !== 'all') params.set('role', rs.role);
      if (rs.rq && rs.rq.trim()) params.set('rq', rs.rq.trim());
      if (rs.page && rs.page > 1) params.set('page', String(rs.page));
      const qs = params.toString();
      return qs ? `${base}?${qs}` : base;
    }
    case 'not-found':
      return route.path || '#/not-found';
  }
}

/**
 * Parses `window.location.hash` back into a typed App view route so opening
 * any `<a href="#/...">` in a new tab or navigating Back/Forward lands on the
 * exact same view as a plain in-app click.
 */
export function parseAppHashRoute(rawHash: string): ParsedAppRoute | null {
  const hash = (rawHash || '').trim();
  if (!hash || hash === '#' || hash === '#/') {
    return { kind: 'home' };
  }
  if (hash === '#explore-dashboards') {
    return { kind: 'dashboards' };
  }
  if (hash === '#recent-activity') {
    return { kind: 'activity' };
  }
  if (!hash.startsWith('#/')) {
    // Plain same-page anchor (e.g. #agency-oira-rules) — keep current view
    return null;
  }

  const routePath = hash.slice(2);
  const [pathPart, queryPart] = routePath.split('?');
  const segments = pathPart.split('/').filter(Boolean);

  if (segments.length === 0) {
    const params = new URLSearchParams(queryPart ?? '');
    const rawPillar = params.get('pillar') ?? '';
    const rawStream = params.get('stream') ?? '';
    const rawSection = params.get('section') ?? '';
    const home: ParsedAppRoute = { kind: 'home' };
    if (VALID_PILLARS.has(rawPillar)) home.pillar = rawPillar as InsightPillar;
    if (VALID_STREAMS.has(rawStream)) home.stream = rawStream as FeedStream;
    if (params.get('allDashboards') === '1') home.allDashboards = true;
    if (params.get('allFeed') === '1') home.allFeed = true;
    if (rawSection === 'dashboards' || rawSection === 'activity') {
      home.section = rawSection;
    }
    return home;
  }

  if (segments[0] === 'dashboards' && segments.length === 1) {
    const params = new URLSearchParams(queryPart ?? '');
    const groupId = (params.get('group') ?? '').trim() || undefined;
    return groupId ? { kind: 'dashboards', groupId } : { kind: 'dashboards' };
  }

  if (segments[0] === 'topics' && segments.length === 1) {
    return { kind: 'topics' };
  }

  if (segments[0] === 'activity' && segments.length === 1) {
    const params = new URLSearchParams(queryPart ?? '');
    const rawStream = (params.get('stream') ?? '').trim();
    return VALID_STREAMS.has(rawStream)
      ? { kind: 'activity', stream: rawStream as FeedStream }
      : { kind: 'activity' };
  }

  if (segments[0] === 'entity' && segments[1] && segments[2]) {
    let archetype = '';
    let key = '';
    try {
      archetype = decodeURIComponent(segments[1]);
      key = decodeURIComponent(segments.slice(2).join('/'));
    } catch {
      // Malformed percent-encoding in entity hash segment maps to not-found
      return { kind: 'not-found', path: hash };
    }
    if (VALID_ARCHETYPES.has(archetype) && key.trim()) {
      const params = new URLSearchParams(queryPart ?? '');
      const role = (params.get('role') ?? '').trim().slice(0, 80) || undefined;
      const rq = (params.get('rq') ?? '').trim().slice(0, 120) || undefined;
      const parsedPage = Number.parseInt(params.get('page') || '1', 10);
      const page = Number.isFinite(parsedPage) && parsedPage > 1 ? parsedPage : undefined;
      const relState =
        role || rq || page ? { role, rq, page } : undefined;
      return {
        kind: 'archetype',
        archetype: archetype as EntityArchetypeId,
        key: key.trim(),
        ...(relState ? { relState } : {}),
      };
    }
    return { kind: 'not-found', path: hash };
  }

  if (segments[0] === 'dashboard' && segments[1]) {
    try {
      const insightId = decodeURIComponent(segments[1]).trim();
      const params = new URLSearchParams(queryPart);
      if (
        insightId &&
        (params.has('q') ||
          params.has('filter') ||
          params.has('tab') ||
          params.has('sort') ||
          params.has('page'))
      ) {
        const query = (params.get('q') ?? '').trim().slice(0, 120);
        const filter = (params.get('filter') || 'all').slice(0, 256);
        const tab = (params.get('tab') || '').trim().slice(0, 64) || undefined;
        const sort = (params.get('sort') || '').trim().slice(0, 64) || undefined;
        const rawDir = params.get('dir');
        const dir: 'asc' | 'desc' | undefined =
          rawDir === 'asc' || rawDir === 'desc' ? rawDir : undefined;
        const parsedPage = Number.parseInt(params.get('page') || '1', 10);
        const page = Number.isFinite(parsedPage) && parsedPage > 1 ? parsedPage : undefined;
        const explorer: ExplorerRequest = { query, filter };
        if (tab) explorer.tab = tab;
        if (sort) explorer.sort = sort;
        if (dir) explorer.dir = dir;
        if (page) explorer.page = page;
        return {
          kind: 'insight',
          insightId,
          explorer,
        };
      }
      if (insightId) return { kind: 'insight', insightId };
    } catch {
      // Malformed percent-encoding in dashboard hash segment maps to not-found
      return { kind: 'not-found', path: hash };
    }
  }

  if (segments[0] === 'topic' && segments[1]) {
    try {
      const topicId = decodeURIComponent(segments[1]).trim();
      if (topicId) return { kind: 'topic', topicId };
    } catch {
      // Malformed percent-encoding in topic hash segment maps to not-found
      return { kind: 'not-found', path: hash };
    }
  }

  if (segments[0] === 'search') {
    const params = new URLSearchParams(queryPart ?? '');
    const q = (params.get('q') ?? '').trim();
    const typeFilter = (params.get('type') ?? '').trim().slice(0, 80) || undefined;
    const exact = params.get('exact') === '1' ? true : undefined;
    const rawLimit = Number.parseInt(params.get('limit') || '18', 10);
    const limit = Number.isFinite(rawLimit) && rawLimit > 18 ? Math.min(rawLimit, 200) : undefined;
    return {
      kind: 'results',
      query: q,
      ...(typeFilter && typeFilter !== 'all' ? { typeFilter } : {}),
      ...(exact ? { exact } : {}),
      ...(limit ? { limit } : {}),
    };
  }

  return { kind: 'not-found', path: hash };
}

/**
 * Returns true only for unmodified primary mouse button clicks so Cmd/Ctrl/Shift
 * and middle-clicks natively open `<a href=...>` in a new tab/window.
 */
export function isPlainLeftClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/**
 * Smoothly scrolls to a same-page section anchor and moves keyboard focus to it
 * (using scroll-mt offset via CSS) without causing a layout jump.
 */
export function jumpToSectionById(sectionId: string): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.getElementById(sectionId);
  if (!el) return false;
  const prefersReduced =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
  if (!el.hasAttribute('tabindex')) {
    el.setAttribute('tabindex', '-1');
  }
  el.focus({ preventScroll: true });
  return true;
}
