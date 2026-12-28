import {
  asyncBufferFromUrl,
  parquetMetadataAsync,
  parquetReadObjects,
} from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import type { CoverageState } from '../../types/coverage.ts';
import {
  assertAllowedParquetUrl,
  resilientParquetFetch,
} from '../../utils/parquetRangeReader.ts';
import { formatIsoDate } from '../../utils/civicPrimitives.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import { logDegradedRead } from '../logger.ts';
import { findLookup, loadSourceBlocks, readLookupRows, type PublishedLookup } from './lookupFiles.ts';
import { sourcePartMeta, type PublishedPart } from './sourceBlocks.ts';

export interface ExtendedManifestPart {
  url: string;
  rowCount: number;
  byteLength?: number;
}

export interface ExtendedManifestEntry extends ExtendedManifestPart {
  /** Every data file of the table, in manifest order (absent for single-file fixtures). */
  parts?: ExtendedManifestPart[];
}

export interface ExtendedManifestView {
  releaseId: string;
  releaseShortId: string;
  updatedDate: string;
  byTableName: Record<string, ExtendedManifestEntry>;
  tableRowCounts: Record<string, number>;
  newest?: () => Promise<ExtendedManifestView>;
}

/** The catalog keeps only the last few versions of a table. */
export class MissingFileError extends Error {}

/** Which end of the file a bounded slice was read from. */
type SliceEnd = 'head' | 'tail';

interface CachedSlice {
  rows: Record<string, unknown>[];
  totalRows: number;
  sampled: boolean;
  end: SliceEnd;
}

type OpenedReleaseTable = {
  file: ArrayBuffer | Awaited<ReturnType<typeof asyncBufferFromUrl>>;
  meta: Awaited<ReturnType<typeof parquetMetadataAsync>>;
};

/**
 * Decoded tables differ in size by five orders of magnitude, so the row caches are
 * limited by the number of decoded cells they hold, not only by entry count.
 */
const MAX_CACHED_CELLS = 8_000_000;
const MAX_CACHED_FILE_BYTES = 256 * 1024 * 1024;

export function countCells(value: { rows: Record<string, unknown>[] }): number {
  const columns = value.rows.length > 0 ? Object.keys(value.rows[0]).length : 0;
  return value.rows.length * Math.max(1, columns);
}

const SLICE_STORE = new TtlCache<CachedSlice>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 128,
  weigh: countCells,
  maxWeight: MAX_CACHED_CELLS,
});

const TABLE_HANDLE_CACHE = new TtlCache<OpenedReleaseTable[]>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 48,
  // Only small files are held in memory; the rest are read by range.
  weigh: (parts) =>
    parts.reduce((sum, p) => sum + (p.file instanceof ArrayBuffer ? p.file.byteLength : 0), 0),
  maxWeight: MAX_CACHED_FILE_BYTES,
});

const CONGRESS_RANGE_CACHE = new TtlCache<{ minCongress: number; maxCongress: number } | null>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 48,
});

const ROW_GROUP_KEY_CACHE = new TtlCache<{
  rows: Record<string, unknown>[];
  totalRows: number;
  rowGroupsRead: number;
  totalRowGroups: number;
}>({
  ttlMs: 10 * 60 * 1000,
  maxEntries: 256,
  weigh: countCells,
  maxWeight: MAX_CACHED_CELLS,
});

const FULL_TABLE_CACHE = new TtlCache<{
  rows: Record<string, unknown>[];
  totalRows: number;
}>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 48,
  weigh: countCells,
  maxWeight: MAX_CACHED_CELLS,
});

async function runBatched<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  for (let i = 0; i < items.length; i += concurrency) {
    const chunk = items.slice(i, i + concurrency);
    const chunkOut = await Promise.all(chunk.map((item) => worker(item)));
    for (let j = 0; j < chunkOut.length; j++) {
      results[i + j] = chunkOut[j];
    }
  }
  return results;
}

const UTF8_DECODER = new TextDecoder();

function statValueToString(val: unknown): string | null {
  if (val == null) return null;
  if (val instanceof Uint8Array) return UTF8_DECODER.decode(val);
  return String(val);
}

