/**
 * Shared privacy-preserving product telemetry Worker for the GovData Atlas / Civic Tech DC web estate.
 *
 * Receives client beacons at `POST https://govdataatlas.com/api/e` (and legacy `spicygov.ai/api/e`), validates origin, size, rate limits,
 * and schema, scrubs accidental PII / URLs / ZIPs, and writes fixed-position rows into the
 * Cloudflare Workers Analytics Engine dataset `civic_product_events`.
 *
 * Never persists IP addresses, cookies, user identifiers, or RefSpec `/read/` queries.
 */

export const EVENTS_PATH = '/api/e';
export const MAX_BODY_BYTES = 4096;
export const MAX_BATCH_SIZE = 10;

export const ORIGIN_TO_SITE = Object.freeze({
  'https://govdataatlas.com': 'spicygov',
  'https://catalog.govdataatlas.com': 'ddk',
  'https://congress.govdataatlas.com': 'congress',
  'https://spicygov.ai': 'spicygov',
  'https://ddk.spicygov.ai': 'ddk',
  'https://congress.spicygov.ai': 'congress',
  'https://vote.civictechdc.org': 'vote',
  'https://civictechdc.github.io': 'congressional-tech',
  'https://ref.formspec.org': 'refspec',
});

/** Client-accepted event enum. `api_call` is server-only in ddk-viewer and rejected here. */
export const ALLOWED_EVENTS = Object.freeze([
  'view_open',
  'search',
  'result_click',
  'action',
  'data_perf',
  'client_error',
]);

const ALLOWED_EVENT_SET = new Set(ALLOWED_EVENTS);
const RESULT_COUNT_EVENT_SET = new Set(['search', 'action']);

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

const AMBIGUOUS_STREET_SUFFIXES = new Set(['place', 'court', 'drive', 'way', 'trail']);
const CIVIC_NON_STREET_WORDS = new Set([
  'polling',
  'voting',
  'election',
  'elections',
  'supreme',
  'district',
  'federal',
  'appeals',
  'circuit',
  'tax',
  'bankruptcy',
  'claims',
  'military',
  'municipal',
  'superior',
  'appellate',
  'registration',
  'voter',
  'voters',
  'ballot',
  'paper',
  'audit',
  'budget',
  'rights',
  'reform',
  'bill',
  'act',
  'hearing',
  'hearings',
  'congress',
  'senate',
  'house',
]);

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: false });

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Resolve an `Origin` header to its authoritative site slug, or `null` if unlisted. */
export function resolveSiteFromOrigin(origin, originToSite = ORIGIN_TO_SITE) {
  if (typeof origin !== 'string' || !origin) return null;
  return Object.hasOwn(originToSite, origin) ? originToSite[origin] : null;
}

/** Build response headers with strict `no-store`, `Vary: Origin`, and credentialed CORS for allowed origins. */
export function buildHeaders(allowedOrigin, extra = {}) {
  const headers = {
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    ...extra,
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  return headers;
}

function emptyResponse(status, allowedOrigin, extraHeaders = {}) {
  return new Response(null, { status, headers: buildHeaders(allowedOrigin, extraHeaders) });
}

function jsonResponse(status, payload, allowedOrigin, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildHeaders(allowedOrigin, { 'Content-Type': 'application/json', ...extraHeaders }),
  });
}

function sanitizeText(raw, maxLen) {
  if (typeof raw !== 'string') return '';
  return raw.replace(CONTROL_CHARS_RE, ' ').trim().replace(/\s+/g, ' ').slice(0, maxLen).trimEnd();
}

function sanitizeSearchId(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^A-Za-z0-9-]/g, '').slice(0, 16);
}

function sanitizeColo(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8);
}

/**
 * Sanitize a route template: strip `?query` and secret `#fragment` while preserving
 * SpicyGov hash-route templates (`#/...` or `/#/...`).
 */
