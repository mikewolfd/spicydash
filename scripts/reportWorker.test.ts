import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIssue, MAX_LENGTHS, readReport, receiveReport } from '../deploy/reports/worker.js';
import form from '../src/data/reportForm.json' with { type: 'json' };

const ORIGIN = 'https://spicygov.ai';
const DATA = { kind: 'mistake', page: 'https://spicygov.ai/#/topic/health', details: 'The total is wrong.', correction: '' };
const allow = { limit: async () => ({ success: true }) };
const refuse = { limit: async () => ({ success: false }) };
const ENV = {
  REPOSITORY: 'owner/repo',
  ALLOWED_ORIGINS: `${ORIGIN} https://www.spicygov.ai`,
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
  assert.equal(readReport({ definitionUrl: 'https://example.com/form', data: DATA }), null);
});
