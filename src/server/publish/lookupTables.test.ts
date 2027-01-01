import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CatalogManifestCache } from '../manifestService.ts';
import { countLookupFiles, FILED_TABLES, LOOKUP_TABLES, resolveLookupEntry } from './lookupTables.ts';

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

test('resolveLookupEntry skips absent optional staged tables and fails closed on missing core tables', () => {
  const manifest: CatalogManifestCache = {
    releaseId: 'r1',
    releaseShortId: 'r1',
    updatedDate: 'Dec 22, 2026',
    fetchedAt: Date.now(),
    tableCount: 1,
    totalRows: 10,
    byTableName: { congress_bills: { url: 'https://data.spicygov.ai/bills.parquet', rowCount: 10 } },
    tableRowCounts: { congress_bills: 10 },
  };
  const usdaLookups = [...LOOKUP_TABLES, ...FILED_TABLES].filter((l) => l.table.startsWith('usda_'));
  assert.equal(usdaLookups.length, 5);
  for (const staged of usdaLookups) {
    assert.equal(staged.optional, true, `${staged.table} must be marked optional while staged`);
    assert.equal(resolveLookupEntry(manifest, staged), undefined);
  }
  const corePresent = LOOKUP_TABLES.find((l) => l.table === 'congress_bills');
  assert.ok(corePresent);
  assert.equal(resolveLookupEntry(manifest, corePresent)?.totalRows, 10);

  const coreMissing = LOOKUP_TABLES.find((l) => l.table === 'sec_filings');
  assert.ok(coreMissing);
  assert.throws(() => resolveLookupEntry(manifest, coreMissing), /The catalog has no table sec_filings/);
});
