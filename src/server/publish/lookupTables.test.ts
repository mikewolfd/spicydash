import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countLookupFiles, FILED_TABLES, LOOKUP_TABLES } from './lookupTables.ts';

test('a table gets more files when it has many rows or long texts, up to a limit', () => {
  assert.equal(countLookupFiles(40_000, 100_000), 100, 'short rows: 400 to a file');
  assert.equal(countLookupFiles(40_000, 24_000_000), 1000, 'long texts: 24 KB to a file');
  assert.equal(countLookupFiles(3, 90), 1);
  assert.equal(countLookupFiles(40_000_000, 1), 4096);
});

test('every lookup has its own name and at least one table column', () => {
  const lookups = [...LOOKUP_TABLES, ...FILED_TABLES];
  const names = lookups.map(({ table, keyColumn }) => `${table}-by-${keyColumn}`);
  assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), []);
  assert.deepEqual(lookups.filter(({ columns }) => columns.length === 0), []);
});