export function sanitizeRouteTemplate(raw) {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(CONTROL_CHARS_RE, '').trim();
  if (!text) return '';

  if (/^https?:\/\//i.test(text)) {
    try {
      const parsed = new URL(text);
      text = `${parsed.pathname}${parsed.hash.startsWith('#/') ? parsed.hash : ''}`;
    } catch {
      // Expected: malformed URL in route_template is dropped rather than recorded raw.
      return '';
    }
  }

  const queryIdx = text.indexOf('?');
  const hashRouteIdx = text.indexOf('#/');
  if (hashRouteIdx !== -1 && (queryIdx === -1 || hashRouteIdx < queryIdx)) {
    const prefix = text.slice(0, hashRouteIdx);
    let hashBody = text.slice(hashRouteIdx + 2);
    const hashQueryIdx = hashBody.indexOf('?');
    if (hashQueryIdx !== -1) hashBody = hashBody.slice(0, hashQueryIdx);
    const nestedHashIdx = hashBody.indexOf('#');
    if (nestedHashIdx !== -1) hashBody = hashBody.slice(0, nestedHashIdx);
    return `${prefix}#/${hashBody}`.slice(0, 96);
  }

  const hashIdx = text.indexOf('#');
  const cut =
    queryIdx !== -1 && hashIdx !== -1
      ? Math.min(queryIdx, hashIdx)
      : queryIdx !== -1
        ? queryIdx
        : hashIdx;
  if (cut !== -1) text = text.slice(0, cut);
  return text.slice(0, 96);
}

function extractSafeUrlHost(urlText) {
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

function redactStreetAddress(match, _houseNum, middleTokens, suffix) {
  if (AMBIGUOUS_STREET_SUFFIXES.has(suffix.toLowerCase())) {
    const words = middleTokens.trim().toLowerCase().split(/\s+/);
    if (words.some((word) => CIVIC_NON_STREET_WORDS.has(word))) {
      return match;
    }
  }
  return '[redacted]';
}

/**
 * Defense-in-depth sanitizer for `item_id` applied before 96-char truncation.
 * Reduces leading/embedded URLs to `url:<host>`, strips `?query`/`#fragment`, and redacts
 * accidental PII while preserving public civic IDs (`federal-agency/epa`, `org-a..org-b`,
 * `vote.civictechdc.org`, `graph_nodes(range)`, `48201`, `tx/48201`, `hr7866-119`, `value:desc`).
 */
export function sanitizeItemId(raw) {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(CONTROL_CHARS_RE, ' ').trim().replace(/\s+/g, ' ');
  if (!text) return '';

  const urlMatch = URL_IN_TEXT_RE.exec(text);
  if (urlMatch) {
    return extractSafeUrlHost(urlMatch[0]).slice(0, 96);
  }

  const encodedUrlMatch = ENCODED_URL_IN_TEXT_RE.exec(text);
  if (encodedUrlMatch) {
    let decoded = encodedUrlMatch[0];
    try {
      decoded = decodeURIComponent(encodedUrlMatch[0]);
    } catch {
      // Expected: malformed percent-encoding still falls back to safe host extraction or redaction.
    }
    return extractSafeUrlHost(decoded).slice(0, 96);
  }

  const qIdx = text.indexOf('?');
  const hIdx = text.indexOf('#');
  const cut =
    qIdx !== -1 && hIdx !== -1 ? Math.min(qIdx, hIdx) : qIdx !== -1 ? qIdx : hIdx;
  if (cut !== -1) text = text.slice(0, cut).trimEnd();
  if (!text) return '';

  text = text.replace(KEYED_ZIP_RE, '$1$2xx').replace(EMBEDDED_ZIP4_RE, 'zip:$1xx');
  if (text.includes('@')) {
    text = text.replace(ITEM_EMAIL_RE, '[redacted]');
  }
  text = text
    .replace(SSN_DASH_RE, '[redacted]')
    .replace(SSN_PLAIN_RE, '[redacted]')
    .replace(PHONE_RE, '[redacted]')
    .replace(STREET_ADDR_RE, redactStreetAddress)
    .replace(/\s+/g, ' ')
    .trim();

  return text.slice(0, 96).trimEnd();
}

/**
 * Defense-in-depth PII, URL, and ZIP scrubber for query & filter strings.
 * Preserves civic identifiers (`hr 7866`, `s 123`, `42 u.s.c. 7401`, `40 cfr 60`, `p.l. 117-58`)
 * and civic phrases (`2024 polling place`, `2024 supreme court`, `2024 voter registration drive`).
 */
export function scrubQuery(raw) {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(CONTROL_CHARS_RE, ' ').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!text) return '';

  const urlMatch = URL_IN_TEXT_RE.exec(text);
  if (urlMatch) {
    return extractSafeUrlHost(urlMatch[0]);
  }

  const zipMatch = STANDALONE_ZIP_RE.exec(text);
  if (zipMatch) {
    return `zip:${zipMatch[1]}xx`;
  }

  text = text.replace(KEYED_ZIP_RE, '$1$2xx').replace(EMBEDDED_ZIP4_RE, 'zip:$1xx');
  if (text.includes('@')) {
    text = text.replace(EMAIL_RE, '[redacted]');
  }
  text = text
    .replace(SSN_DASH_RE, '[redacted]')
    .replace(SSN_PLAIN_RE, '[redacted]')
    .replace(PHONE_RE, '[redacted]')
    .replace(STREET_ADDR_RE, redactStreetAddress)
    .replace(/\s+/g, ' ')
    .trim();

  return text.slice(0, 120).trimEnd();
}

