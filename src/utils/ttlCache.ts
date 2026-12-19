export interface TtlCacheOptions {
  /** Time-to-live for cached values in milliseconds. */
  ttlMs: number;
  /** Maximum number of distinct keys retained (oldest-used evicted first). */
  maxEntries?: number;
}

interface CacheEntry<V> {
  value: V;
  expiresAt: number;
}

/**
 * Bounded LRU-style TTL cache with in-flight promise coalescing so concurrent
 * requests for the same key share a single upstream fetch instead of stampeding.
 */
export class TtlCache<V, K = string> {
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly entries = new Map<K, CacheEntry<V>>();
  private readonly inFlight = new Map<K, Promise<V>>();

  constructor(options: TtlCacheOptions) {
    this.ttlMs = options.ttlMs;
    this.maxEntries = Math.max(1, options.maxEntries ?? 64);
  }

  get(key: K): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (Date.now() >= entry.expiresAt) {
      this.entries.delete(key);
      return undefined;
    }
    // Refresh recency order for LRU eviction.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: K, value: V): void {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    }
    this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });
    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }
  }

  delete(key: K): boolean {
    return this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  /**
   * Returns a fresh cached value when available, otherwise runs `loader` once
   * for all concurrent callers sharing the same key. Rejected loads are never cached.
   */
  async getOrLoad(
    key: K,
    loader: () => Promise<V>,
    forceRefresh = false
  ): Promise<V> {
    if (!forceRefresh) {
      const cached = this.get(key);
      if (cached !== undefined) return cached;
      const existing = this.inFlight.get(key);
      if (existing) return existing;
    }

    const pending = loader()
      .then((value) => {
        this.set(key, value);
        return value;
      })
      .finally(() => {
        if (this.inFlight.get(key) === pending) {
          this.inFlight.delete(key);
        }
      });

    this.inFlight.set(key, pending);
    return pending;
  }
}
