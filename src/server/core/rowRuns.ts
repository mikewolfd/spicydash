/**
 * Lets a page read the rows of one key straight from a source table that keeps them together, though
 * its keys are in no order. The build publishes where each key's rows start and how many there are;
 * the page then reads the one or two blocks that hold them. The table itself is not copied.
 */
import { asString } from '../../utils/civicPrimitives.ts';
import { loadSiteFile, shardOf } from '../../utils/siteData.ts';
import type { CoverageState } from '../../types/coverage.ts';
import { usesLookupFiles, sourcesOf } from './lookupFiles.ts';
import { openListedParts, openReleaseTableParts, readPartRange, scanReleaseTable } from './parquetSlice.ts';
import type { ExtendedManifestView } from './parquetSlice.ts';
import type { PublishedPart } from './sourceBlocks.ts';

export interface RunTable {
  table: string;
  keyColumn: string;
  columns: string[];
}

/** The first row and the number of rows. */
export type RowRun = [start: number, count: number];

export interface PublishedRuns {
  /** Addresses of the source files. A new version of a table has new ones. */
  sources: string[];
  files: number;
  parts: PublishedPart[];
}

export const runsIndexOf = ({ table }: Pick<RunTable, 'table'>): string => `row-runs/${table}`;
export const runsFileOf = ({ table }: Pick<RunTable, 'table'>, files: number, key: string): string =>
  `row-runs/${table}/${shardOf(key, files)}`;

/** Collects the runs of a table from its keys, in order. A key that comes back later has no single run. */
export function createRunFinder() {
  const runs = new Map<string, RowRun>();
  const scattered = new Set<string>();
  let row = 0;
  let current = '';
  return {
    runs,
    scattered,
    add(keys: Iterable<unknown>): void {
      for (const raw of keys) {
        const key = asString(raw).toLowerCase();
        const run = runs.get(key);
        if (!run) runs.set(key, [row, 1]);
        else if (key === current) run[1] += 1;
        else scattered.add(key);
        current = key;
        row += 1;
      }
    },
  };
}

export async function findRuns(manifest: ExtendedManifestView, { table, keyColumn }: RunTable) {
  const finder = createRunFinder();
  await scanReleaseTable(manifest, table, [keyColumn], (rows) => finder.add(rows.map((row) => row[keyColumn])));
  return finder;
}

const NONE_LISTED: CoverageState = { state: 'not_loaded', reason: 'This list is not in the current data release.' };

export async function readRowRun(
  manifest: ExtendedManifestView,
  source: RunTable,
  rawKey: string
): Promise<{ rows: Record<string, unknown>[]; coverage: CoverageState }> {
  const { table, keyColumn, columns } = source;
  const key = rawKey.trim().toLowerCase();
  const read = async (parts: Awaited<ReturnType<typeof openReleaseTableParts>>, run: RowRun | undefined) => {
    if (!run) return { rows: [], coverage: { state: 'confirmed_empty' } as const };
    const found = await readPartRange(parts, [keyColumn, ...columns.filter((column) => column !== keyColumn)], run[0], run[0] + run[1]);
    const rows = found.filter((row) => asString(row[keyColumn]).toLowerCase() === key);
    // Rows of another key mean that the list and the source are of two versions.
    return rows.length === run[1] ? { rows, coverage: { state: 'complete', count: rows.length } as const } : { rows: [], coverage: NONE_LISTED };
  };
  if (!usesLookupFiles()) {
    const { runs, scattered } = await findRuns(manifest, source);
    return scattered.has(key) ? { rows: [], coverage: NONE_LISTED } : read(await openReleaseTableParts(manifest, table), runs.get(key));
  }
  const index = await loadSiteFile<PublishedRuns>(runsIndexOf(source));
  const entry = manifest.byTableName[table];
  if (!entry || index.files === 0 || index.sources.join() !== sourcesOf(entry).join()) return { rows: [], coverage: NONE_LISTED };
  const file = await loadSiteFile<Record<string, RowRun>>(runsFileOf(source, index.files, key));
  return read(await openListedParts(table, keyColumn, index.parts), file[key]);
}
