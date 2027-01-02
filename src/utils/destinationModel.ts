import {
  DEFINED_RECORD_TYPES,
  type CivicDestination,
  type EntityArchetypeId,
  type ExplorerRequest,
  type FeedStream,
} from '../types/navigation.ts';
import { isAboutPageId, type AboutPageId } from '../data/aboutPages.ts';
import type { EntitiesTab } from '../types/spicyEntities.ts';

export type { CivicDestination, ExplorerRequest };

export interface HomeRouteState {
  section?: 'dashboards';
  allDashboards?: boolean;
}

export interface ArchetypeRelState {
  role?: string;
  rq?: string;
  page?: number;
}

export type ParsedAppRoute =
  | ({ kind: 'home' } & HomeRouteState)
  | { kind: 'dashboards'; groupId?: string }
  | {
      kind: 'entities';
      tab: EntitiesTab;
      entityId?: string;
      query?: string;
      src?: string;
      dst?: string;
    }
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
  /** About, or one of the pages under it. */
  | { kind: 'about'; page?: AboutPageId }
  | { kind: 'glossary' }
  /** The form for mistakes and ideas. `from` is the address of the page the reader came from. */
  | { kind: 'report'; from?: string; idea?: boolean }
  | { kind: 'sources' }
  | { kind: 'source'; sourceId: string }
  | { kind: 'watch'; watchKind: 'agency' | 'sector'; slug: string }
  /** Every record of one type. */
  | { kind: 'records'; archetype: EntityArchetypeId }
  | {
      kind: 'archetype';
      archetype: EntityArchetypeId;
      key: string;
      relState?: ArchetypeRelState;
    }
  | { kind: 'not-found'; path: string };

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
  'bill-diff',
  'federal-rule',
  'executive-order',
  'court-case',
  'hearing-video',
  'atlas-concept',
  'place-district',
  ...DEFINED_RECORD_TYPES,
]);

/** The one place that writes dashboard search state into a URL, for links and the address bar alike. */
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
  // "q=" alone marks a search that was cleared, so Back and reload restore the same view state.
  return `${base}?${params.toString() || 'q='}`;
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
      if (route.allDashboards) params.set('allDashboards', '1');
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
    case 'entities': {
      if (route.tab === 'six-degrees') {
        const params = new URLSearchParams();
        if (route.src?.trim()) params.set('src', route.src.trim());
        if (route.dst?.trim()) params.set('dst', route.dst.trim());
        const qs = params.toString();
        return qs ? `#/entities/six-degrees?${qs}` : '#/entities/six-degrees';
      }
      if (route.tab === 'power-diff') return '#/entities/power-diff';
      if (route.entityId?.trim()) {
        return `#/entities/${encodeURIComponent(route.entityId.trim())}`;
      }
      if (route.query?.trim()) {
        return `#/entities?${new URLSearchParams({ q: route.query.trim() }).toString()}`;
      }
      return '#/entities';
    }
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
    case 'insight':
      return appendExplorerParams(
        `#/dashboard/${encodeURIComponent(route.insightId)}`,
        route.explorer
      );
    case 'topic':
      return `#/topic/${encodeURIComponent(route.topicId)}`;
    case 'about':
      return route.page ? `#/about/${route.page}` : '#/about';
    case 'glossary':
      return '#/glossary';
    case 'report': {
      const params = new URLSearchParams();
      if (route.idea) params.set('about', 'idea');
      if (route.from) params.set('from', route.from);
      const qs = params.toString();
      return qs ? `#/report?${qs}` : '#/report';
    }
    case 'sources':
      return '#/sources';
    case 'source':
      return `#/source/${encodeURIComponent(route.sourceId)}`;
    case 'watch':
      return route.watchKind === 'agency'
        ? `#/agency/${encodeURIComponent(route.slug)}/watch`
        : `#/sector/${encodeURIComponent(route.slug)}`;
    case 'records':
      return recordTypeHref(route.archetype);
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

/** The page of a whole record type. */
export const recordTypeHref = (archetype: EntityArchetypeId): string =>
  archetype === 'atlas-concept' ? '#/topics' : `#/records/${archetype}`;

/** Decodes one part of an address, or null when its percent-encoding is broken. */
function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    // Expected: a mistyped or cut-off link; the caller shows the not-found page
    return null;
  }
}

/** A trimmed parameter of at most `maxLength` characters, or undefined when empty. */
function readTextParam(params: URLSearchParams, name: string, maxLength: number): string | undefined {
  return (params.get(name) ?? '').trim().slice(0, maxLength) || undefined;
}

/** A whole number above `floor`, or undefined: the default value never appears in an address. */
function readNumberParam(params: URLSearchParams, name: string, floor: number): number | undefined {
  const parsed = Number.parseInt(params.get(name) ?? '', 10);
  return Number.isFinite(parsed) && parsed > floor ? parsed : undefined;
}

