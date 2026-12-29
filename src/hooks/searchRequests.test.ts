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
  const engine = createDdkSearchEngine({ fallback, fetchImpl: async () =>
    Response.json({ rows: [{ ...row, withheld: ++calls > 1 }] }) });
  provideSearchEngine(async () => engine);
  assert.equal((await loadSearch('old query')).matches.length, 1);
  assert.equal((await loadSearch('withdrawal', true)).matches.length, 0);
  assert.equal((await loadSearch('old query')).matches.length, 0);
  assert.equal(calls, 2);
});
