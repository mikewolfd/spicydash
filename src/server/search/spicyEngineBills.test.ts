import assert from 'node:assert/strict';
import test from 'node:test';
import { createEngineBillSearch, engineBillSearchFromEnv, type EngineBillOptions } from './spicyEngineBills.ts';

const hit = (key: string, title: string, source = 'congress_bills') => ({
  id: `${source}:${key}`, source_id: source, member_key: key, title, facets: {}, score: 1,
});
const answer = (results: unknown, status = 200) => new Response(JSON.stringify({ results }), { status });

/** An engine whose answers the test controls, with the requests it was sent. */
function setUp(reply: () => Promise<Response>, options: Partial<EngineBillOptions> = {}) {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  const find = createEngineBillSearch({
    baseUrl: 'http://127.0.0.1:8090',
    fetchImpl: async (url, init) => {
      sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return reply();
    },
    ...options,
  });
  return { find, sent };
}

function muteWarnings(t: test.TestContext): void {
  t.mock.method(console, 'warn', () => {});
}

test('asks for bill titles only, and turns hits into bills', async () => {
  const { find, sent } = setUp(async () =>
    answer([
      hit('111-hr-3590', ' Patient Protection and Affordable Care Act '),
      hit('119-samdt-1@x', 'An amendment', 'amendments'),
      hit('not a bill ID', 'Broken'),
      hit('119-s-5', ''),
      null,
    ])
  );
  assert.deepEqual(await find('Affordable  Care'), [
    { billId: '111-hr-3590', congress: '111', code: 'H.R. 3590', title: 'Patient Protection and Affordable Care Act' },
  ]);
  assert.equal(sent[0].url, 'http://127.0.0.1:8090/v1/search');
  assert.equal(sent[0].body.query, 'affordable care');
  assert.equal(sent[0].body.source_id, 'congress_bills');
  assert.equal(sent[0].body.matching, 'all');
});

test('the same search is asked once, even while the first is still open', async () => {
  let time = 0;
  const { find, sent } = setUp(async () => answer([hit('95-hr-3199', 'Clean Water Act')]), { now: () => time });
  await Promise.all([find('clean water'), find('Clean Water ')]);
  await find('clean water');
  assert.equal(sent.length, 1);
  time += 16 * 60 * 1000;
  await find('clean water');
  assert.equal(sent.length, 2);
});

test('a slow engine does not hold up the search, and its late answer serves the next one', async () => {
  let release = (_: Response) => {};
  const { find, sent } = setUp(() => new Promise((resolve) => { release = resolve; }), { waitMs: 10 });
  assert.equal(await find('farm bill'), null);
  release(answer([hit('104-hr-2854', 'Farm Bill')]));
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal((await find('farm bill'))?.length, 1);
  assert.equal(sent.length, 1);
});

test('after three failures the engine is left alone for a minute', async (t) => {
  muteWarnings(t);
  let time = 0;
  const { find, sent } = setUp(async () => answer([], 503), { now: () => time });
  for (const word of ['one', 'two', 'three', 'four', 'five']) assert.equal(await find(word), null);
  assert.equal(sent.length, 3);
  time += 61 * 1000;
  await find('six');
  assert.equal(sent.length, 4);
});

test('an answer without results counts as a failure, not as no match', async (t) => {
  muteWarnings(t);
  assert.equal(await setUp(async () => answer(undefined)).find('water'), null);
  assert.deepEqual(await setUp(async () => answer([])).find('water'), []);
});

test('at most four requests are open at once', async () => {
  const { find, sent } = setUp(() => new Promise(() => {}), { waitMs: 5 });
  await Promise.all(['a1', 'a2', 'a3', 'a4', 'a5', 'a6'].map(find));
  assert.equal(sent.length, 4);
});

test('nothing is asked unless the address is set', () => {
  assert.equal(engineBillSearchFromEnv({}), null);
  assert.equal(engineBillSearchFromEnv({ SPICYENGINE_URL: ' ' }), null);
  assert.equal(typeof engineBillSearchFromEnv({ SPICYENGINE_URL: 'http://127.0.0.1:8090' }), 'function');
});
