export interface TtlCacheOptions<V = unknown> {
  /** Time-to-live for cached values in milliseconds. */
  ttlMs: number;
  /** Maximum number of distinct keys retained (oldest-used evicted first). */
  maxEntries?: number;
  /** Approximate size of a value, in any unit (rows, cells, bytes). Required with `maxWeight`. */
  weigh?: (value: V) => number;
  /**
   * Total weight retained (oldest-used evicted first). The newest value is always
   * kept, so one value heavier than the limit is cached on its own.
   */
  maxWeight?: number;
  /** A load that has not settled after this long is rejected, so its key can be loaded again. */
  loadTimeoutMs?: number;
}

/** Longer than any single upstream request with its retries; only a stuck load reaches it. */
const DEFAULT_LOAD_TIMEOUT_MS = 5 * 60 * 1000;

interface CacheEntry<V> {
  value: V;
  expiresAt: number;
  weight: number;
}

interface PendingLoad<V> {
  promise: Promise<V>;
  forced: boolean;
}

function rejectAfter<V>(work: Promise<V>, timeoutMs: number): Promise<V> {
  return new Promise<V>((resolve, reject) => {
    const timer: unknown = setTimeout(
      () => reject(new Error(`Cache load timed out after ${timeoutMs}ms`)),
      timeoutMs
    );
    // Node only: a pending cache load must not keep the process alive.
    if (timer && typeof timer === 'object' && 'unref' in timer && typeof timer.unref === 'function') {
      timer.unref();
    }
    work.then(resolve, reject).finally(() => clearTimeout(timer as ReturnType<typeof setTimeout>));
  });
}

/**
 * Bounded LRU-style TTL cache with in-flight promise coalescing so concurrent
 * requests for the same key share a single upstream fetch instead of stampeding.
 */
export class TtlCache<V, K = string> {
  private static keepsForWholeRun = false;

  /**
   * For a build, which reads one release from start to end: nothing expires, and twice as much
   * is kept, so that no table is fetched again halfway.
   */
  static keepForWholeRun(): void {
    TtlCache.keepsForWholeRun = true;
  }

  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly maxWeight: number;
  private readonly weigh: (value: V) => number;
  private readonly loadTimeoutMs: number;
  private totalWeight = 0;
  private readonly entries = new Map<K, CacheEntry<V>>();
  private readonly inFlight = new Map<K, PendingLoad<V>>();

  constructor(options: TtlCacheOptions<V>) {
    this.ttlMs = options.ttlMs;
    this.maxEntries = Math.max(1, options.maxEntries ?? 64);
    this.maxWeight = options.maxWeight ?? Infinity;
    this.weigh = options.weigh ?? (() => 0);
    this.loadTimeoutMs = options.loadTimeoutMs ?? DEFAULT_LOAD_TIMEOUT_MS;
  }

  get(key: K): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (!TtlCache.keepsForWholeRun && Date.now() >= entry.expiresAt) {
      this.delete(key);
      return undefined;
    }
    // Refresh recency order for LRU eviction.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: K, value: V): void {
    this.delete(key);
    const weight = this.weigh(value);
    this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs, weight });
    this.totalWeight += weight;
    const room = TtlCache.keepsForWholeRun ? 2 : 1;
    while (
      this.entries.size > this.maxEntries * room ||
      (this.totalWeight > this.maxWeight * room && this.entries.size > 1)
    ) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.delete(oldestKey);
    }
  }

  delete(key: K): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    this.totalWeight -= entry.weight;
    return this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
    this.totalWeight = 0;
  }

  get size(): number {
    return this.entries.size;
  }

  /**
   * Returns a fresh cached value when available, otherwise runs `loader` once
   * for all concurrent callers sharing the same key. A forced refresh skips the
   * cached value and any ordinary load, but joins a forced load already running.
   * Rejected loads are never cached, and only the latest load for a key may store
   * its value, so a slow older load cannot overwrite a newer refresh.
   */
  async getOrLoad(
    key: K,
    loader: () => Promise<V>,
    forceRefresh = false
  ): Promise<V> {
    if (!forceRefresh) {
      const cached = this.get(key);
      if (cached !== undefined) return cached;
    }
    const existing = this.inFlight.get(key);
    if (existing && (existing.forced || !forceRefresh)) return existing.promise;

    const isLatest = (): boolean => this.inFlight.get(key) === pending;
    const pending: PendingLoad<V> = {
      forced: forceRefresh,
      promise: rejectAfter(loader(), this.loadTimeoutMs)
        .then((value) => {
          if (isLatest()) this.set(key, value);
          return value;
        })
        .finally(() => {
          if (isLatest()) this.inFlight.delete(key);
        }),
    };
    this.inFlight.set(key, pending);
    return pending.promise;
  }
}