/**
 * Whether a row group whose statistics span [min, max] can hold `key`. Numbers are
 * compared as numbers: as text, "15" falls outside "2" to "100". Statistics of any
 * other type (dates, booleans, none) prove nothing, so the group must be read.
 */
export function rowGroupCouldContainKey(min: unknown, max: unknown, key: string): boolean {
  const isNumber = (v: unknown): v is number | bigint =>
    typeof v === 'number' || typeof v === 'bigint';
  if (isNumber(min) && isNumber(max)) {
    const value = key.trim() === '' ? NaN : Number(key);
    return Number.isNaN(value) || (value >= Number(min) && value <= Number(max));
  }
  const isText = (v: unknown): boolean => typeof v === 'string' || v instanceof Uint8Array;
  const minText = isText(min) ? statValueToString(min) : null;
  const maxText = isText(max) ? statValueToString(max) : null;
  if (minText === null || maxText === null) return true;
  const lower = key.toLowerCase();
  return (
    (key >= minText && key <= maxText) ||
    (lower >= minText.toLowerCase() && lower <= maxText.toLowerCase())
  );
}

async function fetchPart(
  tableName: string,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  timeoutMs: number
): Promise<Response> {
  const res = await resilientParquetFetch(input, init, { retries: 3, timeoutMs });
  if (res.status === 404) throw new MissingFileError(`HTTP 404 fetching ${tableName}`);
  return res;
}

const openByRange = (tableName: string, { url, byteLength }: { url: string; byteLength?: number }) =>
  asyncBufferFromUrl({ url, byteLength, fetch: (input, init) => fetchPart(tableName, input, init, 30_000) });

