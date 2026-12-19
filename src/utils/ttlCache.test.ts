import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TtlCache } from './ttlCache.ts';

test('TtlCache caches values, evicts LRU entries, and respects TTL expiry', async () => {
  const cache = new TtlCache<number>({ ttlMs: 40, maxEntries: 2 });
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.get('a'), 1); // touches 'a', making 'b' oldest
  cache.set('c', 3); // evicts 'b'

  assert.equal(cache.size, 2);
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('c'), 3);

  await new Promise((r) => setTimeout(r, 55));
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('c'), undefined);
});

test('TtlCache coalesces concurrent in-flight loads and does not cache failures', async () => {
  const cache = new TtlCache<string>({ ttlMs: 1000, maxEntries: 4 });
  let calls = 0;

  const [r1, r2, r3] = await Promise.all([
    cache.getOrLoad('k', async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return 'ok';
    }),
    cache.getOrLoad('k', async () => {
      calls += 1;
      return 'should-not-run';
    }),
    cache.getOrLoad('k', async () => {
      calls += 1;
      return 'should-not-run';
    }),
  ]);

  assert.equal(calls, 1);
  assert.equal(r1, 'ok');
  assert.equal(r2, 'ok');
  assert.equal(r3, 'ok');

  // Force refresh bypasses cached value
  const refreshed = await cache.getOrLoad('k', async () => 'fresh', true);
  assert.equal(refreshed, 'fresh');

  // Rejected loads are never cached
  await assert.rejects(
    cache.getOrLoad('bad', async () => {
      throw new Error('upstream down');
    }),
    /upstream down/
  );
  assert.equal(cache.get('bad'), undefined);
});
