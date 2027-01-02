import {
  parquetReadObjects,
  parquetSchema,
  type FileMetaData,
  type SchemaElement,
} from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import type { CatalogTablePreviewResponse } from '../types/catalog.ts';
import {
  REFSPEC_POINTER_URL,
  SPICYENTITIES_POINTER_URL,
} from '../config/catalogUrls.ts';
import { MissingFileError, openTablePart } from './core/parquetSlice.ts';
import {
  getCatalogManifest,
  getLiveManifest,
  type CatalogManifestCache,
  type ManifestTableEntry,
} from './manifestService.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { logDegradedRead } from './logger.ts';

/** A preview that also says which columns of the table it leaves out. */
export interface CatalogTablePreview extends CatalogTablePreviewResponse {
  omittedColumns: string[];
}

const PREVIEW_CACHE = new TtlCache<CatalogTablePreview>({
  ttlMs: 10 * 60 * 1000,
  maxEntries: 64,
});

/** A date column shows the day; a timestamp keeps its time, marked UTC only when the file says so. */
function formatDateValue(value: Date, element: SchemaElement | undefined): string {
  if (Number.isNaN(value.getTime())) return '';
  const iso = value.toISOString();
  const logical = element?.logical_type;
  if (element?.converted_type === 'DATE' || logical?.type === 'DATE') return iso.slice(0, 10);
  const isLocalTime = logical?.type === 'TIMESTAMP' && !logical.isAdjustedToUTC;
  return `${iso.slice(0, 19)}${isLocalTime ? '' : 'Z'}`;
}

function formatCellValue(v: unknown, element?: SchemaElement): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return formatDateValue(v, element);
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'object') {
    try {
      const s = JSON.stringify(v, (_key, val) =>
        typeof val === 'bigint' ? val.toString() : val
      );
      return s.length > 140 ? `${s.slice(0, 137)}…` : s;
    } catch (err) {
      logDegradedRead('catalogPreview', 'formatCellValue', err);
      return '';
    }
  }
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s.length > 160 ? `${s.slice(0, 157)}…` : s;
}

const BULKY_COLUMN =
  /(?:_json$|_sha256$|_digest$|source_locator|raw_fields|raw_row|body_text|summary_html|page_reading|fragments)/i;
/** Names of private people, which the site does not show. The table itself is public and linked. */
const PRIVATE_COLUMNS: Record<string, readonly string[]> = {
  courtlistener_bankruptcy_dockets: ['case_name', 'case_name_short', 'case_name_full', 'slug'],
};
const MAX_PREVIEW_COLUMNS = 10;

/**
 * Picks readable top-level columns. Nested columns (lists and records) and their
 * inner fields are left out, as are raw JSON, hashes and long text where possible.
 */
export function pickPreviewColumns(meta: FileMetaData, tableName = ''): string[] {
  const withheld = PRIVATE_COLUMNS[tableName] ?? [];
  const topLevel = parquetSchema(meta).children.filter((c) => !withheld.includes(c.element.name));
  const flat = topLevel.filter((c) => c.children.length === 0).map((c) => c.element.name);
  const readable = flat.filter((name) => !BULKY_COLUMN.test(name));
  const candidates = [readable, flat, topLevel.map((c) => c.element.name)];
  return (candidates.find((names) => names.length > 0) ?? []).slice(0, MAX_PREVIEW_COLUMNS);
}

function findTable(
  manifest: CatalogManifestCache,
  rawTableName: string
): { tableName: string; entry: ManifestTableEntry } | null {
  const tables = Object.entries(manifest.byTableName);
  const cleanName = rawTableName
    .trim()
    .replace(/^[a-z0-9_-]+\./i, '')
    .replace(/-/g, '_')
    .toLowerCase();
  const bareName = cleanName.replace(/_/g, '');
  const match =
    tables.find(([name]) => name === cleanName) ??
    tables.find(([name]) => name === rawTableName.trim()) ??
    tables.find(([name]) => name.replace(/_/g, '') === bareName);
  return match ? { tableName: match[0], entry: match[1] } : null;
}

function candidatePointersFor(rawTableName: string): string[] {
  const prefixMatch = /^([a-z0-9_-]+)\./i.exec(rawTableName.trim());
  const prefix = prefixMatch?.[1]?.toLowerCase();
  if (prefix === 'spicyentities') return [SPICYENTITIES_POINTER_URL];
  if (prefix === 'refspec') return [REFSPEC_POINTER_URL];
  return [];
}

/**
 * Fetches a bounded live preview (first 20 rows, up to 10 readable columns)
 * from any table in the GovData Atlas catalog manifests (including
 * `spicyentities.*` and `refspec.*` cross-catalog tables).
 * Returns null when no checked catalog release has such a table. A failed read
 * throws, so an outage is never mistaken for a missing or empty table.
 */
export async function getCatalogTablePreview(
  rawTableName: string,
  limit = 20,
  manifestOverride?: CatalogManifestCache
): Promise<CatalogTablePreview | null> {
  let manifest: CatalogManifestCache;
  let found: { tableName: string; entry: ManifestTableEntry } | null;

  if (manifestOverride) {
    manifest = manifestOverride;
    found = findTable(manifest, rawTableName);
  } else {
    const prefixedPointers = candidatePointersFor(rawTableName);
    if (prefixedPointers.length > 0) {
      manifest = await getCatalogManifest(prefixedPointers[0]);
      found = findTable(manifest, rawTableName);
    } else {
      manifest = await getLiveManifest();
      found = findTable(manifest, rawTableName);
      if (!found) {
        const entitiesManifest = await getCatalogManifest(SPICYENTITIES_POINTER_URL);
        const entitiesFound = findTable(entitiesManifest, rawTableName);
        if (entitiesFound) {
          manifest = entitiesManifest;
          found = entitiesFound;
        }
      }
    }
  }
  if (!found) return null;
  const { tableName, entry } = found;
  const safeLimit = Math.max(1, Math.min(50, limit));

  const load = () => PREVIEW_CACHE.getOrLoad(`${manifest.releaseId}:${tableName}:${safeLimit}`, async () => {
    // A preview needs only the first rows, so one non-empty file of a split table is enough.
    const parts = entry.parts?.length ? entry.parts : [entry];
    const { file, meta } = await openTablePart(
      tableName,
      parts.find((part) => part.rowCount > 0) ?? parts[0]
    );
    const columns = pickPreviewColumns(meta, tableName);
    const elements = new Map(
      parquetSchema(meta).children.map((c) => [c.element.name, c.element])
    );
    const rawRows = (await parquetReadObjects({
      file,
      metadata: meta,
      columns,
      rowStart: 0,
      rowEnd: Math.min(safeLimit, Number(meta.num_rows)),
      compressors,
    })) as Record<string, unknown>[];

    return {
      tableName,
      rowCount: entry.rowCount,
      columns,
      rows: rawRows.map((row) =>
        Object.fromEntries(columns.map((col) => [col, formatCellValue(row[col], elements.get(col))]))
      ),
      omittedColumns: [...elements.keys()].filter((name) => !columns.includes(name)),
      parquetUrl: entry.url,
    };
  });
  return load().catch(async (err: unknown) => {
    if (!(err instanceof MissingFileError) || !manifest.newest) throw err;
    return getCatalogTablePreview(rawTableName, limit, await manifest.newest());
  });
}
