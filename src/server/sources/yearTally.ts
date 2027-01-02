import { parquetRead, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import type { YearCount } from '../../types/sources.ts';
import type { ExtendedManifestView } from '../core/parquetSlice.ts';
import { openReleaseTableParts } from '../core/parquetSlice.ts';
import { asRawString } from '../../utils/civicPrimitives.ts';

export interface YearTally {
  /** Years that hold records, oldest first. */
  years: YearCount[];
  /** Newest usable date: YYYY-MM-DD, or YYYY when the column holds only years. */
  newest: string | null;
  /** Records whose date is blank, impossible or outside the bounds. */
  unusable: number;
}

export interface YearBounds {
  /** Years before this one are typing errors in the source. */
  earliestYear: number;
  /** YYYY-MM-DD. Later dates are typing errors or plans, not records. */
  latestDay: string;
}

const DATE_TEXT_RE = /^(\d{4})(?:-(\d{2})-(\d{2}))?(?!\d)/;
const FISCAL_YEAR_RE = /^FY\s*(\d{4})(?!\d)/i;

/** A date cell as YYYY-MM-DD or, when it holds only a year or fiscal year (e.g. "FY2025"), YYYY. Null when it holds neither. */
export function readSourceDate(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) return null;
    const text = String(value);
    return /^\d{4}$/.test(text) ? text : null;
  }
  if (typeof value === 'bigint') {
    const text = String(value);
    return /^\d{4}$/.test(text) ? text : null;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const fiscal = trimmed.match(FISCAL_YEAR_RE);
  if (fiscal) return fiscal[1];
  const match = trimmed.match(DATE_TEXT_RE);
  if (!match) return null;
  const [, year, month, day] = match;
  if (!month || !day) return year;
  const isRealDay = Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31;
  return isRealDay ? `${year}-${month}-${day}` : null;
}

/** Counts date cells by year as they stream past, so a large column is never held whole. */
export function createYearTally({ earliestYear, latestDay }: YearBounds): {
  add: (value: unknown) => void;
  result: () => YearTally;
} {
  const counts = new Map<number, number>();
  let newest: string | null = null;
  let unusable = 0;
  return {
    add(value) {
      const date = readSourceDate(value);
      const year = date ? Number(date.slice(0, 4)) : NaN;
      // A bare year is compared with a bare year, so the current year is not "later" than today.
      if (!date || year < earliestYear || date > latestDay.slice(0, date.length)) {
        unusable += 1;
        return;
      }
      counts.set(year, (counts.get(year) ?? 0) + 1);
      if (newest === null || date > newest) newest = date;
    },
    result: () => ({
      years: [...counts].map(([year, count]) => ({ year, count })).sort((a, b) => a.year - b.year),
      newest,
      unusable,
    }),
  };
}

export interface RecordTally extends YearTally {
  /** Records in the table, each counted once. */
  records: number;
}

/**
 * Counts each record once, for tables that keep a row for every saved or reprinted copy.
 * A record takes its latest usable date, the one on its current version. Rows without an ID are not records.
 */
export function tallyRecords(
  rows: Iterable<{ id: string; date: unknown }>,
  bounds: YearBounds
): RecordTally {
  const dateById = new Map<string, string | null>();
  for (const { id, date } of rows) {
    if (!id) continue;
    const known = dateById.get(id);
    const day = readSourceDate(date);
    if (known === undefined || (day !== null && (known === null || day > known))) dateById.set(id, day);
  }
  const tally = createYearTally(bounds);
  dateById.forEach((day) => tally.add(day));
  return { ...tally.result(), records: dateById.size };
}

/** Counts the distinct records of a small table, with their years when it has a date column. */
export async function tallyDistinctRecords(
  manifest: ExtendedManifestView,
  tableName: string,
  idColumn: string,
  dateColumn: string | undefined,
  bounds: YearBounds
): Promise<RecordTally> {
  const rows: { id: string; date: unknown }[] = [];
  for (const { file, meta } of await openReleaseTableParts(manifest, tableName)) {
    const part = await parquetReadObjects({
      file,
      metadata: meta,
      compressors,
      columns: dateColumn ? [idColumn, dateColumn] : [idColumn],
    });
    if (part.length !== Number(meta.num_rows)) {
      throw new Error(`Incomplete release table ${tableName}: read ${part.length} of ${meta.num_rows} rows`);
    }
    for (const row of part) {
      rows.push({ id: asRawString(row[idColumn]).trim(), date: dateColumn ? row[dateColumn] : null });
    }
  }
  return tallyRecords(rows, bounds);
}

/** Counts every row of a table by the year in one column, one row group at a time. */
export async function tallyColumnByYear(
  manifest: ExtendedManifestView,
  tableName: string,
  column: string,
  bounds: YearBounds
): Promise<YearTally> {
  const tally = createYearTally(bounds);
  for (const { file, meta } of await openReleaseTableParts(manifest, tableName)) {
    let rowStart = 0;
    for (const group of meta.row_groups) {
      const rowEnd = rowStart + Number(group.num_rows);
      let seen = 0;
      await parquetRead({
        file,
        metadata: meta,
        compressors,
        columns: [column],
        rowStart,
        rowEnd,
        onChunk: ({ columnData }) => {
          seen += columnData.length;
          for (const value of columnData) tally.add(value);
        },
      });
      if (seen !== rowEnd - rowStart) {
        throw new Error(`Incomplete release table ${tableName}: read ${seen} of ${rowEnd - rowStart} dates`);
      }
      rowStart = rowEnd;
    }
  }
  return tally.result();
}
