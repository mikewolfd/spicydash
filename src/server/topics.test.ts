import assert from 'node:assert/strict';
import test from 'node:test';
import { createAtlas } from '../utils/graphKernel.ts';
import { topicProfile, type BillSummaryMeta } from './topics.ts';

const atlas = createAtlas(
  [
    {
      resource: 'm',
      pref_label: 'Medicare',
      scheme: 'urn:ref:atlas-resource-scheme:crs-legislative-subject-terms',
    },
  ],
  []
);

function loadProfile(
  bills: { bill_id: string; subjects: string[] }[],
  meta: (ids: string[]) => Map<string, BillSummaryMeta>
) {
  return topicProfile(atlas.exact('Medicare'), 'legal', async () => bills, async (ids) => meta(ids));
}

const BILLS = Array.from({ length: 400 }, (_, i) => ({
  bill_id: `119-hr-${i + 1}`,
  subjects: ['Medicare'],
}));

test('the newest bill of a large subject is listed even when it is last in the file', async () => {
  const page = await loadProfile(
    BILLS,
    (ids) =>
      new Map(
        ids.map((id) => [
          id,
          { title: `Title ${id}`, latestActionDate: id === '119-hr-400' ? '2026-12-18' : '2025-02-01' },
        ])
      )
  );
  const recent = page.tables.find((t) => t.id === 'topic-recent-bills')!;
  assert.equal(recent.title, 'Recent bills and resolutions');
  assert.equal(recent.rows.length, 40);
  assert.equal(recent.rows[0].cells.bill, 'H.R. 400');
});

test('the bill count opens the list for exactly that subject', async () => {
  const page = await loadProfile(BILLS, () => new Map());
  const byCongress = page.tables.find((t) => t.id === 'topic-bills')!;
  assert.deepEqual(byCongress.rows[0].cellDestinations?.count, {
    kind: 'dashboard',
    insightId: 'bill-version-changes',
    label: 'Browse 400 Medicare bills in the 119th Congress',
    explorer: { tab: 'bills', filter: '119th Congress', query: 'subject:"Medicare"' },
  });
});

test('without dates the list does not claim to be recent, and no site name stands in for a date', async () => {
  const page = await loadProfile(BILLS, () => new Map());
  const recent = page.tables.find((t) => t.id === 'topic-recent-bills')!;
  assert.doesNotMatch(recent.title, /recent/i);
  assert.equal(recent.rows[0].cells.action, 'Date not listed');
  assert.equal(recent.rows[0].cells.official, 'Congress.gov');
  assert.match(recent.rows[0].cellHrefs!.official.url, /^https:\/\/www\.congress\.gov\//);
});
