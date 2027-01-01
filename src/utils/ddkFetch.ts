/**
 * Single shared server-side HTTP fetch helper for all DDK / SpicyGov requests.
 *
 * - Enforces an explicit HTTPS host allowlist
 * - Sends an explicit `User-Agent: GovDataAtlas/1.0` header while preserving `Range`
 *   and all caller-supplied headers
 * - Handles timeouts and bounded retries with exponential backoff + jitter on
 *   transient CDN/egress errors (408, 409, 425, 429, 5xx) and AbortError timeouts
 * - Reads the whole body inside the timed attempt, so a stalled download is
 *   retried instead of hanging its caller
 * - Checks every redirect target against the same host allowlist
 * - Never overrides or monkeypatches `globalThis.fetch`
 */

import { ALLOWED_DDK_HOSTS, FOREIGN_AID_PAYMENTS_URL } from '../config/catalogUrls.ts';
import { createStallGuard, readBodyChunks, type StallGuard } from './stallGuard.ts';

export const SITE_USER_AGENT = 'GovDataAtlas/1.0';
export { ALLOWED_DDK_HOSTS };

/** An attempt that keeps receiving data may run this many times longer than `timeoutMs`. */
const MAX_ATTEMPT_TIMEOUTS = 10;
const MAX_REDIRECTS = 3;
const REDIRECT_HTTP_STATUSES = new Set([301, 302, 303, 307, 308]);
const RETRYABLE_HTTP_STATUSES = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

export interface DdkFetchOptions {
  retries?: number;
  /** Longest wait without receiving any data, before or during the body. */
  timeoutMs?: number;
  /** Optional custom fetch implementation for dependency-injected unit tests */
  fetchImpl?: typeof fetch;
}

function isRetryableDdkStatus(status: number): boolean {
  return RETRYABLE_HTTP_STATUSES.has(status);
}

/** A request we refuse to make. Trying again cannot help. */
export class DdkRequestRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DdkRequestRefusedError';
  }
}

export function assertAllowedDdkUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  // Its host serves everyone's files, so only this one address is allowed there.
  if (parsed.href === FOREIGN_AID_PAYMENTS_URL) return parsed;
  if (parsed.protocol !== 'https:' || !ALLOWED_DDK_HOSTS.has(parsed.hostname)) {
    throw new DdkRequestRefusedError(`Disallowed DDK host: ${parsed.hostname}`);
  }
  return parsed;
}

/**
 * Merges caller headers with the required `User-Agent: GovDataAtlas/1.0` header
 * while strictly preserving `Range` and all other headers.
 */
export function buildDdkRequestHeaders(existing?: HeadersInit): Headers {
  const headers = new Headers(existing);
  headers.set('User-Agent', SITE_USER_AGENT);
  return headers;
}

function extractUrlString(input: string | URL | Request): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

/** Headers from both a Request (if passed) and `init`, with our own User-Agent. */
function mergeRequestHeaders(input: string | URL | Request, init?: RequestInit): Headers {
  const merged = buildDdkRequestHeaders(input instanceof Request ? input.headers : undefined);
  new Headers(init?.headers).forEach((value, key) => {
    if (key.toLowerCase() !== 'user-agent') merged.set(key, value);
  });
  return merged;
}

/** Fetches one URL, following redirects only while they stay on allowed hosts. */
async function fetchWithinAllowlist(
  url: string,
  init: RequestInit,
  fetchFn: typeof fetch
): Promise<Response> {
  if (init.redirect === 'error') return fetchFn(url, init);
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetchFn(current, { ...init, redirect: 'manual' });
    const target = REDIRECT_HTTP_STATUSES.has(res.status) ? res.headers.get('location') : null;
    if (!target) return res;
    await discardBody(res);
    current = assertAllowedDdkUrl(new URL(target, current).toString()).toString();
  }
  throw new DdkRequestRefusedError(`Too many redirects fetching ${url}`);
}

export async function discardBody(res: Response): Promise<void> {
  try {
    await res.body?.cancel();
  } catch {
    // Expected: the response is being thrown away; failing to cancel it changes nothing.
  }
}

/** Returns an equivalent response whose body has already arrived in full. */
async function withDownloadedBody(res: Response, guard: StallGuard): Promise<Response> {
  if (!res.body) return res;
  const chunks = await readBodyChunks(res.body, guard);
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks.shift();
      if (chunk) controller.enqueue(chunk);
      else controller.close();
    },
  });
  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
}

function waitBeforeRetry(attempt: number): Promise<void> {
  const jitter = Math.floor(Math.random() * 200);
  return new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1) + jitter));
}

/**
 * Shared resilient fetch for all DDK catalog JSON, manifests, and Parquet Range reads.
 */
