import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_30 } from '../../data/dashboardDirectory.ts';
import type { DataTableRow } from '../../types/visualizations.ts';
import { buildCsvDocument } from '../../utils/displayNormalization.ts';
import { transformCongressBillsCatalog } from './datasets/billDiffsExplorer.ts';
import { transformBudgetHistoryRows } from './datasets/budgetExplorer.ts';
import { transformUsaspendingAwardRows } from './datasets/contractingAtlasExplorer.ts';
import { transformPartDExplorerRows } from './datasets/healthcareExplorer.ts';
import { transformFecOutsideSpenderExplorerRows } from './datasets/moneyInfluenceExplorer.ts';
import {
  EXPLORER_DASHBOARD_IDS,
  filterSortPaginateExplorerRows,
  parseExplorerDateKey,
  topFilterOptions,
} from './explorerCore.ts';
import { EXPLORER_REGISTRY } from './registry.ts';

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

test('EXPLORER_REGISTRY covers all 30 dashboards 1-to-1 with loader functions', () => {
  const dirIds = DASHBOARD_DIRECTORY_30.map((d) => d.id).sort();
  assert.deepEqual(Object.keys(EXPLORER_REGISTRY).sort(), [...EXPLORER_DASHBOARD_IDS].sort());
  assert.deepEqual([...EXPLORER_DASHBOARD_IDS].sort(), dirIds);
  for (const id of EXPLORER_DASHBOARD_IDS) {
    assert.equal(typeof EXPLORER_REGISTRY[id], 'function');
  }
});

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
  assert.equal(
    csv,
    'Entity Name,Details\n"Acme, Inc.","Said ""hello""\nworld"\nPlain Corp,Clean text'
  );
});

test('pure explorer transforms produce expected rows, sort order, and filter keys', () => {
  assert.equal(parseExplorerDateKey('3/9/2026'), '2026-03-09');
  assert.equal(parseExplorerDateKey('2026-11-02T10:00:00Z'), '2026-11-02');
  assert.deepEqual(
    topFilterOptions(['EPA', 'HHS', 'EPA', '—', ''], 2).map((o) => o.value),
    ['EPA', 'HHS']
  );

  const budgetRows = transformBudgetHistoryRows([
    { component: 'outlay', category: 'Total', subcategory: 'Total', fiscal_year: 2025, actual_value_billions: 7000, gdp_billions: 30000 },
    { component: 'revenue', category: 'Total', subcategory: 'Total', fiscal_year: 2025, actual_value_billions: 5200, gdp_billions: 30000 },
  ]);
  assert.equal(budgetRows.length, 1);
  assert.equal(budgetRows[0].cells.year, 'FY 2025');
  assert.equal(budgetRows[0].cells.deficit, '-$1,800B');

  const fecRows = transformFecOutsideSpenderExplorerRows([
    { spender_id: 'C00571703', spender_name: 'SENATE LEADERSHIP FUND', candidate_name: 'DOE, JANE', support_oppose: 'O', total: 5_000_000, source_cycle: '2026' },
    { spender_id: 'C00571703', spender_name: 'SENATE LEADERSHIP FUND', candidate_name: 'SMITH, BOB', support_oppose: 'S', total: 2_000_000, source_cycle: '2026' },
  ]);
  assert.equal(fecRows.length, 1);
  assert.equal(fecRows[0].cells.total, '$7M');
  assert.equal(fecRows[0].cells.oppose, '$5M');
  assert.equal(fecRows[0].cellDestinations?.committee?.kind, 'archetype');

  const awardRows = transformUsaspendingAwardRows([
    { award_key: 'A1', recipient_name: 'ACME LABS', awarding_agency_code: '075', federal_action_obligation: 12_000_000, action_date: '2026-04-01' },
  ]);
  assert.equal(awardRows[0].cells.agency, 'Department of Health and Human Services');
  assert.equal(awardRows[0].cells.amount, '$12M');

  const partDRows = transformPartDExplorerRows([
    { brand_name: 'ELIQUIS', generic_name: 'APIXABAN', manufacturer_name: 'BMS', benefit_year: 2024, total_spending_usd: 20_000_000_000, beneficiaries: 4_000_000, spending_per_beneficiary_usd: 5000 },
  ]);
  assert.equal(partDRows[0].cells.spending, '$20B');

  const billsCatalog = transformCongressBillsCatalog(
    [{ bill_id: '119-hr-1', subjects: ['Medicare', 'Taxation'] }],
    [{ bill_id: '119-hr-1', congress: 119, bill_type: 'hr', bill_number: 1, title: 'Medicare Act', sponsor_full_name: 'JANE DOE', latest_action_date: '2026-05-01', policy_area: 'Health' }],
    'medicare',
    '119th Congress'
  );
  assert.equal(billsCatalog.matchedTotal, 1);
  assert.equal(billsCatalog.rows[0].cells.bill, 'H.R. 1');
});
