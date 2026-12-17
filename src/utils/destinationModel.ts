import type { EntityArchetypeId } from '../types/civic.ts';

/**
 * Single discriminated destination model shared across charts, tables, search,
 * suggestions, profiles, and the activity feed.
 *
 * Every interactive element maps cleanly to one semantic type:
 * - archetype / dashboard / topic: verified in-app record/view link (<a href="#/...">)
 * - external: substantiated outbound source link (<a target="_blank" rel="noopener noreferrer">)
 * - jump: same-page section anchor (<a href="#sectionId">) with down cue
 * - search: intentional search action (<button type="button">) with magnifier — NEVER an underlined link
 * - none: plain non-interactive text (<span>)
 */
export type CivicDestination =
  | {
      kind: 'archetype';
      archetype: EntityArchetypeId;
      key: string;
      label?: string;
    }
  | {
      kind: 'dashboard';
      insightId: string;
      label?: string;
    }
  | {
      kind: 'topic';
      topicId: string;
      label?: string;
    }
  | {
      kind: 'external';
      url: string;
      publisher: string;
      label: string;
      /** True for generic source directories/browsers that must stay separate from record titles */
      isGenericBrowse?: boolean;
    }
  | {
      kind: 'jump';
      sectionId: string;
      label?: string;
      filterRole?: string;
    }
  | {
      kind: 'search';
      query: string;
      label?: string;
    }
  | {
      kind: 'none';
    };

export type ExplorerRequest = { query: string; filter: string };

export type ParsedAppRoute =
  | { kind: 'home'; section?: 'dashboards' | 'activity' }
  | { kind: 'results'; query: string }
  | { kind: 'insight'; insightId: string; explorer?: ExplorerRequest }
  | { kind: 'topic'; topicId: string }
  | { kind: 'archetype'; archetype: EntityArchetypeId; key: string };

const VALID_ARCHETYPES: ReadonlySet<string> = new Set<EntityArchetypeId>([
  'member-of-congress',
  'federal-judge',
  'executive-official',
  'lobbyist-witness',
  'corporate-insider',
  'healthcare-provider',
  'corporate-family',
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
      return `#/dashboard/${encodeURIComponent(destination.insightId)}`;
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
    case 'home':
      if (route.section === 'dashboards') return '#explore-dashboards';
      if (route.section === 'activity') return '#recent-activity';
      return '#/';
    case 'results':
      return route.query.trim()
        ? `#/search?q=${encodeURIComponent(route.query.trim())}`
        : '#/search';
    case 'insight': {
      const base = `#/dashboard/${encodeURIComponent(route.insightId)}`;
      if (!route.explorer) return base;
      const params = new URLSearchParams({ q: route.explorer.query });
      if (route.explorer.filter !== 'all') params.set('filter', route.explorer.filter);
      return `${base}?${params}`;
    }
    case 'topic':
      return `#/topic/${encodeURIComponent(route.topicId)}`;
    case 'archetype':
      return `#/entity/${encodeURIComponent(route.archetype)}/${encodeURIComponent(route.key)}`;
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
    return { kind: 'home', section: 'dashboards' };
  }
  if (hash === '#recent-activity') {
    return { kind: 'home', section: 'activity' };
  }
  if (!hash.startsWith('#/')) {
    // Plain same-page anchor (e.g. #agency-oira-rules) — keep current view
    return null;
  }

  const routePath = hash.slice(2);
  const [pathPart, queryPart] = routePath.split('?');
  const segments = pathPart.split('/').filter(Boolean);

  if (segments[0] === 'entity' && segments[1] && segments[2]) {
    let archetype = '';
    let key = '';
    try {
      archetype = decodeURIComponent(segments[1]);
      key = decodeURIComponent(segments.slice(2).join('/'));
    } catch {
      return null;
    }
    if (VALID_ARCHETYPES.has(archetype) && key.trim()) {
      return {
        kind: 'archetype',
        archetype: archetype as EntityArchetypeId,
        key: key.trim(),
      };
    }
    return null;
  }

  if (segments[0] === 'dashboard' && segments[1]) {
    try {
      const insightId = decodeURIComponent(segments[1]).trim();
      const params = new URLSearchParams(queryPart);
      if (insightId && (params.has('q') || params.has('filter'))) {
        const query = (params.get('q') ?? '').trim().slice(0, 100);
        const filter = (params.get('filter') || 'all').slice(0, 256);
        return { kind: 'insight', insightId, explorer: { query, filter } };
      }
      if (insightId) return { kind: 'insight', insightId };
    } catch {
      return null;
    }
  }

  if (segments[0] === 'topic' && segments[1]) {
    try {
      const topicId = decodeURIComponent(segments[1]).trim();
      if (topicId) return { kind: 'topic', topicId };
    } catch {
      return null;
    }
  }

  if (segments[0] === 'search') {
    const params = new URLSearchParams(queryPart ?? '');
    const q = (params.get('q') ?? '').trim();
    return { kind: 'results', query: q };
  }

  return null;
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
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (!el.hasAttribute('tabindex')) {
    el.setAttribute('tabindex', '-1');
  }
  el.focus({ preventScroll: true });
  return true;
}
