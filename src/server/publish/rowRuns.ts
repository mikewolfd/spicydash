/** Lists where each key's rows are in the source tables that pages read by position (see core/rowRuns.ts). */
import { sourcesOf } from '../core/lookupFiles.ts';
import { openReleaseTableParts } from '../core/parquetSlice.ts';
import { findRuns, runsFileOf, runsIndexOf, type PublishedRuns, type RowRun, type RunTable } from '../core/rowRuns.ts';
import { describeSourcePart } from '../core/sourceBlocks.ts';
import type { CatalogManifestCache } from '../manifestService.ts';
import type { SiteFiles } from './siteFiles.ts';

const RUNS_IN_A_FILE = 400;

export async function buildRowRuns(files: SiteFiles, manifest: CatalogManifestCache, source: RunTable): Promise<void> {
  const { table, keyColumn, columns } = source;
  const sources = sourcesOf(manifest.byTableName[table]);
  const opened = await openReleaseTableParts(manifest, table);
  const parts = opened.flatMap(
    ({ file, meta }, i) => describeSourcePart({ url: sources[i], byteLength: file.byteLength }, meta, keyColumn, [keyColumn, ...columns]) ?? []
  );
  const { runs, scattered } = await findRuns(manifest, source);
  const isReadable = parts.length === opened.length;
  if (!isReadable || scattered.size > 0) {
    console.log(`[publish] ${table}: ${isReadable ? `${scattered.size} keys do not have their rows together` : 'its blocks cannot be listed'}, so pages do not show their rows`);
  }
  const together = [...runs].filter(([key]) => !scattered.has(key));
  const count = isReadable ? Math.ceil(together.length / RUNS_IN_A_FILE) : 0;
  const contents = new Map<string, Record<string, RowRun>>();
  for (let n = 0; n < count; n++) contents.set(`row-runs/${table}/${n.toString(16).padStart(4, '0')}`, {});
  if (count > 0) for (const [key, run] of together) contents.get(runsFileOf(source, count, key))![key] = run;
  for (const [name, content] of contents) await files.addPage(name, content);
  const index: PublishedRuns = { sources, files: count, parts: isReadable ? parts : [] };
  await files.addPage(runsIndexOf(source), index);
}
