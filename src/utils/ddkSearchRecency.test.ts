import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeDdkSearchResponse } from './ddkSearchEngine.ts';
import { mergeSearchMatchesSafely, type MergeSearchOptions } from './ddkSearchMerge.ts';

const today = '2026-01-01';
const row = (key: string, score: number, date?: string, tier = 1, plane = 'sparse') => ({
  key, dataset: 'federal-register', title: key, date,
  rank: { scoreScale: 'calibrated_v1', plane, tier, score, effectiveScore: score },
});

function ranking(rows: unknown[], options: MergeSearchOptions = {}) {
  const { candidates } = normalizeDdkSearchResponse({ rows });
  return mergeSearchMatchesSafely([], candidates, { nowDate: today, ...options }).map((match) => match.key);
}

test('control #5 — primary and secondary live IDs precede name pins, local partials and newer prose', () => {
  const { candidates } = normalizeDdkSearchResponse({ rows: [
    row('prose', 1, today, 2, 'passage'),
    row('new title', 1, today),
    row('proposed', 0.9, '2023', 0),
    row('final', 0.9, '2024', 0),
    row('primary', 0.01, '1995', 0, 'exact'),
  ] });
  const { match } = candidates[0];
  const local = [
    { ...match, key: 'name', title: 'Clean water' },
    { ...match, key: 'alias', aliasNote: 'Short name' },
    { ...match, key: 'partial' },
    { ...match, key: 'number', identifierMatched: 'CMS-2442-F' },
  ];
  const merged = mergeSearchMatchesSafely(local, candidates, { query: 'clean water', nowDate: today });
  assert.deepEqual(merged.map((m) => m.key),
    ['number', 'primary', 'final', 'proposed', 'name', 'alias', 'partial', 'new title', 'prose']);
  assert.deepEqual(merged.filter((m) => m.liveIdMatch).map((m) => m.key), ['primary', 'final', 'proposed']);
  assert.ok(merged.every((m) => !('rank' in m)));
  assert.deepEqual(ranking([row('older', 0.6, '1995', 0, 'exact'), row('today', 0.59, today, 0, 'exact')]),
    ['older', 'today']);
});

test('control #5 — missing, rolled over and invalid dates give no boost, nor does an abstention', () => {
  for (const date of [undefined, '', 'not a date', '2025-02-30', '2025-02-29', '2026-13-01', '2026-1-1']) {
    assert.deepEqual(ranking([row('weaker', 0.5, date), row('stronger', 0.501)]), ['stronger', 'weaker'], date);
  }
  const zero = row('zero', 0, today);
  const positive = row('positive', 0.001);
  assert.deepEqual(ranking([zero, positive]), ['positive', 'zero']);
  assert.deepEqual(ranking([{ ...zero, rank: { ...zero.rank, effectiveScore: 0.0001 } }, positive]), ['positive', 'zero']);
  assert.deepEqual(ranking([{ ...zero, rank: { ...zero.rank, score: 0.1 } }, positive]), ['positive', 'zero']);
});

test('control #5 — thm_ux2 caps future dates, halves at 365 days and preserves a 0.13 margin', () => {
  const todayHit = row('today', 0.5, today);
  assert.deepEqual(ranking([todayHit, row('future', 0.499, '2027-01-01')]), ['today', 'future']);
  assert.deepEqual(ranking([row('future', 0.5, '2099'), row('rival', 0.619)]), ['future', 'rival']);
  assert.deepEqual(ranking([row('future', 0.5, '2099'), row('rival', 0.621)]), ['rival', 'future']);
  for (const date of ['2025', '2025-01-01']) {
    assert.deepEqual(ranking([row('past', 0.5, date), row('rival', 0.559)]), ['past', 'rival']);
    assert.deepEqual(ranking([row('past', 0.5, date), row('rival', 0.561)]), ['rival', 'past']);
  }
  assert.deepEqual(ranking([row('older', 0.63, '1995'), todayHit]), ['older', 'today']);
  assert.deepEqual(ranking([todayHit, row('rival', 0.501)], { recencyPolicy: 'none' }), ['rival', 'today']);
  assert.deepEqual(ranking([{ ...todayHit, recencyPolicy: 'none' }, row('rival', 0.501)]), ['rival', 'today']);
  assert.deepEqual(ranking([todayHit, row('rival', 0.501)], { nowDate: new Date('2026-01-01T23:59Z') }), ['today', 'rival']);
});

test('control #5 — choose the fresher edition before damping repeated titles and retain the publication date', () => {
  const rows = [
    { ...row('proposed', 0.52, '1995'), title: 'Home care' },
    { ...row('final', 0.5, '1994'), publication_date: today, title: 'Home care' },
    { ...row('another', 0.46, '2025'), title: 'Another rule' },
  ];
  const { candidates } = normalizeDdkSearchResponse({ rows });
  assert.deepEqual(candidates.map(({ match }) => match.date), ['1995', today, '2025']);
  assert.match(candidates[1].match.subtitle, /2026-01-01/);
  assert.deepEqual(ranking(rows), ['final', 'another', 'proposed']);
  assert.deepEqual(ranking(rows, { dampRepeatedTitles: false }), ['final', 'proposed', 'another']);
  assert.deepEqual(candidates.map((item) => item.score), [0.52, 0.5, 0.46]);
});
