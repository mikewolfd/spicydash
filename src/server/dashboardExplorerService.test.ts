import test from 'node:test';
import assert from 'node:assert/strict';
import { filterSortPaginateExplorerRows } from './dashboardExplorerService';
import { buildCsvDocument } from '../utils/displayNormalization';
import type { DataTableRow } from '../types/civic';

type TestRow = DataTableRow & { _filterVal?: string; _searchBlob?: string };

const SAMPLE_ROWS: TestRow[] = [
  {
    id: 'r1',
    _filterVal: 'Health',
    cells: { title: 'Medicare Drug Pricing Rule', agency: 'CMS', amount: '$4.2B' },
    cellSubtext: { title: 'RIN 0938-AU01' },
    sortValues: { amount: 4_200_000_000 },
  },
  {
    id: 'r2',
    _filterVal: 'Energy',
    cells: { title: 'Clean Grid Interconnection Standard', agency: 'FERC', amount: '$1.8B' },
    cellSubtext: { title: 'Docket RM22-14' },
    sortValues: { amount: 1_800_000_000 },
  },
  {
    id: 'r3',
    _filterVal: 'Health',
    cells: { title: 'Hospital Price Transparency Update', agency: 'HHS', amount: '$950M' },
    cellSubtext: { title: 'Final Rule' },
    sortValues: { amount: 950_000_000 },
  },
  {
    id: 'r4',
    _filterVal: 'Finance',
    cells: { title: 'Treasury Auction Settlement Notice', agency: 'Treasury', amount: '$12.5B' },
    cellSubtext: { title: 'Public debt' },
    sortValues: { amount: 12_500_000_000 },
  },
  {
    id: 'r5',
    _filterVal: 'Energy',
    cells: { title: 'Offshore Wind Leasing Framework', agency: 'Interior', amount: '$620M' },
    sortValues: { amount: 620_000_000 },
  },
  {
    id: 'r6',
    _filterVal: 'Health',
    cells: { title: 'Medicaid Managed Care Access', agency: 'CMS', amount: '$3.1B' },
    sortValues: { amount: 3_100_000_000 },
  },
];

test('filterSortPaginateExplorerRows filters by category and multi-term query across cells and subtext', () => {
  const byCategory = filterSortPaginateExplorerRows(SAMPLE_ROWS, { filter: 'Health' });
  assert.equal(byCategory.totalRows, 3);
  assert.deepEqual(
    byCategory.pageRows.map((r) => r.id),
    ['r1', 'r3', 'r6']
  );

  const bySubtext = filterSortPaginateExplorerRows(SAMPLE_ROWS, {
    filter: 'Health',
    query: '0938 medicare',
  });
  assert.equal(bySubtext.totalRows, 1);
  assert.equal(bySubtext.pageRows[0].id, 'r1');

  const noMatch = filterSortPaginateExplorerRows(SAMPLE_ROWS, { query: 'nonexistent-token' });
  assert.equal(noMatch.totalRows, 0);
  assert.equal(noMatch.totalPages, 1);
  assert.equal(noMatch.page, 1);
  assert.deepEqual(noMatch.pageRows, []);
});

test('filterSortPaginateExplorerRows sorts numerically via sortValues and alphabetically via cells', () => {
  const descAmount = filterSortPaginateExplorerRows(SAMPLE_ROWS, {
    sort: 'amount',
    dir: 'desc',
  });
  assert.deepEqual(
    descAmount.pageRows.map((r) => r.id),
    ['r4', 'r1', 'r6', 'r2', 'r3', 'r5']
  );

  const ascAmount = filterSortPaginateExplorerRows(SAMPLE_ROWS, {
    sort: 'amount',
    dir: 'asc',
  });
  assert.deepEqual(
    ascAmount.pageRows.map((r) => r.id),
    ['r5', 'r3', 'r2', 'r6', 'r1', 'r4']
  );

  const ascTitle = filterSortPaginateExplorerRows(SAMPLE_ROWS, {
    sort: 'title',
    dir: 'asc',
  });
  assert.equal(ascTitle.pageRows[0].id, 'r2');
  assert.equal(ascTitle.pageRows[5].id, 'r4');
});

test('filterSortPaginateExplorerRows enforces pageSize floor (5) and clamps out-of-range page numbers', () => {
  const p1 = filterSortPaginateExplorerRows(SAMPLE_ROWS, { page: 1, pageSize: 5 });
  assert.equal(p1.page, 1);
  assert.equal(p1.totalPages, 2);
  assert.equal(p1.pageRows.length, 5);

  const p2 = filterSortPaginateExplorerRows(SAMPLE_ROWS, { page: 2, pageSize: 5 });
  assert.equal(p2.page, 2);
  assert.equal(p2.pageRows.length, 1);
  assert.equal(p2.pageRows[0].id, 'r6');

  const clampedHigh = filterSortPaginateExplorerRows(SAMPLE_ROWS, { page: 99, pageSize: 5 });
  assert.equal(clampedHigh.page, 2);

  const clampedLow = filterSortPaginateExplorerRows(SAMPLE_ROWS, { page: 0, pageSize: 2 });
  assert.equal(clampedLow.page, 1);
  assert.equal(clampedLow.pageSize, 5);
});

test('buildCsvDocument properly escapes quotes, commas, and newlines', () => {
  const csv = buildCsvDocument(
    [
      { key: 'name', label: 'Entity Name' },
      { key: 'note', label: 'Details' },
    ],
    [
      { name: 'Acme, Inc.', note: 'Said "hello"\nworld' },
      { name: 'Plain Corp', note: 'Clean text' },
    ]
  );
  const lines = csv.split('\n');
  assert.equal(lines[0], 'Entity Name,Details');
  assert.equal(lines[1], '"Acme, Inc.","Said ""hello"" world"');
  assert.equal(lines[2], 'Plain Corp,Clean text');
});
