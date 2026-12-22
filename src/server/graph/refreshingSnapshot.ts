export interface SnapshotRead<T> {
  value: T;
  /** True when the last refresh failed and an older copy is served. */
  stale: boolean;
  /** When the served copy was last confirmed as up to date (ISO). */
  asOf: string;
}

export interface RefreshingSnapshotOptions<T> {
  ttlMs: number;
  /** Wait before retrying after a failed refresh or a partial load. */
  retryMs: number;
  /** May return `previous` itself when nothing changed upstream. */
  load: (context: { previous: T | null; force: boolean }) => Promise<T>;
  /** Marks a usable but partial value, which is retried after `retryMs`. */
  isPartial?: (value: T) => boolean;
  onError: (err: unknown) => void;
  now?: () => number;
}

/**
 * Holds one large value. Only the first load makes a reader wait: afterwards an
 * expired copy is served while a single refresh runs in the background, and a
 * failed refresh keeps the last good copy.
 */
export class RefreshingSnapshot<T> {
  private current: { value: T; confirmedAt: number } | null = null;
  private failedAt: number | null = null;
  private inFlight: Promise<{ error?: unknown }> | null = null;

  constructor(private readonly options: RefreshingSnapshotOptions<T>) {}

  async get(force = false): Promise<SnapshotRead<T>> {
    if (!this.current || force) {
      const outcome = await this.refresh(force);
      if (!this.current) throw outcome.error;
    } else if (this.isDue()) {
      void this.refresh(false);
    }
    const { value, confirmedAt } = this.current!;
    return {
      value,
      stale: this.failedAt !== null,
      asOf: new Date(confirmedAt).toISOString(),
    };
  }

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }

  private isDue(): boolean {
    const { ttlMs, retryMs, isPartial } = this.options;
    if (this.failedAt !== null) return this.now() - this.failedAt >= retryMs;
    const { value, confirmedAt } = this.current!;
    return this.now() - confirmedAt >= (isPartial?.(value) ? retryMs : ttlMs);
  }

  /** Never rejects: a failure goes to `onError` and is returned, and the last good copy stays. */
  private refresh(force: boolean): Promise<{ error?: unknown }> {
    this.inFlight ??= this.options
      .load({ previous: this.current?.value ?? null, force })
      .then((value) => {
        this.current = { value, confirmedAt: this.now() };
        this.failedAt = null;
        return {};
      })
      .catch((error: unknown) => {
        this.failedAt = this.now();
        this.options.onError(error);
        return { error };
      })
      .finally(() => {
        this.inFlight = null;
      });
    return this.inFlight;
  }
}
