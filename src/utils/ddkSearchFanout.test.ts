import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { encoderFixture } from '../test/browserEncoderFixture.ts';
import { searchAnswer } from '../test/searchAnswer.ts';
import type { MultiCatalogSearchResponse } from '../types/entities.ts';
import { createDdkSearchEngine } from './ddkSearchEngine.ts';
import { fetchDdkSearchResource } from './ddkSearchTransport.ts';

const fallback = { search: async (query: string) => searchAnswer({ query }) };
const catalogOf = (input: RequestInfo | URL) => new URL(String(input)).searchParams.get('catalogIds')!;
const bill = (key: string) => ({ dataset: 'bills', title: 'Bill ' + key, key, score: 1 });

test('a late withdrawal also removes the painted versioned copy from the other catalog', async () => {
  const previews: MultiCatalogSearchResponse[] = [];
  let release!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => { release = resolve; });
  const engine = createDdkSearchEngine({
    fallback, catalogIds: 'spicyregs,spicygov',
    fetchImpl: async (input) => catalogOf(input) === 'spicygov' ? pending : Response.json({ rows: [
      { key: ['2024-08363', '2024-05-10'], title: 'Earlier copy', dataset: 'federal-register-documents' },
    ] }),
  });
  const response = engine.search('CMS-2442-F', { exact: false, onLocal: (batch) => previews.push(batch) });
  await tick();
  const painted = previews.at(-1)!.matches[0];
  assert.equal(painted.title, 'Earlier copy');
  release(Response.json({ rows: [{ key: '2024-08363', dataset: 'federal-register', withdrawn: true }] }));
  assert.equal((await response).matches.length, 0);
  assert.equal(engine.isMatchVisible?.(painted), false);
  assert.equal((await engine.search('CMS-2442-F', { exact: false })).matches.length, 0);
});

test('control #6 — a slow heavy source leaves a slot for fast catalogs and every arrival updates coverage', async () => {
  const previews: MultiCatalogSearchResponse[] = [];
  const calls: string[] = [];
  const releases = new Map<string, (res: Response) => void>();
  let active = 0;
  let peak = 0;
  const engine = createDdkSearchEngine({
    fallback,
    fetchImpl: async (input) => {
      const id = catalogOf(input);
      calls.push(id);
      peak = Math.max(peak, ++active);
      const res = await new Promise<Response>((resolve) => releases.set(id, resolve));
      active--;
      return res;
    },
  });
  const result = engine.search('CMS-2442-F', { exact: false, onLocal: (batch) => previews.push(batch) });
  await tick();
  assert.deepEqual(calls, ['spicygov', 'spicyregs']);
  assert.equal(previews[0].pendingCatalogs?.length, 6);
  const fast = ['spicyregs', 'congressional-tech', 'refspec', 'eavs-clc'];
  for (const [i, id] of fast.entries()) {
    releases.get(id)!(Response.json({ rows: [bill(id)] }));
    await tick();
    const latest = previews.at(-1)!;
    assert.equal(latest.livePending, true);
    assert.equal(latest.matches.length, i + 1);
    assert.equal(latest.catalogStatus?.[id], 'complete');
    assert.equal(latest.catalogStatus?.spicygov, 'pending');
    assert.equal(latest.pendingCatalogs?.length, 5 - i);
  }
  assert.deepEqual(calls, ['spicygov', ...fast, 'spicyentities']);
  releases.get('spicyentities')!(Response.json({ rows: [bill('spicyentities')] }));
  await tick();
  assert.deepEqual(previews.at(-1)?.pendingCatalogs, ['spicygov']);
  releases.get('spicygov')!(Response.json({ rows: [bill('spicygov')] }));
  const final = await result;
  assert.equal(peak, 2);
  assert.equal(final.matches.length, 6);
  assert.equal(final.livePending, false);
  assert.deepEqual(final.pendingCatalogs, []);
  assert.ok(Object.values(final.catalogStatus!).every((status) => status === 'complete'));
  assert.equal((await engine.search('CMS-2442-F', { exact: false })).matches.length, 6);
  assert.equal(calls.length, 6, 'every catalog was cached');
});

test('wave zero is first, bounded, and bypassed for codes, quoted searches, literal searches and scoped requests', async (t) => {
  const deadlines: number[] = [];
  t.mock.method(AbortSignal, 'timeout', (ms: number) => {
    deadlines.push(ms);
    return new AbortController().signal;
  });
  const calls: URLSearchParams[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    calls.push(new URL(String(input)).searchParams);
    return Response.json({ rows: [] });
  };
  const engine = createDdkSearchEngine({ fallback, fetchImpl, useCache: false, maxPerCatalog: 20 });
  for (const query of ['CMS-2442-F', '0938-AU68', 'HR-1234', 'H.R. 12', '"clean water"', '“Medicare”', 'literal']) {
    calls.length = 0;
    deadlines.length = 0;
    await engine.search(query, { exact: query === 'literal' });
    assert.equal(calls.length, 6, query);
    assert.ok(calls.every((c) => c.get('useSuperIndex') === 'false' && c.get('limit') === '20'));
    assert.deepEqual([...deadlines].sort(), [5000, 5000, 5000, 5000, 9000, 9000]);
    if (query === 'HR-1234') assert.deepEqual(calls.slice(0, 2).map((c) => c.get('catalogIds')), ['spicygov', 'spicyregs']);
  }
  for (const query of ['clean water', 'Acme Foundation']) {
    calls.length = 0;
    deadlines.length = 0;
    await engine.search(query, { exact: false });
    assert.equal(calls.length, 7);
    assert.equal(calls[0].get('useSuperIndex'), 'true');
    assert.equal(deadlines[0], 2500);
    assert.equal(calls[1].get('catalogIds'), query === 'clean water' ? 'refspec' : 'congressional-tech');
    assert.ok(calls.every((c) => c.get('catalogIds') !== 'all' && c.get('limit') === '20'));
    assert.ok(calls.slice(1).every((c) => c.get('useSuperIndex') === 'false'));
  }
  calls.length = 0;
  await createDdkSearchEngine({ fallback, fetchImpl, catalogIds: 'refspec' }).search('water', { exact: false });
  assert.deepEqual(calls.map((c) => c.get('useSuperIndex')), ['false']);
});

