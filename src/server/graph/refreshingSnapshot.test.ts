import assert from 'node:assert/strict';
import test from 'node:test';
import { RefreshingSnapshot } from './refreshingSnapshot.ts';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const settle = () => new Promise((r) => setImmediate(r));

test('an expired copy is served at once while one refresh runs in the background', async () => {
  let clock = 0;
  const loads: ReturnType<typeof deferred<string>>[] = [];
  const snapshot = new RefreshingSnapshot<string>({
    ttlMs: 100,
    retryMs: 10,
    now: () => clock,
    onError: () => {},
    load: () => {
      const next = deferred<string>();
      loads.push(next);
      return next.promise;
    },
  });

  const first = snapshot.get();
  loads[0].resolve('first');
  assert.equal((await first).value, 'first');

  clock = 150;
  assert.equal((await snapshot.get()).value, 'first'); // the reader does not wait
  assert.equal((await snapshot.get()).value, 'first');
  assert.equal(loads.length, 2); // one refresh for both readers

  loads[1].resolve('second');
  await settle();
  assert.deepEqual(await snapshot.get(), { value: 'second', stale: false, asOf: new Date(150).toISOString() });
});

test('a failed refresh keeps the last good copy, marks it stale and waits before retrying', async () => {
  let clock = 0;
  let calls = 0;
  let healthy = true;
  const errors: unknown[] = [];
  const snapshot = new RefreshingSnapshot<string>({
    ttlMs: 100,
    retryMs: 10,
    now: () => clock,
    onError: (e) => errors.push(e),
    load: async () => {
      calls += 1;
      if (!healthy) throw new Error('503');
      return `copy ${calls}`;
    },
  });
  await snapshot.get();
  healthy = false;
  clock = 200;
  await snapshot.get();
  await settle();
  const stale = await snapshot.get();
  assert.deepEqual(stale, { value: 'copy 1', stale: true, asOf: new Date(0).toISOString() });
  assert.equal(calls, 2);
  assert.equal(errors.length, 1);

  // A forced refresh that fails also keeps the copy instead of taking the page down.
  assert.equal((await snapshot.get(true)).value, 'copy 1');

  healthy = true;
  clock = 220;
  await snapshot.get();
  await settle();
  assert.equal((await snapshot.get()).stale, false);
});

test('a first load that fails is reported to the reader, and a partial value is retried early', async () => {
  let clock = 0;
  const results: (string | Error)[] = [new Error('offline'), 'partial', 'whole'];
  const snapshot = new RefreshingSnapshot<string>({
    ttlMs: 1000,
    retryMs: 10,
    now: () => clock,
    isPartial: (v) => v === 'partial',
    onError: () => {},
    load: async () => {
      const next = results.shift()!;
      if (next instanceof Error) throw next;
      return next;
    },
  });
  await assert.rejects(snapshot.get(), /offline/);
  assert.equal((await snapshot.get()).value, 'partial');
  clock = 11;
  await snapshot.get();
  await settle();
  assert.equal((await snapshot.get()).value, 'whole');
});
