import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { getCatalogTablePreview } from './catalogPreviewService.ts';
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
  assert.deepEqual(preview?.omittedColumns, ['parties']);
});

test('an unknown table is null and a failed read throws', async () => {
  const manifest = manifestWith('p2', 'dockets', 'newest-first.parquet', 9);
  assert.equal(await getCatalogTablePreview('nope', 5, manifest), null);
  await assert.rejects(getCatalogTablePreview('dockets', 5, manifest), /Incomplete release table/);
});

test('a timestamp keeps its time and a plain date stays a date', async () => {
  const preview = await getCatalogTablePreview(
    'filings', 5, manifestWith('p3', 'filings', 'timestamps.parquet', 2)
  );
  assert.deepEqual(preview?.rows[0], {
    received_at: '2026-12-19T03:47:59Z',
    local_time: '2026-12-19T03:47:59',
    filed_on: '2026-12-19',
  });
  assert.deepEqual(preview?.rows[1], { received_at: '', local_time: '', filed_on: '' });
});

test('cross-catalog spicyentities.* preview resolves from the entities manifest', async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('ddk-catalogs/spicyentities/current.json')) {
      return new Response(
        JSON.stringify({
          release_id: 'ent-rel-1',
          release_manifest: { remote_key: 'releases/ent-rel-1/catalog/release.manifest.json' },
        }),
        { headers: { 'content-type': 'application/json' } }
      );
    }
    if (url.includes('releases/ent-rel-1/catalog/release.manifest.json')) {
      return new Response(
        JSON.stringify({
          release_id: 'ent-rel-1',
          logical_tables: [
            {
              table_name: 'entity_labels',
              members: [
                {
                  url: 'https://data.govdataatlas.com/newest-first.parquet',
                  rows: 6,
                  size: fixture('newest-first.parquet').length,
                },
              ],
            },
          ],
        }),
        { headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(new Uint8Array(fixture(url.split('/').pop() ?? '')));
  }) as typeof fetch;
  try {
    const preview = await getCatalogTablePreview('spicyentities.entity_labels', 5);
    assert.equal(preview?.tableName, 'entity_labels');
    assert.equal(preview?.rowCount, 6);
    assert.equal(preview?.rows.length, 5);
  } finally {
    globalThis.fetch = prevFetch;
  }
});
