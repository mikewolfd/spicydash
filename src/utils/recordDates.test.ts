import assert from 'node:assert/strict';
import test from 'node:test';
import type { GraphEdgeRecord } from '../types/graph.ts';
import { formatRecordDate, formatRecordDateRange, knownIsoDate, latestDatedLink } from './recordDates.ts';
import { formatEdgeDates } from './relationshipGrouping.ts';

test('a date shows no more than the source knows', () => {
  assert.equal(formatRecordDate('2019-01-03', 'congress'), '2019');
  assert.equal(formatRecordDate('2019-05-14', 'month'), 'May 2019');
  assert.equal(formatRecordDate('2019-05-14', 'year'), '2019');
  assert.equal(formatRecordDate('2019-01-01', 'exact_day'), 'Jan 1, 2019');
  assert.equal(formatRecordDate('2019-01-01'), '2019');
  assert.deepEqual(['congress', 'month', 'exact_day'].map((p) => knownIsoDate('2019-05-14', p)), ['2019', '2019-05', '2019-05-14']);
});

test('a range keeps the same limits, and a missing end is not called undated', () => {
  assert.equal(formatRecordDateRange('2019-01-03', '2023-01-02', 'congress'), '2019–2023');
  assert.equal(formatRecordDateRange('2019-05-01', '2020-06-30', 'month'), 'May 2019 to Jun 2020');
  assert.equal(formatRecordDateRange('2025-01-03', '2027-01-03', 'exact_day'), 'Jan 3, 2025 to Jan 3, 2027');
  assert.equal(formatRecordDateRange('1987-01-01', '2026-12-31'), '1987–2026');
  assert.equal(formatRecordDateRange('', '2027-01-03', 'exact_day'), 'Through Jan 3, 2027');
  assert.equal(formatRecordDateRange('2025-01-03', '', 'exact_day'), 'Jan 3, 2025');
});

test('a committee seat known only by Congress shows years, and the newest link keeps its precision', () => {
  const seat = (over: Partial<GraphEdgeRecord>) => ({ relationshipType: 'committee_member', isCurrent: false, ...over }) as GraphEdgeRecord;
  const byCongress = seat({ validFrom: '2019-01-03', validThrough: '2023-01-02', datePrecision: 'congress' });
  assert.equal(formatEdgeDates(byCongress), '2019–2023');
  const exact = seat({ validFrom: '2024-01-01', datePrecision: 'exact_day' });
  assert.equal(latestDatedLink([byCongress, exact, seat({})]), exact);
  assert.equal(latestDatedLink([seat({})]), null);
});
