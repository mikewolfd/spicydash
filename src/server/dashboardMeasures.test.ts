import assert from 'node:assert/strict';
import test from 'node:test';
import { describeCoverage } from './core/parquetSlice.ts';
import { formatVersionDates } from './insights/extended/extendedHelpers.ts';
import { committeeReports } from './committeeReports.ts';
import { summarizeFecMatters } from './fecMatters.ts';

test('Full rankings reject truncated reads and release mismatches. Previews identify file order.', () => {
  const slice = { rows: [{}], totalRows: 2, sampled: true };
  assert.throws(() => describeCoverage('example', slice, 2), /Incomplete/);
  assert.throws(() => describeCoverage('example', { ...slice, sampled: false }, 2), /Incomplete/);
  assert.throws(() => describeCoverage('example', slice, 4, true), /Incomplete/);
  assert.equal(describeCoverage('example', slice, 2, true), 'Last 1 of 2 rows in file order');
  assert.equal(describeCoverage('example', { rows: [{}, {}], totalRows: 2, sampled: false }, 2), 'All 2 rows');
});

test('A committee report has one package, a covered Congress and a range across extractions', () => {
  const sample = { package_id: 'CRPT-119srpt29', covered_congress: '118', date_issued: '2025-06-10' };
  const reports = committeeReports([
    { ...sample, distinct_bills: 548 }, { ...sample, distinct_bills: 546 },
    { ...sample, distinct_bills: 548 }, { package_id: 'CRPT-118hrpt979' },
  ]);
  assert.equal(reports.length, 2);
  assert.equal(reports[0].meta.reportCitation, 'S. Rept. 119-29');
  assert.equal(reports[0].meta.periodLabel, '118th Congress');
  assert.equal(reports[0].bills, '546–548');
  assert.equal(reports[1].bills, '');
  assert.equal(reports[1].meta.periodLabel, '');
});

test('FEC collections can repeat a matter. A determination of zero is distinct from a missing or disputed amount.', () => {
  const row = (matter_id: string, final_determination_amount?: number) => ({
    matter_type: 'administrative_fine', matter_id, final_determination_amount, payment_amount: 800,
  });
  const summary = summarizeFecMatters([
    row('a', 50), row('a', 50), row('b', 0), row('c'), row('d', 20), row('d', 10),
    { matter_id: 'e', matter_type: 'advisory_opinion' },
  ]);
  assert.equal(summary.matters.length, 5);
  assert.deepEqual(summary.determinations.map(f => f.amount), [50, 0]);
  assert.equal(summary.missingOrConflicting, 2);
  assert.equal(summary.total, 50);
});

test('Partial dates identify the dated printing in a version comparison', () => {
  assert.equal(formatVersionDates('2020-11-16', ''), 'First version only · 2020-11-16');
  assert.equal(formatVersionDates('', '2021-05-01'), 'Second version only · 2021-05-01');
  assert.equal(formatVersionDates('', ''), 'Undated');
  assert.equal(formatVersionDates('2020-11-16', '2021-05-01'), '2020-11-16 to 2021-05-01');
});
