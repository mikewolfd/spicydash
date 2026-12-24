import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, beforeEach, test } from 'node:test';
import { parquetMetadata } from 'hyparquet';
import { DDK_ALLOWED_CATALOG_HOST } from '../../config/catalogUrls.ts';
import { forgetSiteFiles } from '../../utils/siteData.ts';
import { useLookupFiles, type PublishedLookup } from './lookupFiles.ts';
import { readRowsByRowGroupKey, type ExtendedManifestView } from './parquetSlice.ts';
import { canReadFromSource, describeSourcePart, type PublishedPart } from './sourceBlocks.ts';

const COLUMNS = ['bill_id', 'name', 'votes', 'signed', 'other'];
/** 60 rows, three to a bill, in blocks of ten. The first file has 40 of them. */
const FILES = ['by-bill-0', 'by-bill-1'].map((name) => {
  const bytes = readFileSync(new URL(`./fixtures/${name}.parquet`, import.meta.url));
  return { url: `https://${DDK_ALLOWED_CATALOG_HOST}/${name}.parquet`, bytes: new Uint8Array(bytes).buffer };
});
const describe = (keyColumn: string, columns = COLUMNS): PublishedPart[] =>
  FILES.flatMap(({ url, bytes }) => describeSourcePart({ url, byteLength: bytes.byteLength }, parquetMetadata(bytes), keyColumn, columns) ?? []);
const PARTS = describe('bill_id');
const LOOKUP: PublishedLookup = {
  table: 'votes', keyColumn: 'bill_id', columns: COLUMNS, sources: FILES.map(({ url }) => url), totalRows: 60, files: 0, congressRange: null,
};

const realFetch = globalThis.fetch;
let ranges: string[] = [];
let blocks: PublishedPart[] = PARTS;
let gone: string[] = [];
let releases = 0;

const manifestOf = (files: typeof FILES): ExtendedManifestView => {
  const parts = files.map(({ url, bytes }) => ({ url, rowCount: Number(parquetMetadata(bytes).num_rows), byteLength: bytes.byteLength }));
  const rowCount = parts.reduce((sum, part) => sum + part.rowCount, 0);
  releases += 1;
  return {
    releaseId: `release-${releases}`, releaseShortId: '', updatedDate: '',
    byTableName: { votes: { ...parts[0], rowCount, parts } }, tableRowCounts: { votes: rowCount },
  };
};
const readBill = (manifest: ExtendedManifestView, ...keys: string[]) =>
  readRowsByRowGroupKey<{ name: string }>(manifest, 'votes', 'bill_id', keys, COLUMNS);

beforeEach(() => {
  forgetSiteFiles();
  useLookupFiles();
  ranges = [];
  blocks = PARTS;
  gone = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes('source-blocks/')) return Response.json(JSON.parse(JSON.stringify(blocks)));
    if (url.includes('lookups')) return Response.json([LOOKUP]);
    const file = FILES.find((f) => f.url === url.replace('?old', ''));
    if (!file || gone.includes(url)) return new Response('', { status: 404 });
    const range = new Headers(init?.headers).get('range');
    ranges.push(range ?? 'whole');
    const [start, end] = (range?.replace('bytes=', '') ?? `0-${file.bytes.byteLength - 1}`).split('-').map(Number);
    return new Response(file.bytes.slice(start, end + 1), { status: range ? 206 : 200 });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
});

test('a page gets the rows of its key with their values, and reads only the block that holds them', async () => {
  const { rows, rowGroupsRead, totalRows } = await readBill(manifestOf(FILES), '118-HR-105');
  assert.equal(totalRows, 60);
  assert.equal(rowGroupsRead, 1);
  assert.deepEqual(rows, [15, 16, 17].map((i) => ({
    bill_id: '118-hr-105', name: `Member ${i}`, votes: BigInt(i), signed: new Date(Date.UTC(2026, 0, 1 + i)), other: i % 4 ? null : 'a',
  })));
  assert.ok(ranges.length > 0 && !ranges.includes('whole'));
  const largestFile = FILES[0].bytes.byteLength;
  const read = ranges.reduce((sum, r) => { const [a, b] = r.replace('bytes=', '').split('-').map(Number); return sum + b - a + 1; }, 0);
  assert.ok(read < largestFile / 4, `read ${read} of ${largestFile} bytes`);
});

test('a key at the edge of a block or of a file still gets all its rows', async () => {
  const names = async (key: string) => (await readBill(manifestOf(FILES), key)).rows.map(({ name }) => name);
  assert.deepEqual(await names('118-hr-103'), ['Member 9', 'Member 10', 'Member 11']);
  assert.deepEqual(await names('118-hr-113'), ['Member 39', 'Member 40', 'Member 41']);
  assert.deepEqual(await names('118-hr-999'), []);
});

test('a list of another build is not used, and a deleted version gives way to the newest one', async () => {
  blocks = PARTS.map((part) => ({ ...part, url: `${part.url}?old` }));
  assert.equal((await readBill(manifestOf(FILES), '118-hr-105')).rows.length, 3);

  blocks = PARTS;
  gone = FILES.map(({ url }) => url);
  const newest = manifestOf(FILES.map((file) => ({ ...file, url: `${file.url}?old` })));
  const rows = await readBill({ ...manifestOf(FILES), newest: async () => newest }, '118-hr-105');
  assert.equal(rows.rows.length, 3);
});

test('only a source in the order of a lower-case key, with small blocks, is read directly', () => {
  assert.equal(canReadFromSource(PARTS), true);
  assert.equal(canReadFromSource([...PARTS].reverse()), false, 'files out of order');
  assert.equal(canReadFromSource(describe('name')), false, 'another order, and capitals');
  assert.equal(canReadFromSource([]), false);
  const capitals = PARTS.map((part) => ({ ...part, blocks: part.blocks.map(([rows, first, last, ...places]): PublishedPart['blocks'][number] => [rows, first.toUpperCase(), last.toUpperCase(), ...places]) }));
  assert.deepEqual([canReadFromSource(capitals), canReadFromSource(capitals, true)], [false, true], 'keys in capitals');
  const wide = PARTS.map((part) => ({ ...part, blocks: part.blocks.map(([rows, first, last, start]): PublishedPart['blocks'][number] => [rows, first, last, start, 900_000]) }));
  assert.equal(canReadFromSource(wide), false, 'large blocks');
  assert.deepEqual(describe('votes'), [], 'a key that is not text');
  assert.deepEqual(describe('bill_id', ['bill_id', 'missing']), []);
});
