import type { DashboardExplorerFilterOption } from '../../../types/entities.ts';
import { asOptionalNumber, asString } from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { readFullTableColumns } from '../../core/parquetSlice.ts';
import type { ExplorerLoaderContext } from '../explorerCore.ts';

export const NOT_REPORTED = 'Not reported';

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

/** Formats a dollar amount. A real zero stays "$0"; a missing amount is "Not reported". */
export function formatUsdOrNotReported(value: unknown): string {
  const amount = asOptionalNumber(value);
  return amount === null ? NOT_REPORTED : formatUsdCompact(amount);
}

/** Formats a count. A real zero stays "0"; a missing count is "Not reported". */
export function formatCountOrNotReported(value: unknown): string {
  const count = asOptionalNumber(value);
  return count === null ? NOT_REPORTED : count.toLocaleString('en-US');
}

/** Sort key for a value that can be missing: an empty key orders below every number. */
export function sortKeyOrEmpty(value: unknown): number | '' {
  return asOptionalNumber(value) ?? '';
}

/** Filter options for years, periods or other ordered labels: newest (highest) first, none dropped. */
export function newestFirstFilterOptions(values: string[]): DashboardExplorerFilterOption[] {
  const counts = new Map<string, number>();
  for (const value of values) {
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[0].localeCompare(a[0], 'en-US', { numeric: true }))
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
