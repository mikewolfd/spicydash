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

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

test('an older slow load never overwrites a refresh that finished first', async () => {
  const cache = new TtlCache<string>({ ttlMs: 1000 });
  const slow = deferred<string>();
  const older = cache.getOrLoad('k', () => slow.promise);
  assert.equal(await cache.getOrLoad('k', async () => 'refreshed', true), 'refreshed');

  slow.resolve('stale');
  assert.equal(await older, 'stale');
  assert.equal(cache.get('k'), 'refreshed');
});

test('forced refreshes running at the same time share one load', async () => {
  const cache = new TtlCache<number>({ ttlMs: 1000 });
  const gate = deferred<number>();
  let loads = 0;
  const load = () => {
    loads += 1;
    return gate.promise;
  };
  const refreshes = [1, 2, 3].map(() => cache.getOrLoad('k', load, true));
  gate.resolve(7);
  assert.deepEqual(await Promise.all(refreshes), [7, 7, 7]);
  assert.equal(loads, 1);
});

test('a load that never settles is rejected and its key can be loaded again', async () => {
  const cache = new TtlCache<string>({ ttlMs: 1000, loadTimeoutMs: 20 });
  // The load timer does not keep the process alive, so hold it open for the test.
  const keepAlive = setInterval(() => {}, 5);
  try {
    await assert.rejects(
      cache.getOrLoad('k', () => new Promise<string>(() => {})),
      /timed out after 20ms/
    );
    assert.equal(await cache.getOrLoad('k', async () => 'ok'), 'ok');
  } finally {
    clearInterval(keepAlive);
  }
});

test('maxWeight evicts the oldest-used values and always keeps the newest', () => {
  const cache = new TtlCache<unknown[]>({ ttlMs: 1000, maxWeight: 5, weigh: (rows) => rows.length });
  cache.set('a', [1, 2]);
  cache.set('b', [1, 2, 3]);
  assert.equal(cache.size, 2);
  cache.get('a');
  cache.set('c', [1]); // 6 > 5, so 'b' (oldest-used) goes
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('a')?.length, 2);
  cache.set('huge', new Array(50).fill(0));
  assert.equal(cache.size, 1);
  assert.equal(cache.get('huge')?.length, 50);
  cache.set('huge', [1]); // replacing a value releases its old weight
  cache.set('d', [1, 2, 3]);
  assert.equal(cache.size, 2);
});
