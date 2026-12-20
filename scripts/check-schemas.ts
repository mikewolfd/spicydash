/**
 * Live Parquet Schema Verification Gate (`npm run check:schemas`).
 *
 * Scans non-test server source files under `src/server/` for Parquet column-request
 * call sites and verifies every requested column exists as a TOP-LEVEL column
 * (`parquetSchema(meta).children`) in the live Parquet footer across the four
 * DDK catalogs (`spicygov`, `spicyentities`, `refspec`, `congressional-tech`).
 *
 * Uses a comment/string-aware balanced scanner (compatible with TypeScript 7,
 * which no longer ships the legacy JS AST API). Zero allowlists.
 */
import fs from 'node:fs';
import path from 'node:path';
import { asyncBufferFromUrl, parquetMetadataAsync, parquetSchema } from 'hyparquet';
import {
  DDK_FEDERATION_POINTER_URL,
  REFSPEC_POINTER_URL,
  SPICYENTITIES_POINTER_URL,
  SPICYGOV_POINTER_URL,
} from '../src/config/catalogUrls.ts';
import {
  getCatalogManifest,
  type CatalogManifestCache,
} from '../src/server/manifestService.ts';
import { ddkFetchJson } from '../src/utils/ddkFetch.ts';
import { parseFederationRecordGraph } from '../src/utils/federationGraph.ts';
import {
  assertAllowedParquetUrl,
  resilientParquetFetch,
} from '../src/utils/parquetRangeReader.ts';

interface ColumnSite {
  file: string;
  line: number;
  fnName: string;
  tableName: string;
  columns: string[];
  catalogHint?: 'spicygov' | 'spicyentities' | 'refspec' | 'congressional-tech';
}

interface CatalogTableEntry {
  catalog: 'spicygov' | 'spicyentities' | 'refspec' | 'congressional-tech';
  url: string;
  byteLength?: number;
}

const CALL_ARG_PATTERNS: Record<string, { tableIdx: number; colsIdx: number }> = {
  readBoundedParquetSlice: { tableIdx: 1, colsIdx: 2 },
  readFilteredReleaseTable: { tableIdx: 1, colsIdx: 2 },
  readParquetTable: { tableIdx: 1, colsIdx: 2 },
  readManifestParquet: { tableIdx: 1, colsIdx: 2 },
  scanCatalogTable: { tableIdx: 1, colsIdx: 2 },
  readCachedDossierSlice: { tableIdx: 0, colsIdx: 1 },
  read: { tableIdx: 0, colsIdx: 1 },
};

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