export async function ddkFetch(
  input: string | URL | Request,
  init?: RequestInit,
  options?: DdkFetchOptions
): Promise<Response> {
  const safeUrl = assertAllowedDdkUrl(extractUrlString(input)).toString();
  const retries = options?.retries ?? 3;
  const timeoutMs = options?.timeoutMs ?? 30_000;
  const fetchFn = options?.fetchImpl ?? fetch;
  const headers = mergeRequestHeaders(input, init);

  for (let attempt = 0; ; attempt++) {
    const guard = createStallGuard({
      stallMs: timeoutMs,
      maxMs: timeoutMs * MAX_ATTEMPT_TIMEOUTS,
      outerSignal: init?.signal,
    });
    const canRetry = attempt < retries;
    try {
      const res = await fetchWithinAllowlist(
        safeUrl,
        { ...init, headers, signal: guard.signal },
        fetchFn
      );
      if (!canRetry || !isRetryableDdkStatus(res.status)) {
        guard.touch();
        return await withDownloadedBody(res, guard);
      }
      await discardBody(res);
    } catch (err) {
      if (!canRetry || init?.signal?.aborted || err instanceof DdkRequestRefusedError) throw err;
    } finally {
      guard.dispose();
    }
    await waitBeforeRetry(attempt);
  }
}

export async function ddkFetchJsonWithMeta<T = unknown>(
  rawUrl: string,
  options?: DdkFetchOptions
): Promise<{ data: T; lastModified: string | null }> {
  const res = await ddkFetch(
    rawUrl,
    { headers: { Accept: 'application/json' } },
    options
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${rawUrl}`);
  }
  const data = (await res.json()) as T;
  return { data, lastModified: res.headers.get('last-modified') };
}

export async function ddkFetchJson<T = unknown>(
  rawUrl: string,
  options?: DdkFetchOptions
): Promise<T> {
  const { data } = await ddkFetchJsonWithMeta<T>(rawUrl, options);
  return data;
}

export async function ddkFetchArrayBuffer(
  rawUrl: string,
  options?: DdkFetchOptions
): Promise<ArrayBuffer> {
  const res = await ddkFetch(rawUrl, undefined, options);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${rawUrl}`);
  }
  return res.arrayBuffer();
}

/**
 * Posts JSON to a service whose address comes from this server's own settings, so the host
 * allowlist does not apply. Never pass an address that came from a reader or from data.
 * It makes one attempt and follows no redirects.
 */
export async function postJsonToOwnService<T = unknown>(
  serviceUrl: URL,
  body: unknown,
  { timeoutMs, fetchImpl = fetch }: { timeoutMs: number; fetchImpl?: typeof fetch }
): Promise<T> {
  const res = await fetchImpl(serviceUrl, {
    method: 'POST',
    headers: buildDdkRequestHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${serviceUrl.pathname}`);
  return (await res.json()) as T;
}

export interface ProbeValidatedUrlOptions extends DdkFetchOptions {
  /** Maximum response body bytes to buffer (default 8 MiB). */
  maxBytes?: number;
}

async function readBoundedResponse(res: Response, guard: StallGuard, maxBytes: number, url: string): Promise<Response> {
  if (!res.body) return res;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      guard.touch();
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`Probe response exceeded ${maxBytes} byte limit at ${url}`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks.shift();
      if (chunk) controller.enqueue(chunk);
      else controller.close();
    },
  });
  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
}

/**
 * Bounded build-time probe fetch for URLs ALREADY validated by an explicit origin/host validator
 * (e.g. `validateEntityShardsBaseUrl` for custom staging origins or `allowLocalHttp` tests).
 * Enforces `User-Agent: GovDataAtlas/1.0`, `redirect: 'error'`, stall timeout, and body byte cap.
 * Preserves caller `AbortError` while converting internal probe timeouts into plain timeout errors.
 */
export async function probePrevalidatedUrl(
  validatedUrl: string,
  init?: RequestInit,
  options?: ProbeValidatedUrlOptions
): Promise<Response> {
  if (init?.signal?.aborted) {
    const reason = init.signal.reason;
    if (reason instanceof Error) throw reason;
    const err = new Error('The probe was aborted');
    err.name = 'AbortError';
    throw err;
  }
  const retries = options?.retries ?? 1;
  const timeoutMs = options?.timeoutMs ?? 15_000;
  const maxBytes = options?.maxBytes ?? 8 * 1024 * 1024;
  const fetchFn = options?.fetchImpl ?? fetch;
  const headers = mergeRequestHeaders(validatedUrl, init);

  for (let attempt = 0; ; attempt++) {
    const guard = createStallGuard({
      stallMs: timeoutMs,
      maxMs: timeoutMs * MAX_ATTEMPT_TIMEOUTS,
      outerSignal: init?.signal,
    });
    const canRetry = attempt < retries;
    try {
      const res = await fetchFn(validatedUrl, {
        ...init,
        headers,
        redirect: 'error',
        signal: guard.signal,
      });
      if (!canRetry || !isRetryableDdkStatus(res.status)) {
        guard.touch();
        return await readBoundedResponse(res, guard, maxBytes, validatedUrl);
      }
      await discardBody(res);
    } catch (err) {
      if (init?.signal?.aborted || (err instanceof Error && err.name === 'AbortError' && !guard.timedOut())) {
        throw err;
      }
      if (!canRetry) {
        if (guard.timedOut()) {
          throw new Error(`Probe timed out after ${timeoutMs}ms at ${validatedUrl}`);
        }
        throw err;
      }
    } finally {
      guard.dispose();
    }
    await waitBeforeRetry(attempt);
  }
}
