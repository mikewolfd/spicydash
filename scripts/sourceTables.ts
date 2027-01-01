/**
 * Reads the source tables for the gates, without any of the server's read helpers.
 *
 * The data gates compare what the server shows with the source. If both sides used the
 * same helper, a helper that loses rows would be wrong on both sides and nobody would
 * notice. This module finds the release manifest itself, opens every file of a table
 * itself, reads every row of the asked columns, and checks the count against the file
 * footers.
 */
import { asyncBufferFromUrl, parquetMetadataAsync, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import {
  DDK_ALLOWED_CATALOG_HOST,
  releaseManifestKey,
  REFSPEC_POINTER_URL,
  SPICYENTITIES_POINTER_URL,
  SPICYGOV_POINTER_URL,
} from '../src/config/catalogUrls.ts';
import { ddkFetchJsonWithMeta } from '../src/utils/ddkFetch.ts';
import { resilientParquetFetch } from '../src/utils/parquetRangeReader.ts';
import { heldReleaseOf } from './heldReleases.ts';

export type SourceCatalogName = 'spicygov' | 'spicyentities' | 'refspec';
export type SourceRow = Record<string, unknown>;

interface SourceFile {
  url: string;
  rows: number;
  size: number;
}

const POINTERS: Record<SourceCatalogName, string> = {
  spicygov: SPICYGOV_POINTER_URL,
  spicyentities: SPICYENTITIES_POINTER_URL,
  refspec: REFSPEC_POINTER_URL,
};

const FETCH_OPTIONS = { timeoutMs: 45_000, retries: 3 };
/** Rows decoded at a time, so a wide table does not have to fit in memory at once. */
const BATCH_ROWS = 100_000;

export interface SourceTables {
  releaseId: string;
  asOf?: string;
  hasTable(table: string): boolean;
  rowCount(table: string): number;
  /**
   * Calls `visit` for every row of the table. Returns the number of rows read, which
   * always equals the count in the file footers and in the manifest; anything else throws.
   */
  scan(table: string, columns: string[], visit: (row: SourceRow) => void): Promise<number>;
  /** All rows that `keep` accepts. */
  select(table: string, columns: string[], keep: (row: SourceRow) => boolean): Promise<SourceRow[]>;
}

export async function openSourceTables(catalog: SourceCatalogName = 'spicygov'): Promise<SourceTables> {
  const held = heldReleaseOf(POINTERS[catalog]);
  const { data: pointer, lastModified: ptrLastMod } = held
    ? {
        data: {
          release_id: held,
          release_manifest: { remote_key: releaseManifestKey(POINTERS[catalog], held) },
        } as {
          release_id?: string;
          published_at?: string;
          created_at?: string;
          release_manifest?: { remote_key?: string };
        },
        lastModified: null,
      }
    : await ddkFetchJsonWithMeta<{
        release_id?: string;
        published_at?: string;
        created_at?: string;
        release_manifest?: { remote_key?: string };
      }>(POINTERS[catalog], FETCH_OPTIONS);
  const key = pointer.release_manifest?.remote_key;
  if (!key) throw new Error(`The ${catalog} pointer names no release manifest`);
  const { data: manifest, lastModified: manLastMod } = await ddkFetchJsonWithMeta<{
    published_at?: string;
    created_at?: string;
    logical_tables?: Array<{ table_name: string; members?: Array<{ url: string; rows?: number; size?: number }> }>;
  }>(`https://${DDK_ALLOWED_CATALOG_HOST}/${key.replace(/^\/+/, '')}`, FETCH_OPTIONS);
  const rawAsOf =
    manifest.published_at ||
    manifest.created_at ||
    pointer.published_at ||
    pointer.created_at ||
    manLastMod ||
    ptrLastMod ||
    '';
  const asOfTime = rawAsOf ? Date.parse(rawAsOf) : Number.NaN;
  const asOf = Number.isNaN(asOfTime) ? '' : new Date(asOfTime).toISOString().slice(0, 10);

  const tables = new Map<string, SourceFile[]>();
  for (const t of manifest.logical_tables ?? []) {
    tables.set(t.table_name, (t.members ?? []).map((m) => ({ url: m.url, rows: Number(m.rows), size: Number(m.size) })));
  }
  const filesOf = (table: string): SourceFile[] => {
    const files = tables.get(table);
    if (!files || files.length === 0) throw new Error(`The ${catalog} release has no table "${table}"`);
    return files;
  };
  const hasTable = (table: string): boolean => (tables.get(table)?.length ?? 0) > 0;
  const rowCount = (table: string) => filesOf(table).reduce((sum, f) => sum + f.rows, 0);

  const scan: SourceTables['scan'] = async (table, columns, visit) => {
    let seen = 0;
    for (const source of filesOf(table)) {
      const file = await asyncBufferFromUrl({
        url: source.url,
        byteLength: Number.isFinite(source.size) ? source.size : undefined,
        fetch: (input, init) => resilientParquetFetch(input, init, FETCH_OPTIONS),
      });
      const metadata = await parquetMetadataAsync(file);
      // Earlier RMA releases report the crop year without the settlement flag.
      const selected = table === 'usda_rma_county_year_summary' && !metadata.schema.some((f) => f.name === 'is_settled_crop_year')
        ? columns.filter((c) => c !== 'is_settled_crop_year') : columns;
      const total = Number(metadata.num_rows);
      for (let rowStart = 0; rowStart < total; rowStart += BATCH_ROWS) {
        const rowEnd = Math.min(total, rowStart + BATCH_ROWS);
        const rows = await parquetReadObjects({ file, metadata, compressors, columns: selected, rowStart, rowEnd });
        for (const row of rows) visit(row);
        seen += rows.length;
      }
    }
    if (seen !== rowCount(table)) {
      throw new Error(`Read ${seen} rows of ${table}, but the release says ${rowCount(table)}`);
    }
    return seen;
  };

  return {
    releaseId: held ?? pointer.release_id ?? '',
    ...(asOf ? { asOf } : {}),
    hasTable,
    rowCount,
    scan,
    select: async (table, columns, keep) => {
      const kept: SourceRow[] = [];
      await scan(table, columns, (row) => {
        if (keep(row)) kept.push(row);
      });
      return kept;
    },
  };
}
