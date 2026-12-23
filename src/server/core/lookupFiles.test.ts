import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { forgetSiteFiles } from '../../utils/siteData.ts';
import {
  createLookupFiler,
  findLookup,
  kindKey,
  lookupFileOf,
  readLookupRows,
  useLookupFiles,
  type LookupFile,
  type PublishedLookup,
} from './lookupFiles.ts';

const LOOKUP: PublishedLookup = {
  table: 'bills',
  keyColumn: 'sponsor',
  columns: ['sponsor', 'title', 'signed', 'subjects', 'votes'],
  sources: ['https://data.example/bills-v1.parquet'],
  totalRows: 3,
  files: 2,
  congressRange: null,
};
const ENTRY = { url: 'https://data.example/bills-v1.parquet' };
const realFetch = globalThis.fetch;

let published: Record<string, unknown> = {};

beforeEach(() => {
  forgetSiteFiles();
  globalThis.fetch = (async (url: string) => {
    const content = published[url.replace(/^data\/|\.json\.gz$/g, '')];
    return content ? Response.json(content) : new Response('', { status: 404 });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

test('a lookup gives back the rows of a key as the source has them', async () => {
  const signed = new Date('2026-03-02T00:00:00Z');
  const filer = createLookupFiler(LOOKUP, LOOKUP.files);
  filer.add([
    { sponsor: 'S000033', title: 'First', signed, subjects: ['Health'], votes: 51n },
    { sponsor: 'X1', title: 'Other', signed: null, subjects: [], votes: 0n },
    { sponsor: null, title: 'No sponsor' },
  ]);
  filer.add([{ sponsor: 's000033', title: 'Second', signed: undefined, subjects: null, votes: null }]);
  published = JSON.parse(JSON.stringify(Object.fromEntries(filer.contents))) as Record<string, LookupFile>;
  const rows = await readLookupRows(LOOKUP, ['s000033'], ['title', 'signed', 'votes', 'subjects']);
  assert.deepEqual(rows, [
    { title: 'First', signed, votes: 51, subjects: ['Health'] },
    { title: 'Second', signed: null, votes: null, subjects: null },
  ]);
});

test('a file of a build that had another number of files is not used', async () => {
  const filer = createLookupFiler(LOOKUP, 1);
  filer.add(Array.from({ length: 20 }, (_, n) => ({ sponsor: `s${n}`, title: `Title ${n}` })));
  const [file] = filer.contents.values();
  published = Object.fromEntries(['s1', 's2'].map((key) => [lookupFileOf(LOOKUP, key), file]));
  assert.equal(await readLookupRows(LOOKUP, ['s1', 's2'], ['title']), undefined);
  assert.deepEqual(await readLookupRows({ ...LOOKUP, files: 1 }, ['s1'], ['title']), [{ title: 'Title 1' }]);
});

test('a lookup is used only in the browser, for the same version and columns of a table', async () => {
  published = { lookups: [LOOKUP] };
  assert.equal(await findLookup(ENTRY, 'bills', 'sponsor', ['title']), undefined);
  useLookupFiles();
  assert.equal((await findLookup(ENTRY, 'bills', 'sponsor', ['title']))?.files, 2);
  assert.equal(await findLookup(ENTRY, 'bills', 'sponsor', ['committee']), undefined);
  assert.equal(await findLookup(ENTRY, 'bills', 'bill_id', ['title']), undefined);
  assert.equal(await findLookup({ url: 'https://data.example/bills-v2.parquet' }, 'bills', 'sponsor'), undefined);
});

test('a row is filed once under each of its keys, and never under an empty one', () => {
  const byNameOrId = {
    ...LOOKUP,
    keysOf: (row: Record<string, unknown>) => [String(row.sponsor ?? ''), kindKey('title', String(row.title ?? ''))],
  };
  const filer = createLookupFiler(byNameOrId, 1);
  filer.add([{ sponsor: 'A1', title: 'Clean Air' }, { sponsor: 'a1' }, { title: '' }]);
  const [file] = filer.contents.values();
  assert.deepEqual(Object.entries(file).map(([key, rows]) => [key, rows.length]), [['a1', 2], ['title:clean air', 1]]);
});

test('a lookup of long texts keeps only what a page needs from them', () => {
  const shaped = {
    ...LOOKUP,
    shape: { columns: ['sponsor', 'words'], of: ({ sponsor, title }: Record<string, unknown>) => ({ sponsor, words: String(title).split(' ').length }) },
  };
  const filer = createLookupFiler(shaped, 1);
  filer.add([{ sponsor: 'A1', title: 'a very long text' }]);
  assert.deepEqual([...filer.contents.values()], [{ a1: [['A1', 4]] }]);
});
