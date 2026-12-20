import { asyncBufferFromUrl, parquetMetadataAsync, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { asRawString as str } from '../../utils/civicPrimitives.ts';
import { ddkFetchArrayBuffer, ddkFetchJsonWithMeta } from '../../utils/ddkFetch.ts';
import { assertAllowedParquetUrl } from '../../utils/parquetRangeReader.ts';
import type { CatalogManifestCache } from '../manifestService.ts';

export const GRAPH_CACHE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 20_000;
const PARQUET_FETCH_TIMEOUT_MS = 45_000;
const MAX_CONCURRENT_PARQUET_FETCHES = 4;

let activeParquetFetches = 0;
const parquetFetchQueue: Array<() => void> = [];

export async function withParquetSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeParquetFetches >= MAX_CONCURRENT_PARQUET_FETCHES) {
    await new Promise<void>((resolve) => parquetFetchQueue.push(resolve));
  }
  activeParquetFetches += 1;
  try {
    return await fn();
  } finally {
    activeParquetFetches -= 1;
    const next = parquetFetchQueue.shift();
    if (next) next();
  }
}

export function parseGraphStringArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((item) => str(item)).filter(Boolean);
  if (typeof v === 'string' && v.trim()) return [v.trim()];
  return [];
}

export function parseGraphBool(v: unknown): boolean {
  return v === true || v === 'true' || v === 1;
}

export async function safeFetchGraphJsonWithMeta(
  rawUrl: string
): Promise<{ data: unknown; lastModified: string | null }> {
  return ddkFetchJsonWithMeta(rawUrl, { timeoutMs: FETCH_TIMEOUT_MS, retries: 2 });
}

export async function safeFetchGraphJson(rawUrl: string): Promise<unknown> {
  const { data } = await safeFetchGraphJsonWithMeta(rawUrl);
  return data;
}

export async function readParquetFromUrl(
  url: string,
  columns: string[],
  label: string
): Promise<Record<string, unknown>[]> {
  if (!url) throw new Error('Missing table location for ' + label);
  assertAllowedParquetUrl(url);

  return withParquetSlot(async () => {
    const file = await ddkFetchArrayBuffer(url, {
      timeoutMs: PARQUET_FETCH_TIMEOUT_MS,
      retries: 2,
    });
    return parquetReadObjects({ file, compressors, columns });
  });
}

export async function readManifestParquet(
  manifest: CatalogManifestCache,
  tableName: string,
  columns: string[]
): Promise<Record<string, unknown>[]> {
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) throw new Error('Missing release table ' + tableName);
  const rows = await readParquetFromUrl(entry.url, columns, tableName);
  if (rows.length !== entry.rowCount) throw new Error('Incomplete release table ' + tableName);
  return rows;
}

export async function readParquetColumnsRange(
  url: string,
  columns: string[],
  maxRows: number
): Promise<Record<string, unknown>[]> {
  assertAllowedParquetUrl(url);
  return withParquetSlot(async () => {
    const file = await asyncBufferFromUrl({ url });
    const rows = await parquetReadObjects({
      file,
      compressors,
      columns,
      rowStart: 0,
      rowEnd: maxRows,
    });
    return rows as unknown as Record<string, unknown>[];
  });
}

/**
 * Process large identity tables a row group at a time without retaining all
 * decoded row objects alongside the built index.
 */
export async function scanCatalogTable(
  manifest: CatalogManifestCache,
  table: string,
  columns: string[],
  visit: (rows: Record<string, unknown>[]) => void
): Promise<void> {
  const entry = manifest.byTableName[table];
  if (!entry?.url) throw new Error('Missing identity table ' + table);
  await withParquetSlot(async () => {
    const file = await ddkFetchArrayBuffer(entry.url, { timeoutMs: PARQUET_FETCH_TIMEOUT_MS, retries: 2 });
    const metadata = await parquetMetadataAsync(file);
    if (Number(metadata.num_rows) !== entry.rowCount) throw new Error('Incomplete ' + table);
    let rowStart = 0;
    for (const group of metadata.row_groups) {
      const rowEnd = rowStart + Number(group.num_rows);
      visit(await parquetReadObjects({ file, metadata, compressors, columns, rowStart, rowEnd }));
      rowStart = rowEnd;
    }
  });
}
