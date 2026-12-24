/**
 * Lets a page read its few rows straight from a source table that is in the order of its key.
 *
 * A Parquet file is stored in blocks of rows. Its own index, at the end of the file, lists every
 * column of every block and can take megabytes, which is more than the rows themselves. So the build
 * publishes a small list instead: the keys and the place of each block, for the columns that pages
 * read. The table itself is not copied.
 */
import type { FileMetaData, RowGroup, SchemaElement } from 'hyparquet';

/** Larger blocks would make a page slow, so the build copies the rows into lookup files instead. */
export const MAX_BLOCK_BYTES = 150_000;

/** Rows, first key, last key, then the start and the size of each column. */
type PublishedBlock = [rows: number, first: string, last: string, ...places: number[]];

interface PublishedColumn {
  schema: SchemaElement;
  codec: NonNullable<RowGroup['columns'][number]['meta_data']>['codec'];
}

export interface PublishedPart {
  url: string;
  byteLength: number;
  version: number;
  columns: PublishedColumn[];
  blocks: PublishedBlock[];
}

type ColumnMeta = NonNullable<RowGroup['columns'][number]['meta_data']>;

const metaOf = (group: RowGroup, column: string): ColumnMeta | undefined =>
  group.columns.find(({ meta_data }) => meta_data?.path_in_schema.length === 1 && meta_data.path_in_schema[0] === column)?.meta_data;

/** Where a column's data starts: with its dictionary, if it has one. */
const dataStartOf = (meta: ColumnMeta): number => Number(meta.dictionary_page_offset || meta.data_page_offset);

function describeBlock(group: RowGroup, keyColumn: string, columns: readonly string[]): PublishedBlock | undefined {
  const { min_value: first, max_value: last } = metaOf(group, keyColumn)?.statistics ?? {};
  if (typeof first !== 'string' || typeof last !== 'string') return undefined;
  const places: number[] = [];
  let previousEnd = 0;
  for (const column of columns) {
    const meta = metaOf(group, column);
    if (!meta) return undefined;
    const size = Number(meta.total_compressed_size);
    // Counted from the end of the column before it, which keeps the numbers short.
    places.push(dataStartOf(meta) - previousEnd, size);
    previousEnd = dataStartOf(meta) + size;
  }
  return [Number(group.num_rows), first, last, ...places];
}

/** The place of every block, or undefined when the file has a column that is not a plain value. */
export function describeSourcePart(
  { url, byteLength }: { url: string; byteLength: number },
  meta: FileMetaData,
  keyColumn: string,
  columns: readonly string[]
): PublishedPart | undefined {
  const [firstGroup] = meta.row_groups;
  if (!firstGroup) return undefined;
  const described = columns.flatMap((column): PublishedColumn[] => {
    const schema = meta.schema.find(({ name, num_children }) => name === column && !num_children);
    const chunk = metaOf(firstGroup, column);
    return schema && chunk ? [{ schema, codec: chunk.codec }] : [];
  });
  const blocks = meta.row_groups.flatMap((group) => {
    const block = describeBlock(group, keyColumn, columns);
    return block ? [block] : [];
  });
  if (described.length !== columns.length || blocks.length !== meta.row_groups.length) return undefined;
  if (meta.row_groups.some((group) => columns.some((column, i) => metaOf(group, column)?.codec !== described[i].codec))) return undefined;
  return { url, byteLength, version: meta.version, columns: described, blocks };
}

/** Whether a key is in one block, or in a few neighbors, and a block is small enough for a page. */
export function canReadFromSource(parts: readonly PublishedPart[], keysAsWritten = false): boolean {
  const blocks = parts.flatMap((part) => part.blocks);
  if (blocks.length === 0) return false;
  const inOrder = blocks.every(([, first, last], i) => first <= last && (i === 0 || blocks[i - 1][2] <= first));
  // Most pages look keys up in lower case.
  const lowerCase = keysAsWritten || blocks.every(([, first, last]) => first === first.toLowerCase() && last === last.toLowerCase());
  const bytes = blocks.reduce((sum, [, , , ...places]) => sum + places.reduce((all, n, i) => (i % 2 === 1 ? all + n : all), 0), 0);
  return inOrder && lowerCase && bytes / blocks.length <= MAX_BLOCK_BYTES;
}

/** The part of the file's own index that a read of these columns needs. */
export function sourcePartMeta(part: PublishedPart, keyColumn: string): FileMetaData {
  const names = part.columns.map(({ schema }) => schema.name);
  const rowGroups = part.blocks.map(([rows, first, last, ...places]): RowGroup => {
    let previousEnd = 0;
    const columns = part.columns.map(({ schema, codec }, i) => {
      const start = previousEnd + places[2 * i];
      const size = places[2 * i + 1];
      previousEnd = start + size;
      if (!schema.type) throw new Error(`No type for ${schema.name}`);
      const meta_data: ColumnMeta = {
        type: schema.type,
        encodings: [],
        path_in_schema: [schema.name],
        codec,
        num_values: BigInt(rows),
        total_uncompressed_size: BigInt(0),
        total_compressed_size: BigInt(size),
        data_page_offset: BigInt(start),
        statistics: schema.name === keyColumn ? { min_value: first, max_value: last } : undefined,
      };
      return { file_offset: BigInt(0), meta_data };
    });
    return { columns, total_byte_size: BigInt(0), num_rows: BigInt(rows) };
  });
  return {
    version: part.version,
    schema: [{ name: 'schema', num_children: names.length }, ...part.columns.map(({ schema }) => schema)],
    num_rows: rowGroups.reduce((sum, { num_rows }) => sum + num_rows, BigInt(0)),
    row_groups: rowGroups,
    metadata_length: 0,
  };
}