/** Opens one data file and checks it against its published row count. */
export async function openTablePart(
  tableName: string,
  part: ExtendedManifestPart
): Promise<OpenedReleaseTable> {
  assertAllowedParquetUrl(part.url);
  const canBufferDirectly =
    typeof part.byteLength === 'number' &&
    part.byteLength > 0 &&
    part.byteLength <= 8 * 1024 * 1024;

  let file: OpenedReleaseTable['file'];
  if (canBufferDirectly) {
    const res = await fetchPart(tableName, part.url, { redirect: 'error' }, 35_000);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${tableName}`);
    }
    file = await res.arrayBuffer();
  } else {
    file = await openByRange(tableName, part);
  }
  const meta = await parquetMetadataAsync(file);
  if (Number(meta.num_rows) !== part.rowCount) {
    throw new Error('Incomplete release table ' + tableName);
  }
  return { file, meta };
}

/**
 * Opens every data file of a release table, in manifest order. The catalog splits
 * large tables into several Parquet files, so callers must read all parts before
 * they describe a result as complete.
 */
export async function openReleaseTableParts(
  manifest: ExtendedManifestView,
  tableName: string
): Promise<OpenedReleaseTable[]> {
  const cacheKey = `${manifest.releaseId}::${tableName}`;
  try {
    return await TABLE_HANDLE_CACHE.getOrLoad(cacheKey, () => openAllParts(manifest, tableName));
  } catch (err) {
    if (!(err instanceof MissingFileError) || !manifest.newest) throw err;
    return openReleaseTableParts(await manifest.newest(), tableName);
  }
}

async function openAllParts(manifest: ExtendedManifestView, tableName: string): Promise<OpenedReleaseTable[]> {
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) throw new Error(`Missing release table ${tableName}`);
  const parts = entry.parts?.length ? entry.parts : [entry];
  const opened = await runBatched(parts, 4, (part) => openTablePart(tableName, part));
  const fileRows = opened.reduce((sum, p) => sum + Number(p.meta.num_rows), 0);
  if (fileRows !== entry.rowCount) throw new Error('Incomplete release table ' + tableName);
  if (entry.rowCount !== manifest.tableRowCounts[tableName]) {
    throw new Error('Inconsistent release count ' + tableName);
  }
  return opened;
}

/** Opens a table with the build's list of its blocks, which is far smaller than the index in the file. */
async function openListedSource(lookup: PublishedLookup): Promise<OpenedReleaseTable[] | undefined> {
  const parts = await loadSourceBlocks(lookup);
  return parts && openListedParts(lookup.table, lookup.keyColumn, parts);
}

export function openListedParts(table: string, keyColumn: string, parts: readonly PublishedPart[]): Promise<OpenedReleaseTable[]> {
  return Promise.all(
    parts.map(async (part) => {
      assertAllowedParquetUrl(part.url);
      return { file: await openByRange(table, part), meta: sourcePartMeta(part, keyColumn) };
    })
  );
}

/** Opens a table stored in a single file. Use `openReleaseTableParts` for split tables. */
export async function openReleaseTable(
  manifest: ExtendedManifestView,
  tableName: string
): Promise<OpenedReleaseTable> {
  const parts = await openReleaseTableParts(manifest, tableName);
  if (parts.length !== 1) {
    throw new Error(`Release table ${tableName} is split into ${parts.length} files`);
  }
  return parts[0];
}

/** Reads rows [rowStart, rowEnd) of a table as if its parts were one file. */
export async function readPartRange(
  parts: OpenedReleaseTable[],
  columns: string[],
  rowStart: number,
  rowEnd: number
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  let offset = 0;
  for (const { file, meta } of parts) {
    const partRows = Number(meta.num_rows);
    const from = Math.max(0, rowStart - offset);
    const to = Math.min(partRows, rowEnd - offset);
    offset += partRows;
    if (from >= to) continue;
    const rows = (await parquetReadObjects({
      file,
      metadata: meta,
      compressors,
      columns,
      rowStart: from,
      rowEnd: to,
    })) as unknown as Record<string, unknown>[];
    for (const row of rows) out.push(row);
  }
  return out;
}

/**
 * Computes the covered Congress range from Parquet row-group statistics on a
 * bill_id column (cached per release and table). Returns null when stats are absent.
 */
export async function getTableCongressRange(
  manifest: ExtendedManifestView,
  tableName: string,
  keyColumn = 'bill_id'
): Promise<{ minCongress: number; maxCongress: number } | null> {
  const cacheKey = `${manifest.releaseId}::${tableName}::${keyColumn}`;
  return CONGRESS_RANGE_CACHE.getOrLoad(cacheKey, async () => {
    const lookup = await findLookup(manifest.byTableName[tableName], tableName, keyColumn);
    if (lookup) return lookup.congressRange;
    const parts = await openReleaseTableParts(manifest, tableName);
    let minCong = Infinity;
    let maxCong = -Infinity;
    for (const rg of parts.flatMap((p) => p.meta.row_groups ?? [])) {
      const col = rg.columns?.find(
        (c) => c.meta_data?.path_in_schema?.join('.') === keyColumn
      );
      const st = col?.meta_data?.statistics;
      for (const raw of [st?.min_value ?? st?.min, st?.max_value ?? st?.max]) {
        const str = statValueToString(raw);
        const m = str?.match(/^(\d+)-/);
        if (m) {
          const num = Number(m[1]);
          if (num > 0) {
            if (num < minCong) minCong = num;
            if (num > maxCong) maxCong = num;
          }
        }
      }
    }
    if (!Number.isFinite(minCong) || !Number.isFinite(maxCong)) return null;
    return { minCongress: minCong, maxCongress: maxCong };
  });
}

export interface ReadByRowGroupKeyOptions {
  /**
   * When true (default when columns.length > 2 and multiple row groups match
   * min/max stats), Phase 1 scans only `keyColumn` in parallel to locate the
   * exact matching row groups, and Phase 2 downloads full columns only for
   * those row groups.
   */
  twoPhaseKeyScan?: boolean;
  /** Optional concurrency limit for parallel row-group reads (default 5). */
  concurrency?: number;
  /** Optional case-insensitive substring check is not used; exact normalized match. */
  stripNonDigits?: boolean;
}

/**
 * What a reader downloads for these columns of every row. Only this says whether a table is small
 * enough to read whole: 3,520 hearings take 235 MB, because each row holds a transcript.
 */
export async function columnBytes(
  manifest: ExtendedManifestView,
  tableName: string,
  columns: readonly string[]
): Promise<number> {
  const wanted = new Set(columns);
  return (await openReleaseTableParts(manifest, tableName))
    .flatMap(({ meta }) => meta.row_groups.flatMap((group) => group.columns.flatMap((chunk) => chunk.meta_data ?? [])))
    .filter(({ path_in_schema: [column] }) => wanted.has(column))
    .reduce((sum, chunk) => sum + Number(chunk.total_compressed_size), 0);
}

/**
 * Reads ALL rows of a table for the specified columns (cached per release). This code runs in each
 * reader's browser, so a page that needs a few rows reads them through dossiers/keyedReads.ts.
 */
export async function readFullTableColumns<T extends Record<string, unknown>>(
  manifest: ExtendedManifestView,
  tableName: string,
  columns: string[]
): Promise<{
  rows: T[];
  totalRows: number;
  coverage: Extract<CoverageState, { state: 'complete' | 'confirmed_empty' }>;
}> {
  const cacheKey = `${manifest.releaseId}::${tableName}::${columns.join(',')}`;
  const res = await FULL_TABLE_CACHE.getOrLoad(cacheKey, async () => {
    const parts = await openReleaseTableParts(manifest, tableName);
    const totalRows = parts.reduce((sum, p) => sum + Number(p.meta.num_rows), 0);
    if (totalRows === 0) {
      return { rows: [], totalRows: 0 };
    }
    const rows = await readPartRange(parts, columns, 0, totalRows);
    return { rows, totalRows };
  });

  const coverage: Extract<CoverageState, { state: 'complete' | 'confirmed_empty' }> =
    res.rows.length > 0
      ? { state: 'complete', count: res.rows.length, totalRows: res.totalRows }
      : { state: 'confirmed_empty', sourceTotalRows: res.totalRows };

  return {
    rows: res.rows as T[],
    totalRows: res.totalRows,
    coverage,
  };
}

/** Some tables come in hundreds of small row groups, which take minutes to fetch one by one. */
const ROWS_READ_AT_ONCE = 50_000;

/**
 * Passes every row of a table to `visit`, one row group after another, so a table too
 * large to hold as rows can be reduced to an index. Nothing is cached here.
 * Rows older than `older.before` can come with only some of the columns.
 */
export async function scanReleaseTable(
  manifest: ExtendedManifestView,
  tableName: string,
  columns: string[],
  visit: (rows: Record<string, unknown>[]) => void,
  older?: { dateColumn: string; before: string; columns: readonly string[] },
  optionalColumns: readonly string[] = []
): Promise<void> {
  let visited = 0;
  const olderColumns = columns.filter((column) => older?.columns.includes(column));
  const parts = await openReleaseTableParts(manifest, tableName);
  for (const part of parts) {
    const selected = optionalColumns.length ? [...new Set([...columns,
      ...optionalColumns.filter((name) => part.meta.schema.some((field) => field.name === name))])] : columns;
    let rowStart = 0;
    let waiting: Promise<Record<string, unknown>[]>[] = [];
    let waitingRows = 0;
    const visitWaiting = async (): Promise<void> => {
      for (const rows of await Promise.all(waiting)) {
        visited += rows.length;
        visit(rows);
      }
      waiting = [];
      waitingRows = 0;
    };
    for (const group of part.meta.row_groups) {
      const groupRows = Number(group.num_rows);
      if (waitingRows + groupRows > ROWS_READ_AT_ONCE) await visitWaiting();
      const rowEnd = rowStart + groupRows;
      const dates = group.columns.find((c) => c.meta_data?.path_in_schema.join('.') === older?.dateColumn);
      const lastDay = formatIsoDate(dates?.meta_data?.statistics?.max_value);
      const isOlder = older !== undefined && lastDay !== '' && lastDay < older.before;
      waiting.push(readPartRange([part], isOlder ? olderColumns : selected, rowStart, rowEnd));
      waitingRows += groupRows;
      rowStart = rowEnd;
    }
    await visitWaiting();
  }
  if (visited !== manifest.tableRowCounts[tableName]) throw new Error('Incomplete release table ' + tableName);
}

/**
 * Reads ALL rows matching any candidate key in `keyColumn` by skipping every
 * Parquet row group whose min/max statistics exclude all candidate keys.
 * When multiple candidate row groups remain and multiple columns are requested,
 * runs a parallel two-phase key-only scan first so wide payload columns are only
 * fetched from row groups that actually contain a match.
 */
export async function readRowsByRowGroupKey<T extends Record<string, unknown>>(
  manifest: ExtendedManifestView,
  tableName: string,
  keyColumn: string,
  candidateKeys: string[],
  columns: string[],
  options?: ReadByRowGroupKeyOptions
): Promise<{
  rows: T[];
  totalRows: number;
  rowGroupsRead: number;
  totalRowGroups: number;
  coverage: Extract<CoverageState, { state: 'complete' | 'confirmed_empty' }>;
}> {
  const stripNonDigits = Boolean(options?.stripNonDigits);
  const normalizeKey = (raw: string): string =>
    stripNonDigits ? raw.replace(/\D/g, '') : raw.trim().toLowerCase();

  const cleanKeys = Array.from(
    new Set(candidateKeys.map((k) => k.trim()).filter(Boolean))
  );
  if (cleanKeys.length === 0) {
    return {
      rows: [],
      totalRows: manifest.byTableName[tableName]?.rowCount ?? 0,
      rowGroupsRead: 0,
      totalRowGroups: 0,
      coverage: { state: 'confirmed_empty', sourceTotalRows: manifest.byTableName[tableName]?.rowCount ?? 0 },
    };
  }

  const normalizedKeys = new Set(cleanKeys.map(normalizeKey).filter(Boolean));
  const cacheKey = `${manifest.releaseId}::${tableName}::${keyColumn}::${stripNonDigits ? 'digits' : 'exact'}::${[...cleanKeys].sort().join('|')}::${columns.join(',')}`;
  const concurrency = Math.max(1, Math.min(8, options?.concurrency ?? 5));

  const readMatchingGroups = async (parts: OpenedReleaseTable[]) => {
    const totalRows = parts.reduce((sum, p) => sum + Number(p.meta.num_rows), 0);
    const rowGroups = parts.flatMap((p) => p.meta.row_groups ?? []);

    const candidateRgs: Array<{ rowStart: number; rowEnd: number }> = [];
    let rowOffset = 0;
    for (const rg of rowGroups) {
      const nRows = Number(rg.num_rows);
      const colMeta = rg.columns?.find(
        (c) => c.meta_data?.path_in_schema?.join('.') === keyColumn
      );
      const st = colMeta?.meta_data?.statistics;
      const min = st?.min_value ?? st?.min;
      const max = st?.max_value ?? st?.max;

      const couldMatch =
        stripNonDigits || cleanKeys.some((k) => rowGroupCouldContainKey(min, max, k));

      if (couldMatch) {
        candidateRgs.push({ rowStart: rowOffset, rowEnd: rowOffset + nRows });
      }
      rowOffset += nRows;
    }

    const useTwoPhase =
      options?.twoPhaseKeyScan ?? (columns.length > 2 && candidateRgs.length > 1);

    let targetRgs = candidateRgs;
    if (useTwoPhase) {
      const flags = await runBatched(candidateRgs, concurrency, async (rg) => {
        const keyRows = await readPartRange(parts, [keyColumn], rg.rowStart, rg.rowEnd);
        for (const r of keyRows) {
          const val = r[keyColumn];
          if (val != null && normalizedKeys.has(normalizeKey(String(val)))) {
            return true;
          }
        }
        return false;
      });
      targetRgs = candidateRgs.filter((_, idx) => flags[idx]);
    }

    const rgMatches = await runBatched(targetRgs, concurrency, async (rg) => {
      const rows = await readPartRange(parts, columns, rg.rowStart, rg.rowEnd);
      const out: Record<string, unknown>[] = [];
      for (const r of rows) {
        const val = r[keyColumn];
        if (val != null && normalizedKeys.has(normalizeKey(String(val)))) {
          out.push(r);
        }
      }
      return out;
    });

    const matched: Record<string, unknown>[] = [];
    for (const chunk of rgMatches) {
      for (const r of chunk) matched.push(r);
    }

    return {
      rows: matched,
      totalRows,
      rowGroupsRead: targetRgs.length,
      totalRowGroups: rowGroups.length,
    };
  };

  const res = await ROW_GROUP_KEY_CACHE.getOrLoad(cacheKey, async () => {
    const lookup = stripNonDigits
      ? undefined
      : await findLookup(manifest.byTableName[tableName], tableName, keyColumn, columns);
    if (lookup?.files === 0) {
      try {
        const listed = await openListedSource(lookup);
        if (listed) return await readMatchingGroups(listed);
      } catch (err) {
        // The catalog has deleted this version of the table, so the newest one has to do.
        if (!(err instanceof MissingFileError)) throw err;
      }
    }
    const filed = lookup?.files ? await readLookupRows(lookup, normalizedKeys, columns) : undefined;
    if (filed) return { rows: filed, totalRows: lookup!.totalRows, rowGroupsRead: 0, totalRowGroups: 0 };
    return readMatchingGroups(await openReleaseTableParts(manifest, tableName));
  });

  const coverage: Extract<CoverageState, { state: 'complete' | 'confirmed_empty' }> =
    res.rows.length > 0
      ? { state: 'complete', count: res.rows.length, totalRows: res.totalRows }
      : { state: 'confirmed_empty', sourceTotalRows: res.totalRows };

  return {
    rows: res.rows as T[],
    totalRows: res.totalRows,
    rowGroupsRead: res.rowGroupsRead,
    totalRowGroups: res.totalRowGroups,
    coverage,
  };
}

export async function readFilteredReleaseTable(
  manifest: ExtendedManifestView,
  tableName: string,
  columns: string[],
  filter: Parameters<typeof parquetReadObjects>[0]['filter']
): Promise<Record<string, unknown>[]> {
  const parts = await openReleaseTableParts(manifest, tableName);
  const out: Record<string, unknown>[] = [];
  for (const { file, meta } of parts) {
    const rows = (await parquetReadObjects({
      file,
      metadata: meta,
      compressors,
      columns,
      filter,
    })) as unknown as Record<string, unknown>[];
    for (const row of rows) out.push(row);
  }
  return out;
}

export interface BoundedSliceOptions {
  /** Read from the start of the file instead of the end. */
  fromHead?: boolean;
  /** Date column used to find the end that holds the newest rows. Overrides `fromHead`. */
  newestBy?: string;
}

const ORDER_PROBE_ROWS = 64;

function toEpoch(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value !== 'string') return NaN;
  const text = value.trim();
  if (/^\d{4}-\d{2}(?:-\d{2})?/.test(text) || /^\d{1,2}\/\d{1,2}\/\d{4}/.test(text)) {
    return Date.parse(text);
  }
  return NaN;
}

function medianEpoch(rows: Record<string, unknown>[], column: string): number {
  const times = rows
    .map((row) => toEpoch(row[column]))
    .filter((time) => !Number.isNaN(time))
    .sort((a, b) => a - b);
  return times.length > 0 ? times[Math.floor(times.length / 2)] : NaN;
}

/**
 * Picks the end of a table that holds its newest rows by comparing `dateColumn` at
 * both ends. Some tables are stored newest first and others oldest first, so file
 * position alone says nothing about age.
 */
async function findNewestEnd(
  parts: OpenedReleaseTable[],
  dateColumn: string,
  totalRows: number
): Promise<SliceEnd> {
  // Halved for short tables, so the two samples never overlap.
  const probe = Math.max(1, Math.min(ORDER_PROBE_ROWS, Math.floor(totalRows / 2)));
  const [first, last] = await Promise.all([
    readPartRange(parts, [dateColumn], 0, probe),
    readPartRange(parts, [dateColumn], totalRows - probe, totalRows),
  ]);
  const headTime = medianEpoch(first, dateColumn);
  const tailTime = medianEpoch(last, dateColumn);
  if (Number.isNaN(headTime) || Number.isNaN(tailTime)) {
    throw new Error(`Cannot order rows by ${dateColumn}: it holds no readable dates`);
  }
  return headTime > tailTime ? 'head' : 'tail';
}

/** Errors that another attempt cannot fix. */
function isPermanentReadError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    message.startsWith('Incomplete release table') ||
    message.startsWith('Inconsistent release count') ||
    message.includes('parquet column not found') ||
    message.includes('not found in DDK catalog') ||
    message.startsWith('Cannot order rows by')
  );
}

async function withReadRetries<T>(read: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await read();
    } catch (err) {
      if (attempt >= 3 || isPermanentReadError(err)) throw err;
      const jitter = Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1) + jitter));
    }
  }
}

function sliceCoverage(slice: CachedSlice): CoverageState {
  if (slice.sampled) {
    return {
      state: 'partial_sample',
      loadedRows: slice.rows.length,
      sourceTotalRows: slice.totalRows,
      matchedInSample: slice.rows.length,
      reason: slice.end === 'head' ? 'bounded head slice' : 'bounded tail slice',
    };
  }
  return slice.rows.length > 0
    ? { state: 'complete', count: slice.rows.length, totalRows: slice.totalRows }
    : { state: 'confirmed_empty', sourceTotalRows: slice.totalRows };
}

/**
 * Reads a bounded slice of rows from a remote Parquet file via HTTP Range requests
 * with release-keyed caching, in-flight deduplication, and transient network retry
 * so multi-gigabyte DDK tables never exhaust memory or egress proxy limits.
 *
 * A table longer than the slice is cut, so say which rows matter: `newestBy` names a
 * date column and reads the end that holds the latest dates, `fromHead` picks an end by
 * file position. Position says nothing about age, and with neither option the result is
 * simply the last rows of the file. `end` in the result says which end was read.
 */
export async function readBoundedParquetSlice<T extends Record<string, unknown>>(
  manifest: ExtendedManifestView,
  tableName: string,
  columns: string[],
  maxRows = 1500,
  hardCap = 1500,
  options?: BoundedSliceOptions
): Promise<{
  rows: T[];
  totalRows: number;
  sampled: boolean;
  end: SliceEnd;
  coverage: CoverageState;
}> {
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) {
    throw new Error(`Live table "${tableName}" not found in DDK catalog manifest.`);
  }
  assertAllowedParquetUrl(entry.url);

  const boundedMax = Math.min(maxRows, Math.max(1500, hardCap));
  const dateColumn = options?.newestBy;
  const position: SliceEnd = options?.fromHead ? 'head' : 'tail';
  const endKey = dateColumn ? `newest:${dateColumn}` : position;
  const cacheKey = `${manifest.releaseId}::${tableName}::${columns.join(',')}::${boundedMax}::${endKey}`;

  const slice = await SLICE_STORE.getOrLoad(cacheKey, () =>
    withReadRetries(async (): Promise<CachedSlice> => {
      const parts = await openReleaseTableParts(manifest, tableName);
      const totalRows = parts.reduce((sum, p) => sum + Number(p.meta.num_rows), 0);
      if (totalRows <= boundedMax) {
        const rows = totalRows === 0 ? [] : await readPartRange(parts, columns, 0, totalRows);
        return { rows, totalRows, sampled: false, end: position };
      }
      if (!dateColumn && options?.fromHead === undefined) {
        logDegradedRead('parquetSlice', tableName, `cut to its last ${boundedMax} rows; no end was stated`);
      }
      const end = dateColumn ? await findNewestEnd(parts, dateColumn, totalRows) : position;
      const rowStart = end === 'head' ? 0 : totalRows - boundedMax;
      const rows = await readPartRange(parts, columns, rowStart, rowStart + boundedMax);
      return { rows, totalRows, sampled: true, end };
    })
  );

  return {
    rows: slice.rows as T[],
    totalRows: slice.totalRows,
    sampled: slice.sampled,
    end: slice.end,
    coverage: sliceCoverage(slice),
  };
}

export function describeCoverage(
  table: string,
  result: { rows: unknown[]; totalRows: number; sampled: boolean; end?: SliceEnd },
  expected: number,
  preview = false
): string {
  const n = result.rows.length;
  const complete = !result.sampled && n === expected;
  const partial = preview && result.sampled && n > 0 && n < expected;
  if (result.totalRows !== expected || !(complete || partial)) {
    throw new Error('Incomplete release table ' + table);
  }
  const total = expected.toLocaleString('en-US');
  return n === expected
    ? `All ${total} rows`
    : `${result.end === 'head' ? 'First' : 'Last'} ${n.toLocaleString('en-US')} of ${total} rows in file order`;
}
