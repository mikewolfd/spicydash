import { safeRecordTree } from './publicRecords.ts';
/** Reads the rows of one name from the entities tables, without downloading a table to find them. */
import { parquetSchema, type RowGroup } from 'hyparquet';
import { AUDIENCE_REQUIRED_TABLES } from '../../data/spicyEntitiesMeta.ts';
import type {
  BoundedRangeReadOptions,
  ClientRequestOptions,
  PublicationArtifactPin,
  PublicationPartPin,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import {
  intersectSchemaColumns,
  MAX_PARQUET_BYTES,
  openRangeParquet,
  readVerifiedParquet,
  SpicyEntitiesClientError,
} from './transport.ts';

export type TableRow = Record<string, unknown>;

export interface KeyLookupSpec {
  columns: readonly string[];
  values: ReadonlySet<string>;
}

export interface BoundedMatchingParquetResult {
  status: 'ok' | 'unprunable' | 'too_large';
  rows: Record<string, unknown>[];
  bytesRead: number;
}

const UTF8_ENCODER = new TextEncoder();

/** Below this, one download is quicker than reading the list of blocks first. */
const SMALL_FILE_BYTES = 256 * 1024;

export interface PartFile {
  /** The first and last UTF-8 value of a column that the file is sorted by. */
  bounds: (column: string) => readonly [Uint8Array, Uint8Array] | undefined;
  hasColumn: (column: string) => boolean;
  /** `leaveOut` names columns that need no download. The rows of a small file still have them. */
  find: (column: string, values: readonly string[], leaveOut?: readonly string[]) => Promise<TableRow[]>;
}

/** Compares a UTF-8 key against unsigned Parquet min/max byte bounds. */
export function utf8RangePosition(
  target: Uint8Array,
  minBytes: Uint8Array,
  maxBytes: Uint8Array
): { cmpMin: number; cmpMax: number } {
  const minLen = Math.min(target.length, minBytes.length);
  let cmpMin = target.length - minBytes.length;
  for (let i = 0; i < minLen; i++) {
    if (target[i] !== minBytes[i]) {
      cmpMin = target[i] - minBytes[i];
      break;
    }
  }
  const maxLen = Math.min(target.length, maxBytes.length);
  let cmpMax = target.length - maxBytes.length;
  for (let i = 0; i < maxLen; i++) {
    if (target[i] !== maxBytes[i]) {
      cmpMax = target[i] - maxBytes[i];
      break;
    }
  }
  return { cmpMin, cmpMax };
}

export function statToUtf8Bytes(raw: unknown, allowNonAscii: boolean): Uint8Array | null {
  let bytes: Uint8Array;
  if (raw instanceof Uint8Array) bytes = raw;
  else if (typeof raw === 'string') bytes = UTF8_ENCODER.encode(raw);
  else return null;
  if (!allowNonAscii) {
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] >= 0x80) return null;
    }
  }
  return bytes;
}

export function classifyRowGroupForKeys(
  rg: RowGroup,
  keyCols: ReadonlySet<string>,
  targetValues: readonly string[]
): 'match' | 'skip' | 'unprunable' {
  const targetBytes = targetValues.map((v) => UTF8_ENCODER.encode(v));
  let sawStringBounds = false;
  let sawUnboundedKeyCol = false;
  let sawKeyCol = false;
  let allKeyColsNull = true;

  for (const col of rg.columns) {
    const path = col.meta_data?.path_in_schema;
    if (!path || path.length !== 1 || !keyCols.has(path[0])) continue;
    sawKeyCol = true;
    const stats = col.meta_data?.statistics;
    if (stats?.null_count != null && BigInt(stats.null_count) === BigInt(rg.num_rows)) continue;
    allKeyColsNull = false;
    const useExact = stats?.min_value !== undefined && stats?.max_value !== undefined;
    const minBytes = useExact ? statToUtf8Bytes(stats.min_value, true) : statToUtf8Bytes(stats?.min, false);
    const maxBytes = useExact ? statToUtf8Bytes(stats.max_value, true) : statToUtf8Bytes(stats?.max, false);
    if (minBytes === null || maxBytes === null) {
      sawUnboundedKeyCol = true;
      continue;
    }
    sawStringBounds = true;
    if (
      targetBytes.some((vb) => {
        const pos = utf8RangePosition(vb, minBytes, maxBytes);
        return pos.cmpMin >= 0 && pos.cmpMax <= 0;
      })
    ) {
      return 'match';
    }
  }
  if (!sawUnboundedKeyCol && sawStringBounds) return 'skip';
  if (!sawUnboundedKeyCol && sawKeyCol && allKeyColsNull) return 'skip';
  return 'unprunable';
}

