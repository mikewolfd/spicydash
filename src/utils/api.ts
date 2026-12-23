import {
  ApiError,
  buildDefaultLoadError,
  classifyFetchError,
} from './userSafeError';
import { createStallGuard, readBodyChunks } from './stallGuard';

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
 * Reads a JSON body that may be a gzip file. Some hosts unpack it on the way and some do not,
 * so the first bytes decide.
 */
async function readJsonBody(res: Response): Promise<unknown> {
  const bytes = new Uint8Array(await res.arrayBuffer());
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
    if (contentType && !/\b(?:json|gzip|x-gzip|octet-stream)\b/i.test(contentType)) {
      throw new ApiError(buildDefaultLoadError(subject), {
        kind: 'bad-response',
        retryable: true,
        status: res.status,
      });
    }

    try {
      return (await readJsonBody(res)) as T;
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

export interface CsvDownloadOptions {
  /** Cancels the download, for example when the reader leaves the page. */
  signal?: AbortSignal;
  /** Longest wait without receiving any data. Building a large export takes a while. */
  timeoutMs?: number;
  /** Optional custom fetch implementation for dependency-injected unit tests. */
  fetchImpl?: typeof fetch;
}

const CSV_STALL_TIMEOUT_MS = 90_000;
const CSV_MAX_DURATION_MS = 10 * 60_000;

/**
 * Counts the data rows of one of our CSV exports: an optional `# Scope:` line for a
 * partial table, a header, then one record per row. Line breaks inside quoted cells are not rows.
 */
export function countCsvDataRows(csv: string): number {
  const start = /^"?# Scope: /.test(csv) ? csv.indexOf('\n') + 1 : 0;
  let records = 0;
  let quoted = false;
  let recordHasText = false;
  for (let i = start; i < csv.length; i++) {
    const ch = csv[i];
    if (ch === '\n' && !quoted) {
      records += 1;
      recordHasText = false;
      continue;
    }
    recordHasText = true;
    if (ch === '"') quoted = !quoted;
  }
  if (recordHasText) records += 1;
  return Math.max(0, records - 1);
}

function parseRowCountHeader(raw: string | null): number | null {
  const count = raw ? Number(raw) : NaN;
  return Number.isInteger(count) && count >= 0 ? count : null;
}

function assertCsvResponse(response: Response): void {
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
  if ((response.headers.get('content-type') || '').includes('text/html')) {
    throw new ApiError(
      'Couldn’t download the CSV file right now. Please try again in a moment.',
      { kind: 'bad-response', retryable: true, status: response.status }
    );
  }
}

/**
 * Downloads a CSV export in full. Fails with a reader-safe error when the server stalls,
 * the connection drops, or fewer rows arrive than the server said it would send, so a
 * partial file is never saved as if it were complete.
 */
export async function fetchCsvDownload(
  url: string,
  fallbackFilename = 'civicledger-records.csv',
  options?: CsvDownloadOptions
): Promise<CsvDownloadResult> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const guard = createStallGuard({
    stallMs: options?.timeoutMs ?? CSV_STALL_TIMEOUT_MS,
    maxMs: CSV_MAX_DURATION_MS,
    outerSignal: options?.signal,
  });
  try {
    const response = await fetchFn(url, {
      headers: { Accept: 'text/csv, text/plain;q=0.9' },
      signal: guard.signal,
    });
    assertCsvResponse(response);
    guard.touch();
    const chunks = response.body ? await readBodyChunks(response.body, guard) : [];
    const blob = new Blob(chunks, { type: 'text/csv;charset=utf-8' });

    const rowCount = parseRowCountHeader(response.headers.get('x-export-row-count'));
    if (rowCount !== null && countCsvDataRows(await blob.text()) !== rowCount) {
      throw new ApiError('The download stopped before every row arrived. Please try again.', {
        kind: 'bad-response',
        retryable: true,
        status: response.status,
      });
    }
    const disposition = response.headers.get('content-disposition');
    const match = disposition?.match(/filename="?([^";\r\n]+)"?/i);
    return { blob, filename: match?.[1]?.trim() || fallbackFilename, rowCount };
  } catch (err) {
    if (err instanceof ApiError || options?.signal?.aborted) throw err;
    if (guard.timedOut()) {
      throw new ApiError('The CSV file took too long to arrive. Please try again.', {
        kind: 'timeout',
        retryable: true,
      });
    }
    const safe = classifyFetchError(err, 'the CSV file');
    throw new ApiError(safe.userMessage, { kind: safe.kind, retryable: safe.retryable });
  } finally {
    guard.dispose();
  }
}
