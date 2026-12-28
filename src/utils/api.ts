import { ALLOWED_DDK_HOSTS } from '../config/catalogUrls';
import { createStallGuard, readBodyChunks, type StallGuard } from './stallGuard';
import {
  ApiError,
  buildDefaultLoadError,
  classifyFetchError,
} from './userSafeError';

export interface FetchApiJsonOptions {
  /** Longest time for the whole request, in milliseconds. Defaults to 20,000 ms. */
  timeoutMs?: number;
  /** Longest wait without any data, in milliseconds. Defaults to `timeoutMs`. */
  stallMs?: number;
  /** Fetch cache mode. Defaults to 'no-cache' so same-origin API responses revalidate. */
  cache?: RequestCache;
  /** Fetch redirect mode. Use 'error' for cross-origin static shards so redirects fail closed. */
  redirect?: RequestRedirect;
  /** Optional custom fetch implementation for dependency-injected unit tests. */
  fetchImpl?: typeof fetch;
  /** Human-readable label for citizen-safe error copy (e.g. "search results"). */
  subject?: string;
}

const DEFAULT_API_TIMEOUT_MS = 20_000;

/** Content-Type values accepted by the browser JSON/gzip loader (shared with build-time R2 shard probes). */
export const ALLOWED_JSON_CONTENT_TYPE_RE = /\b(?:json|gzip|x-gzip|octet-stream)\b/i;

/**
 * Reads a JSON body that may be a gzip file. Some hosts unpack it on the way and some do not,
 * so the first bytes decide.
 */
async function readJsonBody(res: Response, guard: StallGuard): Promise<unknown> {
  const bytes = res.body
    ? new Uint8Array(await new Blob(await readBodyChunks(res.body, guard)).arrayBuffer())
    : new Uint8Array(await res.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(bytes));
  const unpacked = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(unpacked).json();
}

/**
 * Shared client-side JSON fetch helper with explicit timeout enforcement,
 * HTML/proxy response detection, and citizen-safe error translation (UX-22).
 * Never exposes raw server error bodies, HTTP status dumps, or JSON parse errors.
 */
export async function fetchApiJson<T>(
  url: string,
  signal?: AbortSignal,
  options?: FetchApiJsonOptions
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
  const cache = options?.cache ?? 'no-cache';
  const fetchFn = options?.fetchImpl ?? fetch;
  const subject = options?.subject ?? 'this information';

  const guard = createStallGuard({ stallMs: options?.stallMs ?? timeoutMs, maxMs: timeoutMs, outerSignal: signal });

  try {
    const res = await fetchFn(url, {
      signal: guard.signal,
      cache,
      ...(options?.redirect ? { redirect: options.redirect } : {}),
    });
    if (options?.redirect === 'error' && (res.redirected || (res.status >= 300 && res.status < 400))) {
      try {
        await res.body?.cancel();
      } catch {
        // Expected: discarding body of a refused redirect response.
      }
      throw new ApiError(buildDefaultLoadError(subject), {
        kind: 'bad-response',
        retryable: false,
        status: res.status,
      });
    }
    if (!res.ok) {
      if (res.status === 404) {
        throw new ApiError(`We couldn’t find ${subject}.`, {
          kind: 'not-found',
          retryable: false,
          status: 404,
        });
      }
      if (res.status === 400) {
        throw new ApiError(`This link or request for ${subject} isn’t valid.`, {
          kind: 'not-found',
          retryable: false,
          status: 400,
        });
      }
      throw new ApiError(buildDefaultLoadError(subject), {
        kind: 'server',
        retryable: res.status === 429 || res.status >= 500,
        status: res.status,
      });
    }

    const contentType = res.headers?.get?.('content-type') ?? '';
    if (contentType && !ALLOWED_JSON_CONTENT_TYPE_RE.test(contentType)) {
      throw new ApiError(buildDefaultLoadError(subject), {
        kind: 'bad-response',
        retryable: true,
        status: res.status,
      });
    }

    try {
      return (await readJsonBody(res, guard)) as T;
    } catch (err) {
      if (guard.signal.aborted) throw err;
      // Proxy returning HTML with status 200 or truncated JSON never leaks "Unexpected token"
      throw new ApiError(buildDefaultLoadError(subject), {
        kind: 'bad-response',
        retryable: true,
        status: res.status,
      });
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (signal?.aborted) throw err;
    if (guard.timedOut()) {
      throw new ApiError(
        `This request took too long while loading ${subject}. Please try again.`,
        { kind: 'timeout', retryable: true }
      );
    }
    const safe = classifyFetchError(err, subject);
    throw new ApiError(safe.userMessage, {
      kind: safe.kind,
      retryable: safe.retryable,
      status: safe.status,
    });
  } finally {
    guard.dispose();
  }
}

/**
 * Browser HTTP helper for readers that check the response themselves, such as the
 * SpicyEntities transport and the Senate's video playlists, so all `fetch` invocations
 * stay centralized in the shared fetch helper module.
 */
export function strictBrowserFetch(
  url: string,
  init: RequestInit,
  fetchImpl?: typeof fetch
): Promise<Response> {
  const fn = fetchImpl ?? fetch;
  return fn(url, init);
}

/**
 * Reads a UTF-8 JSON body with a strict streaming byte ceiling so oversized
 * responses are canceled before buffering everything into memory.
 */
export async function readBoundedJson(res: Response, maxBytes: number, label = 'response', acceptEvents = false): Promise<unknown> {
  if (!res.body) {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) throw new Error(`${label} exceeded ${maxBytes} byte limit.`);
    return parseJsonResponse(res, ab, acceptEvents);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`${label} exceeded ${maxBytes} byte limit.`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return parseJsonResponse(res, joined, acceptEvents);
}

function parseJsonResponse(res: Response, bytes: ArrayBuffer | Uint8Array, acceptEvents: boolean): unknown {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (acceptEvents && res.headers.get('content-type')?.includes('text/event-stream')) {
    const message = text.split(/\r?\n/).find((line) => line.startsWith('data:'));
    if (!message) throw new Error('Missing tool response');
    return JSON.parse(message.slice(5)) as unknown;
  }
  return JSON.parse(text) as unknown;
}

/** Validates that a live DDK API URL uses HTTPS on an allowlisted host (or loopback HTTP in tests). */
export function isAllowedDdkEndpointUrl(rawUrl: string, allowLocalHttp = false): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.username || parsed.password) return false;
    if (
      allowLocalHttp &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    ) {
      return true;
    }
    return parsed.protocol === 'https:' && ALLOWED_DDK_HOSTS.has(parsed.hostname);
  } catch {
    // Expected: malformed URLs are refused fail-closed.
    return false;
  }
}

/** Sends what a reader wrote and returns the answer. Never tried again by itself, so nothing arrives twice. */
export async function postJson(url: string, body: unknown, fetchImpl: typeof fetch = fetch): Promise<unknown> {
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(DEFAULT_API_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new ApiError('Couldn’t send this. Please try again.', { kind: 'server', retryable: true, status: res.status });
  }
  return res.json();
}
