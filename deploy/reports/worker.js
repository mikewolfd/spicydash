/**
 * Receives the report form on govdataatlas.com (and legacy spicygov.ai) and files each report as a public GitHub issue.
 * Keeps nothing itself, and never writes a reader's words or address to its logs.
 */
import form from '../../src/data/reportForm.json' with { type: 'json' };

const CHECK_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_BODY_BYTES = 40_000;
const REPORT_PATH = '/api/report';
/** The most characters each answer may have. The form's own limits are in its definition. */
export const MAX_LENGTHS = { kind: 20, page: 500, details: 4000, correction: 2000 };
const KINDS = new Map(form.optionSets.kinds.options.map(({ value, label }) => [value, label]));
const TITLES = { mistake: 'Mistake', missing: 'Missing or broken', idea: 'Idea' };

function answer(status, body, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
      ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
    },
  });
}

/** Legacy form URL accepted during cutover so cached spicygov.ai tabs still file cleanly. */
const ACCEPTED_DEFINITION_URLS = new Set([form.url, 'https://spicygov.ai/forms/report']);

/** Reads the answers out of a Formspec response, or returns null when they break the form's rules. */
export function readReport(response) {
  if (!ACCEPTED_DEFINITION_URLS.has(response?.definitionUrl) || typeof response.data !== 'object' || response.data === null) return null;
  const report = {};
  for (const [key, max] of Object.entries(MAX_LENGTHS)) {
    const value = response.data[key] ?? '';
    if (typeof value !== 'string' || value.length > max) return null;
    report[key] = value.trim();
  }
  return KINDS.has(report.kind) && report.details ? report : null;
}

/**
 * Shows a reader's words exactly as typed. Inside a fence GitHub notifies nobody, loads no picture
 * and makes no link, and the fence is longer than any the reader typed.
 */
function quoted(text) {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map(([ticks]) => ticks.length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}text\n${text}\n${fence}`;
}

export function buildIssue(report) {
  const summary = report.details.replace(/\s+/g, ' ').replace(/@/g, '');
  const parts = form.items
    .filter(({ key }) => key !== 'kind' && report[key])
    .map(({ key, label }) => `**${label}**\n\n${quoted(report[key])}`);
  return {
    title: `${TITLES[report.kind]}: ${summary.length > 80 ? `${summary.slice(0, 79).trimEnd()}…` : summary}`,
    body: [
      ...parts,
      '---\nA reader sent this through the form on govdataatlas.com. The account shown above only files these reports. Nobody has checked this one yet.',
    ].join('\n\n'),
    labels: ['reader report'],
  };
}

async function isPerson(token, ip, env, fetchImpl) {
  const res = await fetchImpl(CHECK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: env.BOT_CHECK_SECRET, response: token, remoteip: ip }),
  });
  return res.ok && (await res.json()).success === true;
}

async function fileIssue(report, env, fetchImpl) {
  const res = await fetchImpl(`https://api.github.com/repos/${env.REPOSITORY}/issues`, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      'Content-Type': 'application/json',
      'User-Agent': 'spicygov-reports',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify(buildIssue(report)),
  });
  if (!res.ok) {
    console.error(JSON.stringify({ message: 'GitHub refused a report', status: res.status }));
    return null;
  }
  return (await res.json()).html_url;
}

async function readBody(request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return null;
  try {
    return JSON.parse(text);
  } catch {
    // Not from the form; the caller answers that it can't be read.
    return null;
  }
}

export async function receiveReport(request, env, fetchImpl = fetch) {
  if (new URL(request.url).pathname !== REPORT_PATH) return answer(404, { error: 'not-found' });
  const sentFrom = request.headers.get('Origin');
  const origin = env.ALLOWED_ORIGINS.split(' ').includes(sentFrom) ? sentFrom : null;
  if (!origin) return answer(403, { error: 'not-allowed' });
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
      },
    });
  }
  if (request.method !== 'POST') return answer(405, { error: 'not-allowed' }, origin);

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const perReader = await env.READER_LIMIT.limit({ key: ip });
  if (!perReader.success) return answer(429, { error: 'too-many' }, origin);

  const body = await readBody(request);
  const report = readReport(body?.response);
  if (!report || typeof body.check !== 'string') return answer(400, { error: 'unreadable' }, origin);
  if (!(await isPerson(body.check, ip, env, fetchImpl))) return answer(403, { error: 'check-failed' }, origin);

  // Counted last: a broken or automatic report must not use up what all readers share.
  const everyone = await env.TOTAL_LIMIT.limit({ key: 'all' });
  if (!everyone.success) return answer(429, { error: 'too-many' }, origin);

  const url = await fileIssue(report, env, fetchImpl);
  return url ? answer(201, { url }, origin) : answer(502, { error: 'not-filed' }, origin);
}

export default {
  async fetch(request, env) {
    try {
      return await receiveReport(request, env);
    } catch (error) {
      console.error(JSON.stringify({ message: 'A report failed', error: error instanceof Error ? error.name : 'unknown' }));
      const sentFrom = request.headers.get('Origin');
      const allowed = env?.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(' ').includes(sentFrom) : false;
      return answer(500, { error: 'failed' }, allowed ? sentFrom : null);
    }
  },
};