function skipStringOrComment(src: string, idx: number): number {
  const ch = src[idx];
  const next = src[idx + 1];
  if (ch === '/' && next === '/') {
    let i = idx + 2;
    while (i < src.length && src[i] !== '\n') i++;
    return i;
  }
  if (ch === '/' && next === '*') {
    let i = idx + 2;
    while (i + 1 < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
    return Math.min(src.length, i + 2);
  }
  if (ch === "'" || ch === '"' || ch === '`') {
    let i = idx + 1;
    while (i < src.length) {
      if (src[i] === '\\') {
        i += 2;
        continue;
      }
      if (src[i] === ch) return i + 1;
      i++;
    }
    return src.length;
  }
  return idx;
}

function splitTopLevelArgs(argsText: string): string[] {
  const args: string[] = [];
  let depthParen = 0;
  let depthBracket = 0;
  let depthBrace = 0;
  let depthAngle = 0;
  let start = 0;
  let i = 0;

  while (i < argsText.length) {
    const skipped = skipStringOrComment(argsText, i);
    if (skipped !== i) {
      i = skipped;
      continue;
    }
    const ch = argsText[i];
    if (ch === '(') depthParen++;
    else if (ch === ')') depthParen = Math.max(0, depthParen - 1);
    else if (ch === '[') depthBracket++;
    else if (ch === ']') depthBracket = Math.max(0, depthBracket - 1);
    else if (ch === '{') depthBrace++;
    else if (ch === '}') depthBrace = Math.max(0, depthBrace - 1);
    else if (ch === '<') depthAngle++;
    else if (ch === '>' && argsText[i - 1] !== '=') depthAngle = Math.max(0, depthAngle - 1);
    else if (
      ch === ',' &&
      depthParen === 0 &&
      depthBracket === 0 &&
      depthBrace === 0 &&
      depthAngle === 0
    ) {
      args.push(argsText.slice(start, i).trim());
      start = i + 1;
    }
    i++;
  }
  const tail = argsText.slice(start).trim();
  if (tail) args.push(tail);
  return args;
}

function extractStringLiteral(expr: string): string | null {
  const trimmed = expr.trim();
  const m = trimmed.match(/^(['"])([A-Za-z0-9_.-]+)\1$/);
  return m ? m[2] : null;
}

function extractStringArray(expr: string): string[] | null {
  const trimmed = expr.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return null;
  const inner = trimmed.slice(1, -1).trim();
  if (!inner) return [];
  const items = splitTopLevelArgs(inner);
  const cols: string[] = [];
  for (const item of items) {
    const lit = extractStringLiteral(item);
    if (!lit) return null;
    cols.push(lit);
  }
  return cols;
}

function inferCatalogHint(
  manifestExpr: string | undefined
): ColumnSite['catalogHint'] {
  if (!manifestExpr) return undefined;
  if (/entit/i.test(manifestExpr)) return 'spicyentities';
  if (/refspec|refMan/i.test(manifestExpr)) return 'refspec';
  if (/cong|congressional/i.test(manifestExpr)) return 'congressional-tech';
  if (/spicygov|govMan|manifest/i.test(manifestExpr)) return 'spicygov';
  return undefined;
}

function computeSchemaLineNumber(src: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (src[i] === '\n') line++;
  }
  return line;
}

function extractCallSites(filePath: string): ColumnSite[] {
  const src = fs.readFileSync(filePath, 'utf8');
  const rel = path.relative(process.cwd(), filePath);
  const sites: ColumnSite[] = [];
  const fnNames = Object.keys(CALL_ARG_PATTERNS);
  const fnSet = new Set(fnNames);

  let i = 0;
  while (i < src.length) {
    const skipped = skipStringOrComment(src, i);
    if (skipped !== i) {
      i = skipped;
      continue;
    }

    if (/[A-Za-z_$]/.test(src[i])) {
      const start = i;
      while (i < src.length && /[A-Za-z0-9_$]/.test(src[i])) i++;
      const ident = src.slice(start, i);
      if (!fnSet.has(ident)) continue;
      if (start > 0 && (src[start - 1] === '.' || /[A-Za-z0-9_$]/.test(src[start - 1]))) {
        continue;
      }

      // Skip optional whitespace and generic type args <...>
      let p = i;
      while (p < src.length && /\s/.test(src[p])) p++;
      if (src[p] === '<') {
        let depth = 1;
        p++;
        while (p < src.length && depth > 0) {
          const sk = skipStringOrComment(src, p);
          if (sk !== p) {
            p = sk;
            continue;
          }
          if (src[p] === '<') depth++;
          else if (src[p] === '>') depth--;
          p++;
        }
        while (p < src.length && /\s/.test(src[p])) p++;
      }

      if (src[p] !== '(') continue;

      // Find matching closing paren
      const openIdx = p;
      let depth = 1;
      p++;
      while (p < src.length && depth > 0) {
        const sk = skipStringOrComment(src, p);
        if (sk !== p) {
          p = sk;
          continue;
        }
        if (src[p] === '(') depth++;
        else if (src[p] === ')') depth--;
        p++;
      }
      if (depth !== 0) continue;

      const argsText = src.slice(openIdx + 1, p - 1);
      const args = splitTopLevelArgs(argsText);
      const pat = CALL_ARG_PATTERNS[ident];
      if (args.length <= pat.colsIdx) continue;

      const tableName = extractStringLiteral(args[pat.tableIdx]);
      const columns = extractStringArray(args[pat.colsIdx]);
      if (!tableName || !columns || columns.length === 0) continue;

      sites.push({
        file: rel,
        line: computeSchemaLineNumber(src, start),
        fnName: ident,
        tableName,
        columns,
        catalogHint: pat.tableIdx === 1 ? inferCatalogHint(args[0]) : 'spicygov',
      });
      continue;
    }
    i++;
  }

  return sites;
}

async function fetchTopLevelColumns(entry: CatalogTableEntry): Promise<Set<string>> {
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

async function runSchemaGateCli(): Promise<void> {
  const serverDir = path.join(process.cwd(), 'src', 'server');
  const files = walkTsFiles(serverDir);
  const sites = files.flatMap(extractCallSites);

  console.log(
    `Schema gate: discovered ${sites.length} column-request site(s) across ${files.length} server files.`
  );

  const catalogEntries: {
    name: Exclude<CatalogTableEntry['catalog'], 'congressional-tech'>;
    pointerUrl: string;
  }[] = [
    { name: 'spicygov', pointerUrl: SPICYGOV_POINTER_URL },
    { name: 'spicyentities', pointerUrl: SPICYENTITIES_POINTER_URL },
    { name: 'refspec', pointerUrl: REFSPEC_POINTER_URL },
  ];

  const manifests = new Map<CatalogTableEntry['catalog'], CatalogManifestCache>();
  const fedPromise = (async () => {
    const ptr = await ddkFetchJson<{
      release_id?: string;
      federation?: { url?: string };
    }>(DDK_FEDERATION_POINTER_URL, { timeoutMs: 30_000, retries: 3 });
    if (!ptr.federation?.url) return null;
    const fedManifest = await ddkFetchJson<{ graph?: { url?: string } }>(
      ptr.federation.url,
      { timeoutMs: 30_000, retries: 3 }
    );
    if (!fedManifest.graph?.url) return null;
    const recordGraph = await ddkFetchJson<Record<string, unknown>>(
      fedManifest.graph.url,
      { timeoutMs: 30_000, retries: 3 }
    );
    return parseFederationRecordGraph(
      fedManifest,
      recordGraph,
      ptr.release_id || 'live'
    );
  })();

  const [, fedGraph] = await Promise.all([
    Promise.all(
      catalogEntries.map(async (c) => {
        const man = await getCatalogManifest(c.pointerUrl);
        manifests.set(c.name, man);
      })
    ),
    fedPromise,
  ]);

  const tableIndex = new Map<string, CatalogTableEntry[]>();
  for (const [catalog, man] of manifests.entries()) {
    for (const [tableName, meta] of Object.entries(man.byTableName)) {
      if (!meta.url) continue;
      const list = tableIndex.get(tableName) ?? [];
      list.push({ catalog, url: meta.url, byteLength: meta.byteLength });
      tableIndex.set(tableName, list);
    }
  }
  if (fedGraph) {
    for (const node of fedGraph.nodes) {
      if (node.catalogId !== 'congressional-tech' || !node.location) continue;
      const list = tableIndex.get(node.alias) ?? [];
      list.push({ catalog: 'congressional-tech', url: node.location });
      tableIndex.set(node.alias, list);
    }
  }

  // Deduplicate exact (catalog, tableName, url) entries we actually need to inspect
  const needed = new Map<string, CatalogTableEntry>();
  const siteBindings: { site: ColumnSite; targetKey: string | null }[] = [];

  for (const site of sites) {
    const candidates = tableIndex.get(site.tableName) ?? [];
    let chosen: CatalogTableEntry | undefined;
    if (site.catalogHint) {
      chosen = candidates.find((c) => c.catalog === site.catalogHint);
    }
    if (!chosen && candidates.length > 0) {
      chosen = candidates[0];
    }
    if (!chosen) {
      siteBindings.push({ site, targetKey: null });
      continue;
    }
    const key = `${chosen.catalog}::${site.tableName}`;
    needed.set(key, chosen);
    siteBindings.push({ site, targetKey: key });
  }

  const uniqueTargets = Array.from(needed.entries());
  const schemaByKey = new Map<string, Set<string>>();

  await runWithConcurrency(uniqueTargets, 6, async ([key, entry]) => {
    const cols = await fetchTopLevelColumns(entry);
    schemaByKey.set(key, cols);
  });

  const failures: string[] = [];
  for (const { site, targetKey } of siteBindings) {
    if (!targetKey) {
      failures.push(
        `${site.file}:${site.line} (${site.fnName}) table "${site.tableName}" not found in any catalog`
      );
      continue;
    }
    const actualCols = schemaByKey.get(targetKey);
    if (!actualCols) {
      failures.push(
        `${site.file}:${site.line} (${site.fnName}) failed reading schema for "${targetKey}"`
      );
      continue;
    }
    const missing = site.columns.filter((c) => !actualCols.has(c));
    if (missing.length > 0) {
      failures.push(
        `${site.file}:${site.line} (${site.fnName}) ${targetKey} missing top-level column(s): [${missing.join(', ')}]`
      );
    }
  }

  console.log(
    `Schema gate: checked ${sites.length} site(s) against ${uniqueTargets.length} live Parquet table(s).`
  );

  if (failures.length > 0) {
    console.error(`\nSchema gate FAILED: ${failures.length} violation(s):`);
    for (const f of failures) {
      console.error(`  [FAIL] ${f}`);
    }
    process.exit(1);
  }

  console.log('Schema gate PASSED: all requested columns exist at top level.');
}

void runSchemaGateCli().catch((err) => {
  console.error('Schema gate crashed:', err);
  process.exit(1);
});
