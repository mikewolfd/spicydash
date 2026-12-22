import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import {
  type ExtendedManifestView,
  readBoundedParquetSlice,
  readFullTableColumns,
  readRowsByRowGroupKey,
} from './parquetSlice.ts';

// part-0.parquet holds ids a1..a3, part-1.parquet holds ids b1..b2.
const FILES: Record<string, Buffer> = {
  'part-0.parquet': readFileSync(new URL('./fixtures/part-0.parquet', import.meta.url)),
  'part-1.parquet': readFileSync(new URL('./fixtures/part-1.parquet', import.meta.url)),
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

describe('tables split across several Parquet files', () => {
  const originalFetch = globalThis.fetch;
  before(() => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const name = String(input instanceof Request ? input.url : input).split('/').pop() ?? '';
      return new Response(new Uint8Array(FILES[name]), { status: 200 });
    }) as typeof fetch;
  });
  after(() => {
    globalThis.fetch = originalFetch;
  });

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

  it('refuses a table whose part does not match the published row count', async () => {
    await assert.rejects(
      readFullTableColumns(splitTableManifest('r4', 9), 'split', COLUMNS),
      /Incomplete release table split/
    );
  });
});
