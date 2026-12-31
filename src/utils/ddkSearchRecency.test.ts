import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeDdkSearchResponse } from './ddkSearchEngine.ts';
import { compareLiveEntries, mergeSearchMatchesSafely, type DdkSearchRowCandidate, type MergeSearchOptions } from './ddkSearchMerge.ts';
import { scoreMatchRelevance, type SearchRankSignals } from './searchRanking.ts';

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

type Calibration = NonNullable<SearchRankSignals['calibrated']>;

function hit(key: string, score: number, tier?: Calibration['tier'], plane: Calibration['plane'] = 'sparse'): DdkSearchRowCandidate {
  return {
    score, coverageLabel: 'rules',
    match: {
      key, title: key, subtitle: '', archetype: 'federal-rule', archetypeLabel: 'Rule',
      catalog: 'spicygov', dataset: 'federal-register', engineGroup: 'legal-policy',
      rank: { liveScore: score, ...(tier !== undefined && { calibrated: { tier, plane, score, effectiveScore: score } }) },
    },
  };
}

function order(...rows: DdkSearchRowCandidate[]) {
  return mergeSearchMatchesSafely([], rows, { query: 'water', nowDate: '2026-01-01' }).map((m) => m.key);
}

test('the former NaN cycle has one strict order in all six permutations', () => {
  const a = hit('A', 0.9);
  const b = hit('B', 0.8);
  const c = hit('C', 0.7);
  // The old NaN fallback used backend scores for A/B and B/C, but C beat A by title.
  b.match.archetype = 'unknown' as typeof b.match.archetype;
  c.match.title = 'Water';
  const scored = (item: typeof a, unifiedScore: number) => ({
    item, unifiedScore, tier: 3, calibrated: false, positive: true, primaryId: false,
    baseScore: item.score, dampedLiveScore: item.score, listPlace: 0,
  });
  for (const poison of [NaN, Infinity, -Infinity]) {
    const A = scored(a, scoreMatchRelevance('water', a.match));
    const B = scored(b, poison);
    const C = scored(c, scoreMatchRelevance('water', c.match));
    for (const [x, y, z] of [[A, B, C], [A, C, B], [B, A, C], [B, C, A], [C, A, B], [C, B, A]]) {
      assert.equal(compareLiveEntries(x, x), 0);
      assert.equal(compareLiveEntries(x, y), -compareLiveEntries(y, x));
      if (compareLiveEntries(x, y) < 0 && compareLiveEntries(y, z) < 0) assert.ok(compareLiveEntries(x, z) < 0);
      assert.deepEqual([x, y, z].sort(compareLiveEntries).map((r) => r.item.match.key), ['C', 'A', 'B']);
      assert.deepEqual(order(x.item, y.item, z.item), ['C', 'A', 'B']);
    }
  }
  for (const name of ['unknown', 'constructor', '__proto__']) {
    b.match.archetype = name as typeof b.match.archetype;
    assert.equal(scoreMatchRelevance('water', b.match), 0.8 * 80);
  }
  // Poison an independent rank signal so the comparator must still handle a non-finite sum.
  b.match.archetype = 'corporate-family';
  b.match.engineGroup = 'organizations';
  b.match.rank!.linkedRecords = NaN;
  assert.deepEqual(order(b, a, c), ['C', 'A', 'B']);
});

test('invalid direct calibrations lose ID precedence even when they bypass wire parsing', () => {
  for (const bad of [
    { tier: -1 }, { tier: 0.5 }, { tier: 4 }, { tier: NaN }, { score: -1 }, { score: 1.1 },
    { score: Infinity }, { score: NaN }, { effectiveScore: NaN }, { effectiveScore: Infinity },
  ]) {
    const malformed = hit('bad', 1, 0, 'exact');
    Object.assign(malformed.match.rank!.calibrated!, bad);
    const result = mergeSearchMatchesSafely([], [malformed, hit('body', 0.1, 2)]);
    assert.deepEqual(result.map((m) => m.key), ['body', 'bad']);
    assert.ok(!result[1].liveIdMatch);
  }
});

test('zero-score exact and secondary IDs abstain even with positive effective scores and recent dates', () => {
  const zero = hit('zero', 0, 0, 'exact');
  zero.match.rank!.calibrated!.effectiveScore = 1;
  zero.match.date = '2026-01-01';
  const merged = mergeSearchMatchesSafely([], [zero, hit('secondary', 0, 0), hit('body', 0.2, 2), hit('title', 0.1, 1)]);
  assert.deepEqual(merged.map((m) => m.key), ['title', 'body', 'zero', 'secondary']);
  assert.ok(merged.every((m) => !m.liveIdMatch));
});

