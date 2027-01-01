/**
 * Rows of large tables, filed by the ID that pages look them up with. The source files are in
 * another order, so a browser would have to read most of a table to find a few rows. CI files
 * them again; a page then reads one small file per table.
 *
 * The build also publishes the table list of the release that it read. Pages read that release and
 * not the newest one, so that lookups and source files agree, and the date on a page is right for
 * both (see manifestService.ts). Each lookup names its source files. A browser that holds files of
 * two builds, or a page that reads the newest release, uses the source where the names differ.
 */
import type { CoverageState } from '../../types/coverage.ts';
import { asString } from '../../utils/civicPrimitives.ts';
import { isNotFound, loadSiteFile, shardOf } from '../../utils/siteData.ts';
import { logDegradedRead } from '../logger.ts';
import type { PublishedPart } from './sourceBlocks.ts';

type Row = Record<string, unknown>;

export interface LookupTable {
  table: string;
  keyColumn: string;
  /** Columns to read from the source. */
  columns: string[];
  /** For rows that are too large to publish: what a page needs from each one. */
  shape?: { columns: string[]; of: (row: Row) => Row };
  /** For a source in the order of its key: pages read it directly while it stays so (see sourceBlocks.ts). */
  inKeyOrder?: boolean;
  /** For keys in capitals, which pages then have to look up as the source writes them. */
  keysAsWritten?: boolean;
  /** For a source too large to copy: while it cannot be read by its list of blocks, pages use its own index. */
  neverCopied?: boolean;
  /** For rows with other keys than the value of `keyColumn`, such as a list. A row without keys is left out. */
  keysOf?: (row: Row) => string[];
  /** For a table that is filed whole: the date column that puts the newest rows of each key first. */
  newestBy?: string;
  /** Keeps the first rows of a key that has more. */
  mostRowsPerKey?: number;
  /** For a source too large to search from a page when there is no lookup. */
  onlyFromLookup?: boolean;
  /** For a key that brings a page rows from many files, which then have to be small. */
  rowsPerFile?: number;
  /** Staged table that may not yet exist in the published catalog; skipped cleanly during publish until live. */
  optional?: boolean;
}

/**
 * A table small enough to be read whole when there is no lookup of the version that the page reads.
 * Its keys are worked out from each row, and `keyColumn` only names the lookup.
 */
export interface FiledTable<Summary = undefined> extends LookupTable {
  keysOf: (row: Row) => string[];
  /** What pages say about the table as a whole, such as the years it covers. */
  summarize?: (rows: Row[]) => Summary;
  /** For a table of millions of rows, of which pages show only the newest. */
  lastRows?: number;
}

export interface PublishedLookup extends Pick<LookupTable, 'table' | 'keyColumn' | 'columns'> {
  /** Addresses of the source files. A new version of a table has new ones. */
  sources: string[];
  totalRows: number;
  /** 0 when pages read the source itself, from the blocks listed in `blocksFileOf`. */
  files: number;
  congressRange: { minCongress: number; maxCongress: number } | null;
  /** How much of the table was read, and its summary. Only for a `FiledTable`. */
  coverage?: CoverageState;
  summary?: unknown;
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

/** The list of a source's blocks, for a table that pages read directly. */
export const blocksFileOf = ({ table, keyColumn }: Pick<PublishedLookup, 'table' | 'keyColumn'>): string =>
  `source-blocks/${table}-by-${keyColumn}`;

/** Undefined when a browser still has the index or the list of another build. */
export async function loadSourceBlocks(lookup: PublishedLookup): Promise<PublishedPart[] | undefined> {
  const parts = await loadSiteFile<PublishedPart[]>(blocksFileOf(lookup));
  return parts.map(({ url }) => url).join() === lookup.sources.join() ? parts : undefined;
}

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

/** Whether pages read the files of the build. */
export const usesLookupFiles = (): boolean => inUse;

/** The table list of the release that the last build read. Often not the newest release. */
export async function loadBuiltCatalog<Catalog>(): Promise<Catalog | undefined> {
  if (!inUse) return undefined;
  try {
    return await loadSiteFile<Catalog>('catalog-tables');
  } catch (err) {
    // Without it, pages read the newest release.
    if (!isNotFound(err)) logDegradedRead('lookupFiles', 'catalog-tables', err);
    return undefined;
  }
}

/** The lookup that holds these columns of this version of a table, if there is one. */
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

/** A key that says what kind of value it is, or none for an empty value, which many rows would share. */
export const kindKey = (kind: string, value: string): string => (value ? `${kind}:${value}` : '');

/** The keys that a row is filed under, each once and in lower case. */
export function lookupKeysOf(lookup: LookupTable | FiledTable<unknown>, row: Row): Set<string> {
  const keys = lookup.keysOf ? lookup.keysOf(row) : [asString(row[lookup.keyColumn])];
  return new Set(keys.filter(Boolean).map((key) => key.toLowerCase()));
}

/** Files rows by key. Rows without a key cannot be looked up and are left out. */
export function createLookupFiler(lookup: LookupTable | FiledTable<unknown>, files: number) {
  const contents = new Map<string, LookupFile>();
  const { columns, of: shapeRow } = lookup.shape ?? { columns: lookup.columns, of: (row: Row) => row };
  return {
    contents,
    add(rows: Row[]): void {
      for (const row of rows) {
        const keys = lookupKeysOf(lookup, row);
        if (keys.size === 0) continue;
        const shaped = shapeRow(row);
        const values = columns.map((column) => packValue(shaped[column]));
        for (const key of keys) {
          const name = lookupFileOf({ ...lookup, files }, key);
          const file = contents.get(name) ?? {};
          contents.set(name, file);
          const rowsOfKey = (file[key] ??= []);
          if (rowsOfKey.length < (lookup.mostRowsPerKey ?? Infinity)) rowsOfKey.push(values);
        }
      }
    },
  };
}
