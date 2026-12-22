import { asyncBufferFromUrl, parquetMetadataAsync, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { asRawString as str } from '../../utils/civicPrimitives.ts';
import { ddkFetchArrayBuffer, ddkFetchJsonWithMeta } from '../../utils/ddkFetch.ts';
import {
  assertAllowedParquetUrl,
  resilientParquetFetch,
} from '../../utils/parquetRangeReader.ts';
import type { CatalogManifestCache, ManifestTableEntry } from '../manifestService.ts';

export const GRAPH_CACHE_TTL_MS = 15 * 60 * 1000;
/** Wait before a failed or partial load is tried again. */
export const GRAPH_RETRY_MS = 60 * 1000;
const FETCH_TIMEOUT_MS = 20_000;
const PARQUET_FETCH_TIMEOUT_MS = 45_000;
const MAX_CONCURRENT_PARQUET_FETCHES = 4;
/** Longest a table read may hold a download slot, including retries, download and decoding. */
const PARQUET_SLOT_DEADLINE_MS = 4 * 60 * 1000;

let activeParquetFetches = 0;
const parquetFetchQueue: Array<() => void> = [];

function failAtDeadline<T>(work: Promise<T>, deadlineMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Table read did not finish within ${Math.round(deadlineMs / 1000)} seconds`)),
      deadlineMs
    );
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

/**
 * Runs a table read in one of a few shared download slots. A read that stalls,
 * even halfway through a response body, fails at the deadline and frees its slot.
 */
export async function withParquetSlot<T>(
  fn: () => Promise<T>,
  deadlineMs = PARQUET_SLOT_DEADLINE_MS
): Promise<T> {
  if (activeParquetFetches >= MAX_CONCURRENT_PARQUET_FETCHES) {
    await new Promise<void>((resolve) => parquetFetchQueue.push(resolve));
  }
  activeParquetFetches += 1;
  try {
    return await failAtDeadline(fn(), deadlineMs);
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

/** Every data file of a table, in manifest order. Large tables are split into several. */
function tableFileUrls(entry: ManifestTableEntry): string[] {
  return entry.parts?.length ? entry.parts.map((part) => part.url) : [entry.url];
}

export async function readManifestParquet(
  manifest: CatalogManifestCache,
  tableName: string,
  columns: string[]
): Promise<Record<string, unknown>[]> {
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) throw new Error('Missing release table ' + tableName);
  const parts = await Promise.all(
    tableFileUrls(entry).map((url) => readParquetFromUrl(url, columns, tableName))
  );
  const rows = parts.length === 1 ? parts[0] : parts.flat();
  if (rows.length !== entry.rowCount) throw new Error('Incomplete release table ' + tableName);
  return rows;
}

/**
 * Reads the first `maxRows` rows with range requests. Every request has a timeout,
 * so a stalled connection gives its download slot back.
 */
export async function readParquetColumnsRange(
  url: string,
  columns: string[],
  maxRows: number,
  fetchOptions: { timeoutMs?: number; retries?: number } = {}
): Promise<Record<string, unknown>[]> {
  assertAllowedParquetUrl(url);
  const { timeoutMs = PARQUET_FETCH_TIMEOUT_MS, retries = 2 } = fetchOptions;
  return withParquetSlot(async () => {
    const file = await asyncBufferFromUrl({
      url,
      fetch: (input, init) => resilientParquetFetch(input, init, { timeoutMs, retries }),
    });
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
  let scannedRows = 0;
  for (const url of tableFileUrls(entry)) {
    assertAllowedParquetUrl(url);
    await withParquetSlot(async () => {
      const file = await ddkFetchArrayBuffer(url, { timeoutMs: PARQUET_FETCH_TIMEOUT_MS, retries: 2 });
      const metadata = await parquetMetadataAsync(file);
      let rowStart = 0;
      for (const group of metadata.row_groups) {
        const rowEnd = rowStart + Number(group.num_rows);
        visit(await parquetReadObjects({ file, metadata, compressors, columns, rowStart, rowEnd }));
        rowStart = rowEnd;
      }
      scannedRows += rowStart;
    });
  }
  if (scannedRows !== entry.rowCount) throw new Error('Incomplete ' + table);
}
