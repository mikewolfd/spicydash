/**
 * Shared L4 server-core service for resolving live SpicyGov / DDK catalog
 * manifests and reading complete Parquet tables with bounded TTL caching and
 * single-flight request coalescing.
 *
 * Extracted from liveInsightsService.ts and multiCatalogGraphService.ts so all
 * L5 domain services depend strictly downward on L4 with one canonical manifest
 * loader and zero runtime import cycles.
 */
import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import {
  DDK_ALLOWED_CATALOG_HOST as ALLOWED_CATALOG_HOST,
  DDK_POINTER_URL,
} from '../config/catalogUrls.ts';
import { formatUtcShortDate } from '../utils/civicPrimitives.ts';
import {
  ddkFetchArrayBuffer,
  ddkFetchJsonWithMeta,
} from '../utils/ddkFetch.ts';
import { TtlCache } from '../utils/ttlCache.ts';

const MANIFEST_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 35_000;

interface RawManifestTable {
  table_name: string;
  members?: { url: string; rows?: number; size?: number }[];
}

export interface ManifestTablePart {
  url: string;
  rowCount: number;
  byteLength?: number;
}

export interface ManifestTableEntry {
  /** First data file. Read `parts` instead when a table is split into several files. */
  url: string;
  /** Rows across every part. */
  rowCount: number;
  byteLength?: number;
  /** Every data file of the table, in manifest order. */
  parts?: ManifestTablePart[];
}

export interface CatalogManifestCache {
  releaseId: string;
  releaseShortId: string;
  updatedDate: string;
  fetchedAt: number;
  tableCount: number;
  totalRows: number;
  byTableName: Record<string, ManifestTableEntry>;
  tableRowCounts: Record<string, number>;
}

const manifestStore = new TtlCache<CatalogManifestCache>({
  ttlMs: MANIFEST_TTL_MS,
  maxEntries: 8,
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

async function loadCatalogManifest(
  pointerUrl: string,
  retries = 3
): Promise<CatalogManifestCache> {
  assertAllowedCatalogUrl(pointerUrl);
  const { data: pointer, lastModified: ptrLastMod } = await ddkFetchJsonWithMeta<{
    release_id?: string;
    published_at?: string;
    created_at?: string;
    release_manifest?: { remote_key?: string };
  }>(pointerUrl, { timeoutMs: FETCH_TIMEOUT_MS, retries });
  const manifestKey = pointer.release_manifest?.remote_key;
  if (!manifestKey) throw new Error(`Missing release_manifest.remote_key for ${pointerUrl}`);

  const manUrl = `https://${ALLOWED_CATALOG_HOST}/${manifestKey.replace(/^\/+/, '')}`;
  assertAllowedCatalogUrl(manUrl);
  const { data: manifest, lastModified: manLastMod } = await ddkFetchJsonWithMeta<{
    release_id?: string;
    published_at?: string;
    created_at?: string;
    logical_tables?: RawManifestTable[];
  }>(manUrl, { timeoutMs: FETCH_TIMEOUT_MS, retries });

  const byTableName: Record<string, ManifestTableEntry> = {};
  const tableRowCounts: Record<string, number> = {};
  let totalRows = 0;

  for (const lt of manifest.logical_tables ?? []) {
    const members = lt.members ?? [];
    const rowCount = members.reduce((s, m) => s + Number(m.rows ?? 0), 0);
    totalRows += rowCount;
    const url = members[0]?.url ?? '';
    const byteLength = typeof members[0]?.size === 'number' ? members[0].size : undefined;
    byTableName[lt.table_name] = {
      url,
      rowCount,
      byteLength,
      parts: members.map((m) => ({
        url: m.url,
        rowCount: Number(m.rows ?? 0),
        byteLength: typeof m.size === 'number' ? m.size : undefined,
      })),
    };
    tableRowCounts[lt.table_name] = rowCount;
  }

  const releaseId = pointer.release_id || manifest.release_id || '';
  const updatedDate =
    formatUtcShortDate(
      manifest.published_at ||
        manifest.created_at ||
        pointer.published_at ||
        pointer.created_at ||
        manLastMod ||
        ptrLastMod
    ) || formatUtcShortDate(new Date());

  return {
    releaseId,
    releaseShortId: releaseId.slice(0, 12),
    updatedDate,
    fetchedAt: Date.now(),
    tableCount: Object.keys(byTableName).length,
    totalRows,
    byTableName,
    tableRowCounts,
  };
}

/**
 * Resolves any DDK catalog manifest by pointer URL with bounded TTL caching and
 * single-flight coalescing.
 */
export async function getCatalogManifest(
  pointerUrl: string,
  forceRefresh = false
): Promise<CatalogManifestCache> {
  return manifestStore.getOrLoad(
    pointerUrl,
    () => loadCatalogManifest(pointerUrl),
    forceRefresh
  );
}

/**
 * Resolves the primary SpicyGov DDK catalog manifest.
 */
export async function getLiveManifest(
  forceRefresh = false
): Promise<CatalogManifestCache> {
  return getCatalogManifest(DDK_POINTER_URL, forceRefresh);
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
  const partUrls = entry.parts?.length ? entry.parts.map((p) => p.url) : [entry.url];
  const rows: Record<string, unknown>[] = [];
  for (const partUrl of partUrls) {
    const buffer = await fetchArrayBufferWithRetry(partUrl);
    const partRows = await parquetReadObjects({ file: buffer, compressors, columns });
    for (const row of partRows) rows.push(row);
  }
  if (rows.length !== entry.rowCount) {
    throw new Error('Incomplete release table ' + tableName);
  }
  // hyparquet returns untyped Record<string, unknown>[]; callers declare the exact projected schema T
  return rows as unknown as T[];
}
