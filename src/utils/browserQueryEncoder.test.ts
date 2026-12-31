import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encoderConfig, encoderFixture } from '../test/browserEncoderFixture.ts';
import { createBrowserQueryEncoder, encodeBrowserQuery } from './browserQueryEncoder.ts';

describe('opt-in browser query encoding', () => {
  it('skips unconfigured, incomplete, disallowed or credentialed URLs and missing OPFS before fetching', async () => {
    assert.equal(await encodeBrowserQuery('water'), null);
    const { options, events } = encoderFixture();
    for (const fields of [
      { wasmUrl: '' }, { modelUrl: '' }, { modelSha256: 'invalid' }, { vectorSpace: ' ' },
      { wasmUrl: 'https://evil.example/app.wasm' }, { modelUrl: 'https://evil.example/model.fsq1' },
      { modelUrl: 'https://user@data.spicygov.ai/model.fsq1' }, { wasmUrl: 'http://localhost/app.wasm' },
    ]) {
      const encode = createBrowserQueryEncoder({ ...options, config: { ...encoderConfig, ...fields } });
      assert.equal(await encode('water'), null);
    }
    assert.equal(await createBrowserQueryEncoder({ ...options, opfsRoot: null })('water'), null);
    assert.equal(await createBrowserQueryEncoder(options)('   '), null);
    assert.deepEqual(events, []);
  });

  it('verifies, persists and reopens the model, reuses a warm handle and returns independent unit vectors', async () => {
    const { options, events } = encoderFixture();
    const encode = createBrowserQueryEncoder(options);
    const first = await encode('water');
    const second = await encode('air');
    assert.deepEqual(first, new Float32Array([0.6, 0.8]));
    assert.deepEqual(second, first);
    assert.notEqual(first, second);
    assert.deepEqual(await createBrowserQueryEncoder(options)('soil'), first);
    const name = `spicygov-${encoderConfig.modelSha256}.fsq1`;
    assert.deepEqual(events, [
      name, `error ${encoderConfig.modelUrl}`, 'closed', 'opened verified model', 'encoded water',
      'encoded air', name, 'opened verified model', 'encoded soil',
    ]);
  });

  it('rejects a network SHA-256 mismatch and corrupt OPFS bytes before WebAssembly sees either', async () => {
    const { options, events, corruptFile } = encoderFixture();
    const encode = createBrowserQueryEncoder({ ...options, fetchImpl: async () => new Response('different') });
    assert.equal(await encode('bad download'), null);
    corruptFile();
    assert.equal(await createBrowserQueryEncoder(options)('bad cache'), null);
    assert.equal(events.some((e) => e.startsWith('opened') || e === 'closed'), false);
    assert.ok(await createBrowserQueryEncoder(options)('recovered'));
  });

  it('rejects invalid dimensions, zero or non-finite outputs, storage errors, redirects and WASM errors', async () => {
    for (const values of [[], [0, 0], [NaN, 1], [Infinity, 1], [-Infinity], Array(4097).fill(1)]) {
      assert.equal(await createBrowserQueryEncoder(encoderFixture(values).options)('water'), null);
    }
    const { options } = encoderFixture();
    const fail = async () => { throw new Error('unavailable'); };
    assert.equal(await createBrowserQueryEncoder({ ...options, opfsRoot: {
      getFileHandle: fail, removeEntry: fail,
    } })('water'), null);
    assert.equal(await createBrowserQueryEncoder({
      ...options, fetchImpl: async () => Response.redirect('https://evil.example/model'),
    })('water'), null);
    assert.equal(await createBrowserQueryEncoder({ ...options, wasmLoader: fail })('water'), null);
    assert.equal(await createBrowserQueryEncoder({ ...options, wasmLoader: async () => ({
      Tier1EncoderHandle: { fromFsq1Bytes: () => ({ metaJson: () => '{"outputDim":2}', encodeText: () => 1 }) },
    }) })('water'), null);
  });

  it('cancels a stalled cold load at 2500 ms even when storage ignores abort', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { options } = encoderFixture();
    const encode = createBrowserQueryEncoder({ ...options, opfsRoot: {
      getFileHandle: () => new Promise(() => {}), removeEntry: async () => {},
    } });
    const stalled = encode('water');
    assert.equal(await encode('other concurrent query'), null);
    t.mock.timers.tick(2500);
    assert.equal(await stalled, null);
  });

  it('terminates an unresponsive warm worker at 250 ms', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const original = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
    let terminated = false;
    class StalledWorker {
      onmessage?: (event: { data: Float32Array }) => void;
      postMessage({ query }: { query: string }) {
        if (query === 'first') this.onmessage?.({ data: new Float32Array([3, 4]) });
      }
      terminate() { terminated = true; }
    }
    Object.defineProperty(globalThis, 'Worker', { value: StalledWorker, configurable: true });
    try {
      const encode = createBrowserQueryEncoder({ config: encoderConfig });
      assert.ok(await encode('first'));
      const stalled = encode('second');
      t.mock.timers.tick(249);
      assert.equal(terminated, false);
      t.mock.timers.tick(1);
      assert.equal(await stalled, null);
      assert.equal(terminated, true);
    } finally {
      if (original) Object.defineProperty(globalThis, 'Worker', original);
      else Reflect.deleteProperty(globalThis, 'Worker');
    }
  });

  it('rejects synchronous overruns at both the 2500 ms cold and 250 ms warm deadlines', async () => {
    const { options } = encoderFixture();
    const times = [0, 2500, 3000, 5499, 5500, 5749, 5750, 6000];
    const encode = createBrowserQueryEncoder({ ...options, now: () => times.shift()! });
    assert.equal(await encode('late cold result'), null);
    assert.ok(await encode('just inside cold deadline'));
    assert.ok(await encode('just inside warm deadline'));
    assert.equal(await encode('late warm result'), null);
    assert.equal(times.length, 0);
  });

  it('aborts an outstanding model download and never opens its late response', async () => {
    const { options, events } = encoderFixture();
    const controller = new AbortController();
    let start!: (value: AbortSignal) => void;
    let finish!: (value: Response) => void;
    const started = new Promise<AbortSignal>((resolve) => { start = resolve; });
    const download = new Promise<Response>((resolve) => { finish = resolve; });
    const encode = createBrowserQueryEncoder({ ...options, fetchImpl: (_, init) => {
      start(init!.signal!);
      return download;
    } });
    const answer = encode('water', controller.signal);
    const signal = await started;
    controller.abort();
    assert.equal(await answer, null);
    assert.ok(signal.aborted);
    finish(new Response('verified model'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(events.some((e) => e.startsWith('opened')), false);
  });
});
