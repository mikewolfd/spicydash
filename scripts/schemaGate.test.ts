import assert from 'node:assert/strict';
import test from 'node:test';
import { checkSites, type CatalogTableEntry } from './check-schemas.ts';
import { scanColumnSites } from './schemaCallSites.ts';

const file = (relPath: string, ...code: string[]) => ({ relPath, content: `${code.join('\n')}\n` });

const EXPLORER = file(
  'src/server/explorers/gao.ts',
  `import { readExplorerSliceRows, readFullTableColumns, readRowsByRowGroupKey } from '../core.ts';`,
  `import { SHARED_COLS } from './cols.ts';`,
  `const COLS = ['report_id', ...SHARED_COLS] as const;`,
  `export async function build(manifest: M, wide: boolean) {`,
  `  const rows = await readExplorerSliceRows(manifest, 'gao_reports', COLS, 100);`,
  `  const full = await readFullTableColumns(manifest, 'gao_topics', wide ? ['a', 'b'] : ['a']);`,
  `  const byKey = await readRowsByRowGroupKey(manifest, 'bill_actions', 'bill_id', ['1'], ['action_date']);`,
  `  return [rows, full, byKey];`,
  `}`
);
const COLS = file('src/server/explorers/cols.ts', `export const SHARED_COLS = ['title', 'published'];`);

test('schema scan reads constants, imports, spreads, choices and key columns', () => {
  const { sites, unresolved } = scanColumnSites([EXPLORER, COLS]);
  assert.deepEqual(unresolved, []);
  assert.deepEqual(
    sites.map((s) => [s.tableName, s.columns]),
    [
      ['gao_topics', ['a', 'b']],
      ['gao_topics', ['a']],
      ['bill_actions', ['action_date', 'bill_id']],
      ['gao_reports', ['report_id', 'title', 'published']],
    ]
  );
});

test('schema scan follows wrappers, context.read and looped registries to the real names', () => {
  const { sites, unresolved } = scanColumnSites([
    file(
      'src/server/a.ts',
      `import { readBoundedParquetSlice } from './core.ts';`,
      `import { REGISTRY, ORDER } from './registry.ts';`,
      `const read = (table: string, cols: string[]) => readBoundedParquetSlice(manifest, table, cols);`,
      `export const one = () => read('sam_entities', ['uei']);`,
      `const streams = ORDER.map((id) => REGISTRY[id]);`,
      `export const all = () => streams.map((stream) => readBoundedParquetSlice(manifest, stream.table, stream.columns));`,
      `export const ctx = { read: async (table: string, columns: string[]) => readBoundedParquetSlice(manifest, table, columns) };`
    ),
    file('src/server/registry.ts', `const votes = { table: 'votes', columns: ['vote_id'] };\nexport const ORDER = ['votes'];\nexport const REGISTRY = { votes };`),
    file('src/server/b.ts', `export const build = async (ctx: Ctx) => ctx.read('oira_meetings', ['rin']);`),
    file('src/server/c.ts', `export const build = async ({ read }: Ctx) => read('fcc_filings', ['docket']);`),
  ]);
  assert.deepEqual(unresolved, []);
  assert.deepEqual(
    sites.map((s) => `${s.file} ${s.tableName} ${s.columns.join()}`).sort(),
    ['src/server/a.ts sam_entities uei', 'src/server/a.ts votes vote_id', 'src/server/b.ts oira_meetings rin', 'src/server/c.ts fcc_filings docket']
  );
});

test('schema scan reports a request it cannot read instead of leaving it out', () => {
  const { sites, unresolved } = scanColumnSites([
    file(
      'src/server/a.ts',
      `export const a = (m: M) => readManifestParquet(m, 'votes', pickColumns());`,
      `export const b = (m: M) => readManifestParquet(m, tableFor(m), ['id']);`
    ),
  ]);
  assert.deepEqual(sites, []);
  assert.deepEqual(unresolved.map((u) => u.line), [1, 2]);
});

test('schema gate fails on a renamed column, a missing table and an unclear catalog', async () => {
  const entry = (catalog: CatalogTableEntry['catalog']): CatalogTableEntry => ({ catalog, files: [] });
  const tables = new Map<string, CatalogTableEntry[]>([
    ['gao_reports', [entry('spicygov')]],
    ['gao_topics', [entry('spicyentities'), entry('refspec')]],
  ]);
  const { sites } = scanColumnSites([EXPLORER, COLS]);
  const { failures } = await checkSites(sites, tables, async () => new Set(['report_id', 'title', 'published_on']));
  assert.equal(failures.length, 4, failures.join('\n'));
  assert.match(failures.join('\n'), /gao_reports missing top-level column\(s\): \[published\]/);
  assert.match(failures.join('\n'), /"bill_actions" not found in any catalog/);
  assert.match(failures.join('\n'), /"gao_topics" is in spicyentities and refspec/);

  const wrongCatalog = scanColumnSites([file('src/server/a.ts', `export const a = () => readManifestParquet(refspecMan, 'gao_reports', ['report_id']);`)]);
  const second = await checkSites(wrongCatalog.sites, tables, async () => new Set(['report_id']));
  assert.match(second.failures[0], /not in the refspec catalog/);

  const good = scanColumnSites([file('src/server/a.ts', `export const a = () => readManifestParquet(manifest, 'gao_reports', ['report_id']);`)]);
  assert.deepEqual((await checkSites(good.sites, tables, async () => new Set(['report_id']))).failures, []);
});
