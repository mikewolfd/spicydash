/**
 * Reads the rows that belong to one record. A page never needs the rest of a table, so these
 * read one small file from the build, and the source itself only when there is none of the
 * version that the page reads. Tables read here must also be in LOOKUP_TABLES (src/server/publish).
 */
import type { CoverageState } from '../../types/coverage.ts';
import { formatIsoDate } from '../../utils/civicPrimitives.ts';
import { findLookup, lookupKeysOf, readLookupRows, type FiledTable, type LookupTable } from '../core/lookupFiles.ts';
import { readBoundedParquetSlice, readFullTableColumns, readRowsByRowGroupKey } from '../core/parquetSlice.ts';
import { logDegradedRead } from '../logger.ts';
import { getLiveManifest } from '../manifestService.ts';
import { groupRows, type RawDossierRow } from './dossierHelpers.ts';

export interface KeyedRows {
  rows: RawDossierRow[];
  coverage: CoverageState;
}

const UNREAD: CoverageState = { state: 'failed', reason: 'This source could not be read right now.' };

/** Rows of a large table. Without a lookup it reads only the parts of the table that can hold the keys. */
export async function readKeyedRows(source: LookupTable, keys: string[]): Promise<KeyedRows> {
  const { shape } = source;
  try {
    const manifest = await getLiveManifest();
    const published = shape?.columns ?? source.columns;
    const lookup = shape || source.onlyFromLookup ? await findLookup(manifest.byTableName[source.table], source.table, source.keyColumn, published) : undefined;
    const wanted = new Set(keys.map((key) => key.trim().toLowerCase()).filter(Boolean));
    const shaped = lookup && (await readLookupRows(lookup, wanted, published));
    if (shaped) return { rows: shaped, coverage: { state: 'complete', count: shaped.length, totalRows: lookup.totalRows } };
    if (source.onlyFromLookup) {
      return { rows: [], coverage: { state: 'not_loaded', reason: 'This list is not in the current data release.' } };
    }
    const { rows, coverage } = await readRowsByRowGroupKey<RawDossierRow>(
      manifest,
      source.table,
      source.keyColumn,
      keys,
      source.columns
    );
    return { rows: shape ? rows.map(shape.of) : rows, coverage };
  } catch (err) {
    logDegradedRead('keyedReads', source.table, err);
    return { rows: [], coverage: UNREAD };
  }
}

/** The rows of a `FiledTable` that the build files, with what pages say about the whole table. */
export async function readTableToFile<Summary>(
  source: FiledTable<Summary>
): Promise<KeyedRows & { summary: Summary | undefined }> {
  const { lastRows, newestBy, summarize } = source;
  const manifest = await getLiveManifest();
  const { rows, coverage } = lastRows
    ? await readBoundedParquetSlice(manifest, source.table, source.columns, lastRows, lastRows, { fromHead: false })
    : await readFullTableColumns<RawDossierRow>(manifest, source.table, source.columns);
  const ordered = newestBy ? [...rows].sort((a, b) => formatIsoDate(b[newestBy]).localeCompare(formatIsoDate(a[newestBy]))) : rows;
  return { rows: ordered, coverage, summary: summarize?.(rows) };
}

/** Rows of a table that is small enough to read whole when there is no lookup. */
export async function readFiledRows<Summary = undefined>(
  source: FiledTable<Summary>,
  keys: readonly string[]
): Promise<KeyedRows & { summary: Summary | undefined }> {
  const { table, keyColumn, columns } = source;
  const wanted = new Set(keys.map((key) => key.trim().toLowerCase()).filter(Boolean));
  try {
    const entry = (await getLiveManifest()).byTableName[table];
    if (!entry?.url) {
      const reason = 'This source is not in the current data release.';
      return { rows: [], coverage: { state: 'not_loaded', reason }, summary: undefined };
    }
    const lookup = await findLookup(entry, table, keyColumn, columns);
    const filed = lookup?.coverage && (await readLookupRows(lookup, wanted, columns));
    if (filed) return { rows: filed, coverage: lookup.coverage!, summary: lookup.summary as Summary | undefined };
    const { rows, coverage, summary } = await readTableToFile(source);
    const groups = groupRows(rows, (row) => [...lookupKeysOf(source, row)].filter((key) => wanted.has(key)));
    return { rows: [...wanted].flatMap((key) => groups.get(key) ?? []), coverage, summary };
  } catch (err) {
    logDegradedRead('keyedReads', table, err);
    return { rows: [], coverage: UNREAD, summary: undefined };
  }
}
