import {
  CIVIC_CROSS_SITE_HOSTS,
  EVENTS_ENDPOINT,
  EVENTS_PROD_HOST,
  SLOW_PARQUET_MS,
} from '../config/telemetry';
import type { EntityArchetypeId } from '../types/navigation';
import type { ParsedAppRoute } from './destinationModel';

export type TelemetryEventName =
  | 'view_open'
  | 'search'
  | 'result_click'
  | 'action'
  | 'data_perf'
  | 'client_error';
export type SearchEnginePath = 'ddk-search' | 'static-index';
export type SearchResultKind = 'entity' | 'record' | 'topic' | 'dashboard';
export type SearchStatus = 'ok' | 'zero' | 'degraded' | 'error';

export interface TelemetryPayload {
  event: TelemetryEventName;
  surface?: string;
  route_template?: string;
  item_id?: string;
  query_norm?: string;
  engine_path?: string;
  result_kind?: string;
  action_name?: string;
  status?: string;
  search_id?: string;
  filters?: string;
  referrer_kind?: string;
  latency_ms?: number;
  result_count?: number;
  rank?: number;
  bytes?: number;
  http_status?: number;
}

export interface ViewOpenInput {
  surface: string;
  route_template: string;
  item_id?: string;
  referrer_kind?: string;
}

export interface SearchEventInput {
  surface?: string;
  route_template?: string;
  query?: string;
  query_norm?: string;
  engine_path: SearchEnginePath;
  status: SearchStatus;
  search_id?: string;
  latency_ms: number;
  result_count: number;
  filters?: string;
  startedAt?: number;
}

export interface ResultClickInput {
  surface?: string;
  route_template?: string;
  result_kind: SearchResultKind;
  item_id: string;
  rank: number;
  search_id?: string;
  latency_ms?: number;
}

export interface ActionEventInput {
  surface: string;
  action_name: string;
  item_id?: string;
  route_template?: string;
  referrer_kind?: string;
  status?: string;
  result_count?: number;
}

export interface DataPerfInput {
  surface: string;
  engine_path: string;
  latency_ms: number;
  bytes?: number;
  item_id?: string;
  route_template?: string;
  status?: string;
}

export interface ClientErrorInput {
  surface: string;
  status: string;
  action_name?: string;
  engine_path?: string;
  item_id?: string;
  route_template?: string;
  bytes?: number;
  http_status?: number;
}

export interface TelemetryDeps {
  endpoint?: string;
  prodHost?: string;
  getHostname?: () => string;
  getReferrer?: () => string;
  sendBeacon?: (url: string, data: string) => boolean;
  now?: () => number;
  randomBytes?: (length: number) => Uint8Array;
}

export interface AppViewDescription {
  surface: string;
  routeTemplate: string;
  itemId: string;
}

