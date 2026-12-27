/** What a sweep of the values gate is made of. A case looks at one record; a sweep looks at a whole table. */
import type { SiteGet } from './checkSite.ts';
import type { SourceView } from './truthCase.ts';

export interface SweepResult {
  checked: number;
  /** One line for each value that differs. */
  problems: string[];
}

export interface Sweep {
  /** A record type, a dashboard slug or a part of the site. */
  covers: string;
  what: string;
  /** Fewer checked values than this mean that the sweep itself has lost its data. */
  atLeast: number;
  run(ask: SiteGet, source: SourceView): Promise<SweepResult>;
}

const AT_ONCE = 8;

/** Works through a list a few at a time. */
export async function forEachOf<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
  const waiting = [...items].reverse();
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let item = waiting.pop(); item !== undefined; item = waiting.pop()) await work(item);
    })
  );
}

/** Up to `count` items, evenly spread, so that each run looks at the same ones. */
export function spread<T>(items: readonly T[], count: number): T[] {
  const step = Math.max(1, items.length / count);
  return Array.from({ length: Math.min(count, items.length) }, (_, i) => items[Math.floor(i * step)]);
}
