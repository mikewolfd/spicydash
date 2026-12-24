import assert from 'node:assert/strict';
import test from 'node:test';
import { checkSites, findStaleJoins, type CatalogTableEntry } from './check-schemas.ts';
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

test('schema scan reads the topic and download helpers, and reports a table decoded anywhere else', () => {
  const { sites, unresolved } = scanColumnSites([
    file(
      'src/server/a.ts',
      `async function readTableRows(m: M, t: string, columns: string[]) { return parquetReadObjects({ file, columns }); }`,
      `export const a = (m: M) => readTableRows(m, 'bill_committees', ['bill_id']);`,
      `export const b = (url: string) => readParquetFromUrl(url, ['subjects'], 'bill_subjects');`,
      `export const c = () => parquetReadObjects({ file, columns: ['secret'] });`
    ),
  ]);
  assert.deepEqual(sites.map((s) => [s.tableName, ...s.columns]), [['bill_committees', 'bill_id'], ['bill_subjects', 'subjects']]);
  assert.deepEqual(unresolved.map((u) => [u.line, u.fnName]), [[4, 'parquetReadObjects']]);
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

test('schema gate fails when a copied join is gone from the catalog or changed there', () => {
  const join = (sourceTable: string, change: { sourceFields?: string[]; resolution?: string; id?: string } = {}) => ({
    id: 'x', sourceTable, sourceFields: ['bill_id'], targetTable: 'congress_bills', targetFields: ['bill_id'], resolution: 'required', meaning: '', ...change,
  });
  // The copy has its own ids, so only the tables, fields and resolution count.
  assert.deepEqual(findStaleJoins([join('votes')], [join('votes', { id: 'urn:votes' }), join('cbo')]), []);
  assert.match(findStaleJoins([join('votes'), join('gone')], [join('votes')])[0], /gone\(bill_id\).*no join between these tables/);
  assert.match(findStaleJoins([join('votes')], [join('votes', { sourceFields: ['measure_id'] })])[0], /which has votes\(measure_id\)/);
  assert.match(findStaleJoins([join('votes')], [join('votes', { resolution: 'unresolved_allowed' })])[0], /unresolved_allowed/);
  assert.match(findStaleJoins([], [join('votes')])[0], /missing or empty/);
  assert.match(findStaleJoins([join('votes')], [])[0], /lists no joins/);
});

test('schema scan follows a registry entry, an optional part, a default reader and a list with parameters', () => {
  const { sites, unresolved } = scanColumnSites([
    file(
      'src/server/feed.ts',
      `import { REGISTRY, ORDER } from './registry.ts';`,
      `async function load(manifest: M, stream: S) {`,
      `  await readBoundedParquetSlice(manifest, stream.table, stream.columns);`,
      `  return stream.related ? readFullTableColumns(manifest, stream.related.table, stream.related.columns) : null;`,
      `}`,
      `export const all = (m: M) => ORDER.map((id) => load(m, REGISTRY[id]));`
    ),
    file('src/server/registry.ts', `import { votes } from './votes.ts';`, `const fara = { table: 'fara', columns: ['id'], related: { table: 'fara_docs', columns: ['url'] } };`, `export const ORDER = ['votes', 'fara'];`, `export const REGISTRY = { votes, fara };`),
    file('src/server/votes.ts', `const COLUMNS = ['vote_id'];`, `export const votes = { table: 'votes', columns: COLUMNS };`),
    file(
      'src/server/keyed.ts',
      `async function readKeyed(table: string, key: string, columns: string[]) { return readRowsByRowGroupKey(m, table, key, ['1'], columns); }`,
      `export async function find(id: string, read = readKeyed) { return read('bills', 'bill_id', ['title']); }`,
      `export const text = (reader: R) => reader.read();`
    ),
    file(
      'src/server/field.ts',
      `const field = (match: { column: string }, name: string) => readRowsByRowGroupKey(m, 'links', match.column, ['1'], ['link_id', match.column, name]);`,
      `export const a = () => field({ column: 'conflict' }, 'evidence');`
    ),
  ]);
  assert.deepEqual(unresolved, []);
  assert.deepEqual(
    sites.map((x) => `${x.tableName} ${x.columns.join()}`).sort(),
    ['bills title,bill_id', 'fara id', 'fara_docs url', 'links link_id,conflict,evidence', 'votes vote_id']
  );
});

test('schema scan follows a table description that one function passes on to another', () => {
  const { sites, unresolved } = scanColumnSites([
    file(
      'src/server/filed.ts',
      `const VOTES = { table: 'votes', columns: ['vote_id'] };`,
      `const BILLS = { table: 'bills', columns: ['title'] };`,
      `const JUDGES = { table: 'judges', columns: ['nid'] };`,
      `const whole = async (source: T) => readFullTableColumns(m, source.table, source.columns);`,
      `const filed = async (source: T, keys: string[]) => (keys.length ? whole(source) : []);`,
      `export const page = () => filed(VOTES, ['1']);`,
      `export async function build() { for (const lookup of [BILLS, JUDGES]) await whole(lookup); }`
    ),
  ]);
  assert.deepEqual(unresolved, []);
  assert.deepEqual(sites.map((x) => `${x.tableName} ${x.columns.join()}`).sort(), ['bills title', 'judges nid', 'votes vote_id']);
});

test('schema scan follows a loop over a constant list, wherever the list is', () => {
  const { sites, unresolved } = scanColumnSites([
    file(
      'src/server/publish.ts',
      `import { LOOKUPS } from './lookups.ts';`,
      `export async function publish(m: M) {`,
      `  for (const lookup of LOOKUPS) await scanReleaseTable(m, lookup.table, lookup.columns, add);`,
      `  for (const lookup of listFrom(m)) await scanReleaseTable(m, lookup.table, lookup.columns, add);`,
      `}`
    ),
    file('src/server/lookups.ts', `const MORE = [{ table: 'votes', columns: ['day'] }];`, `export const LOOKUPS = [{ table: 'bills', columns: ['id'] }, ...MORE];`),
  ]);
  assert.deepEqual(sites.map((s) => [s.tableName, ...s.columns]), [['bills', 'id'], ['votes', 'day']]);
  assert.deepEqual(unresolved.map((u) => u.line), [4]);
});
