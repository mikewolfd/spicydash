import {
  ApiError,
  buildDefaultLoadError,
  classifyFetchError,
} from './userSafeError';

export interface FetchApiJsonOptions {
  /** Request timeout in milliseconds. Defaults to 20,000 ms. */
  timeoutMs?: number;
  /** Fetch cache mode. Defaults to 'no-cache' so same-origin API responses revalidate. */
  cache?: RequestCache;
  /** Optional custom fetch implementation for dependency-injected unit tests. */
  fetchImpl?: typeof fetch;
  /** Human-readable label for citizen-safe error copy (e.g. "search results"). */
  subject?: string;
}

const DEFAULT_API_TIMEOUT_MS = 20_000;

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

  const controller = new AbortController();
  const onOuterAbort = () => controller.abort();
  let timedOut = false;
  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', onOuterAbort, { once: true });
    }
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetchFn(url, { signal: controller.signal, cache });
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
    if (contentType && !/\bjson\b/i.test(contentType)) {
      throw new ApiError(buildDefaultLoadError(subject), {
        kind: 'bad-response',
        retryable: true,
        status: res.status,
      });
    }

    try {
      return (await res.json()) as T;
    } catch {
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
    if (timedOut) {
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
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onOuterAbort);
    }
  }
}

export interface CsvDownloadResult {
  blob: Blob;
  filename: string;
  rowCount: number | null;
}

export async function fetchCsvDownload(
  url: string,
  fallbackFilename = 'civicledger-records.csv'
): Promise<CsvDownloadResult> {
  const response = await fetch(url, {
    headers: { Accept: 'text/csv, text/plain;q=0.9' },
  });
  if (!response.ok) {
    throw new ApiError(
      'Couldn’t download the CSV file. Check your connection and try again.',
      {
        kind: 'server',
        retryable: response.status === 429 || response.status >= 500,
        status: response.status,
      }
    );
  }
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new ApiError(
      'Couldn’t download the CSV file right now. Please try again in a moment.',
      {
        kind: 'bad-response',
        retryable: true,
        status: response.status,
      }
    );
  }
  const disposition = response.headers.get('content-disposition');
  const match = disposition?.match(/filename="?([^";\r\n]+)"?/i);
  const filename = match?.[1]?.trim() || fallbackFilename;
  const rawCount = response.headers.get('x-export-row-count');
  const parsedCount = rawCount != null && rawCount !== '' ? Number(rawCount) : NaN;
  const rowCount = Number.isFinite(parsedCount) && parsedCount >= 0 ? parsedCount : null;
  const blob = await response.blob();
  return { blob, filename, rowCount };
}

