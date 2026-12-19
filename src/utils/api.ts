export interface FetchApiJsonOptions {
  /** Request timeout in milliseconds. Defaults to 20,000 ms. */
  timeoutMs?: number;
  /** Fetch cache mode. Defaults to 'no-cache' so same-origin API responses revalidate. */
  cache?: RequestCache;
  /** Optional custom fetch implementation for dependency-injected unit tests. */
  fetchImpl?: typeof fetch;
}

const DEFAULT_API_TIMEOUT_MS = 20_000;

/**
 * Shared client-side JSON fetch helper with explicit timeout enforcement and
 * structured error extraction. A newly loaded client revalidates API responses
 * by default while allowing callers to opt into browser caching for immutable
 * external CDN artifacts.
 */
export async function fetchApiJson<T>(
  url: string,
  signal?: AbortSignal,
  options?: FetchApiJsonOptions
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_API_TIMEOUT_MS;
  const cache = options?.cache ?? 'no-cache';
  const fetchFn = options?.fetchImpl ?? fetch;

  const controller = new AbortController();
  const onOuterAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', onOuterAbort, { once: true });
    }
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(url, { signal: controller.signal, cache });
    if (!res.ok) {
      let detail = `Live catalog request failed (HTTP ${res.status}).`;
      try {
        const body = (await res.json()) as { error?: string };
        if (body?.error) detail = body.error;
      } catch {
        // Non-JSON error bodies fall back to the HTTP status message above.
      }
      throw new Error(detail);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onOuterAbort);
    }
  }
}
