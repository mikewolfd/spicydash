import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIssue, MAX_LENGTHS, readReport, receiveReport } from '../deploy/reports/worker.js';
import form from '../src/data/reportForm.json' with { type: 'json' };

const ORIGIN = 'https://govdataatlas.com';
const DATA = { kind: 'mistake', page: 'https://govdataatlas.com/#/topic/health', details: 'The total is wrong.', correction: '' };
const allow = { limit: async () => ({ success: true }) };
const refuse = { limit: async () => ({ success: false }) };
const ENV = {
  REPOSITORY: 'owner/repo',
  ALLOWED_ORIGINS: `${ORIGIN} https://www.govdataatlas.com https://spicygov.ai`,
  GITHUB_TOKEN: 'token',
  BOT_CHECK_SECRET: 'secret',
  READER_LIMIT: allow,
  TOTAL_LIMIT: allow,
};

function send(data: Record<string, unknown> = DATA, headers: Record<string, string> = { Origin: ORIGIN }) {
  return new Request(`${ORIGIN}/api/report`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ response: { definitionUrl: form.url, data }, check: 'answer' }),
  });
}

function services({ person = true, githubStatus = 201 } = {}) {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fetchImpl = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return String(url).includes('siteverify')
      ? Response.json({ success: person })
      : Response.json({ html_url: 'https://github.com/owner/repo/issues/1' }, { status: githubStatus });
  };
  return { calls, fetchImpl };
}

test('a report that passes the check becomes one issue, and the reader gets its address', async () => {
  const { calls, fetchImpl } = services();
  const res = await receiveReport(send(), ENV, fetchImpl);
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.deepEqual(await res.json(), { url: 'https://github.com/owner/repo/issues/1' });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, 'https://api.github.com/repos/owner/repo/issues');
  assert.equal(calls[1].body.title, 'Mistake: The total is wrong.');
});

test('nothing is filed for a bot, a flood, another site or a broken report', async () => {
  const long = { ...DATA, details: 'x'.repeat(MAX_LENGTHS.details + 1) };
  const cases: Array<[number, Request, object, object?]> = [
    [403, send(), ENV, { person: false }],
    [429, send(), { ...ENV, READER_LIMIT: refuse }],
    [429, send(), { ...ENV, TOTAL_LIMIT: refuse }],
    [403, send(DATA, { Origin: 'https://example.com' }), ENV],
    [403, send(DATA, {}), ENV],
    [400, send({ ...DATA, details: ' ' }), ENV],
    [400, send({ ...DATA, kind: 'other' }), ENV],
    [400, send(long), ENV],
  ];
  for (const [status, request, env, options] of cases) {
    const { calls, fetchImpl } = services(options);
    assert.equal((await receiveReport(request, env as typeof ENV, fetchImpl)).status, status);
    assert.ok(!calls.some(({ url }) => url.includes('github')));
  }
});

/** Allows so many reports for each key, as Cloudflare's limits do. */
function limitOf(most: number) {
  const used = new Map<string, number>();
  return {
    limit: async ({ key }: { key: string }) => {
      used.set(key, (used.get(key) ?? 0) + 1);
      return { success: (used.get(key) ?? 0) <= most };
    },
  };
}

test('reports that are not filed do not use up what all readers share', async () => {
  const env = { ...ENV, READER_LIMIT: limitOf(3), TOTAL_LIMIT: limitOf(2) } as typeof ENV;
  const from = (ip: string, data?: Record<string, unknown>) => send(data, { Origin: ORIGIN, 'CF-Connecting-IP': ip });
  const status = async (request: Request, person = true) => (await receiveReport(request, env, services({ person }).fetchImpl)).status;
  const flood = [];
  for (let i = 0; i < 5; i++) flood.push(await status(from('192.0.2.1'), false));
  assert.deepEqual(flood, [403, 403, 403, 429, 429]);
  assert.equal(await status(from('192.0.2.2', { ...DATA, details: ' ' })), 400);
  assert.deepEqual([await status(from('192.0.2.3')), await status(from('192.0.2.4')), await status(from('192.0.2.5'))], [201, 201, 429]);
});

test('the reader is told when GitHub refuses the report', async () => {
  const { fetchImpl } = services({ githubStatus: 401 });
  assert.equal((await receiveReport(send(), ENV, fetchImpl)).status, 502);
});

test('a reader’s words cannot leave their block or notify anyone', () => {
  const details = 'Hi @someone\n````\n![x](https://example.com/x.png)';
  const { title, body } = buildIssue({ kind: 'idea', page: '', details, correction: '' });
  assert.ok(!title.includes('@'));
  assert.ok(body.includes(`\`\`\`\`\`text\n${details}\n\`\`\`\`\``));
});

test('the Worker reads every question of the form', () => {
  assert.deepEqual(Object.keys(MAX_LENGTHS), form.items.map(({ key }) => key));
  assert.deepEqual(readReport({ definitionUrl: form.url, data: DATA }), DATA);
  assert.deepEqual(readReport({ definitionUrl: 'https://spicygov.ai/forms/report', data: DATA }), DATA);
  assert.equal(readReport({ definitionUrl: 'https://example.com/form', data: DATA }), null);
});
