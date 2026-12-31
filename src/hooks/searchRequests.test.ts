import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchAnswer } from '../test/searchAnswer.ts';
import { createDdkSearchEngine, normalizeDdkSearchResponse } from '../utils/ddkSearchEngine.ts';
import { provideSearchEngine } from '../utils/multiCatalogClient.ts';
import { loadSearch, readLoadedSearch } from './searchRequests.ts';

const row = { dataset: 'entities', key: 'person:shared', title: 'Local profile' };
const local = normalizeDdkSearchResponse({ rows: [row] }).candidates[0].match;
const fallback = { search: async (query: string) => searchAnswer({ query, matches: [local] }) };

test('leaving a shared query cancels only that subscriber, then the last departure aborts the live fetch', async () => {
  const requests: { signal: AbortSignal; finish: (response: Response) => void }[] = [];
  const engine = createDdkSearchEngine({
    catalogIds: 'spicyentities',
    fallback,
    fetchImpl: (_, init) => new Promise<Response>((resolve, reject) => {
      const signal = init!.signal!;
      requests.push({ signal, finish: resolve });
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }),
  });
  provideSearchEngine(async () => engine);
  const a = new AbortController();
  const b = new AbortController();
  let preview!: () => void;
  const ready = new Promise<void>((resolve) => { preview = resolve; });
  const first = loadSearch('abandoned', false, preview, a.signal);
  await ready;
  let replays = 0;
  const second = loadSearch('Abandoned', false, () => { replays++; }, b.signal);
  assert.equal(replays, 1);
  assert.equal(requests.length, 1);
  a.abort();
  await assert.rejects(first, { name: 'AbortError' });
  assert.equal(requests[0].signal.aborted, false);
  b.abort();
  await assert.rejects(second, { name: 'AbortError' });
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(readLoadedSearch('abandoned'), undefined);

  const again = new Promise<void>((resolve) => { preview = resolve; });
  const retry = loadSearch('abandoned', false, preview);
  await again;
  assert.equal(requests.length, 2);
  requests[1].finish(Response.json({ rows: [row] }));
  assert.equal((await retry).matches.length, 1);
  assert.equal(readLoadedSearch('abandoned')?.degraded, undefined);
});

test('a withdrawal on another query also suppresses an older shared UI answer', async () => {
  let calls = 0;
  const engine = createDdkSearchEngine({ catalogIds: 'spicyentities', fallback, fetchImpl: async () =>
    Response.json({ rows: [{ ...row, withheld: ++calls > 1 }] }) });
  provideSearchEngine(async () => engine);
  assert.equal((await loadSearch('old query')).matches.length, 1);
  assert.equal((await loadSearch('withdrawal', true)).matches.length, 0);
  assert.equal((await loadSearch('old query')).matches.length, 0);
  assert.equal(calls, 2);
});

test('an explicit manual retry bypasses the 10s cooldown and restores live search once it succeeds', async () => {
  let clock = 10_000;
  let calls = 0;
  const origWarn = console.warn;
  console.warn = () => undefined;
  try {
    const engine = createDdkSearchEngine({
      catalogIds: 'spicyentities',
      fallback,
      cooldownMs: 10_000,
      retryDelayMs: 0,
      now: () => clock,
      fetchImpl: async () => {
        calls += 1;
        return calls <= 2 ? new Response(null, { status: 503 }) : Response.json({ rows: [row] });
      },
    });
    provideSearchEngine(async () => engine);

    assert.equal((await loadSearch('cooldown retry')).degraded, true);
    assert.equal(calls, 2);
    // Automatic call within 10s respects cooldown and skips the network.
    clock += 1_000;
    assert.equal((await loadSearch('cooldown retry')).degraded, true);
    assert.equal(calls, 2);
    // Explicit manual retry bypasses cooldown, succeeds, and clears cooldown.
    const retried = await loadSearch('cooldown retry', false, undefined, undefined, true);
    assert.equal(calls, 3);
    assert.equal(Boolean(retried.degraded), false);
    assert.equal(retried.matches.length, 1);
    const next = await loadSearch('after cooldown retry');
    assert.equal(calls, 4);
    assert.equal(Boolean(next.degraded), false);
  } finally {
    console.warn = origWarn;
  }
});

test('separates pending and cached grouped, expanded and submitted answers for the same query', async () => {
  const calls: Array<[boolean | undefined, boolean | undefined]> = [];
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  provideSearchEngine(async () => ({
    async search(query, { collapseGroups, submitted }) {
      calls.push([collapseGroups, submitted]);
      if (collapseGroups && !submitted) await pending;
      return searchAnswer({ query, matches: [{ ...local, title: submitted ? 'Submitted' : collapseGroups ? 'Grouped' : 'Expanded' }] });
    },
  }));
  const query = 'separate editions';
  const grouped = loadSearch(query);
  const joined = loadSearch(query.toUpperCase());
  const expanded = loadSearch(query, false, undefined, undefined, false, false);
  const submitted = loadSearch(query, false, undefined, undefined, false, true, true);
  release();
  const answers = await Promise.all([grouped, joined, expanded, submitted]);
  assert.deepEqual(calls, [[true, false], [false, false], [true, true]]);
  assert.deepEqual(answers.map((a) => a.matches[0].title), ['Grouped', 'Grouped', 'Expanded', 'Submitted']);
  assert.equal(readLoadedSearch(query)?.matches[0].title, 'Grouped');
  assert.equal(readLoadedSearch(query, false, false)?.matches[0].title, 'Expanded');
  assert.equal(readLoadedSearch(query, false, true, true)?.matches[0].title, 'Submitted');
});
