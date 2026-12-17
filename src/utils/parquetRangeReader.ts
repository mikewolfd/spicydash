import { asyncBufferFromUrl, parquetMetadataAsync, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import {
  assertAllowedDdkUrl,
  ddkFetch,
  isRetryableDdkStatus,
} from './ddkFetch.ts';

const MAX_LRU_ENTRIES = 64;
const MAX_PRUNED_ROWS_PER_QUERY = 5000;

export interface RowGroupBound {
  index: number;
  rowStart: number;
  rowEnd: number;
  minValue: string | number | null;
  maxValue: string | number | null;
}

export interface KeyedParquetQueryOptions {
  url: string;
  keyColumn: string;
  targetKey: string;
  prefixMatch?: boolean;
  columns?: string[];
  maxRows?: number;
}

export interface KeyedParquetResult<T> {
  rows: T[];
  rowGroupsTotal: number;
  rowGroupsScanned: number;
  prunedByMetadata: boolean;
}

export function assertAllowedParquetUrl(rawUrl: string): URL {
  return assertAllowedDdkUrl(rawUrl);
}

export function isRetryableFetchStatus(status: number): boolean {
  return isRetryableDdkStatus(status);
}

/**
 * Fetch wrapper for remote DDK Parquet files and HTTP Range reads.
 * Delegates to the single shared `ddkFetch` helper (explicit User-Agent,
 * host allowlist, preserved Range headers, timeouts, and retry/backoff).
 */
export async function resilientParquetFetch(
  input: string | URL | Request,
  init?: RequestInit,
  options?: { retries?: number; timeoutMs?: number }
): Promise<Response> {
  return ddkFetch(input, init, {
    retries: options?.retries ?? 3,
    timeoutMs: options?.timeoutMs ?? 30_000,
  });
}

function normalizeStatValue(raw: unknown): string | number | null {
  if (raw == null) return null;
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'bigint') return Number(raw);
  if (raw instanceof Uint8Array) {
    return new TextDecoder().decode(raw);
  }
  return String(raw);
}

/**
 * Pure row-group pruning selector for sorted and keyed Parquet files.
 * Given min/max bounds per row group on the primary sort key, returns only
 * row groups whose [minValue, maxValue] interval can contain targetKey
 * (exact match or prefix range match).
 */
export function selectMatchingRowGroups(
  bounds: RowGroupBound[],
  targetKey: string,
  prefixMatch = false
): RowGroupBound[] {
  const needle = targetKey.trim();
  if (!needle) return [];

  const matched: RowGroupBound[] = [];
  const prefixUpper = prefixMatch ? `${needle}\uffff` : needle;

  for (const rg of bounds) {
    if (rg.minValue == null || rg.maxValue == null) {
      // Missing statistics: include conservatively
      matched.push(rg);
      continue;
    }
    const minStr = String(rg.minValue);
    const maxStr = String(rg.maxValue);
    if (prefixMatch) {
      if (maxStr >= needle && minStr <= prefixUpper) {
        matched.push(rg);
      }
    } else {
      if (minStr <= needle && needle <= maxStr) {
        matched.push(rg);
      }
    }
  }
  return matched;
}

/**
 * Simple bounded LRU cache keyed by release + table + query key.
 */
export class BoundedLruCache<V> {
  private map = new Map<string, V>();
  private readonly maxEntries: number;

  constructor(maxEntries = MAX_LRU_ENTRIES) {
    this.maxEntries = maxEntries;
  }

  get(key: string): V | undefined {
    const val = this.map.get(key);
    if (val === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key: string, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
    this.map.set(key, value);
  }

  clear(): void {
    this.map.clear();
  }

  size(): number {
    return this.map.size;
  }
}

const metadataCache = new BoundedLruCache<RowGroupBound[]>(48);

/**
 * Queries a sorted, keyed Parquet table over HTTPS using HTTP Range requests
 * and row-group min/max pruning via hyparquet so only matching row groups are fetched.
 */
export async function querySortedKeyedParquet<T extends Record<string, unknown>>(
  opts: KeyedParquetQueryOptions
): Promise<KeyedParquetResult<T>> {
  const safeUrl = assertAllowedParquetUrl(opts.url).toString();
  const maxRows = Math.min(opts.maxRows ?? 250, MAX_PRUNED_ROWS_PER_QUERY);
  const asyncFile = await asyncBufferFromUrl({
    url: safeUrl,
    fetch: (input, init) => resilientParquetFetch(input, init),
  });

  const metaCacheKey = `${safeUrl}::${opts.keyColumn}`;
  let bounds = metadataCache.get(metaCacheKey);

  if (!bounds) {
    const meta = await parquetMetadataAsync(asyncFile);
    bounds = [];
    let cursor = 0;
    const rowGroups = meta.row_groups ?? [];
    for (let i = 0; i < rowGroups.length; i++) {
      const rg = rowGroups[i];
      const numRows = Number(rg.num_rows ?? 0);
      const colChunk = (rg.columns ?? []).find((c) => {
        const path = c.meta_data?.path_in_schema ?? [];
        return path[path.length - 1] === opts.keyColumn;
      });
      const stats = colChunk?.meta_data?.statistics;
      bounds.push({
        index: i,
        rowStart: cursor,
        rowEnd: cursor + numRows,
        minValue: normalizeStatValue(stats?.min_value ?? stats?.min),
        maxValue: normalizeStatValue(stats?.max_value ?? stats?.max),
      });
      cursor += numRows;
    }
    metadataCache.set(metaCacheKey, bounds);
  }

  const matchingGroups = selectMatchingRowGroups(
    bounds,
    opts.targetKey,
    Boolean(opts.prefixMatch)
  );

  if (matchingGroups.length === 0) {
    return {
      rows: [],
      rowGroupsTotal: bounds.length,
      rowGroupsScanned: 0,
      prunedByMetadata: bounds.length > 0,
    };
  }

  const results: T[] = [];
  const needleLower = opts.targetKey.trim().toLowerCase();

  for (const rg of matchingGroups) {
    if (results.length >= maxRows) break;
    const chunkRows = (await parquetReadObjects({
      file: asyncFile,
      compressors,
      columns: opts.columns,
      rowStart: rg.rowStart,
      rowEnd: rg.rowEnd,
    })) as unknown as T[];

    for (const row of chunkRows) {
      const rawVal = row[opts.keyColumn];
      if (rawVal == null) continue;
      const strVal = String(rawVal).toLowerCase();
      const isMatch = opts.prefixMatch
        ? strVal.startsWith(needleLower)
        : strVal === needleLower;
      if (isMatch) {
        results.push(row);
        if (results.length >= maxRows) break;
      }
    }
  }

  return {
    rows: results,
    rowGroupsTotal: bounds.length,
    rowGroupsScanned: matchingGroups.length,
    prunedByMetadata: matchingGroups.length < bounds.length,
  };
}
