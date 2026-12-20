import type { StaleDataNotice } from '../../types/navigation.ts';
import type { StaleFallbackSlot, StaleLoadOutcome } from './graphTypes.ts';

export type { StaleFallbackSlot, StaleLoadOutcome };

/**
 * Executes a live catalog load and, if refresh fails when a prior successful
 * snapshot exists, returns that snapshot explicitly marked `stale: true` with
 * its `asOf` ISO timestamp instead of presenting stale data as live (Axiom I).
 */
export async function loadWithStaleFallback<T>(options: {
  load: () => Promise<T>;
  getLastGood: () => StaleFallbackSlot<T> | null;
  setLastGood: (slot: StaleFallbackSlot<T>) => void;
  emptyValue: T;
  onError: (err: unknown) => void;
  nowIso?: () => string;
}): Promise<StaleLoadOutcome<T>> {
  const nowIso = options.nowIso ?? (() => new Date().toISOString());
  try {
    const value = await options.load();
    const loadedAt = nowIso();
    options.setLastGood({ value, loadedAt });
    return { data: value, failed: false, stale: false, asOf: loadedAt };
  } catch (err) {
    options.onError(err);
    const prior = options.getLastGood();
    if (prior) {
      return {
        data: prior.value,
        failed: false,
        stale: true,
        asOf: prior.loadedAt,
      };
    }
    return {
      data: options.emptyValue,
      failed: true,
      stale: false,
      asOf: null,
    };
  }
}

export function buildStaleDataNotice(
  checks: { label: string; stale?: boolean; asOf?: string | null }[]
): StaleDataNotice | undefined {
  const staleEntries = checks.filter((c) => c.stale && c.asOf);
  if (staleEntries.length === 0) return undefined;
  const oldestAsOf = staleEntries
    .map((c) => c.asOf as string)
    .sort((a, b) => a.localeCompare(b))[0];
  return {
    stale: true,
    asOf: oldestAsOf,
    sources: Array.from(new Set(staleEntries.map((c) => c.label))),
  };
}
