import {
  asyncBufferFromUrl,
  parquetMetadataAsync,
  parquetReadObjects,
} from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import {
  assertAllowedParquetUrl,
  resilientParquetFetch,
} from '../../utils/parquetRangeReader.ts';
import { TtlCache } from '../../utils/ttlCache.ts';

export interface ExtendedManifestEntry {
  url: string;
  rowCount: number;
  byteLength?: number;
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

const SLICE_STORE = new TtlCache<CachedSlice>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 128,
});

export async function openReleaseTable(
  manifest: ExtendedManifestView,
  tableName: string
) {
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) throw new Error(`Missing release table ${tableName}`);
  assertAllowedParquetUrl(entry.url);
  const canBufferDirectly =
    typeof entry.byteLength === 'number' &&
    entry.byteLength > 0 &&
    entry.byteLength <= 8 * 1024 * 1024;

  let file: ArrayBuffer | Awaited<ReturnType<typeof asyncBufferFromUrl>>;
  if (canBufferDirectly) {
    const res = await resilientParquetFetch(
      entry.url,
      { redirect: 'error' },
      { retries: 3, timeoutMs: 35_000 }
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${tableName}`);
    }
    file = await res.arrayBuffer();
  } else {
    file = await asyncBufferFromUrl({
      url: entry.url,
      byteLength: entry.byteLength,
      fetch: (input, init) =>
        resilientParquetFetch(input, init, {
          retries: 3,
          timeoutMs: 30_000,
        }),
    });
  }

  const meta = await parquetMetadataAsync(file);
  const fileRows = Number(meta.num_rows);
  const totalRows = entry.rowCount;
  if (fileRows !== totalRows) throw new Error('Incomplete release table ' + tableName);
  if (totalRows !== manifest.tableRowCounts[tableName]) {
    throw new Error('Inconsistent release count ' + tableName);
  }
  return { file, meta };
}

export async function readFilteredReleaseTable(
  manifest: ExtendedManifestView,
  tableName: string,
  columns: string[],
  filter: Parameters<typeof parquetReadObjects>[0]['filter']
): Promise<Record<string, unknown>[]> {
  const { file, meta } = await openReleaseTable(manifest, tableName);
  return (await parquetReadObjects({
    file,
    metadata: meta,
    compressors,
    columns,
    filter,
  })) as unknown as Record<string, unknown>[];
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
): Promise<{ rows: T[]; totalRows: number; sampled: boolean }> {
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
        const { file, meta } = await openReleaseTable(manifest, tableName);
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
        const rows = (await parquetReadObjects({
          file,
          metadata: meta,
          compressors,
          columns,
          rowStart,
          rowEnd: rowStart + readCount,
        })) as unknown as Record<string, unknown>[];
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

  return {
    rows: res.rows as T[],
    totalRows: res.totalRows,
    sampled: res.sampled,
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
