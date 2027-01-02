import type { DashboardExplorerFilterOption } from '../../../types/entities.ts';
import { asOptionalNumber, asString } from '../../../utils/civicPrimitives.ts';
import { readFullTableColumns } from '../../core/parquetSlice.ts';
import type { ExplorerLoaderContext } from '../explorerCore.ts';

/**
 * Reads every row of a small table. A failed read rejects, so the reader sees the
 * "could not load" state instead of an empty table that looks like "no records".
 */
export async function readWholeTable(
  ctx: Pick<ExplorerLoaderContext, 'manifest'>,
  tableName: string,
  columns: string[]
): Promise<Record<string, unknown>[]> {
  const res = await readFullTableColumns<Record<string, unknown>>(ctx.manifest, tableName, columns);
  return res.rows;
}

/** Sort key for a value that can be missing: an empty key orders below every number. */
export function sortKeyOrEmpty(value: unknown): number | '' {
  return asOptionalNumber(value) ?? '';
}

const CHRONO_MISSING_RE = /^(?:—|-+|not reported|unknown|undated)$/i;

/** Filter options for years, decades, Congresses, or other ordered labels: newest (highest) first, none dropped. */
export function newestFirstFilterOptions(values: string[]): DashboardExplorerFilterOption[] {
  const counts = new Map<string, number>();
  for (const raw of values) {
    const value = raw.trim();
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => {
      const aMissing = CHRONO_MISSING_RE.test(a[0]);
      const bMissing = CHRONO_MISSING_RE.test(b[0]);
      if (aMissing !== bMissing) return aMissing ? 1 : -1;
      return b[0].localeCompare(a[0], 'en-US', { numeric: true });
    })
    .map(([value, count]) => ({ value, label: `${value} (${count.toLocaleString('en-US')})`, count }));
}

/** Returns a copy ordered by descending key. Each key is read once, which matters on large tables. */
export function sortDescendingBy<T>(rows: T[], keyOf: (row: T) => string | number): T[] {
  return rows
    .map((row) => ({ row, key: keyOf(row) }))
    .sort((a, b) => (a.key === b.key ? 0 : a.key < b.key ? 1 : -1))
    .map((entry) => entry.row);
}

/** The first and last year in a column of dates or years, such as "2024" or "1981–2026". */
export function describeYearRange(values: unknown[]): string {
  let first = '';
  let last = '';
  for (const value of values) {
    const year = asString(value).slice(0, 4);
    if (!/^\d{4}$/.test(year)) continue;
    if (!first || year < first) first = year;
    if (year > last) last = year;
  }
  return first === last ? last : `${first}–${last}`;
}

/** Note for a table that shows only some rows of a source too large to search yet. */
export function describeSampleScope(what: string): string {
  return `This is a small sample of ${what}. It is not a ranking, and most names are not in it.`;
}