function estimateRowGroupCompressedBytes(rg: RowGroup, resolvedColumns?: readonly string[]): number {
  const colSet = resolvedColumns ? new Set(resolvedColumns) : null;
  let sum = 0;
  for (const col of rg.columns) {
    const name = col.meta_data?.path_in_schema?.[0];
    if (colSet && (!name || !colSet.has(name))) continue;
    sum += Number(col.meta_data?.total_compressed_size ?? 0);
  }
  return sum;
}

/**
 * Bounded row-group-pruned HTTP Byte-Range lookup for sorted v2 table shards (20-64 MiB).
 * Reads only the Parquet footer and the small subset of row groups whose UTF-8 min/max
 * statistics overlap `keyLookup.values`, staying strictly within `maxRangeBudgetBytes`.
 */
export async function readBoundedMatchingParquetRows(
  artifact: PublicationArtifactPin,
  expectedOrigin: string,
  options: BoundedRangeReadOptions & {
    keyLookup: KeyLookupSpec;
    maxMatchingRowGroups?: number;
  }
): Promise<BoundedMatchingParquetResult> {
  if (options.keyLookup.values.size === 0) {
    return { status: 'ok', rows: [], bytesRead: 0 };
  }
  const maxBudget = Math.max(
    512 * 1024,
    Math.min(options.maxRangeBudgetBytes ?? 4 * 1024 * 1024, MAX_PARQUET_BYTES)
  );
  const maxGroups = Math.max(1, Math.min(12, Math.trunc(options.maxMatchingRowGroups ?? 4)));
  const file = await openRangeParquet(artifact, expectedOrigin, {
    fetchImpl: options.fetchImpl,
    signal: options.signal,
    allowLocalHttp: options.allowLocalHttp,
    maxRangeBudgetBytes: maxBudget,
    label: options.label,
  });
  const { metadata } = file;
  if (Number(metadata.num_rows) === 0) {
    return { status: 'ok', rows: [], bytesRead: file.bytesRead };
  }

  const keyCols = new Set(options.keyLookup.columns);
  const targetValues = Array.from(options.keyLookup.values);
  const requestedColumns = options.columns
    ? Array.from(new Set([...options.columns, ...options.keyLookup.columns]))
    : undefined;
  const resolvedColumns = intersectSchemaColumns(metadata, requestedColumns);
  const matchedRanges: Array<{ rowStart: number; rowEnd: number }> = [];
  let rowOffset = 0;
  let estBytes = 0;

  for (const rg of metadata.row_groups) {
    const rgRows = Number(rg.num_rows);
    const verdict = classifyRowGroupForKeys(rg, keyCols, targetValues);
    if (verdict === 'unprunable') {
      return { status: 'unprunable', rows: [], bytesRead: file.bytesRead };
    }
    if (verdict === 'match') {
      matchedRanges.push({ rowStart: rowOffset, rowEnd: rowOffset + rgRows });
      estBytes += estimateRowGroupCompressedBytes(rg, resolvedColumns);
      if (matchedRanges.length > maxGroups || file.bytesRead + estBytes > maxBudget) {
        return { status: 'too_large', rows: [], bytesRead: file.bytesRead };
      }
    }
    rowOffset += rgRows;
  }

  if (matchedRanges.length === 0) {
    return { status: 'ok', rows: [], bytesRead: file.bytesRead };
  }

  const rows: Record<string, unknown>[] = [];
  for (const range of matchedRanges) {
    const batch = await file.readRows(resolvedColumns ?? [], range);
    for (const row of batch) {
      const hit = options.keyLookup.columns.some((col) => {
        const val = row[col];
        return val != null && options.keyLookup.values.has(String(val).trim());
      });
      if (hit) rows.push(row);
    }
  }
  return { status: 'ok', rows, bytesRead: file.bytesRead };
}

/** Only rows that readers may see. */
export function keepPublishable(tableName: string, rows: readonly TableRow[]): TableRow[] {
  const mustSay = AUDIENCE_REQUIRED_TABLES.has(tableName);
  return rows.filter((row) => safeRecordTree(row) && (mustSay || Object.hasOwn(row, 'audience') ? row.audience === 'publishable' : true));
}

export const isSmallPart = (part: PublicationPartPin, options: ClientRequestOptions): boolean =>
  part.bytes <= Math.min(options.maxParquetBytes ?? SMALL_FILE_BYTES, SMALL_FILE_BYTES);

