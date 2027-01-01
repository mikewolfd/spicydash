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
const titleSpaceId = 'champion-bge-4l-h384-e256-int8body-emb4-256d-v1';

function titleEncoder() {
  const { options, events } = encoderFixture(Array.from({ length: 256 }, (_, i) => i + 1));
  return { browserEncoder: { ...options, config: { ...options.config!, vectorSpace: titleSpaceId } }, events };
}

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
    assert.equal(calls[0].get('catalogIds'), 'all');
    assert.equal(calls[0].has('catalogId'), false);
    assert.ok(calls.every((c) => !c.has('mode') && c.get('limit') === '20'));
    assert.ok(calls.slice(1).every((c) => c.get('catalogIds') !== 'all'));
    assert.ok(calls.slice(1).every((c) => c.get('useSuperIndex') === 'false'));
  }
  calls.length = 0;
  await createDdkSearchEngine({ fallback, fetchImpl, catalogIds: 'refspec' }).search('water', { exact: false });
  assert.deepEqual(calls.map((c) => c.get('useSuperIndex')), ['false']);
});

test('one title lookup can show all six catalogs before the local file or any ordinary catalog', async () => {
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const batches: MultiCatalogSearchResponse[] = [];
  const engine = createDdkSearchEngine({
    fallback: { search: async (query) => { await blocked; return searchAnswer({ query }); } },
    fetchImpl: async (url) => {
      if (new URL(String(url)).searchParams.get('useSuperIndex') === 'true') {
        const rows = [
          { ...bill('gov'), catalog: 'spicygov' },
          { key: 'hearing', title: 'Public hearing', catalog: 'congressional-tech', dataset: 'hearings' },
          { key: 'rule', title: 'Public rule', catalog: 'spicyregs', dataset: 'federal-register' },
          { key: 'person:river', title: 'River', catalog: 'spicyentities', dataset: 'entities' },
          { key: 'agency', title: 'Water agency', catalog: 'refspec', dataset: 'agency-registry-organizations' },
          { key: 'district', title: 'Water district', catalog: 'eavs-clc', dataset: 'timeseries' },
        ];
        return Response.json(catalogOf(url) === 'all' ? { rows } : { rows: rows.slice(0, 1), degraded: true });
      }
      await blocked;
      return Response.json({ rows: [] });
    },
  });
  const result = engine.search('public water', { exact: false, onLocal: (batch) => batches.push(batch) });
  await tick();
  assert.deepEqual(batches.at(-1)?.matches.map((m) => m.catalog).sort(),
    ['congressional-tech', 'eavs-clc', 'refspec', 'spicyentities', 'spicygov', 'spicyregs']);
  assert.equal(batches.at(-1)?.catalogStatus?.['all-titles'], 'complete');
  assert.equal(batches.at(-1)?.livePending, true);
  release();
  assert.equal((await result).matches.length, 6);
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
  const { browserEncoder, events } = titleEncoder();
  const bodies: Record<string, unknown>[] = [];
  const engine = createDdkSearchEngine({
    browserEncoder,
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
  assert.equal(bodies[0].catalogIds, 'all');
  assert.equal('catalogId' in bodies[0], false);
  assert.equal((bodies[0].queryVector as number[]).length, 256);
  for (const body of bodies) {
    assert.equal(body.limit, 18);
    assert.equal('mode' in body, false);
    assert.match((body.queryVectorSpace as { pcaBasisSha256: string }).pcaBasisSha256, /^[a-f0-9]{64}$/);
    assert.deepEqual(body.queryVectorSpace, {
      vectorSpaceId: titleSpaceId, dim: 256, metric: 'cosine', projectionBasis: 'univ_query_pca_256d_l2',
      pcaBasisSha256: '3e3e14e55314bc03d0244f9f8caaaf86f75af58f015999a376b840ee1e168ccb',
    });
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

test('a viewer rejecting the pinned descriptor gets a single GET fallback, without repeated POSTs across the queue', async () => {
  const calls: string[] = [];
  let now = 1;
  const engine = createDdkSearchEngine({
    fallback, now: () => now,
    browserEncoder: titleEncoder().browserEncoder,
    fetchImpl: async (url, init) => {
      const params = new URL(String(url)).searchParams;
      if (init?.body) {
        calls.push('POST');
        return Response.json({ error: { message: 'queryVectorSpace must be a valid space descriptor.' } }, { status: 400 });
      }
      calls.push('GET ' + params.get('catalogIds'));
      assert.equal(params.has('mode'), false);
      if (params.get('catalogIds') === 'all') assert.equal(params.get('useSuperIndex'), 'true');
      return Response.json({ rows: [] });
    },
  });
  for (const query of ['public water', 'housing policy', 'school funding']) {
    calls.length = 0;
    const response = await engine.search(query, { exact: false, submitted: true });
    assert.equal(response.catalogStatus?.['all-titles'], 'complete');
    assert.equal(calls.filter((call) => call === 'POST').length, query === 'housing policy' ? 0 : 2);
    assert.equal(calls.filter((call) => call.startsWith('GET')).length, 7);
    assert.ok(calls.includes('GET all'));
    if (query === 'housing policy') now += 60_001;
  }
});

test('quoted and code searches recover all six catalogs when only ungrouped reads work', async () => {
  for (const query of ['"clean water"', 'CMS-2442-F']) {
    const calls = new Map<string, string[]>();
    const engine = createDdkSearchEngine({
      fallback, retryDelayMs: 0,
      fetchImpl: async (input) => {
        const params = new URL(String(input)).searchParams;
        const catalog = catalogOf(input);
        const grouped = params.get('collapseGroups')!;
        calls.set(catalog, [...(calls.get(catalog) ?? []), grouped]);
        return grouped === 'false' && params.get('q') === query && params.get('useSuperIndex') === 'false'
          ? Response.json({ rows: [bill(catalog)] }) : new Response(null, { status: 503 });
      },
    });
    const answer = await engine.search(query, { exact: false });
    assert.equal(calls.size, 6);
    assert.equal(answer.matches.length, 6);
    assert.ok(!answer.degraded);
    for (const [catalog, flags] of calls) {
      assert.deepEqual(flags, ['true', 'false']);
      assert.equal(answer.catalogStatus?.[catalog], 'complete');
    }
  }
});

test('a grouped POST can retry ungrouped without losing the query vector or re-enabling grouping on GET', async () => {
  const calls: Record<string, unknown>[] = [];
  const engine = createDdkSearchEngine({
    fallback, catalogIds: 'spicygov', retryDelayMs: 0, browserEncoder: encoderFixture().options,
    fetchImpl: async (input, init) => {
      const params = init?.body ? JSON.parse(String(init.body)) : Object.fromEntries(new URL(String(input)).searchParams);
      calls.push(params);
      if (init?.body) return new Response(null, { status: params.collapseGroups ? 503 : 405 });
      return Response.json({ rows: [bill('recovered')] });
    },
  });
  const answer = await engine.search('water', { exact: false, submitted: true });
  assert.equal(answer.catalogStatus?.spicygov, 'complete');
  assert.deepEqual(calls.map((c) => c.collapseGroups), [true, false, 'false']);
  assert.ok(calls[0].queryVector);
  assert.deepEqual(calls[1], { ...calls[0], collapseGroups: false });
});

test('only a grouped catalog 503 changes the collapse flag', async () => {
  for (const [catalog, status, grouped] of [
    ['all', 503, true], ['spicygov', 500, true], ['spicygov', 502, true], ['spicygov', 503, false],
  ] as const) {
    const flags: (string | null)[] = [];
    const engine = createDdkSearchEngine({
      fallback, retryDelayMs: 0,
      fetchImpl: async (input) => {
        if (catalogOf(input) === catalog) {
          flags.push(new URL(String(input)).searchParams.get('collapseGroups'));
          if (flags.length === 1) return new Response(null, { status });
        }
        return Response.json({ rows: [] });
      },
    });
    await engine.search('clean water', { exact: false, collapseGroups: grouped });
    assert.deepEqual(flags, [String(grouped), String(grouped)]);
  }
});

test('bounded jitter spreads transient retries and preserves the original deadline', async (t) => {
  const waits: number[] = [];
  const random = [0, 0.999];
  t.mock.method(Math, 'random', () => random.shift()!);
  const schedule = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (fn: () => void, ms: number) => {
    if (ms > 1000) return schedule(fn, ms);
    waits.push(ms);
    queueMicrotask(fn);
  });
  let calls = 0;
  const signals: (AbortSignal | null | undefined)[] = [];
  const engine = createDdkSearchEngine({ fallback, catalogIds: 'spicygov', retryDelayMs: 1000,
    fetchImpl: async (_, init) => {
      signals.push(init?.signal);
      return ++calls % 2 ? new Response(null, { status: 503 }) : Response.json({ rows: [] });
    },
  });
  for (const query of ['water', 'housing']) {
    const result = await engine.search(query, { exact: false });
    assert.equal(result.catalogStatus?.spicygov, 'complete');
  }
  assert.equal(calls, 4);
  assert.equal(signals[0], signals[1]);
  assert.equal(signals[2], signals[3]);
  assert.equal(waits.length, 2);
  assert.ok(waits[0] >= 500 && waits[0] < waits[1] && waits[1] <= 1000);
});

test('a transient GET failure after vector rejection never replays the failed POST', async () => {
  const methods: string[] = [];
  const engine = createDdkSearchEngine({
    catalogIds: 'spicygov', fallback, retryDelayMs: 0, browserEncoder: encoderFixture().options,
    fetchImpl: async (_, init) => {
      methods.push(init!.method!);
      if (init?.body) return Response.json({ error: { message: 'Invalid queryVectorSpace descriptor' } }, { status: 400 });
      return methods.length === 2 ? new Response(null, { status: 503 }) : Response.json({ rows: [] });
    },
  });
  const result = await engine.search('housing policy', { exact: false, submitted: true });
  assert.equal(result.catalogStatus?.spicygov, 'complete');
  assert.deepEqual(methods, ['POST', 'GET', 'GET']);
});

test('a legacy viewer can reject optional POST flags without losing the vector pair or catalog scope', async () => {
  for (const field of ['collapseGroups', 'useSuperIndex']) {
    const bodies: Record<string, unknown>[] = [];
    const engine = createDdkSearchEngine({
      fallback, catalogIds: 'spicygov', browserEncoder: encoderFixture().options,
      fetchImpl: async (_, init) => {
        const body = JSON.parse(String(init?.body));
        bodies.push(body);
        return field in body ? Response.json({ error: { message: 'Unknown field ' + field } }, { status: 400 })
          : Response.json({ rows: [bill('recovered')] });
      },
    });
    const result = await engine.search('housing policy', { exact: false, submitted: true });
    assert.equal(result.matches[0]?.key, 'recovered');
    assert.equal(bodies.length, 2);
    assert.ok(field in bodies[0] && bodies[0].queryVector && bodies[0].queryVectorSpace);
    assert.deepEqual(bodies[1], Object.fromEntries(Object.entries(bodies[0]).filter(([name]) => name !== field)));
  }
});

test('GET fallback can strip legacy flags without repeating the rejected vector POST', async () => {
  const calls: string[] = [];
  const engine = createDdkSearchEngine({
    fallback, catalogIds: 'spicygov', browserEncoder: encoderFixture().options,
    fetchImpl: async (url, init) => {
      calls.push(init!.method!);
      if (init?.body) return new Response(null, { status: 405 });
      const params = new URL(String(url)).searchParams;
      if (params.has('collapseGroups') || params.has('useSuperIndex')) {
        return Response.json({ message: 'Unsupported collapseGroups and useSuperIndex' }, { status: 400 });
      }
      assert.equal(params.get('catalogIds'), 'spicygov');
      assert.equal(params.get('q'), 'housing policy');
      return Response.json({ rows: [bill('recovered')] });
    },
  });
  const result = await engine.search('housing policy', { exact: false, submitted: true });
  assert.equal(result.matches[0]?.key, 'recovered');
  assert.deepEqual(calls, ['POST', 'GET', 'GET']);
});

test('unavailable title indexes cool down on 400 and 501 without duplicate GETs or cooling real catalogs', async () => {
  for (const status of [501, 400]) {
    const titles: string[] = [];
    let available = false;
    let now = 0;
    const engine = createDdkSearchEngine({
      fallback, browserEncoder: titleEncoder().browserEncoder, now: () => now, cooldownMs: 1000,
      fetchImpl: async (url, init) => {
        const ids = init?.body ? JSON.parse(String(init.body)).catalogIds : catalogOf(url);
        if (ids === 'all') {
          titles.push(init!.method!);
          return Response.json({ error: { message: 'useSuperIndex is not configured' } }, { status });
        }
        if (String(ids) === 'spicygov' && !available) return new Response(null, { status });
        return Response.json({ rows: [] });
      },
    });
    const first = await engine.search('public water', { exact: false, submitted: true });
    assert.equal(first.catalogStatus?.['all-titles'], 'error');
    assert.equal(first.catalogStatus?.spicygov, 'error');
    assert.deepEqual(titles, ['POST']);
    available = true;
    const second = await engine.search('housing policy', { exact: false });
    assert.equal(second.catalogStatus?.['all-titles'], 'cooldown');
    assert.equal(second.catalogStatus?.spicygov, 'complete');
    assert.deepEqual(titles, ['POST']);
    now = 1001;
    await engine.search('public schools', { exact: false });
    assert.deepEqual(titles, ['POST', 'GET']);
  }
});

test('only a hybrid or vector-specific 501 permits a scoped title GET after POST', async () => {
  for (const message of ['Hybrid mode unavailable', 'queryVector unsupported', 'Title index unavailable', '']) {
    const titles: string[] = [];
    const engine = createDdkSearchEngine({
      fallback, browserEncoder: titleEncoder().browserEncoder,
      fetchImpl: async (url, init) => {
        const params = init?.body ? JSON.parse(String(init.body)) : Object.fromEntries(new URL(String(url)).searchParams);
        if (params.catalogIds === 'all') {
          titles.push(init!.method! + ' ' + params.useSuperIndex);
          if (init?.body) return Response.json({ message }, { status: 501 });
        }
        return Response.json({ rows: [] });
      },
    });
    const result = await engine.search('public water', { exact: false, submitted: true });
    const expected = message === 'Hybrid mode unavailable' || message === 'queryVector unsupported';
    assert.deepEqual(titles, expected ? ['POST true', 'GET true'] : ['POST true'], message);
    assert.equal(result.catalogStatus?.['all-titles'], expected ? 'complete' : 'error');
  }
});