const SEARCH_ID_ALPHABET =
  '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SEARCH_ID_LENGTH = 12;

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]+/g;
const URL_IN_TEXT_RE = /https?:\/\/\S+/i;
const ENCODED_URL_IN_TEXT_RE = /https?%3a%2f%2f\S+/i;
const STANDALONE_ZIP_RE = /^(\d{3})\d{2}(?:[-\s]\d{4})?$/;
const KEYED_ZIP_RE = /\b(zip(?:code)?[=:\s]+)(\d{3})\d{2}(?:[-\s]?\d{4})?\b/gi;
const EMBEDDED_ZIP4_RE = /\b(\d{3})\d{2}-\d{4}\b/g;
const EMAIL_RE = /(?<![a-z0-9._%+-])[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/g;
const ITEM_EMAIL_RE =
  /(?<![a-z0-9_%+-])(?<![a-z0-9_%+-]\.)[a-z0-9_%+-]+(?:\.[a-z0-9_%+-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;
const SSN_DASH_RE = /\b\d{3}-\d{2}-\d{4}\b/g;
const SSN_PLAIN_RE = /\b\d{9}\b/g;
const PHONE_RE =
  /(?<!\d)(?:\+?1[-.\s]?)?(?:\([2-9]\d{2}\)[-.\s]?|[2-9]\d{2}[-.\s]?)[2-9]\d{2}[-.\s]?\d{4}(?!\d)/g;
const STREET_ADDR_RE =
  /\b(\d{1,5})((?:\s+[a-z0-9.'-]+){1,4})\s+(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|ct|court|way|pl|place|pkwy|parkway|cir|circle|ter|terrace|trl|trail)\b\.?/gi;
const IPV4_HOST_RE = /^\d+(?:\.\d+){3}$/;
const SAFE_CODE_RE = /^[A-Za-z0-9_-]{1,32}$/;

const AMBIGUOUS_STREET_SUFFIXES = new Set(['place', 'court', 'drive', 'way', 'trail']);
const CIVIC_NON_STREET_WORDS = new Set([
  'polling', 'voting', 'election', 'elections', 'supreme', 'district', 'federal',
  'appeals', 'circuit', 'tax', 'bankruptcy', 'claims', 'military', 'municipal',
  'superior', 'appellate', 'registration', 'voter', 'voters', 'ballot', 'paper',
  'audit', 'budget', 'rights', 'reform', 'bill', 'act', 'hearing', 'hearings',
  'congress', 'senate', 'house',
]);

const ENTITY_ARCHETYPES: ReadonlySet<EntityArchetypeId> = new Set([
  'member-of-congress', 'federal-judge', 'executive-official', 'lobbyist-witness',
  'corporate-insider', 'healthcare-provider', 'corporate-family', 'court',
  'nonprofit-527', 'nonprofit', 'pac-committee', 'hospital-research',
  'federal-agency', 'foreign-principal', 'congressional-committee',
]);

function extractTelemetryUrlHost(urlText: string): string {
  let host = '';
  try {
    host = new URL(urlText).hostname.toLowerCase();
  } catch {
    // Expected: malformed URL still gets stripped down to hostname-only or redacted.
    let stripped = urlText.replace(/^https?:\/\//i, '');
    const delimIdx = stripped.search(/[/?#]/);
    if (delimIdx !== -1) stripped = stripped.slice(0, delimIdx);
    const atIdx = stripped.lastIndexOf('@');
    if (atIdx !== -1) stripped = stripped.slice(atIdx + 1);
    const colonIdx = stripped.lastIndexOf(':');
    if (colonIdx !== -1 && /^\d+$/.test(stripped.slice(colonIdx + 1))) {
      stripped = stripped.slice(0, colonIdx);
    }
    host = stripped.toLowerCase();
  }
  if (!host || host.includes(':') || IPV4_HOST_RE.test(host)) return '[redacted]';
  let cleanHost = host.replace(/[^a-z0-9.-]/g, '');
  let end = cleanHost.length;
  while (end > 0 && cleanHost.charCodeAt(end - 1) === 46) end -= 1;
  cleanHost = cleanHost.slice(0, end);
  if (
    !cleanHost ||
    cleanHost.startsWith('.') ||
    cleanHost.includes('..') ||
    !/[a-z0-9]/.test(cleanHost) ||
    IPV4_HOST_RE.test(cleanHost)
  ) {
    return '[redacted]';
  }
  return `url:${cleanHost}`.slice(0, 120);
}

function redactTelemetryStreet(match: string, _house: string, middle: string, suffix: string): string {
  if (
    AMBIGUOUS_STREET_SUFFIXES.has(suffix.toLowerCase()) &&
    middle.trim().toLowerCase().split(/\s+/).some((w) => CIVIC_NON_STREET_WORDS.has(w))
  ) {
    return match;
  }
  return '[redacted]';
}

/**
 * Pre-truncation sanitizer for `item_id` values across all telemetry emitters.
 * Reduces leading/embedded URLs to `url:<host>`, strips `?query`/`#fragment`, and redacts
 * accidental PII while preserving public civic IDs (`federal-agency/epa`, `org-a..org-b`,
 * `vote.civictechdc.org`, `graph_nodes(range)`, `48201`, `tx/48201`, `hr7866-119`, `value:desc`).
 */
export function sanitizeItemId(raw: string): string {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(CONTROL_CHARS_RE, ' ').trim().replace(/\s+/g, ' ');
  if (!text) return '';

  const urlMatch = URL_IN_TEXT_RE.exec(text);
  if (urlMatch) return extractTelemetryUrlHost(urlMatch[0]).slice(0, 96);

  const encodedUrlMatch = ENCODED_URL_IN_TEXT_RE.exec(text);
  if (encodedUrlMatch) {
    let decoded = encodedUrlMatch[0];
    try {
      decoded = decodeURIComponent(encodedUrlMatch[0]);
    } catch {
      // Expected: malformed percent-encoding still falls back to safe host extraction or redaction.
    }
    return extractTelemetryUrlHost(decoded).slice(0, 96);
  }

  const qIdx = text.indexOf('?');
  const hIdx = text.indexOf('#');
  const cut = qIdx !== -1 && hIdx !== -1 ? Math.min(qIdx, hIdx) : qIdx !== -1 ? qIdx : hIdx;
  if (cut !== -1) text = text.slice(0, cut).trimEnd();
  if (!text) return '';

  text = text.replace(KEYED_ZIP_RE, '$1$2xx').replace(EMBEDDED_ZIP4_RE, 'zip:$1xx');
  if (text.includes('@')) text = text.replace(ITEM_EMAIL_RE, '[redacted]');
  text = text
    .replace(SSN_DASH_RE, '[redacted]')
    .replace(SSN_PLAIN_RE, '[redacted]')
    .replace(PHONE_RE, '[redacted]')
    .replace(STREET_ADDR_RE, redactTelemetryStreet)
    .replace(/\s+/g, ' ')
    .trim();

  return text.slice(0, 96).trimEnd();
}

/**
 * Defense-in-depth client mirror of `deploy/events/worker.js` `scrubQuery`.
 * Strips accidental PII, URLs, and 5/9-digit ZIPs while preserving civic queries
 * such as `2024 polling place`, `42 u.s.c. 7401`, and `hr 7866`.
 */
export function scrubClientQuery(raw: string): string {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(CONTROL_CHARS_RE, ' ').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!text) return '';

  const urlMatch = URL_IN_TEXT_RE.exec(text);
  if (urlMatch) return extractTelemetryUrlHost(urlMatch[0]);

  const zipMatch = STANDALONE_ZIP_RE.exec(text);
  if (zipMatch) return `zip:${zipMatch[1]}xx`;

  text = text.replace(KEYED_ZIP_RE, '$1$2xx').replace(EMBEDDED_ZIP4_RE, 'zip:$1xx');
  if (text.includes('@')) text = text.replace(EMAIL_RE, '[redacted]');
  text = text
    .replace(SSN_DASH_RE, '[redacted]')
    .replace(SSN_PLAIN_RE, '[redacted]')
    .replace(PHONE_RE, '[redacted]')
    .replace(STREET_ADDR_RE, redactTelemetryStreet)
    .replace(/\s+/g, ' ')
    .trim();

  return text.slice(0, 120).trimEnd();
}

export function isCivicCrossSiteHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return normalized.length > 0 && CIVIC_CROSS_SITE_HOSTS.includes(normalized);
}

/** Classify `document.referrer` without retaining any URL path or query string. */
export function classifyReferrer(currentHost: string, docReferrer: string): string {
  if (!docReferrer || !docReferrer.trim()) return 'direct';
  let refHost = '';
  try {
    refHost = new URL(docReferrer).hostname.trim().toLowerCase();
  } catch {
    // Expected: malformed referrer URL falls back to direct.
    return 'direct';
  }
  if (!refHost) return 'direct';
  const normalizedCurrent = currentHost.trim().toLowerCase();
  if (normalizedCurrent && refHost === normalizedCurrent) return 'internal';
  if (refHost === EVENTS_PROD_HOST || isCivicCrossSiteHost(refHost)) return `cross_site:${refHost}`;
  return `external:${refHost}`;
}

function generateTelemetrySearchId(randomBytes?: (length: number) => Uint8Array): string {
  let bytes: ArrayLike<number>;
  if (randomBytes) {
    bytes = randomBytes(SEARCH_ID_LENGTH);
  } else if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(SEARCH_ID_LENGTH);
    crypto.getRandomValues(buf);
    bytes = buf;
  } else {
    const fallback = new Uint8Array(SEARCH_ID_LENGTH);
    for (let i = 0; i < SEARCH_ID_LENGTH; i += 1) fallback[i] = Math.floor(Math.random() * 256);
    bytes = fallback;
  }
  let out = '';
  for (let i = 0; i < SEARCH_ID_LENGTH; i += 1) {
    out += SEARCH_ID_ALPHABET[bytes[i] % SEARCH_ID_ALPHABET.length];
  }
  return out;
}

/** Ephemeral 12-character alphanumeric ID correlating a search with its clicks (zero storage). */
export function newSearchId(): string {
  return generateTelemetrySearchId();
}

/** Strict production gate: zero beacons on localhost, 127.0.0.1, preview hosts, or SSR. */
export function isTelemetryEnabled(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.location.hostname === EVENTS_PROD_HOST &&
    typeof navigator !== 'undefined' &&
    typeof navigator.sendBeacon === 'function'
  );
}

/** Map a typed SPA route to a clean, low-cardinality `(surface, routeTemplate, itemId)` tuple. */
export function describeAppView(view: ParsedAppRoute): AppViewDescription {
  switch (view.kind) {
    case 'home':
      return { surface: 'home', routeTemplate: '/#/', itemId: view.section ?? '' };
    case 'dashboards':
      return { surface: 'dashboards', routeTemplate: '/#/dashboards', itemId: view.groupId ?? '' };
    case 'insight':
      return { surface: 'dashboard', routeTemplate: '/#/dashboard/:id', itemId: view.insightId };
    case 'topics':
      return { surface: 'topics', routeTemplate: '/#/topics', itemId: '' };
    case 'topic':
      return { surface: 'topic', routeTemplate: '/#/topic/:id', itemId: view.topicId };
    case 'entities':
      if (view.tab === 'six-degrees') {
        return { surface: 'entities', routeTemplate: '/#/entities/six-degrees', itemId: [view.src, view.dst].filter(Boolean).join('..') };
      }
      if (view.tab === 'power-diff') {
        return { surface: 'entities', routeTemplate: '/#/entities/power-diff', itemId: '' };
      }
      return view.entityId
        ? { surface: 'entities', routeTemplate: '/#/entities/:id', itemId: view.entityId }
        : { surface: 'entities', routeTemplate: '/#/entities', itemId: '' };
    case 'records':
      return { surface: 'records', routeTemplate: '/#/records/:type', itemId: view.archetype };
    case 'archetype':
      return { surface: 'record', routeTemplate: '/#/record/:type/:id', itemId: `${view.archetype}/${view.key}` };
    case 'activity':
      return { surface: 'activity', routeTemplate: '/#/activity', itemId: view.stream ?? '' };
    case 'results':
      return { surface: 'search', routeTemplate: '/#/search', itemId: '' };
    case 'about':
      return { surface: 'about', routeTemplate: view.page ? '/#/about/:page' : '/#/about', itemId: view.page ?? '' };
    case 'glossary':
      return { surface: 'glossary', routeTemplate: '/#/glossary', itemId: '' };
    case 'report':
      return { surface: 'report', routeTemplate: '/#/report', itemId: view.idea ? 'idea' : 'mistake' };
    case 'sources':
      return { surface: 'sources', routeTemplate: '/#/sources', itemId: '' };
    case 'source':
      return { surface: 'source', routeTemplate: '/#/source/:id', itemId: view.sourceId };
    case 'watch':
      return {
        surface: 'watch',
        routeTemplate: view.watchKind === 'agency' ? '/#/agency/:slug/watch' : '/#/sector/:slug',
        itemId: view.slug,
      };
    case 'not-found':
      return { surface: 'not_found', routeTemplate: '/#/not-found', itemId: '' };
  }
}

export function classifySearchResultKind(archetype: EntityArchetypeId): 'entity' | 'record' {
  return ENTITY_ARCHETYPES.has(archetype) ? 'entity' : 'record';
}

function readTelemetryErrorStatus(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && SAFE_CODE_RE.test(code)) return code;
  }
  return error instanceof Error && error.name ? error.name.slice(0, 32) : 'Error';
}

function parseOutboundHost(href: string): string {
  try {
    return new URL(href).hostname.trim().toLowerCase();
  } catch {
    // Expected: malformed or non-HTTP href is ignored by outbound telemetry.
    return '';
  }
}

export function createTelemetryClient(deps: TelemetryDeps = {}) {
  const endpoint = deps.endpoint ?? EVENTS_ENDPOINT;
  const prodHost = deps.prodHost ?? EVENTS_PROD_HOST;
  const getNow = deps.now ?? (() => Date.now());
  const getHostname = deps.getHostname ?? (() => (typeof window !== 'undefined' ? window.location.hostname : ''));
  const getReferrer = deps.getReferrer ?? (() => (typeof document !== 'undefined' ? document.referrer : ''));

  let currentRouteTemplate = '';
  let currentViewKey = '';
  let coldParquetViewKey = '';
  let activeSearchId = '';
  let activeSearchQueryNorm = '';
  let activeSearchStartedAt = 0;
  let pendingSearchFlush: (() => void) | null = null;

  function resolveBeacon(): ((url: string, data: string) => boolean) | null {
    if (deps.sendBeacon) return deps.sendBeacon;
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      return (url, data) => navigator.sendBeacon(url, data);
    }
    return null;
  }

  function isEnabled(): boolean {
    if (getHostname() !== prodHost) return false;
    if (!deps.getHostname && typeof window === 'undefined') return false;
    return resolveBeacon() !== null;
  }

  function send(payload: TelemetryPayload): boolean {
    if (!isEnabled()) return false;
    const beacon = resolveBeacon();
    if (!beacon) return false;
    let outgoing = payload;
    if (payload.item_id !== undefined) {
      const safeItemId = sanitizeItemId(payload.item_id);
      outgoing = safeItemId ? { ...payload, item_id: safeItemId } : { ...payload, item_id: undefined };
    }
    try {
      return Boolean(beacon(endpoint, JSON.stringify(outgoing)));
    } catch {
      // Expected: telemetry sendBeacon failures must never break user interactions.
      return false;
    }
  }

  function flushPendingSearch(): void {
    if (!pendingSearchFlush) return;
    const flusher = pendingSearchFlush;
    pendingSearchFlush = null;
    flusher();
  }

  function trackViewOpen(input: ViewOpenInput): boolean {
    currentRouteTemplate = input.route_template;
    currentViewKey = `${input.route_template}\0${input.item_id ?? ''}`;
    return send({
      event: 'view_open',
      surface: input.surface,
      route_template: input.route_template,
      ...(input.item_id ? { item_id: input.item_id } : {}),
      referrer_kind: input.referrer_kind ?? classifyReferrer(getHostname(), getReferrer()),
    });
  }

  function trackSearch(input: SearchEventInput): string {
    // Keep scrubbed norm strictly in tab memory for search_id dedupe; never transmit query text.
    const queryNorm = scrubClientQuery(input.query_norm ?? input.query ?? '');
    const searchId = input.search_id || generateTelemetrySearchId(deps.randomBytes);
    activeSearchId = searchId;
    activeSearchQueryNorm = queryNorm;
    activeSearchStartedAt = input.startedAt ?? getNow();
    pendingSearchFlush = null;
    send({
      event: 'search',
      surface: input.surface ?? 'search',
      route_template: input.route_template ?? '/#/search',
      engine_path: input.engine_path,
      status: input.status,
      search_id: searchId,
      latency_ms: Math.max(0, Math.round(input.latency_ms)),
      result_count: Math.max(0, Math.trunc(input.result_count)),
      ...(input.filters ? { filters: scrubClientQuery(input.filters) } : {}),
    });
    return searchId;
  }

  function trackResultClick(input: ResultClickInput): boolean {
    const surface = input.surface ?? 'search';
    if (surface !== 'search_suggest') flushPendingSearch();
    const searchId = input.search_id ?? (surface === 'search_suggest' ? '' : activeSearchId);
    const hasTiming = searchId.length > 0 && searchId === activeSearchId && activeSearchStartedAt > 0;
    const latencyMs =
      input.latency_ms !== undefined
        ? Math.max(0, Math.round(input.latency_ms))
        : hasTiming
          ? Math.max(0, Math.round(getNow() - activeSearchStartedAt))
          : 0;
    return send({
      event: 'result_click',
      surface,
      route_template: input.route_template ?? (currentRouteTemplate || '/#/search'),
      result_kind: input.result_kind,
      item_id: input.item_id,
      rank: Math.max(1, Math.trunc(input.rank)),
      ...(searchId ? { search_id: searchId } : {}),
      ...(hasTiming || input.latency_ms !== undefined ? { latency_ms: latencyMs } : {}),
    });
  }

  function trackAction(input: ActionEventInput): boolean {
    const route = input.route_template ?? currentRouteTemplate;
    return send({
      event: 'action',
      surface: input.surface,
      ...(route ? { route_template: route } : {}),
      action_name: input.action_name,
      ...(input.item_id ? { item_id: input.item_id } : {}),
      ...(input.referrer_kind ? { referrer_kind: input.referrer_kind } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(input.result_count !== undefined ? { result_count: Math.max(0, Math.trunc(input.result_count)) } : {}),
    });
  }

  function trackOutboundClick(href: string): boolean {
    const targetHost = parseOutboundHost(href);
    if (!targetHost) return false;
    const crossSite = isCivicCrossSiteHost(targetHost);
    return trackAction({
      surface: 'outbound',
      action_name: crossSite ? 'cross_site' : 'outbound_source',
      item_id: targetHost,
      referrer_kind: crossSite ? `cross_site:${targetHost}` : `external:${targetHost}`,
    });
  }

  function trackDataPerf(input: DataPerfInput): boolean {
    const route = input.route_template ?? currentRouteTemplate;
    return send({
      event: 'data_perf',
      surface: input.surface,
      ...(route ? { route_template: route } : {}),
      engine_path: input.engine_path,
      ...(input.item_id ? { item_id: input.item_id } : {}),
      status: input.status ?? 'ok',
      latency_ms: Math.max(0, Math.round(input.latency_ms)),
      bytes: Math.max(0, Math.round(input.bytes ?? 0)),
    });
  }

  function trackClientError(input: ClientErrorInput): boolean {
    const route = input.route_template ?? currentRouteTemplate;
    return send({
      event: 'client_error',
      surface: input.surface,
      ...(route ? { route_template: route } : {}),
      ...(input.engine_path ? { engine_path: input.engine_path } : {}),
      ...(input.action_name ? { action_name: input.action_name } : {}),
      ...(input.item_id ? { item_id: input.item_id } : {}),
      status: input.status,
      ...(input.bytes !== undefined ? { bytes: Math.max(0, Math.round(input.bytes)) } : {}),
      ...(input.http_status !== undefined ? { http_status: Math.max(0, Math.trunc(input.http_status)) } : {}),
    });
  }

  return {
    isEnabled,
    newSearchId: () => generateTelemetrySearchId(deps.randomBytes),
    registerPendingSearch(flusher: (() => void) | null): void {
      pendingSearchFlush = flusher;
    },
    flushPendingSearch,
    resetActiveSearchForQuery(rawQuery: string): void {
      const nextNorm = scrubClientQuery(rawQuery);
      if (activeSearchQueryNorm && activeSearchQueryNorm !== nextNorm) {
        activeSearchId = '';
        activeSearchQueryNorm = '';
        activeSearchStartedAt = 0;
      }
    },
    restoreActiveSearch(queryNorm: string, searchId: string, startedAt: number): void {
      if (!queryNorm || !searchId) return;
      activeSearchQueryNorm = queryNorm;
      activeSearchId = searchId;
      activeSearchStartedAt = startedAt;
    },
    trackViewOpen,
    trackSearch,
    trackResultClick,
    trackAction,
    trackOutboundClick,
    trackDataPerf,
    trackParquetRead(label: string, latencyMs: number, bytesRead: number): boolean {
      const viewKey = currentViewKey || currentRouteTemplate || 'initial';
      const isCold = coldParquetViewKey !== viewKey;
      if (!isCold && latencyMs < SLOW_PARQUET_MS) return false;
      if (isCold) coldParquetViewKey = viewKey;
      return trackDataPerf({
        surface: 'parquet',
        engine_path: 'hyparquet',
        item_id: label,
        latency_ms: latencyMs,
        bytes: bytesRead,
        status: latencyMs >= SLOW_PARQUET_MS ? 'slow' : 'cold',
      });
    },
    trackClientError,
    trackParquetError(label: string, error: unknown, bytesRead: number): boolean {
      if (error instanceof Error && error.name === 'AbortError') return false;
      return trackClientError({
        surface: 'parquet',
        engine_path: 'hyparquet',
        action_name: 'read_parquet',
        item_id: label,
        status: readTelemetryErrorStatus(error),
        bytes: bytesRead,
      });
    },
  };
}

const defaultTelemetry = createTelemetryClient();

export const trackViewOpen = defaultTelemetry.trackViewOpen;
export const trackSearch = defaultTelemetry.trackSearch;
export const trackResultClick = defaultTelemetry.trackResultClick;
export const trackAction = defaultTelemetry.trackAction;
export const trackOutboundClick = defaultTelemetry.trackOutboundClick;
export const trackDataPerf = defaultTelemetry.trackDataPerf;
export const trackParquetRead = defaultTelemetry.trackParquetRead;
export const trackClientError = defaultTelemetry.trackClientError;
export const trackParquetError = defaultTelemetry.trackParquetError;
export const registerPendingSearch = defaultTelemetry.registerPendingSearch;
export const flushPendingSearch = defaultTelemetry.flushPendingSearch;
export const resetActiveSearchForQuery = defaultTelemetry.resetActiveSearchForQuery;
export const restoreActiveSearch = defaultTelemetry.restoreActiveSearch;
