import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import {
  countCells,
  describeCoverage,
  type ExtendedManifestView,
  readBoundedParquetSlice,
  readFullTableColumns,
  readRowsByRowGroupKey,
  rowGroupCouldContainKey,
} from './parquetSlice.ts';

// part-0.parquet holds ids a1..a3, part-1.parquet holds ids b1..b2.
const FILES: Record<string, Buffer> = {
  'part-0.parquet': readFileSync(new URL('./fixtures/part-0.parquet', import.meta.url)),
  'part-1.parquet': readFileSync(new URL('./fixtures/part-1.parquet', import.meta.url)),
  // Six dockets stored newest first, in two row groups: ids 2, 15, 100 then 200, 300, 400.
  'newest-first.parquet': readFileSync(new URL('./fixtures/newest-first.parquet', import.meta.url)),
};
const ORIGIN = 'https://data.spicygov.ai/test/';
const COLUMNS = ['id', 'amount'];

function splitTableManifest(releaseId: string, secondPartRows = 2): ExtendedManifestView {
  const parts = [
    { url: `${ORIGIN}part-0.parquet`, rowCount: 3, byteLength: FILES['part-0.parquet'].length },
    { url: `${ORIGIN}part-1.parquet`, rowCount: secondPartRows, byteLength: FILES['part-1.parquet'].length },
  ];
  const rowCount = 3 + secondPartRows;
  return {
    releaseId,
    releaseShortId: releaseId,
    updatedDate: 'Dec 22, 2026',
    byTableName: { split: { ...parts[0], rowCount, parts } },
    tableRowCounts: { split: rowCount },
  };
}

const originalFetch = globalThis.fetch;
before(() => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const name = String(input instanceof Request ? input.url : input).split('/').pop() ?? '';
    return FILES[name] ? new Response(new Uint8Array(FILES[name])) : new Response('', { status: 404 });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = originalFetch;
});

describe('tables split across several Parquet files', () => {
  it('reads the rows of every part in order', async () => {
    const res = await readFullTableColumns<{ id: string }>(splitTableManifest('r1'), 'split', COLUMNS);
    assert.deepEqual(res.rows.map((r) => r.id), ['a1', 'a2', 'a3', 'b1', 'b2']);
    assert.equal(res.totalRows, 5);
    assert.equal(res.coverage.state, 'complete');
  });

  it('finds a key that lives in the second part', async () => {
    const res = await readRowsByRowGroupKey<{ id: string; amount: number }>(
      splitTableManifest('r2'), 'split', 'id', ['b2'], COLUMNS
    );
    assert.deepEqual(res.rows.map((r) => [r.id, Number(r.amount)]), [['b2', 50]]);
  });

  it('takes a head slice across the boundary between parts', async () => {
    const res = await readBoundedParquetSlice<{ id: string }>(
      splitTableManifest('r3'), 'split', COLUMNS, 4, 4, { fromHead: true }
    );
    assert.equal(res.totalRows, 5);
    assert.deepEqual(res.rows.map((r) => r.id).slice(0, 4), ['a1', 'a2', 'a3', 'b1']);
  });

  it('reads the newest release when the catalog no longer keeps a file of the site build', async () => {
    const gone = { url: `${ORIGIN}gone.parquet`, rowCount: 9 };
    const ofTheBuild: ExtendedManifestView = {
      ...splitTableManifest('build'), byTableName: { split: gone }, tableRowCounts: { split: 9 },
    };
    await assert.rejects(readFullTableColumns(ofTheBuild, 'split', COLUMNS), /HTTP 404/);
    const manifest = { ...ofTheBuild, newest: async () => splitTableManifest('newest') };
    assert.equal((await readFullTableColumns(manifest, 'split', COLUMNS)).rows.length, 5);
    const tail = await readBoundedParquetSlice<{ id: string }>(manifest, 'split', COLUMNS, 1500, 1500, { fromHead: false });
    assert.deepEqual([tail.rows.length, tail.totalRows], [5, 5]);
  });

  it('refuses a table whose part does not match the published row count', async () => {
    await assert.rejects(
      readFullTableColumns(splitTableManifest('r4', 9), 'split', COLUMNS),
      /Incomplete release table split/
    );
  });
});

function docketManifest(releaseId: string): ExtendedManifestView {
  const byteLength = FILES['newest-first.parquet'].length;
  return {
    releaseId,
    releaseShortId: releaseId,
    updatedDate: 'Dec 22, 2026',
    byTableName: { dockets: { url: `${ORIGIN}newest-first.parquet`, rowCount: 6, byteLength } },
    tableRowCounts: { dockets: 6 },
  };
}

describe('bounded slices of a table stored newest first', () => {
  const read = (releaseId: string, options?: Parameters<typeof readBoundedParquetSlice>[5]) =>
    readBoundedParquetSlice<{ date_filed: string }>(
      docketManifest(releaseId), 'dockets', ['date_filed'], 2, 2, options
    );

  it('newestBy reads the end with the latest dates, and the coverage note says so', async () => {
    const res = await read('d1', { newestBy: 'date_filed' });
    assert.deepEqual(res.rows.map((r) => r.date_filed), ['2026-12-20', '2026-11-02']);
    assert.equal(res.end, 'head');
    assert.equal(res.coverage.state, 'partial_sample');
    assert.equal(describeCoverage('dockets', res, 6, true), 'First 2 of 6 rows in file order');
  });

  it('an explicit tail still reads the oldest rows and is labelled as the last rows', async () => {
    const res = await read('d2', { fromHead: false });
    assert.deepEqual(res.rows.map((r) => r.date_filed), ['2013-10-03', '1981-05-13']);
    assert.equal(describeCoverage('dockets', res, 6, true), 'Last 2 of 6 rows in file order');
  });

  it('refuses to guess an order from a column without dates', async () => {
    await assert.rejects(read('d3', { newestBy: 'docket_id' }), /Cannot order rows by docket_id/);
  });
});

describe('row-group pruning', () => {
  it('finds a numeric key that sorts outside its row group as text', async () => {
    const res = await readRowsByRowGroupKey<{ date_filed: string }>(
      docketManifest('d4'), 'dockets', 'docket_id', ['15'], ['docket_id', 'date_filed']
    );
    assert.deepEqual(res.rows.map((r) => r.date_filed), ['2026-11-02']);
    assert.equal(res.rowGroupsRead, 1);
  });

  it('skips a group only when its statistics rule the key out', () => {
    assert.equal(rowGroupCouldContainKey(2n, 100n, '15'), true);
    assert.equal(rowGroupCouldContainKey(200n, 400n, '15'), false);
    assert.equal(rowGroupCouldContainKey(-5, 5, '-3'), true);
    assert.equal(rowGroupCouldContainKey('118-hr-1', '118-s-9', '119-hr-1'), false);
    assert.equal(rowGroupCouldContainKey('A000001', 'C000100', 'b000500'), true);
    assert.equal(rowGroupCouldContainKey(new Date(0), new Date(1), '1970-01-01'), true);
    assert.equal(rowGroupCouldContainKey(undefined, undefined, 'x'), true);
  });
});

it('a cached table weighs its decoded cells', () => {
  const rows = Array.from({ length: 1000 }, (_, i) => ({ a: i, b: i, c: i }));
  assert.equal(countCells({ rows }), 3000);
  assert.equal(countCells({ rows: [] }), 0);
});