function clampNonNegative(value, fallback = 0) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return value;
}

function clampNonNegativeInt(value, fallback = 0, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return Math.min(Math.trunc(value), max);
}

/**
 * Validate and normalize one client event object into an Analytics Engine data point.
 * Returns `null` if the event object is invalid or uses a disallowed event name.
 */
export function normalizeEvent(raw, site, colo = '') {
  if (!isPlainObject(raw)) return null;
  const event = typeof raw.event === 'string' ? raw.event.trim() : '';
  if (!ALLOWED_EVENT_SET.has(event)) return null;

  const surface = sanitizeText(raw.surface, 48);
  const routeTemplate = sanitizeRouteTemplate(raw.route_template);
  const itemId = sanitizeItemId(raw.item_id);
  const enginePath = sanitizeText(raw.engine_path, 40);
  const resultKind = sanitizeText(raw.result_kind, 32);
  const actionName = sanitizeText(raw.action_name, 40);
  const status = sanitizeText(raw.status, 32);
  const searchId = sanitizeSearchId(raw.search_id);
  const filters = scrubQuery(typeof raw.filters === 'string' ? raw.filters : '');
  const referrerKind = sanitizeText(raw.referrer_kind, 64);
  const safeColo = sanitizeColo(colo);

  const isRefspecRead =
    site === 'refspec' &&
    (actionName.toLowerCase() === 'read_passage' ||
      /^\/?(?:#\/)?read(?:\/|$)/i.test(routeTemplate));

  let queryNorm = '';
  if (event === 'search' && !isRefspecRead) {
    const rawQuery =
      typeof raw.query_norm === 'string'
        ? raw.query_norm
        : typeof raw.query === 'string'
          ? raw.query
          : '';
    queryNorm = scrubQuery(rawQuery);
  }

  const latencyMs = clampNonNegative(raw.latency_ms, 0);
  const resultCount = RESULT_COUNT_EVENT_SET.has(event)
    ? clampNonNegativeInt(raw.result_count, -1)
    : -1;
  const rank = clampNonNegativeInt(raw.rank, 0);
  const bytes = clampNonNegative(raw.bytes, 0);
  const httpStatus = clampNonNegativeInt(raw.http_status, 0, 999);

  return {
    indexes: [`${site}:${event}`.slice(0, 48)],
    blobs: [
      event,
      site,
      surface,
      routeTemplate,
      itemId,
      queryNorm,
      enginePath,
      resultKind,
      actionName,
      status,
      searchId,
      filters,
      referrerKind,
      safeColo,
    ],
    doubles: [latencyMs, resultCount, rank, bytes, httpStatus, 1],
  };
}

/**
 * Parse a JSON body into an array of validated Analytics Engine data points, or `null` if invalid.
 * Supports either a single event object or `{ events: [...] }` (1..MAX_BATCH_SIZE events).
 */
export function parseEventBatch(text, site, colo = '', maxBatchSize = MAX_BATCH_SIZE) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Expected: malformed JSON beacons are rejected with 400.
    return null;
  }
  if (!isPlainObject(parsed)) return null;

  const items = Object.hasOwn(parsed, 'events') ? parsed.events : [parsed];
  if (!Array.isArray(items) || items.length === 0 || items.length > maxBatchSize) return null;

  const points = [];
  for (const item of items) {
    const point = normalizeEvent(item, site, colo);
    if (!point) return null;
    points.push(point);
  }
  return points;
}

/** Hash `CF-Connecting-IP` into a non-persisted opaque rate-limit key. */
export async function hashIpKey(ip) {
  if (typeof ip !== 'string' || !ip.trim()) return 'ip:unknown';
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(ip.trim()));
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 16; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `ip:${hex}`;
}

