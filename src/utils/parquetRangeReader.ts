import {
  assertAllowedDdkUrl,
  ddkFetch,
} from './ddkFetch.ts';

const MAX_LRU_ENTRIES = 64;

export function assertAllowedParquetUrl(rawUrl: string): URL {
  return assertAllowedDdkUrl(rawUrl);
}

/**
 * Fetch wrapper for remote DDK Parquet files and HTTP Range reads.
 * Delegates to the single shared `ddkFetch` helper (explicit User-Agent,
 * host allowlist, preserved Range headers, timeouts, and retry/backoff).
 */
export async function resilientParquetFetch(
  input: string | URL | Request,
  init?: RequestInit,
  options?: { retries?: number; timeoutMs?: number }
): Promise<Response> {
  return ddkFetch(input, init, {
    retries: options?.retries ?? 3,
    timeoutMs: options?.timeoutMs ?? 30_000,
  });
}

/**
 * Simple bounded LRU cache keyed by release + table + query key.
 */
export class BoundedLruCache<V> {
  private map = new Map<string, V>();
  private readonly maxEntries: number;

  constructor(maxEntries = MAX_LRU_ENTRIES) {
    this.maxEntries = maxEntries;
  }

  get(key: string): V | undefined {
    const val = this.map.get(key);
    if (val === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key: string, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
    this.map.set(key, value);
  }

  clear(): void {
    this.map.clear();
  }

  size(): number {
    return this.map.size;
  }
}
