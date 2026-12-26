/**
 * Live Parquet Schema Verification Gate (`npm run check:schemas`).
 *
 * Finds every column request in `src/` (scripts/schemaCallSites.ts) and checks that
 * each column exists as a TOP-LEVEL column in the live Parquet footer of its table,
 * in every file of the table, across the four catalogs (`spicygov`, `spicyentities`,
 * `refspec`, `congressional-tech`).
 *
 * A request whose table or columns cannot be read from the code fails the gate.
 *
 * It also compares the joins that src/utils/ddkBridge.ts keeps a copy of with the joins
 * the live catalog publishes.
 *
 * Usage:
 *   npm run check:schemas
 *   npm run check:schemas -- --list     (print every request that is checked)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { asyncBufferFromUrl, parquetMetadataAsync, parquetSchema } from 'hyparquet';
import {
  DDK_FEDERATION_POINTER_URL,
  REFSPEC_POINTER_URL,
  SPICYENTITIES_POINTER_URL,
  SPICYGOV_POINTER_URL,
} from '../src/config/catalogUrls.ts';
import { getCatalogManifest } from '../src/server/manifestService.ts';
import type { CatalogRelationship } from '../src/types/catalog.ts';
import * as ddkBridge from '../src/utils/ddkBridge.ts';
import { ddkFetchJson } from '../src/utils/ddkFetch.ts';
import { parseFederationRecordGraph } from '../src/utils/federationGraph.ts';
import {
  assertAllowedParquetUrl,
  resilientParquetFetch,
} from '../src/utils/parquetRangeReader.ts';
import { buildRepoGraph, isCodeFile, isTestFile } from './dagShared.ts';
import { holdReleases } from './heldReleases.ts';
import { countReadCalls, scanColumnSites, type ColumnSite } from './schemaCallSites.ts';

export type CatalogName = 'spicygov' | 'spicyentities' | 'refspec' | 'congressional-tech';

export interface CatalogTableEntry {
  catalog: CatalogName;
  /** Every data file of the table. */
  files: Array<{ url: string; byteLength?: number }>;
}

/** The catalog a request names through its manifest argument, or null when it does not say. */
export function catalogOf(manifestText: string): CatalogName | null {
  if (/entit/i.test(manifestText)) return 'spicyentities';
  if (/refspec|refMan/i.test(manifestText)) return 'refspec';
  if (/congressional|congMan/i.test(manifestText)) return 'congressional-tech';
  if (/spicygov|govMan/i.test(manifestText)) return 'spicygov';
  return null;
}

/** Picks the table a request reads, or says why that is not clear. */
export function bindSite(
  site: ColumnSite,
  tables: Map<string, CatalogTableEntry[]>
): { entry: CatalogTableEntry } | { problem: string } {
  const candidates = tables.get(site.tableName) ?? [];
  const named = catalogOf(site.manifestText);
  if (candidates.length === 0) return { problem: `table "${site.tableName}" not found in any catalog` };
  if (named) {
    const entry = candidates.find((c) => c.catalog === named);
    return entry ? { entry } : { problem: `table "${site.tableName}" is not in the ${named} catalog the code names` };
  }
  // Without a named catalog the server passes the main manifest, which is spicygov.
  const entry = candidates.find((c) => c.catalog === 'spicygov') ?? (candidates.length === 1 ? candidates[0] : null);
  return entry
    ? { entry }
    : { problem: `table "${site.tableName}" is in ${candidates.map((c) => c.catalog).join(' and ')}; the code does not say which` };
}

export function missingColumns(site: ColumnSite, actual: ReadonlySet<string>): string[] {
  return site.columns.filter((c) => !actual.has(c));
}

async function fetchFileColumns(entry: { url: string; byteLength?: number }): Promise<Set<string>> {
  assertAllowedParquetUrl(entry.url);
  const file = await asyncBufferFromUrl({
    url: entry.url,
    byteLength: entry.byteLength,
    fetch: (input, init) =>
      resilientParquetFetch(input, init, {
        retries: 3,
        timeoutMs: 30_000,
      }),
  });
  const meta = await parquetMetadataAsync(file);
  const schema = parquetSchema(meta);
  const topLevel = new Set<string>();
  for (const child of schema.children) {
    if (child.element?.name) {
      topLevel.add(child.element.name);
    }
  }
  return topLevel;
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(runners);
  return results;
}

/** Columns that every file of the table has. */
async function fetchTableColumns(entry: CatalogTableEntry): Promise<Set<string>> {
  const perFile = await Promise.all(entry.files.map(fetchFileColumns));
  return new Set([...perFile[0]].filter((c) => perFile.every((cols) => cols.has(c))));
}

async function loadCongressionalTechTables(): Promise<Map<string, CatalogTableEntry>> {
  const options = { timeoutMs: 30_000, retries: 3 };
  const pointer = await ddkFetchJson<{ release_id?: string; federation?: { url?: string } }>(
    DDK_FEDERATION_POINTER_URL,
    options
  );
  if (!pointer.federation?.url) throw new Error('The federation pointer has no federation.url');
  const manifest = await ddkFetchJson<{ graph?: { url?: string } }>(pointer.federation.url, options);
  if (!manifest.graph?.url) throw new Error('The federation manifest has no graph.url');
  const graph = parseFederationRecordGraph(
    manifest,
    await ddkFetchJson<Record<string, unknown>>(manifest.graph.url, options),
    pointer.release_id || 'live'
  );
  const out = new Map<string, CatalogTableEntry>();
  for (const node of graph.nodes) {
    if (node.catalogId === 'congressional-tech' && node.location) {
      out.set(node.alias, { catalog: 'congressional-tech', files: [{ url: node.location }] });
    }
  }
  return out;
}

