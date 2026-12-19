/**
 * Shared L4 server-core service for resolving the live primary SpicyGov DDK
 * catalog manifest and reading complete Parquet tables with bounded TTL caching
 * and single-flight request coalescing.
 *
 * Extracted from liveInsightsService.ts so all L5 domain services depend
 * strictly downward on L4 without introducing runtime import cycles.
 */
import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import {
  DDK_ALLOWED_CATALOG_HOST as ALLOWED_CATALOG_HOST,
  DDK_POINTER_URL,
} from '../config/catalogUrls.ts';
import {
  ddkFetchArrayBuffer,
  ddkFetchJsonWithMeta,
} from '../utils/ddkFetch.ts';
import { TtlCache } from './ttlCache.ts';

const MANIFEST_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 35_000;
const MANIFEST_CACHE_KEY = 'primary-manifest';

interface RawManifestTable {
  table_name: string;
  members?: { url: string; rows?: number; size?: number }[];
}

export interface CatalogManifestCache {
  releaseId: string;
  releaseShortId: string;
  updatedDate: string;
  fetchedAt: number;
  byTableName: Record<string, { url: string; rowCount: number; byteLength?: number }>;
  tableRowCounts: Record<string, number>;
}

const manifestStore = new TtlCache<CatalogManifestCache>({
  ttlMs: MANIFEST_TTL_MS,
  maxEntries: 2,
});

export function assertAllowedCatalogUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' || parsed.hostname !== ALLOWED_CATALOG_HOST) {
    throw new Error(`Disallowed catalog host: ${parsed.hostname}`);
  }
  return parsed;
}

async function fetchArrayBufferWithRetry(url: string, retries = 3): Promise<ArrayBuffer> {
  assertAllowedCatalogUrl(url);
  return ddkFetchArrayBuffer(url, { timeoutMs: FETCH_TIMEOUT_MS, retries });
}

async function fetchLiveManifest(): Promise<CatalogManifestCache> {
  assertAllowedCatalogUrl(DDK_POINTER_URL);
  const { data: pointer, lastModified } = await ddkFetchJsonWithMeta<{
    release_id?: string;
    release_manifest?: { remote_key?: string };
  }>(DDK_POINTER_URL, { timeoutMs: FETCH_TIMEOUT_MS, retries: 3 });
  const manifestKey = pointer.release_manifest?.remote_key;
  if (!manifestKey) throw new Error('Missing release_manifest.remote_key');

  const manUrl = `https://${ALLOWED_CATALOG_HOST}/${manifestKey.replace(/^\/+/, '')}`;
  assertAllowedCatalogUrl(manUrl);
  const { data: manifest } = await ddkFetchJsonWithMeta<{
    release_id?: string;
    logical_tables?: RawManifestTable[];
  }>(manUrl, { timeoutMs: FETCH_TIMEOUT_MS, retries: 3 });

  const byTableName: Record<string, { url: string; rowCount: number; byteLength?: number }> = {};
  const tableRowCounts: Record<string, number> = {};

  for (const lt of manifest.logical_tables ?? []) {
    const members = lt.members ?? [];
    const rowCount = members.reduce((s, m) => s + (m.rows ?? 0), 0);
    const url = members[0]?.url ?? '';
    const byteLength = typeof members[0]?.size === 'number' ? members[0].size : undefined;
    byTableName[lt.table_name] = { url, rowCount, byteLength };
    tableRowCounts[lt.table_name] = rowCount;
  }

  const releaseId = pointer.release_id || manifest.release_id || '';
  const updatedDate = lastModified
    ? new Date(lastModified).toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
        timeZone: 'UTC',
      });

  return {
    releaseId,
    releaseShortId: releaseId.slice(0, 12),
    updatedDate,
    fetchedAt: Date.now(),
    byTableName,
    tableRowCounts,
  };
}

export async function getLiveManifest(
  forceRefresh = false
): Promise<CatalogManifestCache> {
  return manifestStore.getOrLoad(MANIFEST_CACHE_KEY, fetchLiveManifest, forceRefresh);
}

/**
 * Reads a complete Parquet table for the active manifest release and validates
 * row count parity against the published manifest metadata.
 */
export async function readParquetTable<T>(
  manifest: CatalogManifestCache,
  tableName: string,
  columns: string[]
): Promise<T[]> {
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) throw new Error('Missing table ' + tableName);
  const buffer = await fetchArrayBufferWithRetry(entry.url);
  const rows = await parquetReadObjects({
    file: buffer,
    compressors,
    columns,
  });
  if (rows.length !== entry.rowCount) {
    throw new Error('Incomplete release table ' + tableName);
  }
  // hyparquet returns untyped Record<string, unknown>[]; callers declare the exact projected schema T
  return rows as unknown as T[];
}
