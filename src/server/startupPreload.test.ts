import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createRefreshGate } from './refreshGate.ts';
import { createStartupPreload } from './startupPreload.ts';

test('the server is not ready when the catalog could not be loaded, and recovers on a later run', async () => {
  let catalogOnline = false;
  let activityLoads = 0;
  const preload = createStartupPreload([
    {
      name: 'manifest',
      required: true,
      run: async () => {
        if (!catalogOnline) throw new Error('HTTP 503');
      },
    },
    { name: 'liveActivity', run: async () => void (activityLoads += 1) },
  ]);
  assert.deepEqual(preload.status(), { ready: false, failed: [] });

  await preload.run();
  assert.deepEqual(preload.status(), { ready: false, failed: ['manifest'] });

  catalogOnline = true;
  await preload.run();
  assert.deepEqual(preload.status(), { ready: true, failed: [] });
  assert.equal(activityLoads, 1, 'a task that already loaded is not run again');
});

test('one optional failure is reported but does not hold back the site', async () => {
  const preload = createStartupPreload([
    { name: 'manifest', required: true, run: async () => {} },
    { name: 'liveActivity', run: async () => Promise.reject(new Error('timeout')) },
  ]);
  await preload.run();
  assert.deepEqual(preload.status(), { ready: true, failed: ['liveActivity'] });
});

test('repeated refresh requests reload at most once per cooldown', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const gate = createRefreshGate(30_000);
  assert.equal(gate.allow(false), false);
  assert.equal(gate.allow(true), true);
  assert.equal(gate.allow(true), false);
  t.mock.timers.tick(29_999);
  assert.equal(gate.allow(true), false);
  t.mock.timers.tick(1);
  assert.equal(gate.allow(true), true);
});

test('a failed read that nothing awaited is logged and the server keeps running', async () => {
  const script = `
    import { logUnhandledRejections } from ${JSON.stringify(new URL('./logger.ts', import.meta.url).href)};
    logUnhandledRejections();
    void Promise.reject(new Error('HTTP 503 fetching congress_bills'));
    setTimeout(() => console.log('still serving'), 50);`;
  const { stdout, stderr } = await promisify(execFile)(process.execPath, [
    '--import', 'tsx', '--input-type=module', '-e', script,
  ]);
  assert.match(stdout, /still serving/);
  assert.match(stderr, /unhandled rejection: Error: HTTP 503 fetching congress_bills/);
});
