import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStaleDataNotice,
  loadWithStaleFallback,
  type StaleFallbackSlot,
} from './multiCatalogGraphService.ts';

test('loadWithStaleFallback returns fresh non-stale data on live load and marks stale with prior asOf on refresh failure', async () => {
  let slot: StaleFallbackSlot<string[]> | null = null;
  const loggedErrors: unknown[] = [];
  const firstAsOf = '2026-12-15T12:00:00.000Z';

  // 1. Live load succeeds -> fresh snapshot stored with asOf
  const live = await loadWithStaleFallback<string[]>({
    load: async () => ['EO 14443'],
    getLastGood: () => slot,
    setLastGood: (next) => {
      slot = next;
    },
    emptyValue: [],
    onError: (err) => loggedErrors.push(err),
    nowIso: () => firstAsOf,
  });
  assert.equal(live.stale, false);
  assert.equal(live.failed, false);
  assert.equal(live.asOf, firstAsOf);
  assert.deepEqual(live.data, ['EO 14443']);
  assert.equal(loggedErrors.length, 0);

  // 2. Subsequent refresh fails -> must return prior snapshot explicitly marked stale=true with prior asOf
  const stale = await loadWithStaleFallback<string[]>({
    load: async () => {
      throw new Error('Upstream 503');
    },
    getLastGood: () => slot,
    setLastGood: (next) => {
      slot = next;
    },
    emptyValue: [],
    onError: (err) => loggedErrors.push(err),
    nowIso: () => '2026-12-15T14:00:00.000Z',
  });
  assert.equal(stale.stale, true);
  assert.equal(stale.failed, false);
  assert.equal(stale.asOf, firstAsOf);
  assert.deepEqual(stale.data, ['EO 14443']);
  assert.equal(loggedErrors.length, 1);
});

test('loadWithStaleFallback reports failed=true and stale=false on cold failure with no prior snapshot', async () => {
  let slot: StaleFallbackSlot<string[]> | null = null;
  let errorCount = 0;
  const cold = await loadWithStaleFallback<string[]>({
    load: async () => {
      throw new Error('Network unreachable');
    },
    getLastGood: () => slot,
    setLastGood: (next) => {
      slot = next;
    },
    emptyValue: [],
    onError: () => {
      errorCount += 1;
    },
  });
  assert.deepEqual(cold.data, []);
  assert.equal(cold.failed, true);
  assert.equal(cold.stale, false);
  assert.equal(cold.asOf, null);
  assert.equal(errorCount, 1);
});

test('buildStaleDataNotice returns undefined when fresh and aggregates oldest asOf + deduped sources when stale', () => {
  assert.equal(
    buildStaleDataNotice([
      { label: 'Executive orders', stale: false, asOf: '2026-12-15T12:00:00.000Z' },
    ]),
    undefined
  );

  const notice = buildStaleDataNotice([
    { label: 'Agency activity slices', stale: true, asOf: '2026-12-15T14:00:00.000Z' },
    { label: 'Executive orders', stale: true, asOf: '2026-12-15T11:30:00.000Z' },
    { label: 'Executive orders', stale: true, asOf: '2026-12-15T11:30:00.000Z' },
    { label: 'Fresh table', stale: false, asOf: '2026-12-15T15:00:00.000Z' },
  ]);
  assert.deepEqual(notice, {
    stale: true,
    asOf: '2026-12-15T11:30:00.000Z',
    sources: ['Agency activity slices', 'Executive orders'],
  });
});