export async function openPart(
  manifest: PublicationV2Manifest,
  tableName: string,
  part: PublicationPartPin,
  options: ClientRequestOptions
): Promise<PartFile> {
  const label = `${tableName}/${part.partId}`;
  const matched = (rows: TableRow[]) => {
    if (['entities', 'entity_resolution', 'entity_redirects', 'people', 'organizations'].includes(tableName) &&
        rows.some((row) => !safeRecordTree(row))) {
      // A withdrawal must stop the lookup. A plain miss would let a cached name take its place.
      throw new SpicyEntitiesClientError('Record unavailable', 'security');
    }
    return keepPublishable(tableName, rows);
  };
  if (isSmallPart(part, options)) {
    const { rows, metadata } = await readVerifiedParquet(part, manifest.origin, { ...options, label });
    const columns = new Set(metadata.schema.map(({ name }) => name));
    return {
      hasColumn: (column) => columns.has(column),
      bounds: () => undefined,
      find: async (column, values) => {
        const wanted = new Set(values);
        return matched(rows.filter((row) => wanted.has(String(row[column] ?? '').trim())));
      },
    };
  }
  const file = await openRangeParquet(part, manifest.origin, { ...options, label });
  const { schema, row_groups: groups } = file.metadata;
  const columns = new Set(schema.map(({ name }) => name));
  const statisticsOf = (group: (typeof groups)[number], column: string) =>
    group.columns.find((c) => c.meta_data?.path_in_schema[0] === column)?.meta_data?.statistics;
  return {
    hasColumn: (column) => columns.has(column),
    bounds: (column) => {
      if (groups.length === 0) return undefined;
      const firstStats = statisticsOf(groups[0], column);
      const lastStats = statisticsOf(groups[groups.length - 1], column);
      const minBytes =
        firstStats?.min_value !== undefined
          ? statToUtf8Bytes(firstStats.min_value, true)
          : statToUtf8Bytes(firstStats?.min, false);
      const maxBytes =
        lastStats?.max_value !== undefined
          ? statToUtf8Bytes(lastStats.max_value, true)
          : statToUtf8Bytes(lastStats?.max, false);
      return minBytes !== null && maxBytes !== null ? [minBytes, maxBytes] : undefined;
    },
    find: async (column, values, leaveOut = []) => {
      const wanted = parquetSchema(file.metadata).children.map(({ element }) => element.name).filter((name) => !leaveOut.includes(name));
      return matched(await file.findRows(column, values, wanted));
    },
  };
}

/** Where an ID probably is among files that share a sorted table: certain names come before the others. */
function guessPart(entityId: string, parts: number): number {
  if (!entityId.startsWith('ref_')) return 0;
  const share = parseInt(entityId.slice(entityId.indexOf(':') + 1, entityId.indexOf(':') + 5), 16) / 0x10000;
  return Number.isFinite(share) ? Math.round(share * (parts - 1)) : 0;
}

/**
 * The rows of one name in a table sorted by name. A table can be split into files that follow
 * each other, so the first and last name of a file say which way to go on.
 */
export async function readRowsOfEntity(
  manifest: PublicationV2Manifest,
  tableName: string,
  entityId: string,
  idColumns: readonly string[],
  options: ClientRequestOptions,
  isWanted: (part: PublicationPartPin) => boolean = () => true,
  leaveOut: readonly string[] = []
): Promise<TableRow[]> {
  const parts = (manifest.tables[tableName]?.parts ?? [])
    .filter(isWanted)
    .sort((a, b) => (a.partId < b.partId ? -1 : 1));
  const open = async (part: PublicationPartPin) => {
    const file = await openPart(manifest, tableName, part, options);
    const column = idColumns.find((name) => file.hasColumn(name));
    return {
      bounds: column ? file.bounds(column) : undefined,
      find: async () => (column ? file.find(column, [entityId], leaveOut) : []),
    };
  };
  if (parts.every((part) => isSmallPart(part, options))) {
    return (await Promise.all(parts.map(async (part) => (await open(part)).find()))).flat();
  }
  const targetBytes = UTF8_ENCODER.encode(entityId);
  let first = 0;
  let last = parts.length - 1;
  let at = guessPart(entityId, parts.length);
  while (first <= last) {
    const { bounds, find } = await open(parts[at]);
    if (!bounds) throw new SpicyEntitiesClientError(`${tableName}: the file does not say which names it holds`);
    const pos = utf8RangePosition(targetBytes, bounds[0], bounds[1]);
    if (pos.cmpMin < 0) last = at - 1;
    else if (pos.cmpMax > 0) first = at + 1;
    else {
      // The rows of the first or last name of a file can go on in the next one.
      const neighbors = [pos.cmpMin === 0 && parts[at - 1], pos.cmpMax === 0 && parts[at + 1]];
      const more = neighbors.map(async (part) => (part ? (await open(part)).find() : []));
      return (await Promise.all([find(), ...more])).flat();
    }
    at = Math.floor((first + last) / 2);
  }
  return [];
}
