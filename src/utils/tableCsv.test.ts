import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PublishedExplorer } from './explorerPages.ts';
import { csvOfExplorer } from './explorerPages.ts';
import { exportKeyFigures, exportVisibleRows } from './ddkBridge.ts';
import { exactCsvCell, tableForCsv } from './tableCsv.ts';

// Rows as published on the lobbying dashboard and in the table of allowances.
const LOBBYING = {
  id: 'live-top-inhouse-lobbying',
  title: 'Top spenders',
  subtitle: '',
  columns: [
    { key: 'org', label: 'Organization' },
    { key: 'filings', label: 'Reports' },
    { key: 'expenses', label: '2025 expenses' },
    { key: 'year', label: 'Year' },
  ],
  rows: [
    { id: 'a', cells: { org: 'Chamber of Commerce', filings: '1,028', expenses: '$378.41M', year: '2025' }, sortValues: { filings: 1028, expenses: 378413271.84000003, year: 2025 } },
    { id: 'b', cells: { org: 'Example Group', filings: '4', expenses: 'Not reported', year: '2025' }, sortValues: { filings: 4, expenses: -1, year: 2025 } },
  ],
};

test('a table download has full amounts, and its heading names the currency', () => {
  assert.equal(
    exportVisibleRows(LOBBYING, LOBBYING.rows),
    'dataset,Organization,Reports,2025 expenses (US dollars),Year\n' +
      'live_top_inhouse_lobbying,Chamber of Commerce,1028,378413271.84,2025\n' +
      'live_top_inhouse_lobbying,Example Group,4,Not reported,2025'
  );
});

test('a records table download has the same full amounts', () => {
  const explorer: PublishedExplorer = {
    insightId: 'lobbying-and-outside-spending', title: '', subtitle: '', searchPlaceholder: '',
    sourceTable: 'lobbying_filings', activeTab: 'main', columns: LOBBYING.columns, rows: LOBBYING.rows,
  };
  const { csv } = csvOfExplorer(explorer, { insightId: explorer.insightId, sort: 'expenses', dir: 'desc' });
  assert.match(csv, /^Organization,Reports,2025 expenses \(US dollars\),Year\nChamber of Commerce,1028,378413271\.84,2025\n/);
});

test('key figures export the full amount and its unit', () => {
  const csv = exportKeyFigures({ id: 'case', releaseId: 'r1', stats: [
    { label: '2025 in-house expenses', value: '$3.30B', numericValue: 3295959973.219999, unitKind: 'usd', plainNote: '', stafferNote: '' },
    { label: 'Opposed', value: '58%', numericValue: 57.54987983361699, unitKind: 'percent', plainNote: '', stafferNote: '' },
  ] });
  assert.deepEqual(csv.split('\n').slice(1), [
    'case,2025 in-house expenses,3295959973.22,US dollars,,,r1',
    'case,Opposed,58%,,,,r1',
  ]);
});

test('only the number that a cell shows can replace it', () => {
  const same: [string, number, number][] = [
    ['-$1,775.4B', -1_775_370_000_000, -1_775_370_000_000],
    ['+$126.4B', 126_400_000_000, 126_400_000_000],
    ['$107,531', 107530.91197, 107530.91197],
    ['$1,200.00', 1200, 1200],
    ['4.4M', 4_424_796, 4_424_796],
  ];
  for (const [shown, raw, exported] of same) assert.equal(exactCsvCell(shown, raw), exported, shown);
  // A year, a rank behind a figure, a range sorted by its lower end, and a missing amount.
  const different: [string, unknown][] = [
    ['2024', 2024], ['$288.67B', 1], ['$1,001 to $15,000', 1001], ['Not reported', NaN], ['$3.30B', undefined],
  ];
  for (const [shown, raw] of different) assert.equal(exactCsvCell(shown, raw), shown);
});

test('a column that still holds short amounts says so', () => {
  const columns = [{ key: 'total', label: 'Total' }, { key: 'title', label: 'Title' }];
  const { headings } = tableForCsv(columns, [{ cells: { total: '$45.7B', title: 'Changes to the H-1B' } }]);
  assert.deepEqual(headings, ['Total (rounded)', 'Title']);
});
