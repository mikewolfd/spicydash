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
import { TtlCache } from '../../utils/ttlCache.ts';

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
}

interface CachedSlice {
  rows: Record<string, unknown>[];
  totalRows: number;
  sampled: boolean;
}

type OpenedReleaseTable = {
  file: ArrayBuffer | Awaited<ReturnType<typeof asyncBufferFromUrl>>;
  meta: Awaited<ReturnType<typeof parquetMetadataAsync>>;
};

const SLICE_STORE = new TtlCache<CachedSlice>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 128,
});

const TABLE_HANDLE_CACHE = new TtlCache<OpenedReleaseTable[]>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 48,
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
});

const FULL_TABLE_CACHE = new TtlCache<{
  rows: Record<string, unknown>[];
  totalRows: number;
}>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 48,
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

async function openTablePart(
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
    const res = await resilientParquetFetch(
      part.url,
      { redirect: 'error' },
      { retries: 3, timeoutMs: 35_000 }
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${tableName}`);
    }
    file = await res.arrayBuffer();
  } else {
    file = await asyncBufferFromUrl({
      url: part.url,
      byteLength: part.byteLength,
      fetch: (input, init) =>
        resilientParquetFetch(input, init, { retries: 3, timeoutMs: 30_000 }),
    });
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
  return TABLE_HANDLE_CACHE.getOrLoad(cacheKey, async () => {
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
  });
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
async function readPartRange(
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
 * Reads ALL rows of a table for the specified columns (cached per release).
 * Intended for small tables (under ~150k rows or compact multi-MB files) where
 * a full column-pruned scan is faster and always 100% exact.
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

  const res = await ROW_GROUP_KEY_CACHE.getOrLoad(cacheKey, async () => {
    const parts = await openReleaseTableParts(manifest, tableName);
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
      const min = statValueToString(st?.min_value ?? st?.min);
      const max = statValueToString(st?.max_value ?? st?.max);

      const couldMatch =
        stripNonDigits ||
        min == null ||
        max == null ||
        cleanKeys.some((k) => {
          const kl = k.toLowerCase();
          const minL = min.toLowerCase();
          const maxL = max.toLowerCase();
          return (k >= min && k <= max) || (kl >= minL && kl <= maxL);
        });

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

/**
 * Reads a bounded slice of rows from a remote Parquet file via HTTP Range requests
 * with release-keyed caching, in-flight deduplication, and transient network retry
 * so multi-gigabyte DDK tables never exhaust memory or egress proxy limits.
 */
export async function readBoundedParquetSlice<T extends Record<string, unknown>>(
  manifest: ExtendedManifestView,
  tableName: string,
  columns: string[],
  maxRows = 1500,
  hardCap = 1500,
  options?: { fromHead?: boolean }
): Promise<{ rows: T[]; totalRows: number; sampled: boolean; coverage: CoverageState }> {
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) {
    throw new Error(`Live table "${tableName}" not found in DDK catalog manifest.`);
  }
  assertAllowedParquetUrl(entry.url);

  const boundedMax = Math.min(maxRows, Math.max(1500, hardCap));
  const fromHead = Boolean(options?.fromHead);
  const cacheKey = `${manifest.releaseId}::${tableName}::${columns.join(',')}::${boundedMax}::${fromHead ? 'head' : 'tail'}`;

  const res = await SLICE_STORE.getOrLoad(cacheKey, async () => {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const parts = await openReleaseTableParts(manifest, tableName);
        const fileRows = entry.rowCount;
        const totalRows = fileRows;
        if (fileRows === 0) {
          return { rows: [], totalRows, sampled: false };
        }
        const readCount = Math.min(fileRows, boundedMax);
        const rowStart = fromHead
          ? 0
          : fileRows > readCount
            ? Math.max(0, fileRows - readCount)
            : 0;
        const rows = await readPartRange(parts, columns, rowStart, rowStart + readCount);
        return {
          rows,
          totalRows,
          sampled: totalRows > readCount,
        };
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.startsWith('Incomplete release table') ||
          msg.includes('parquet column not found') ||
          msg.includes('not found in DDK catalog')
        ) {
          throw err;
        }
        if (attempt < 3) {
          const jitter = Math.floor(Math.random() * 250);
          await new Promise((r) => setTimeout(r, 450 * (attempt + 1) + jitter));
        }
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  });

  const coverage: CoverageState = res.sampled
    ? {
        state: 'partial_sample',
        loadedRows: res.rows.length,
        sourceTotalRows: res.totalRows,
        matchedInSample: res.rows.length,
        reason: fromHead ? 'bounded head slice' : 'bounded tail slice',
      }
    : res.rows.length > 0
      ? { state: 'complete', count: res.rows.length, totalRows: res.totalRows }
      : { state: 'confirmed_empty', sourceTotalRows: res.totalRows };

  return {
    rows: res.rows as T[],
    totalRows: res.totalRows,
    sampled: res.sampled,
    coverage,
  };
}

export function describeCoverage(
  table: string,
  result: { rows: unknown[]; totalRows: number; sampled: boolean },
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
    : `Last ${n.toLocaleString('en-US')} of ${total} rows in file order`;
}
