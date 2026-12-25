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
  /** Optional custom fetch implementation for dependency-injected unit tests. */
  fetchImpl?: typeof fetch;
  /** Human-readable label for citizen-safe error copy (e.g. "search results"). */
  subject?: string;
}

const DEFAULT_API_TIMEOUT_MS = 20_000;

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
    const res = await fetchFn(url, { signal: guard.signal, cache });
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
    if (contentType && !/\b(?:json|gzip|x-gzip|octet-stream)\b/i.test(contentType)) {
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
