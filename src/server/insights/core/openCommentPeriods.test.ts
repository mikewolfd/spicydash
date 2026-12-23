import assert from 'node:assert/strict';
import test from 'node:test';
import { createOpenDocketCollector, openCommentStats, openCommentsTable } from './openCommentPeriods.ts';

const TODAY = '2026-12-23';

test('keeps dockets open today and counts comments only since they opened', () => {
  const c = createOpenDocketCollector(TODAY);
  c.addPeriods([
    { docket_ids: ['FWS-1'], open_date: '2026-12-01', close_date: '2026-12-28' },
    // A second document of the same docket keeps it open longer
    { docket_ids: ['FWS-1'], open_date: '2026-12-10', close_date: '2027-01-15' },
    { docket_ids: ['EPA-2'], open_date: '2026-12-20', close_date: TODAY },
    { docket_ids: ['OLD-3'], open_date: '2026-10-01', close_date: '2026-12-22' },
    { docket_ids: ['SOON-4'], open_date: '2026-12-24', close_date: '2027-01-24' },
    { docket_ids: ['TYPO-5'], open_date: '2026-12-01', close_date: '2062-01-24' },
  ]);
  assert.deepEqual([...c.dockets.keys()], ['FWS-1', 'EPA-2']);
  c.addTitles([
    { docket_id: 'FWS-1', title: 'Polar bears', agency_code: 'FWS' },
    { docket_id: 'EPA-2', title: 'Water', agency_code: 'EPA' },
  ]);
  c.addComments([
    { docket_id: 'EPA-2', day: '2026-12-21', comment_count: 5 },
    { docket_id: 'FWS-1', day: '2026-11-30', comment_count: 1000 },
    { docket_id: 'FWS-1', day: '2026-12-02', comment_count: 7 },
    { docket_id: 'FWS-1', day: '2026-12-11', comment_count: 3 },
  ]);
  const dockets = [...c.dockets.values()];
  const [table] = openCommentsTable(dockets, []);
  assert.deepEqual(
    table.rows.map((r) => [r.cells.title, r.cells.comments, r.cells.closes]),
    [['Polar bears', '10', '2027-01-15'], ['Water', '5', TODAY]]
  );
  assert.equal(table.rows[0].cellHrefs?.title?.url, 'https://www.regulations.gov/docket/FWS-1');
  const [stat] = openCommentStats(dockets, TODAY);
  assert.equal(stat.numericValue, 2);
  assert.match(stat.plainNote ?? '', /^Rules and notices that anyone can comment on now\. One closes within/);
});

test('shows nothing when no docket is open', () => {
  assert.deepEqual(openCommentsTable([], []), []);
  assert.deepEqual(openCommentStats([], TODAY), []);
});
