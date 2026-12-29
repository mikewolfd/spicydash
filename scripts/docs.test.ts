import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DASHBOARD_CATALOG } from '../src/data/dashboardCatalog.ts';
import { findCappedReads, renderCappedReads, replaceGeneratedPart } from './generate-data-coverage.ts';

const ROOT = process.cwd();
const LIVING_DOCS = [
  'README.md',
  'TASKS.md',
  'docs/CODING_STANDARD.md',
  'docs/DATA_COVERAGE.md',
  'docs/IA_STANDARD.md',
  'docs/SEARCH_ENGINE.md',
  'docs/UX_DESIGN_STANDARD.md',
  'docs/VISUAL_DESIGN_STANDARD.md',
];

const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

/** Sections headed "Baseline" record the site as it was, old file names included. */
function withoutHistory(doc: string): string {
  let skipLevel = 0;
  return doc
    .split('\n')
    .filter((line) => {
      const level = line.match(/^(#+) /)?.[1].length ?? 0;
      if (level > 0 && (skipLevel === 0 || level <= skipLevel)) {
        skipLevel = /baseline/i.test(line) ? level : 0;
      }
      return skipLevel === 0;
    })
    .join('\n');
}

test('files named in the standards, README and task list exist', () => {
  const missing: string[] = [];
  for (const doc of LIVING_DOCS) {
    const named = withoutHistory(read(doc)).matchAll(
      /`((?:src|scripts|docs|data|public)\/[\w./-]+\.(?:tsx?|md|json|csv|css|sql))`/g
    );
    for (const [, file] of named) {
      if (!fs.existsSync(path.join(ROOT, file))) missing.push(`${doc}: ${file}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('commands named in the standards and README exist in package.json', () => {
  const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
  const missing = LIVING_DOCS.flatMap((doc) =>
    [...read(doc).matchAll(/`npm run ([\w:-]+)/g)]
      .filter(([, name]) => !Object.hasOwn(scripts, name))
      .map(([, name]) => `${doc}: npm run ${name}`)
  );
  assert.deepEqual(missing, []);
});

test('the IA dashboard table lists exactly the dashboards in the catalog', () => {
  const standard = read('docs/IA_STANDARD.md');
  const table = standard.split('### Complete Merged Dashboard Table')[1].split('**Final count check')[0];
  const slugs = [...table.matchAll(/^\|[^|]*\| \d+ \| `([a-z-]+)` \|/gm)].map(([, slug]) => slug);
  assert.deepEqual(slugs.sort(), DASHBOARD_CATALOG.map((d) => d.slug).sort());
  const linking = standard.split('**IA-11 (')[1].split('\n')[0];
  assert.ok(linking.includes(`**${DASHBOARD_CATALOG.length}** dashboards`));
});

test('the IA standard includes Connections in both five-link header layouts and marks its routes current', () => {
  const navigation = read('docs/IA_STANDARD.md').split('**IA-06 (')[1].split('**IA-08 (')[0];
  assert.match(navigation, /5 primary internal destinations/);
  for (const layout of ['Desktop', 'Phone']) {
    const example = navigation.split(`- **${layout} (`)[1].split('\n')[0];
    assert.match(example, /`Dashboards`.*`Connections`.*`Topics`.*`Recent activity`.*`Search`/);
  }
  assert.match(navigation, /#\/entities\/\*.*`Connections`.*aria-current/);
});

test('capped reads are listed with their table and the smaller of their two limits', () => {
  const reads = findCappedReads(
    'src/server/example.ts',
    `// don't lose track after an apostrophe: readBoundedParquetSlice(m, 'in_a_comment', [])
    const a = await readBoundedParquetSlice<Row>(manifest, 'members', ['id', 'name'], 9_000, 4000);
    const b = await readCachedDossierSlice(senate ? 'x' : 'y', COLUMNS, cap, true);
    const c = await readExplorerSliceRows(manifest, 'bills', ['id']);
    const d = await readFullTableColumns(manifest, 'laws', ['id']);`
  );
  assert.deepEqual(
    reads.map((r) => [r.helper, r.table, r.limit]),
    [
      ['readBoundedParquetSlice', 'members', '4,000'],
      ['readCachedDossierSlice', "(senate ? 'x' : 'y')", '(cap)'],
      ['readExplorerSliceRows', 'bills', '1,500'],
    ]
  );
});

test('writing the coverage table replaces only the generated part and is repeatable', () => {
  const doc = 'Before\n<!-- generated: capped reads -->\nold\n<!-- end generated -->\nAfter\n';
  const table = renderCappedReads(findCappedReads('src/server/a.ts', "readCachedDossierSlice('t', [], 5)"));
  const once = replaceGeneratedPart(doc, table);
  assert.match(once, /^Before\n[\s\S]*\| `t` \| 5 \|[\s\S]*\nAfter\n$/);
  assert.doesNotMatch(once, /old/);
  assert.equal(replaceGeneratedPart(once, table), once);
  assert.throws(() => replaceGeneratedPart('no markers', table), /markers/);
});
