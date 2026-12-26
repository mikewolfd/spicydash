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
  releaseManifestKey,
} from '../config/catalogUrls.ts';
import { formatUtcShortDate } from '../utils/civicPrimitives.ts';
import {
  ddkFetchArrayBuffer,
  ddkFetchJsonWithMeta,
  type DdkFetchOptions,
} from '../utils/ddkFetch.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { loadBuiltCatalog } from './core/lookupFiles.ts';
import { logDegradedRead } from './logger.ts';

const MANIFEST_TTL_MS = 15 * 60 * 1000;
/** How long the last good manifest may stand in while the catalog cannot be reached. */
const LAST_GOOD_TTL_MS = 24 * 60 * 60 * 1000;
/** During an outage, how often to try the catalog again. */
const OUTAGE_RETRY_MS = 60 * 1000;
const FETCH_TIMEOUT_MS = 35_000;
/** The site is built every six hours. Past this age its builds are failing, so pages read the newest release. */
const MAX_BUILT_CATALOG_AGE_MS = 48 * 60 * 60 * 1000;

interface ReleasePointer {
  release_id?: string;
  published_at?: string;
  created_at?: string;
  release_manifest?: { remote_key?: string };
}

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
  /** Publication date of the release, or an empty string when the catalog does not report one. */
  updatedDate: string;
  fetchedAt: number;
  /** True when the catalog could not be reached and this is the copy loaded at `fetchedAt`. */
  stale?: boolean;
  /** Set when this is the release of the site's build: the newest one, for a file that is gone. */
  newest?: () => Promise<CatalogManifestCache>;
  tableCount: number;
  totalRows: number;
  byTableName: Record<string, ManifestTableEntry>;
  tableRowCounts: Record<string, number>;
}

const manifestStore = new TtlCache<CatalogManifestCache>({
  ttlMs: MANIFEST_TTL_MS,
  maxEntries: 8,
});

const lastGoodStore = new TtlCache<CatalogManifestCache>({
  ttlMs: LAST_GOOD_TTL_MS,
  maxEntries: 8,
});

const outageStore = new TtlCache<CatalogManifestCache>({
  ttlMs: OUTAGE_RETRY_MS,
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

/**
 * In the browser, the release that the site was built from, so that a page and the files the build
 * made for it say the same. Otherwise the newest release.
 */
async function loadCatalogManifest(
  pointerUrl: string,
  options: DdkFetchOptions
): Promise<CatalogManifestCache> {
  const built = pointerUrl === DDK_POINTER_URL ? await loadBuiltCatalog<CatalogManifestCache>() : undefined;
  if (!built || Date.now() - built.fetchedAt > MAX_BUILT_CATALOG_AGE_MS) return loadNewestManifest(pointerUrl, options);
  return {
    ...built,
    newest: () => manifestStore.getOrLoad(`${pointerUrl}#newest`, () => loadNewestManifest(pointerUrl, options)),
  };
}

let heldReleases: Readonly<Record<string, string>> = {};

/** Reads each catalog, named by its pointer, at one release instead of its newest, for the rest of the run. */
export function holdCatalogReleases(releases: Readonly<Record<string, string>>): void {
  heldReleases = releases;
}

async function loadNewestManifest(
  pointerUrl: string,
  options: DdkFetchOptions
): Promise<CatalogManifestCache> {
  const fetchOptions = { timeoutMs: FETCH_TIMEOUT_MS, ...options };
  assertAllowedCatalogUrl(pointerUrl);
  const held = heldReleases[pointerUrl];
  const { data: pointer, lastModified: ptrLastMod } = held
    ? { data: { release_id: held, release_manifest: { remote_key: releaseManifestKey(pointerUrl, held) } } as ReleasePointer, lastModified: null }
    : await ddkFetchJsonWithMeta<ReleasePointer>(pointerUrl, fetchOptions);
  const manifestKey = pointer.release_manifest?.remote_key;
  if (!manifestKey) throw new Error(`Missing release_manifest.remote_key for ${pointerUrl}`);

  const manUrl = `https://${ALLOWED_CATALOG_HOST}/${manifestKey.replace(/^\/+/, '')}`;
  assertAllowedCatalogUrl(manUrl);
  const { data: manifest, lastModified: manLastMod } = await ddkFetchJsonWithMeta<{
    release_id?: string;
    published_at?: string;
    created_at?: string;
    logical_tables?: RawManifestTable[];
  }>(manUrl, fetchOptions);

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
  // No date is better than a guess: an empty string means the catalog did not report one.
  const updatedDate = formatUtcShortDate(
    manifest.published_at ||
      manifest.created_at ||
      pointer.published_at ||
      pointer.created_at ||
      manLastMod ||
      ptrLastMod
  );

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
 * single-flight coalescing. If the catalog cannot be reached, returns the last good
 * manifest marked `stale` instead of failing every page, and tries again a minute later.
 */
export async function getCatalogManifest(
  pointerUrl: string,
  forceRefresh = false,
  fetchOptions?: DdkFetchOptions
): Promise<CatalogManifestCache> {
  const duringOutage = forceRefresh ? undefined : outageStore.get(pointerUrl);
  if (duringOutage) return duringOutage;

  const lastGood = lastGoodStore.get(pointerUrl);
  try {
    return await manifestStore.getOrLoad(
      pointerUrl,
      async () => {
        // With a copy to fall back on, do not keep readers waiting through every retry.
        const manifest = await loadCatalogManifest(pointerUrl, {
          retries: lastGood ? 1 : 3,
          ...fetchOptions,
        });
        lastGoodStore.set(pointerUrl, manifest);
        outageStore.delete(pointerUrl);
        return manifest;
      },
      forceRefresh
    );
  } catch (err) {
    if (!lastGood) throw err;
    logDegradedRead('manifest', pointerUrl, err);
    const stale: CatalogManifestCache = { ...lastGood, stale: true };
    outageStore.set(pointerUrl, stale);
    return stale;
  }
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