function isDeclaredTooLarge(request, maxBodyBytes) {
  const clHeader = request.headers.get('Content-Length');
  if (clHeader === null) return false;
  const declared = Number(clHeader.trim());
  return Number.isFinite(declared) && declared > maxBodyBytes;
}

async function readBoundedBody(request, maxBodyBytes) {
  if (isDeclaredTooLarge(request, maxBodyBytes)) {
    return { tooLarge: true, text: '' };
  }
  if (!request.body) {
    return { tooLarge: false, text: '' };
  }

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBodyBytes) {
        await reader.cancel().catch(() => {
          // Expected: cancelling an oversized body stream may reject if already closed.
        });
        return { tooLarge: true, text: '' };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { tooLarge: false, text: textDecoder.decode(combined) };
}

/**
 * Create a Cloudflare Worker fetch handler with explicit dependency injection for testing.
 */
export function createHandler(deps = {}) {
  const originToSite = deps.originToSite ?? ORIGIN_TO_SITE;
  const endpointPath = deps.endpointPath ?? EVENTS_PATH;
  const maxBodyBytes = deps.maxBodyBytes ?? MAX_BODY_BYTES;
  const maxBatchSize = deps.maxBatchSize ?? MAX_BATCH_SIZE;
  const hashIp = deps.hashIp ?? hashIpKey;
  const logger = deps.logger ?? console;

  async function handleRequest(request, env = {}) {
    const originHeader = request.headers.get('Origin');
    const site = resolveSiteFromOrigin(originHeader, originToSite);
    const allowedOrigin = site ? originHeader : null;

    if (new URL(request.url).pathname !== endpointPath) {
      return jsonResponse(404, { error: 'not-found' }, allowedOrigin);
    }

    if (request.method !== 'POST' && request.method !== 'OPTIONS') {
      return jsonResponse(405, { error: 'method-not-allowed' }, allowedOrigin, {
        Allow: 'POST, OPTIONS',
      });
    }

    if (!allowedOrigin || !site) {
      return jsonResponse(403, { error: 'origin-not-allowed' }, null);
    }

    if (request.method === 'OPTIONS') {
      return emptyResponse(204, allowedOrigin, { 'Access-Control-Max-Age': '86400' });
    }

    if (isDeclaredTooLarge(request, maxBodyBytes)) {
      return jsonResponse(413, { error: 'payload-too-large' }, allowedOrigin);
    }

    if (env?.IP_LIMIT && typeof env.IP_LIMIT.limit === 'function') {
      const ipKey = await hashIp(request.headers.get('CF-Connecting-IP') ?? '');
      const perIp = await env.IP_LIMIT.limit({ key: ipKey });
      if (!perIp?.success) {
        return jsonResponse(429, { error: 'rate-limited' }, allowedOrigin);
      }
    }

    if (env?.TOTAL_LIMIT && typeof env.TOTAL_LIMIT.limit === 'function') {
      const total = await env.TOTAL_LIMIT.limit({ key: 'global' });
      if (!total?.success) {
        return jsonResponse(429, { error: 'rate-limited' }, allowedOrigin);
      }
    }

    const { tooLarge, text } = await readBoundedBody(request, maxBodyBytes);
    if (tooLarge) {
      return jsonResponse(413, { error: 'payload-too-large' }, allowedOrigin);
    }

    const colo = typeof request?.cf?.colo === 'string' ? request.cf.colo : '';
    const points = parseEventBatch(text, site, colo, maxBatchSize);
    if (!points) {
      return jsonResponse(400, { error: 'invalid-event' }, allowedOrigin);
    }

    if (env?.CIVIC_EVENTS && typeof env.CIVIC_EVENTS.writeDataPoint === 'function') {
      try {
        for (const point of points) {
          env.CIVIC_EVENTS.writeDataPoint(point);
        }
      } catch {
        // Expected: analytics sink failure must never break beacon response
      }
    }

    return emptyResponse(204, allowedOrigin);
  }

  return {
    async fetch(request, env) {
      try {
        return await handleRequest(request, env);
      } catch (error) {
        logger.error(
          JSON.stringify({
            message: 'Event ingest failed',
            error: error instanceof Error ? error.name : 'unknown',
          })
        );
        const originHeader = request.headers.get('Origin');
        const allowedOrigin = resolveSiteFromOrigin(originHeader, originToSite) ? originHeader : null;
        return jsonResponse(500, { error: 'internal-error' }, allowedOrigin);
      }
    },
  };
}

const defaultHandler = createHandler();

export default defaultHandler;
