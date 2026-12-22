import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { getCatalogTablePreview, previewToCsv } from './catalogPreviewService.ts';
import type { CatalogManifestCache } from './manifestService.ts';

const fixture = (name: string) => readFileSync(new URL(`./core/fixtures/${name}`, import.meta.url));

function manifestWith(releaseId: string, tableName: string, file: string, rowCount: number): CatalogManifestCache {
  const part = {
    url: `https://data.spicygov.ai/${file}`,
    rowCount,
    byteLength: fixture(file).length,
  };
  return {
    releaseId,
    releaseShortId: releaseId,
    updatedDate: '',
    fetchedAt: 0,
    tableCount: 1,
    totalRows: rowCount,
    byTableName: { [tableName]: { ...part, parts: [part] } },
    tableRowCounts: { [tableName]: rowCount },
  };
}

const originalFetch = globalThis.fetch;
before(() => {
  globalThis.fetch = (async (input: RequestInfo | URL) =>
    new Response(new Uint8Array(fixture(String(input).split('/').pop() ?? '')))) as typeof fetch;
});
after(() => {
  globalThis.fetch = originalFetch;
});

test('a table with nested columns previews its flat columns', async () => {
  // `parties` is a list of {name, role} records; the old code asked for a top-level "name".
  const preview = await getCatalogTablePreview(
    'dockets', 5, manifestWith('p1', 'dockets', 'newest-first.parquet', 6)
  );
  assert.deepEqual(preview?.columns, ['docket_id', 'date_filed']);
  assert.equal(preview?.rowCount, 6);
  assert.deepEqual(preview?.rows[0], { docket_id: '2', date_filed: '2026-12-20' });
  assert.equal(preview?.rows.length, 5);
});

test('an unknown table is null and a failed read throws', async () => {
  const manifest = manifestWith('p2', 'dockets', 'newest-first.parquet', 9);
  assert.equal(await getCatalogTablePreview('nope', 5, manifest), null);
  await assert.rejects(getCatalogTablePreview('dockets', 5, manifest), /Incomplete release table/);
});

test('previewToCsv guards spreadsheet formulas while preserving negative numbers', () => {
  const csv = previewToCsv({
    tableName: 'budget_test',
    rowCount: 2,
    columns: ['label', 'amount'],
    rows: [
      { label: '=1+1', amount: '-42.5' },
      { label: 'Plain, "quoted"', amount: '-1+2' },
    ],
  });
  const lines = csv.split('\n');
  assert.equal(lines[0], 'label,amount');
  assert.equal(lines[1], "'=1+1,-42.5");
  assert.equal(lines[2], '"Plain, ""quoted""",\'-1+2');
});
