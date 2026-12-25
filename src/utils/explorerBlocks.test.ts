import assert from 'node:assert/strict';
import test from 'node:test';
import { selectCongressBills } from './billExplorer.ts';
import { cutExplorer, selectBlockedRows } from './explorerBlocks.ts';
import type { PublishedExplorer } from './explorerPages.ts';
import { filterSortPaginateExplorerRows, type DashboardExploreParams, type ExplorerRow } from './explorerRows.ts';

const WORDS = ['Harbor', 'Río', 'Steel', 'Water', 'O’Brien', 'Harvest', 'Northern', 'Works', 'Trust', 'Lake'];
const word = (n: number): string => WORDS[n % WORDS.length];

const rows = Array.from({ length: 9_000 }, (_, i): ExplorerRow => ({
  id: `row-${i}`,
  _filterVal: `Office ${i % 7}`,
  ...(i % 11 === 0 ? { _extraFilterVals: ['Office 1 and its offices'] } : {}),
  cells: {
    name: `${word(i * 7)} ${word(Math.floor(i / 10))} ${i % 3 === 0 ? 'Inc.' : 'LLC'}`,
    code: `C${String(i * 37).padStart(8, '0')}`,
    total: i % 13 === 0 ? 'Not reported' : `$${(i * 7919) % 5000}`,
  },
  cellSubtext: { name: `Treasurer: ${word(i * 3)}. ${'A long note on this record. '.repeat(9)}` },
  sortValues: i % 13 === 0 ? undefined : { total: (i * 7919) % 5000 },
}));

const table: PublishedExplorer = {
  insightId: 'test',
  title: 'Test',
  subtitle: '',
  searchPlaceholder: '',
  sourceTable: 'test',
  activeTab: 'all',
  columns: [
    { key: 'name', label: 'Name' },
    { key: 'code', label: 'Code' },
    { key: 'total', label: 'Total' },
  ],
  rows,
};

test('a large table read in blocks gives the same rows as the whole table', async () => {
  const { head, files } = cutExplorer(table)!;
  assert.ok(files.size > 10);
  assert.ok([...files.keys()].filter((name) => name.startsWith('words/')).length > 1);
  assert.equal(Object.hasOwn(head, 'rows'), false);
  const questions: Omit<DashboardExploreParams, 'insightId'>[] = [
    { page: 2 },
    { page: 9_999 },
    { filter: 'office 3', page: 4 },
    { filter: 'Office 1 and its offices' },
    { filter: 'No such office' },
    { query: 'harbor' },
    { query: 'har  steel', filter: 'Office 2' },
    { query: 'c0000003' },
    { query: 'inc.' },
    { query: 'nothing like it' },
    { sort: 'total', dir: 'desc', page: 3 },
    { sort: 'total', dir: 'asc', query: 'lake' },
    { sort: 'name', dir: 'asc', filter: 'Office 5' },
    { sort: 'code', dir: 'desc' },
  ];
  for (const question of questions) {
    const opened = new Set<string>();
    const read = async <T,>(name: string): Promise<T> => {
      assert.ok(files.has(name), `${name} is not published`);
      opened.add(name);
      return JSON.parse(JSON.stringify(files.get(name))) as T;
    };
    const whole = filterSortPaginateExplorerRows(rows, { ...question, pageSize: 10 });
    const { readAll, ...page } = await selectBlockedRows(head, { insightId: 'test', ...question, pageSize: 10 }, read);
    const asked = JSON.stringify(question);
    assert.deepEqual(page.pageRows.map(({ id }) => id), whole.pageRows.map(({ id }) => id), asked);
    assert.deepEqual([page.page, page.totalRows, page.totalPages], [whole.page, whole.totalRows, whole.totalPages], asked);
    assert.ok([...opened].filter((name) => name.startsWith('rows/')).length <= 10, asked);
    if (question.filter === 'office 3') {
      assert.deepEqual((await readAll()).map(({ id }) => id), whole.matchingRows.map(({ id }) => id));
    }
  }
  const { pageRows } = await selectBlockedRows(head, { insightId: 'test', query: "o'brien rio" }, async (name) => files.get(name) as never);
  assert.ok(pageRows.length > 0, 'accents and quotes do not matter');
});

test('bills cut into blocks are found by the same rules as in the whole list', async () => {
  const subjects = ['Medicare', 'Water quality', 'Medicare fraud', 'Taxation'];
  const bills = {
    filterOptions: [],
    bills: Array.from({ length: 8_000 }, (_, i) => ({
      billId: `${112 + (i % 8)}-${i % 2 ? 'hr' : 's'}-${1 + Math.floor(i / 16)}`,
      congress: 112 + (i % 8),
      subjects: [subjects[i % 4]],
      policyArea: i % 5 === 0 ? 'Health' : 'Finance',
      title: `${word(i)} ${word(i * 3 + 1)} Act ${'on the matters named here '.repeat(4)}${i % 9 === 0 ? 'health' : ''}`,
      sponsor: `Sen. ${word(i * 7)}`,
      latestActionDate: `2025-0${1 + (i % 9)}-1${i % 10}`,
    })),
  };
  const { head, files } = cutExplorer({ ...table, columns: [{ key: 'bill', label: 'Bill' }, { key: 'action', label: 'Date' }], rows: [], bills })!;
  const questions: Omit<DashboardExploreParams, 'insightId'>[] = [
    {},
    { filter: '118th Congress', page: 3 },
    { query: 'subject:"Medicare"' },
    { query: 'medicare' },
    { query: 'health', page: 170 },
    { query: 'H.R. 12' },
    { query: '118-hr-4' },
    { query: 'water steel', sort: 'action', dir: 'asc' },
  ];
  for (const question of questions) {
    const params = { insightId: 'test', ...question, pageSize: 10 };
    const whole = selectCongressBills(bills, params);
    const page = await selectBlockedRows(head, params, async (name) => files.get(name) as never);
    assert.equal(page.totalRows, whole.totalRows, JSON.stringify(question));
    assert.deepEqual(page.pageRows.map(({ id }) => id), whole.pageRows.map(({ id }) => id), JSON.stringify(question));
  }
});

test('a small table stays whole', () => {
  assert.equal(cutExplorer({ ...table, rows: rows.slice(0, 100) }), null);
});