function readStreamParam(params: URLSearchParams): FeedStream | undefined {
  const stream = (params.get('stream') ?? '').trim();
  return VALID_STREAMS.has(stream) ? (stream as FeedStream) : undefined;
}

/** Copies only the parts that have a value, so routes compare equal without empty keys. */
function definedOnly<T extends object>(parts: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(parts).filter(([, value]) => value !== undefined)
  ) as Partial<T>;
}

function parseHomeRoute(params: URLSearchParams): ParsedAppRoute {
  return {
    kind: 'home',
    ...definedOnly({
      allDashboards: params.get('allDashboards') === '1' || undefined,
      section: params.get('section') === 'dashboards' ? ('dashboards' as const) : undefined,
    }),
  };
}

function parseEntityRoute(segments: string[], params: URLSearchParams): ParsedAppRoute | null {
  const archetype = decodeSegment(segments[1] ?? '');
  const key = decodeSegment(segments.slice(2).join('/'))?.trim();
  if (!archetype || !key || !VALID_ARCHETYPES.has(archetype)) return null;
  const relState = definedOnly({
    role: readTextParam(params, 'role', 80),
    rq: readTextParam(params, 'rq', 120),
    page: readNumberParam(params, 'page', 1),
  });
  return {
    kind: 'archetype',
    archetype: archetype as EntityArchetypeId,
    key,
    ...(Object.keys(relState).length > 0 ? { relState } : {}),
  };
}

const EXPLORER_PARAMS = ['q', 'filter', 'tab', 'sort', 'page'];

function parseDashboardRoute(segments: string[], params: URLSearchParams): ParsedAppRoute | null {
  const insightId = decodeSegment(segments[1] ?? '')?.trim();
  if (!insightId) return null;
  if (!EXPLORER_PARAMS.some((name) => params.has(name))) return { kind: 'insight', insightId };
  const dir = params.get('dir');
  return {
    kind: 'insight',
    insightId,
    explorer: {
      query: readTextParam(params, 'q', 120) ?? '',
      filter: (params.get('filter') || 'all').slice(0, 256),
      ...definedOnly({
        tab: readTextParam(params, 'tab', 64),
        sort: readTextParam(params, 'sort', 64),
        dir: dir === 'asc' || dir === 'desc' ? dir : undefined,
        page: readNumberParam(params, 'page', 1),
      }),
    },
  };
}

function parseSearchRoute(params: URLSearchParams): ParsedAppRoute {
  const typeFilter = readTextParam(params, 'type', 80);
  const limit = readNumberParam(params, 'limit', 18);
  return {
    kind: 'results',
    query: (params.get('q') ?? '').trim(),
    ...definedOnly({
      typeFilter: typeFilter === 'all' ? undefined : typeFilter,
      exact: params.get('exact') === '1' || undefined,
      limit: limit && Math.min(limit, 200),
    }),
  };
}

function parseEntitiesRoute(segments: string[], params: URLSearchParams): ParsedAppRoute | null {
  if (segments.length === 1) {
    const legacyView = (params.get('view') ?? '').trim().toLowerCase();
    if (legacyView === 'paths' || legacyView === 'six-degrees') {
      return {
        kind: 'entities',
        tab: 'six-degrees',
        ...definedOnly({
          src: readTextParam(params, 'src', 120),
          dst: readTextParam(params, 'dst', 120),
        }),
      };
    }
    if (legacyView === 'diff' || legacyView === 'power-diff') {
      return { kind: 'entities', tab: 'power-diff' };
    }
    return {
      kind: 'entities',
      tab: 'dossier',
      ...definedOnly({
        entityId: readTextParam(params, 'id', 120),
        query: readTextParam(params, 'q', 160),
      }),
    };
  }
  if (segments.length !== 2) return null;
  const sub = decodeSegment(segments[1] ?? '')?.trim();
  if (!sub) return null;
  if (sub === 'six-degrees') {
    return {
      kind: 'entities',
      tab: 'six-degrees',
      ...definedOnly({
        src: readTextParam(params, 'src', 120),
        dst: readTextParam(params, 'dst', 120),
      }),
    };
  }
  if (sub === 'power-diff') return { kind: 'entities', tab: 'power-diff' };
  return { kind: 'entities', tab: 'dossier', entityId: sub };
}

/** The report form, opened from `view`. From the form itself, the page already named stays named. */
export function reportHref(view: ParsedAppRoute): string {
  if (view.kind === 'report') return buildAppRouteHash(view);
  const from = buildAppRouteHash(view);
  return buildAppRouteHash({ kind: 'report', ...(from === '#/' ? {} : { from }) });
}

const MAX_REPORTED_ADDRESS = 400;

