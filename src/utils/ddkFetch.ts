/**
 * Single shared server-side HTTP fetch helper for all DDK / SpicyGov requests.
 *
 * - Enforces an explicit HTTPS host allowlist
 * - Sends an explicit `User-Agent: CivicLedger/1.0` header while preserving `Range`
 *   and all caller-supplied headers
 * - Handles timeouts and bounded retries with exponential backoff + jitter on
 *   transient CDN/egress errors (408, 409, 425, 429, 5xx) and AbortError timeouts
 * - Never overrides or monkeypatches `globalThis.fetch`
 */

export const CIVICLEDGER_USER_AGENT = 'CivicLedger/1.0';

export const ALLOWED_DDK_HOSTS: ReadonlySet<string> = new Set([
  'data.spicygov.ai',
  'ddk.spicygov.ai',
  'congressional-data.spicygov.ai',
  'civictechdc-data.spicygov.ai',
  'data.spicy-regs.dev',
]);

const RETRYABLE_HTTP_STATUSES = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

export interface DdkFetchOptions {
  retries?: number;
  timeoutMs?: number;
  /** Optional custom fetch implementation for dependency-injected unit tests */
  fetchImpl?: typeof fetch;
}

export function isRetryableDdkStatus(status: number): boolean {
  return RETRYABLE_HTTP_STATUSES.has(status);
}

export function assertAllowedDdkUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' || !ALLOWED_DDK_HOSTS.has(parsed.hostname)) {
    throw new Error(`Disallowed DDK host: ${parsed.hostname}`);
  }
  return parsed;
}

/**
 * Merges caller headers with the required `User-Agent: CivicLedger/1.0` header
 * while strictly preserving `Range` and all other headers.
 */
export function buildDdkRequestHeaders(existing?: HeadersInit): Headers {
  const headers = new Headers(existing);
  headers.set('User-Agent', CIVICLEDGER_USER_AGENT);
  return headers;
}

function extractUrlString(input: string | URL | Request): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

/**
 * Shared resilient fetch for all DDK catalog JSON, manifests, and Parquet Range reads.
 */
export async function ddkFetch(
  input: string | URL | Request,
  init?: RequestInit,
  options?: DdkFetchOptions
): Promise<Response> {
  const rawUrl = extractUrlString(input);
  const safeUrl = assertAllowedDdkUrl(rawUrl).toString();
  const retries = options?.retries ?? 3;
  const timeoutMs = options?.timeoutMs ?? 30_000;
  const fetchFn = options?.fetchImpl ?? fetch;

  // Preserve headers from both Request (if passed) and init
  const mergedHeaders = buildDdkRequestHeaders(
    input instanceof Request ? input.headers : undefined
  );
  if (init?.headers) {
    const initHeaders = new Headers(init.headers);
    initHeaders.forEach((value, key) => {
      if (key.toLowerCase() !== 'user-agent') {
        mergedHeaders.set(key, value);
      }
    });
  }

  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const outerSignal = init?.signal;
    const onOuterAbort = () => controller.abort();
    if (outerSignal) {
      if (outerSignal.aborted) controller.abort();
      else outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    }
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchFn(safeUrl, {
        ...init,
        headers: mergedHeaders,
        signal: controller.signal,
      });
      if (isRetryableDdkStatus(res.status) && attempt < retries) {
        try {
          await res.body?.cancel();
        } catch {
          // ignore body cancel error
        }
        const jitter = Math.floor(Math.random() * 200);
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1) + jitter));
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      if (outerSignal?.aborted) throw err;
      if (attempt < retries) {
        const jitter = Math.floor(Math.random() * 200);
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1) + jitter));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (outerSignal) {
        outerSignal.removeEventListener('abort', onOuterAbort);
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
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
