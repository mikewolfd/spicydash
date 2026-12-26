/**
 * Builds the files that pages need and a browser cannot work out by itself: indexes, joins
 * across whole tables, and dashboard findings. Everything else comes from the public Parquet
 * files when a reader opens a page.
 *
 *   npm run data                      builds everything into public/data
 *   npm run data -- topics agencies   builds only these parts
 */
import fs from 'node:fs';
import path from 'node:path';
import { getMultiCatalogData } from '../src/server/graph/graphStore.ts';
import { countDegradedReads } from '../src/server/logger.ts';
import { SiteFiles } from '../src/server/publish/siteFiles.ts';
import { buildSitePages, createPageBuilder } from '../src/server/publish/sitePages.ts';
import { TtlCache } from '../src/utils/ttlCache.ts';
import { holdReleases } from './heldReleases.ts';

const OUT_DIR = path.resolve('public/data');
const only = new Set(process.argv.slice(2));

if (only.size === 0) fs.rmSync(OUT_DIR, { recursive: true, force: true });
TtlCache.keepForWholeRun();
holdReleases();
const startedAt = Date.now();
const failures: string[] = [];
const files = new SiteFiles(OUT_DIR);
const data = await getMultiCatalogData();
if (data.unavailableCatalogs?.length) failures.push(`Catalogs not read: ${data.unavailableCatalogs.join(', ')}`);
await buildSitePages(data, files, createPageBuilder(files, failures), only);

const folders = Object.entries(await files.finish()).sort(([, a], [, b]) => b.bytes - a.bytes);
for (const [folder, { files: count, bytes, largest }] of folders) {
  console.log(`${folder}: ${count} files, ${(bytes / 1e6).toFixed(1)} MB, largest ${(largest / 1e3).toFixed(0)} KB`);
}
const memory = process.resourceUsage().maxRSS / 1e6;
console.log(`Built in ${((Date.now() - startedAt) / 1000).toFixed(0)} s with ${memory.toFixed(1)} GB of memory`);
for (const [source, count] of Object.entries(countDegradedReads())) failures.push(`Read failed ${count} times: ${source}`);
if (failures.length > 0) {
  console.error(`Not complete:\n${failures.join('\n')}`);
  process.exitCode = 1;
}