function parseReportRoute(params: URLSearchParams): ParsedAppRoute {
  const from = readTextParam(params, 'from', MAX_REPORTED_ADDRESS);
  return {
    kind: 'report',
    // Only pages of this site: the form shows the address as the page being reported.
    ...definedOnly({
      from: from?.startsWith('#/') ? from : undefined,
      idea: params.get('about') === 'idea' || undefined,
    }),
  };
}

/** Parses legacy `/entities/?id=...`, `/entities/?view=paths`, or `/entities/?view=diff` query strings. */
export function parseLegacyEntitiesSearch(search: string): ParsedAppRoute {
  return (
    parseEntitiesRoute(['entities'], new URLSearchParams(search)) ?? {
      kind: 'entities',
      tab: 'dossier',
    }
  );
}

/** The page an in-site path stands for, or null when there is none. */
function parseRoutePath(segments: string[], params: URLSearchParams): ParsedAppRoute | null {
  const isIndexPage = segments.length === 1;
  switch (segments[0]) {
    case undefined:
      return parseHomeRoute(params);
    case 'dashboards': {
      const groupId = (params.get('group') ?? '').trim();
      return isIndexPage ? { kind: 'dashboards', ...(groupId ? { groupId } : {}) } : null;
    }
    case 'entities':
    case 'connections':
      return parseEntitiesRoute(['entities', ...segments.slice(1)], params);
    case 'topics':
      return isIndexPage ? { kind: 'topics' } : null;
    case 'activity':
      return isIndexPage
        ? { kind: 'activity', ...definedOnly({ stream: readStreamParam(params) }) }
        : null;
    case 'entity':
      return parseEntityRoute(segments, params);
    case 'dashboard':
      return parseDashboardRoute(segments, params);
    case 'topic': {
      const topicId = decodeSegment(segments[1] ?? '')?.trim();
      return topicId ? { kind: 'topic', topicId } : null;
    }
    case 'about':
      if (isIndexPage) return { kind: 'about' };
      return segments.length === 2 && isAboutPageId(segments[1]) ? { kind: 'about', page: segments[1] } : null;
    case 'glossary':
      return isIndexPage ? { kind: 'glossary' } : null;
    case 'report':
      return isIndexPage ? parseReportRoute(params) : null;
    case 'sources':
      return isIndexPage ? { kind: 'sources' } : null;
    case 'source': {
      const sourceId = decodeSegment(segments[1] ?? '')?.trim();
      return sourceId ? { kind: 'source', sourceId } : null;
    }
    case 'agency': {
      const slug = decodeSegment(segments[1] ?? '')?.trim();
      return segments.length === 3 && segments[2] === 'watch' && slug
        ? { kind: 'watch', watchKind: 'agency', slug }
        : null;
    }
    case 'sector': {
      const slug = decodeSegment(segments[1] ?? '')?.trim();
      return segments.length === 2 && slug
        ? { kind: 'watch', watchKind: 'sector', slug }
        : null;
    }
    case 'records': {
      const type = decodeSegment(segments[1] ?? '')?.trim() ?? '';
      if (segments.length !== 2 || !VALID_ARCHETYPES.has(type)) return null;
      // Every topic is listed on a page of its own.
      return type === 'atlas-concept' ? { kind: 'topics' } : { kind: 'records', archetype: type as EntityArchetypeId };
    }
    case 'search':
      return parseSearchRoute(params);
    default:
      return null;
  }
}

/**
 * Parses `window.location.hash` back into a typed App view route so opening
 * any `<a href="#/...">` in a new tab or navigating Back/Forward lands on the
 * exact same view as a plain in-app click.
 */
export function parseAppHashRoute(rawHash: string): ParsedAppRoute | null {
  const hash = (rawHash || '').trim();
  if (!hash || hash === '#') return { kind: 'home' };
  if (hash === '#explore-dashboards') return { kind: 'dashboards' };
  if (hash === '#recent-activity') return { kind: 'activity' };
  // Plain same-page anchor (e.g. #agency-oira-rules) — keep current view
  if (!hash.startsWith('#/')) return null;

  const routePath = hash.slice(2);
  // Only the first "?" starts the query; a later one belongs to the text ("what is EPA?").
  const queryStart = routePath.indexOf('?');
  const pathPart = queryStart === -1 ? routePath : routePath.slice(0, queryStart);
  const queryPart = queryStart === -1 ? '' : routePath.slice(queryStart + 1);
  const segments = pathPart.split('/').filter(Boolean);
  return (
    parseRoutePath(segments, new URLSearchParams(queryPart)) ?? { kind: 'not-found', path: hash }
  );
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
  jumpToElement(el);
  return true;
}

/** The same, for a part of the page that has no ID. */
export function jumpToElement(el: HTMLElement): void {
  const prefersReduced =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
  if (!el.hasAttribute('tabindex')) {
    el.setAttribute('tabindex', '-1');
  }
  el.focus({ preventScroll: true });
}
