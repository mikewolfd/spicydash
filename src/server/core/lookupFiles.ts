/**
 * Rows of large tables, filed by the ID that pages look them up with. The source files are in
 * another order, so a browser would have to read most of a table to find a few rows. CI files
 * them again; a page then reads one small file per table.
 *
 * Each lookup names the source files it was made from. When the catalog has newer ones, pages
 * read the source itself until the next build, so an old copy is never shown as the current one.
 */
import { asString } from '../../utils/civicPrimitives.ts';
import { isNotFound, loadSiteFile, shardOf } from '../../utils/siteData.ts';
import { logDegradedRead } from '../logger.ts';
import type { CatalogManifestCache } from '../manifestService.ts';

type Row = Record<string, unknown>;

export interface LookupTable {
  table: string;
  keyColumn: string;
  columns: string[];
}

export interface PublishedLookup extends LookupTable {
  /** Addresses of the source files. A new version of a table has new ones. */
  sources: string[];
  totalRows: number;
  files: number;
  congressRange: { minCongress: number; maxCongress: number } | null;
}

/** One file of a lookup: the values of each row, in the order of the lookup's columns. */
export type LookupFile = Record<string, unknown[][]>;

interface TableSource {
  url: string;
  parts?: { url: string }[];
}

/** Every data file of a table, in manifest order. Large tables are split into several. */
export const sourcesOf = (entry: TableSource): string[] =>
  entry.parts?.length ? entry.parts.map((part) => part.url) : [entry.url];

export const lookupFileOf = ({ table, keyColumn, files }: Pick<PublishedLookup, 'table' | 'keyColumn' | 'files'>, key: string): string =>
  `lookups/${table}-by-${keyColumn}/${shardOf(key, files)}`;

const DATE_MARK = '$date';

/** JSON has no dates and no large integers, so both get a form that can be read back. */
export function packValue(value: unknown): unknown {
  if (typeof value === 'bigint') return Number(value);
  if (value instanceof Date) return { [DATE_MARK]: value.getTime() };
  if (Array.isArray(value)) return value.map(packValue);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, packValue(v)]));
  }
  return value ?? null;
}

function unpackValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(unpackValue);
  if (value === null || typeof value !== 'object') return value;
  if (DATE_MARK in value) return new Date(Number(value[DATE_MARK]));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, unpackValue(v)]));
}

let inUse = false;

/** Called by the browser. The build itself reads the source tables. */
export function useLookupFiles(): void {
  inUse = true;
}

/** The table list of the release that the last build read. Not always the current release. */
export async function loadBuiltCatalog(): Promise<CatalogManifestCache | undefined> {
  if (!inUse) return undefined;
  try {
    return await loadSiteFile<CatalogManifestCache>('catalog-tables');
  } catch (err) {
    // Older builds do not have it. The manifest itself says the same.
    if (!isNotFound(err)) logDegradedRead('lookupFiles', 'catalog-tables', err);
    return undefined;
  }
}

/** The lookup that holds these columns of the current version of a table, if there is one. */
export async function findLookup(
  entry: TableSource | undefined,
  table: string,
  keyColumn: string,
  columns: readonly string[] = []
): Promise<PublishedLookup | undefined> {
  if (!inUse || !entry) return undefined;
  try {
    const published = await loadSiteFile<PublishedLookup[]>('lookups');
    const lookup = published.find((l) => l.table === table && l.keyColumn === keyColumn);
    const isUsable =
      lookup !== undefined &&
      columns.every((column) => lookup.columns.includes(column)) &&
      lookup.sources.join() === sourcesOf(entry).join();
    return isUsable ? lookup : undefined;
  } catch (err) {
    logDegradedRead('lookupFiles', table, err);
    return undefined;
  }
}

/**
 * Every row of the given keys, which must be in lower case. Undefined when a browser still has the
 * index or a file of another build, which spread the keys over another number of files.
 */
export async function readLookupRows(
  lookup: PublishedLookup,
  keys: Iterable<string>,
  columns: readonly string[]
): Promise<Row[] | undefined> {
  const positions = columns.map((column) => lookup.columns.indexOf(column));
  const names = Array.from(keys, (key): [key: string, name: string] => [key, lookupFileOf(lookup, key)]);
  const contents = await Promise.all(names.map(([, name]) => loadSiteFile<LookupFile>(name)));
  const isOneBuild = contents.every((file, i) => Object.keys(file).every((key) => lookupFileOf(lookup, key) === names[i][1]));
  if (!isOneBuild) return undefined;
  const found = names.map(([key], i) => contents[i][key] ?? []);
  return found
    .flat()
    .map((values) => Object.fromEntries(columns.map((column, i) => [column, unpackValue(values[positions[i]])])));
}

/** Files rows by key. Rows without a key cannot be looked up and are left out. */
export function createLookupFiler(lookup: LookupTable, files: number) {
  const contents = new Map<string, LookupFile>();
  return {
    contents,
    add(rows: Row[]): void {
      for (const row of rows) {
        const key = asString(row[lookup.keyColumn]).toLowerCase();
        if (!key) continue;
        const name = lookupFileOf({ ...lookup, files }, key);
        const file = contents.get(name) ?? {};
        contents.set(name, file);
        (file[key] ??= []).push(lookup.columns.map((column) => packValue(row[column])));
      }
    },
  };
}
