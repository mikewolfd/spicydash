/** Reads the rows of one name from the entities tables, without downloading a table to find them. */
import { AUDIENCE_REQUIRED_TABLES } from '../../data/spicyEntitiesMeta.ts';
import type { ClientRequestOptions, PublicationPartPin, PublicationV2Manifest } from '../../types/spicyEntities.ts';
import { openRangeParquet, readVerifiedParquet, SpicyEntitiesClientError } from './transport.ts';

export type TableRow = Record<string, unknown>;

/** Below this, one download is quicker than reading the list of blocks first. */
const SMALL_FILE_BYTES = 256 * 1024;

export interface PartFile {
  /** The first and last value of a column that the file is sorted by. */
  bounds: (column: string) => readonly [string, string] | undefined;
  hasColumn: (column: string) => boolean;
  find: (column: string, values: readonly string[]) => Promise<TableRow[]>;
}

/** Only rows that readers may see. */
export function keepPublishable(tableName: string, rows: readonly TableRow[]): TableRow[] {
  const mustSay = AUDIENCE_REQUIRED_TABLES.has(tableName);
  return rows.filter((row) => (mustSay || Object.hasOwn(row, 'audience') ? row.audience === 'publishable' : true));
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
  if (isSmallPart(part, options)) {
    const { rows, metadata } = await readVerifiedParquet(part, manifest.origin, { ...options, label });
    const columns = new Set(metadata.schema.map(({ name }) => name));
    return {
      hasColumn: (column) => columns.has(column),
      bounds: () => undefined,
      find: async (column, values) => {
        const wanted = new Set(values);
        return keepPublishable(tableName, rows).filter((row) => wanted.has(String(row[column] ?? '').trim()));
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
      const min = groups.length > 0 && statisticsOf(groups[0], column)?.min_value;
      const max = groups.length > 0 && statisticsOf(groups[groups.length - 1], column)?.max_value;
      return typeof min === 'string' && typeof max === 'string' ? [min, max] : undefined;
    },
    find: async (column, values) => keepPublishable(tableName, await file.findRows(column, values, [])),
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
  isWanted: (part: PublicationPartPin) => boolean = () => true
): Promise<TableRow[]> {
  const parts = (manifest.tables[tableName]?.parts ?? [])
    .filter(isWanted)
    .sort((a, b) => (a.partId < b.partId ? -1 : 1));
  const open = async (part: PublicationPartPin) => {
    const file = await openPart(manifest, tableName, part, options);
    const column = idColumns.find((name) => file.hasColumn(name));
    return {
      bounds: column ? file.bounds(column) : undefined,
      find: async () => (column ? file.find(column, [entityId]) : []),
    };
  };
  if (parts.every((part) => isSmallPart(part, options))) {
    return (await Promise.all(parts.map(async (part) => (await open(part)).find()))).flat();
  }
  let first = 0;
  let last = parts.length - 1;
  let at = guessPart(entityId, parts.length);
  while (first <= last) {
    const { bounds, find } = await open(parts[at]);
    if (!bounds) throw new SpicyEntitiesClientError(`${tableName}: the file does not say which names it holds`);
    if (entityId < bounds[0]) last = at - 1;
    else if (entityId > bounds[1]) first = at + 1;
    else {
      // The rows of the first or last name of a file can go on in the next one.
      const neighbors = [entityId === bounds[0] && parts[at - 1], entityId === bounds[1] && parts[at + 1]];
      const more = neighbors.map(async (part) => (part ? (await open(part)).find() : []));
      return (await Promise.all([find(), ...more])).flat();
    }
    at = Math.floor((first + last) / 2);
  }
  return [];
}