test('a single title lookup can show multiple catalogs before the local name file or any ordinary catalog', async () => {
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const batches: MultiCatalogSearchResponse[] = [];
  const engine = createDdkSearchEngine({
    fallback: { search: async (query) => { await blocked; return searchAnswer({ query }); } },
    fetchImpl: async (url) => {
      if (new URL(String(url)).searchParams.get('useSuperIndex') === 'true') return Response.json({ rows: [
        { ...bill('gov'), catalog: 'spicygov' },
        { key: 'hearing', title: 'Public hearing', catalog: 'congressional-tech', dataset: 'hearings' },
      ] });
      await blocked;
      return Response.json({ rows: [] });
    },
  });
  const result = engine.search('public water', { exact: false, onLocal: (batch) => batches.push(batch) });
  await tick();
  assert.deepEqual(batches.at(-1)?.matches.map((m) => m.catalog).sort(), ['congressional-tech', 'spicygov']);
  assert.equal(batches.at(-1)?.livePending, true);
  release();
  assert.equal((await result).matches.length, 2);
});

test('control #6 — 503, 504 and timeout each cool just the failed catalog, with independent caching and retry', async () => {
  for (const failure of [503, 504, 'timeout']) {
    let failing = true;
    const calls: string[] = [];
    const engine = createDdkSearchEngine({
      catalogIds: 'spicygov,spicyregs', fallback, retryDelayMs: 0,
      fetchImpl: async (input) => {
        const id = catalogOf(input);
        calls.push(id);
        if (id === 'spicygov' && failing) {
          if (failure === 'timeout') throw new DOMException('Deadline', 'TimeoutError');
          return new Response(null, { status: Number(failure) });
        }
        return Response.json({ rows: [bill(id)] });
      },
    });
    const first = await engine.search('water', { exact: false });
    assert.equal(first.catalogStatus?.spicygov, failure === 503 ? 'error' : 'timeout');
    assert.deepEqual(first.matches.map((m) => m.key), ['spicyregs']);
    calls.length = 0;
    const cached = await engine.search('water', { exact: false });
    assert.equal(cached.catalogStatus?.spicygov, 'cooldown');
    assert.deepEqual(calls, []);
    assert.equal(cached.matches.length, 1);
    const second = await engine.search('clean water', { exact: false });
    assert.deepEqual(calls, ['spicyregs']);
    assert.equal(second.catalogStatus?.spicyregs, 'complete');
    assert.equal(second.degraded, true);
    failing = false;
    const recovered = await engine.search('water', { exact: false, forceRetry: true });
    assert.equal(Boolean(recovered.degraded), false);
    assert.equal(recovered.matches.length, 2);
  }
});

test('a single PPLX-PCA256 encoding feeds the title index and six individually scoped POSTs', async () => {
  const { options, events } = encoderFixture(Array.from({ length: 256 }, (_, i) => i + 1));
  const space = 'champion-bge-4l-h384-e256-int8body-emb4-256d-v1';
  const bodies: Record<string, unknown>[] = [];
  const engine = createDdkSearchEngine({
    browserEncoder: { ...options, config: { ...options.config!, vectorSpace: space } },
    fallback, fetchImpl: async (_, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json({ rows: [] });
    },
  });
  await engine.search('housing policy', { exact: false, submitted: true });
  await engine.search('housing policy', { exact: false, submitted: true });
  assert.deepEqual(events.filter((e) => e.startsWith('encoded')), ['encoded housing policy']);
  assert.equal(bodies.length, 7);
  assert.equal(bodies[0].useSuperIndex, true);
  assert.equal((bodies[0].queryVector as number[]).length, 256);
  for (const body of bodies) {
    assert.equal(body.limit, 18);
    assert.equal(body.queryVectorSpace, space);
    assert.deepEqual(body.queryVector, bodies[0].queryVector);
  }
  assert.ok(bodies.slice(1).every((body) => Array.isArray(body.catalogIds) && body.catalogIds.length === 1));
});

test('legacy option rejection drops only the named title option, retaining literal scope and limit', async () => {
  const calls: URLSearchParams[] = [];
  await fetchDdkSearchResource('https://ddk.spicygov.ai/api/search?catalogIds=spicygov&useSuperIndex=false&searchMode=literal&limit=18',
    new AbortController().signal, async (url) => {
      calls.push(new URL(String(url)).searchParams);
      return calls.length === 1 ? Response.json({ error: { message: 'Unsupported useSuperIndex' } }, { status: 400 })
        : Response.json({ results: [] });
    });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].has('useSuperIndex'), false);
  assert.equal(calls[1].get('searchMode'), 'literal');
  assert.equal(calls[1].get('catalogIds'), 'spicygov');
  assert.equal(calls[1].get('limit'), '18');
});