test('IDs and positive group IDs neither receive nor consume repeat-title discounts', () => {
  const rows = [
    hit('P1', 1, 0, 'exact'), hit('P2', 0.9, 0, 'exact'), hit('P3', 0.8, 0, 'exact'),
    hit('S1', 1, 0), hit('S2', 0.9, 0), hit('S3', 0.8, 0),
    hit('G1', 1, 1), hit('T1', 0.95, 1), hit('G2', 0.9, 1), hit('T2', 0.8, 1), hit('T3', 0.7, 1),
  ];
  for (const { match } of rows) {
    if (!match.key.endsWith('3')) match.title = 'Same rule';
    match.groupId = match.key.startsWith('G') ? '27' : '0';
  }
  assert.deepEqual(order(...rows), ['P1', 'P2', 'P3', 'S1', 'S2', 'S3', 'G1', 'T1', 'G2', 'T3', 'T2']);
});

test('a native mirror takes its own tier, ID status, score and repeat-title slot', () => {
  const mirror = hit('2024-08363::202404', 1, 0, 'exact');
  Object.assign(mirror.match, { catalog: 'spicyregs', dataset: 'federal-register-documents', externalUrl: 'https://ddk.spicygov.ai/table' });
  const native = hit('2024-08363', 0.7, 2);
  const sibling = hit('sibling', 0.8, 2);
  native.match.title = sibling.match.title = 'Same title';
  const merged = mergeSearchMatchesSafely([], [mirror, native, sibling, hit('title', 0.01, 1), hit('other', 0.65, 2)]);
  assert.deepEqual(merged.map((m) => m.key), ['title', 'sibling', 'other', native.match.key]);
  assert.ok(!merged.at(-1)?.liveIdMatch);
  assert.deepEqual(order(mirror, native, hit('other', 0.75, 2)), ['other', native.match.key]);
});

test('ordinal ties, UTC timestamps and recency above a legacy score of three', () => {
  assert.deepEqual(order(hit('a', 1, 1), hit('Z', 1, 1)), ['Z', 'a']);
  const recent = hit('recent', 0.5, 1);
  recent.match.date = '2025-12-31T23:45:30.125-02:00';
  assert.deepEqual(order(recent, hit('older', 0.6199, 1)), ['recent', 'older']);
  const wire = normalizeDdkSearchResponse({ rows: [row('wire', 0.5, recent.match.date)] });
  assert.equal(wire.candidates[0].match.date, today);
  recent.match.date = '2025-02-30T00:00:00Z';
  assert.deepEqual(order(recent, hit('older', 0.501, 1)), ['older', 'recent']);
  const high = hit('high', 3);
  assert.ok(scoreMatchRelevance('water', { ...high.match, rank: { liveScore: 3.12 } }) >
    scoreMatchRelevance('water', high.match));
});

test('raw live scores cannot outrank official, agency or person matches, and boosts survive normalization', () => {
  const raw = hit('raw', 25);
  const official = hit('official', 0.1);
  official.match.rank!.officialCode = true;
  const agency = hit('agency', 0.1);
  Object.assign(agency.match, { engineGroup: 'organizations', archetype: 'federal-agency' });
  agency.match.rank!.exactAgencyName = true;
  const person = hit('person', 0.1);
  Object.assign(person.match, { archetype: 'member-of-congress', title: 'Water' });
  for (const pin of [official, agency, person]) assert.deepEqual(order(raw, pin), [pin.match.key, 'raw']);
  const recent = hit('recent', 3);
  const rival = hit('rival', 3.5);
  assert.deepEqual(order(recent, rival), ['rival', 'recent']);
  recent.match.date = today;
  assert.deepEqual(order(recent, rival), ['recent', 'rival']);
  assert.deepEqual(order(recent, hit('larger', 5)), ['larger', 'recent']);
});

test('minute precision works on the wire and in the merge, while 24:00 and invalid clock values never roll over', () => {
  for (const [date, valid] of [
    ['2026-01-01T23:59Z', true], ['2025-12-31T23:45-02:00', true],
    ['2025-12-31T24:00:00Z', false], ['2025-12-31T24:00Z', false],
    ['2026-01-01T23:60Z', false], ['2026-01-01T23:59:60Z', false],
  ] as const) {
    const recent = hit('recent', 0.5, 1);
    recent.match.date = date;
    const expected = valid ? ['recent', 'older'] : ['older', 'recent'];
    assert.deepEqual(order(recent, hit('older', 0.6199, 1)), expected, date);
    assert.deepEqual(ranking([row('recent', 0.5, date), row('older', 0.6199)]), expected, date);
  }
});