async function loadTableIndex(): Promise<Map<string, CatalogTableEntry[]>> {
  holdReleases();
  const pointers: Array<[CatalogName, string]> = [
    ['spicygov', SPICYGOV_POINTER_URL],
    ['spicyentities', SPICYENTITIES_POINTER_URL],
    ['refspec', REFSPEC_POINTER_URL],
  ];
  const index = new Map<string, CatalogTableEntry[]>();
  const add = (table: string, entry: CatalogTableEntry) => index.set(table, [...(index.get(table) ?? []), entry]);
  const [manifests, congressional] = await Promise.all([
    Promise.all(pointers.map(async ([catalog, url]) => ({ catalog, manifest: await getCatalogManifest(url) }))),
    loadCongressionalTechTables(),
  ]);
  for (const { catalog, manifest } of manifests) {
    for (const [table, meta] of Object.entries(manifest.byTableName)) {
      if (meta.url) add(table, { catalog, files: meta.parts?.length ? meta.parts : [meta] });
    }
  }
  for (const [table, entry] of congressional) add(table, entry);
  return index;
}

/** Column names asked for by each live site, checked against `columnsOf` its table. */
export async function checkSites(
  sites: ColumnSite[],
  tables: Map<string, CatalogTableEntry[]>,
  columnsOf: (entry: CatalogTableEntry) => Promise<ReadonlySet<string>>
): Promise<{ failures: string[]; tablesChecked: number }> {
  const failures: string[] = [];
  const bound = sites.flatMap((site) => {
    const result = bindSite(site, tables);
    if ('entry' in result) return [{ site, entry: result.entry }];
    failures.push(`${site.file}:${site.line} (${site.fnName}) ${result.problem}`);
    return [];
  });
  const entries = [...new Set(bound.map((b) => b.entry))];
  const schemas = new Map<CatalogTableEntry, ReadonlySet<string>>();
  await runWithConcurrency(entries, 6, async (entry) => {
    schemas.set(entry, await columnsOf(entry));
  });
  for (const { site, entry } of bound) {
    const missing = missingColumns(site, schemas.get(entry) ?? new Set());
    if (missing.length > 0) {
      failures.push(
        `${site.file}:${site.line} (${site.fnName}) ${entry.catalog}::${site.tableName} missing top-level column(s): [${missing.join(', ')}]`
      );
    }
  }
  return { failures, tablesChecked: entries.length };
}

/** Copied joins that the catalog no longer publishes, or publishes with other fields. */
export function findStaleJoins(copied: readonly CatalogRelationship[], live: readonly CatalogRelationship[]): string[] {
  if (copied.length === 0) return ['The copied join list is missing or empty, so nothing could be compared'];
  if (live.length === 0) return ['The live catalog lists no joins, so nothing could be compared'];
  const describe = (r: CatalogRelationship) =>
    `${r.sourceTable}(${r.sourceFields.join(', ')}) -> ${r.targetTable}(${r.targetFields.join(', ')}) [${r.resolution}]`;
  return copied.flatMap((r) => {
    if (live.some((l) => describe(l) === describe(r))) return [];
    const nearest = live.filter((l) => l.sourceTable === r.sourceTable && l.targetTable === r.targetTable).map(describe);
    return [`Copied join ${describe(r)} is not in the live catalog, which has ${nearest.join(' and ') || 'no join between these tables'}`];
  });
}

/** The copy in ddkBridge.ts. Empty, and so a failure, while that module does not export it. */
function copiedJoins(): readonly CatalogRelationship[] {
  const module: { FALLBACK_CATALOG_RELATIONSHIPS?: CatalogRelationship[]; fetchLiveCatalogGraph: unknown } = ddkBridge;
  return module.FALLBACK_CATALOG_RELATIONSHIPS ?? [];
}

async function runSchemaGateCli(): Promise<void> {
  const graph = buildRepoGraph(process.cwd());
  const files = graph.files.filter(
    (f) => f.relPath.startsWith('src/') && isCodeFile(f.relPath) && !isTestFile(f.relPath)
  );
  const { sites, unresolved } = scanColumnSites(files);
  console.log(
    `Schema gate: ${countReadCalls(files)} read calls in ${files.length} files ask for columns at ${sites.length} places; ${unresolved.length} cannot be read.`
  );
  if (process.argv.includes('--list')) {
    for (const s of sites) console.log(`  ${s.file}:${s.line} ${s.tableName} [${s.columns.join(', ')}]`);
  }
  if (sites.length === 0) throw new Error('No column request found; the scanner no longer matches the code');

  const { failures, tablesChecked } = await checkSites(sites, await loadTableIndex(), fetchTableColumns);
  for (const u of unresolved) {
    failures.push(`${u.file}:${u.line} (${u.fnName}) table or columns cannot be checked: ${u.detail}`);
  }
  const copied = copiedJoins();
  failures.push(...findStaleJoins(copied, (await ddkBridge.fetchLiveCatalogGraph()).relationships));
  if (failures.length > 0) {
    console.error(`\nSchema gate FAILED: ${failures.length} violation(s):`);
    for (const f of failures) console.error(`  [FAIL] ${f}`);
    process.exit(1);
  }
  console.log(`Schema gate PASSED: ${sites.length} requests match ${tablesChecked} live tables; ${copied.length} copied joins match the catalog.`);
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  void runSchemaGateCli().catch((err) => {
    console.error('Schema gate crashed:', err);
    process.exit(1);
  });
}
