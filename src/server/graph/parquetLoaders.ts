import { parquetMetadataAsync, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { asRawString as str } from '../../utils/civicPrimitives.ts';
import { ddkFetchArrayBuffer, ddkFetchJsonWithMeta } from '../../utils/ddkFetch.ts';
import {
  assertAllowedParquetUrl,
} from '../../utils/parquetRangeReader.ts';
import { sourcesOf } from '../core/lookupFiles.ts';
import type { CatalogManifestCache } from '../manifestService.ts';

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

/** The example values in a column definition, which is stored as JSON text. */
export function readDefinitionExamples(definitionJson: string): string[] {
  if (!definitionJson) return [];
  const { examples }: { examples?: unknown } = JSON.parse(definitionJson);
  return Array.isArray(examples) ? examples.filter((value): value is string => typeof value === 'string') : [];
}

/** The cited records of a change. A record without a web address cannot be checked, so it is left out. */
export function readPublicRecords(value: unknown): { citation: string; url: string }[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((record: Record<string, unknown> | null) => ({ citation: str(record?.citation), url: str(record?.url) }))
    .filter(({ citation, url }) => citation && url.startsWith('https://'));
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
  const parts = await Promise.all(
    sourcesOf(entry).map((url) => readParquetFromUrl(url, columns, tableName))
  );
  const rows = parts.length === 1 ? parts[0] : parts.flat();
  if (rows.length !== entry.rowCount) throw new Error('Incomplete release table ' + tableName);
  return rows;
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
  for (const url of sourcesOf(entry)) {
    assertAllowedParquetUrl(url);
    // Only the download holds a slot, because the deadline is for a stalled one. Decoding a large table takes minutes.
    const file = await withParquetSlot(() => ddkFetchArrayBuffer(url, { timeoutMs: PARQUET_FETCH_TIMEOUT_MS, retries: 2 }));
    const metadata = await parquetMetadataAsync(file);
    let rowStart = 0;
    for (const group of metadata.row_groups) {
      const rowEnd = rowStart + Number(group.num_rows);
      visit(await parquetReadObjects({ file, metadata, compressors, columns, rowStart, rowEnd }));
      rowStart = rowEnd;
    }
    scannedRows += rowStart;
  }
  if (scannedRows !== entry.rowCount) throw new Error('Incomplete ' + table);
}

/** The rows that `keep` picks from a table too large to hold whole. */
export async function readCatalogRows(
  manifest: CatalogManifestCache,
  table: string,
  columns: string[],
  keep: (row: Record<string, unknown>) => boolean
): Promise<Record<string, unknown>[]> {
  const kept: Record<string, unknown>[] = [];
  await scanCatalogTable(manifest, table, columns, (rows) => {
    for (const row of rows) if (keep(row)) kept.push(row);
  });
  console.log(`[multi-catalog] ${table}: kept ${kept.length.toLocaleString()} of ${manifest.byTableName[table].rowCount.toLocaleString()} rows`);
  return kept;
}
