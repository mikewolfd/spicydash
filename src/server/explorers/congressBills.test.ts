import { billWithCongress } from '../billVersions.ts';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  transformBillSectionDiffItemRows,
  transformBillVersionDiffRows,
} from './datasets/billDiffsExplorer.ts';
import {
  buildCongressBillsDataset,
  indexCongressBills,
  matchCongressBills,
  sortCongressBills,
  toCongressBillRow,
} from './datasets/congressBillsExplorer.ts';

const SUBJECT_ROWS = [
  { bill_id: '119-hr-1', policy_area: 'Health', subjects: ['Medicare', 'Taxation'] },
  { bill_id: '119-hr-10', policy_area: 'Energy', subjects: ['Oil and gas'] },
  { bill_id: '111-hr-3590', policy_area: 'Health', subjects: ['Medicaid', 'Medicare'] },
];
const BILL_ROWS = [
  { bill_id: '119-hr-1', title: 'Medicare Act', sponsor_full_name: 'JANE DOE', latest_action_date: '2026-05-01', policy_area: 'Health' },
  { bill_id: '93-hr-7', title: 'Old Act', latest_action_date: '1973-02-01', policy_area: null },
];

describe('bills and resolutions', () => {
  const index = indexCongressBills(SUBJECT_ROWS, BILL_ROWS);
  const ids = (query?: string, filter?: string) => matchCongressBills(index, query, filter).map((b) => b.billId);

  it('counts a bill that is in both tables once', () => {
    assert.equal(index.bills.length, 4);
    assert.equal(index.titledCount, 2);
    const dataset = buildCongressBillsDataset(index, index.bills, 423_246);
    assert.equal(dataset.scannedRows, 4);
    assert.equal(dataset.sourceTotalRows, 423_246);
  });

  it('says that a title search can miss a bill while titles are only partly loaded', () => {
    const dataset = buildCongressBillsDataset(index, [], 423_246);
    assert.match(dataset.scopeNote ?? '', /searchable for only 2 of them, so a title search can miss a bill/);
    assert.doesNotMatch(dataset.searchPlaceholder, /title|sponsor/i);
    const whole = indexCongressBills(SUBJECT_ROWS, BILL_ROWS, true);
    assert.equal(buildCongressBillsDataset(whole, [], 4).scopeNote, undefined);
  });

  it('searches subjects, bill numbers and loaded titles, exact matches first', () => {
    assert.deepEqual(ids('medicare', '119th Congress'), ['119-hr-1']);
    assert.deepEqual(ids('H.R. 1'), ['119-hr-1']);
    assert.deepEqual(ids('hr 10'), ['119-hr-10']);
    assert.deepEqual(ids('111-hr-3590'), ['111-hr-3590']);
    assert.deepEqual(ids('old act'), ['93-hr-7']);
    assert.deepEqual(ids('subject:"Medicare"'), ['119-hr-1', '111-hr-3590']);
    assert.deepEqual(ids('subject:medic'), []);
  });

  it('sorts all matches before a page is cut, so the oldest bill comes first', () => {
    const many = Array.from({ length: 3500 }, (_, i) => ({ bill_id: `119-hr-${i + 1}`, subjects: ['Taxation'] }));
    const big = indexCongressBills([...many, { bill_id: '103-hr-2264', subjects: ['Taxation'] }], []);
    const oldestFirst = sortCongressBills(matchCongressBills(big, 'taxation', 'all'), 'congress', 'asc');
    assert.equal(oldestFirst.length, 3501);
    assert.equal(oldestFirst[0].billId, '103-hr-2264');
  });

  it('does not present subjects as a title', () => {
    const row = toCongressBillRow(index.bills.find((b) => b.billId === '111-hr-3590')!);
    assert.equal(row.cells.title, 'Title not loaded; open the bill to read it');
    assert.equal(row.cells.congress, '111th Congress (2009–2010)');
    assert.equal(row.cellDestinations?.bill?.kind, 'archetype');
  });
});

describe('bill version changes', () => {
  it('uses correct ordinals', () => {
    assert.equal(billWithCongress('103-hr-1'), 'H.R. 1 (103rd Congress)');
    assert.equal(billWithCongress('101-s-2'), 'S. 2 (101st Congress)');
    assert.equal(billWithCongress('112-hr-5'), 'H.R. 5 (112th Congress)');
  });

  it('filters by policy area only, and lists the largest change first whether or not its title is loaded', () => {
    const rows = transformBillVersionDiffRows(
      [
        { bill_id: '119-hr-1', to_version_code: 'enrolled-bill', to_version_date: null, added_count: 1, modified_count: 0, removed_count: 0 },
        { bill_id: '109-hr-5', to_version_code: 'enrolled-bill', to_version_date: '2005-07-01T04:00:00Z', added_count: 500, modified_count: 3, removed_count: 2 },
        { bill_id: '109-hr-6', to_version_code: 'reported-in-house', added_count: 0, modified_count: 0, removed_count: 0 },
      ],
      [
        { bill_id: '119-hr-1', policy_area: 'Health' },
        { bill_id: '109-hr-5', policy_area: 'Energy' },
        { bill_id: '109-hr-6', policy_area: null },
      ],
      [{ bill_id: '119-hr-1', title: 'Medicare Act' }]
    );
    assert.deepEqual(rows.map((r) => r._filterVal), ['Energy', 'Health', 'No policy area assigned']);
    assert.equal(rows[1].cellSubtext?.bill, 'Medicare Act');
    assert.equal(rows[1].cells.date, 'Not reported');
    assert.equal(rows[1].sortValues?.date, undefined);
  });

  it('lists comparisons with an amendment document last and says that they are not edits', () => {
    const pair = (bill_id: string, to_version_code: string, added_count: number) => ({ bill_id, from_version_code: 'eh', to_version_code, added_count, modified_count: 0, removed_count: 0 });
    const rows = transformBillVersionDiffRows([pair('116-hr-133', 'eas2', 6246), pair('119-hr-1', 'enr', 40)], [], []);
    assert.deepEqual(rows.map((r) => r.cells.bill), ['H.R. 1 (119th Congress)', 'H.R. 133 (116th Congress)']);
    assert.equal(rows[0].cellSubtext, undefined);
    assert.match(rows[1].cellSubtext?.changes ?? '', /not edits/);
    assert.equal(rows[1].cells.versions, 'Engrossed (House) → Engrossed amendment (Senate), no. 2');
  });

  it('separates "no dollar change" from "not reported" and does not repeat "Section"', () => {
    const [changed, unknown] = transformBillSectionDiffItemRows(
      [
        { bill_id: '119-s-91', op: 'added', section_number: 'Sec. 101', heading: 'Wildfire', financial_amounts_changed: false },
        { bill_id: '119-s-91', op: 'unchanged', section_number: '', heading: '', financial_amounts_changed: null },
      ],
      []
    );
    assert.equal(changed.cells.section, 'Section 101: Wildfire');
    assert.equal(changed.cells.dollarFlag, 'No dollar change');
    assert.equal(unknown.cells.dollarFlag, 'Not reported');
  });
});
