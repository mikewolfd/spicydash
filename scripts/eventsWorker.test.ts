import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import {
  ALLOWED_EVENTS,
  createHandler,
  MAX_BATCH_SIZE,
  MAX_BODY_BYTES,
  normalizeEvent,
  ORIGIN_TO_SITE,
  sanitizeItemId,
  sanitizeRouteTemplate,
  scrubQuery,
} from '../deploy/events/worker.js';
import { buildQueries, DEFAULT_ACCOUNT_ID, runSqlQuery } from '../deploy/events/report.mjs';

interface WrittenPoint {
  indexes: string[];
  blobs: string[];
  doubles: number[];
}

interface MockRateLimit {
  keys: string[];
  limit: (arg: { key: string }) => Promise<{ success: boolean }>;
}

const ENDPOINT = 'https://spicygov.ai/api/e';
const SPICYGOV_ORIGIN = 'https://spicygov.ai';

function makeRateLimit(allow = true): MockRateLimit {
  const keys: string[] = [];
  return {
    keys,
    limit: async ({ key }) => {
      keys.push(key);
      return { success: allow };
    },
  };
}

function makeEnv(overrides: {
  ipAllow?: boolean;
  totalAllow?: boolean;
  throwOnWrite?: boolean;
} = {}) {
  const points: WrittenPoint[] = [];
  const IP_LIMIT = makeRateLimit(overrides.ipAllow ?? true);
  const TOTAL_LIMIT = makeRateLimit(overrides.totalAllow ?? true);
  const CIVIC_EVENTS = {
    writeDataPoint(point: WrittenPoint) {
      if (overrides.throwOnWrite) throw new Error('Analytics Engine write failed');
      points.push(point);
    },
  };
  return { env: { IP_LIMIT, TOTAL_LIMIT, CIVIC_EVENTS }, points, IP_LIMIT, TOTAL_LIMIT };
}

function makeRequest(
  body: string | Record<string, unknown> | null,
  options: {
    method?: string;
    url?: string;
    origin?: string | null;
    ip?: string;
    contentLength?: string;
    colo?: string;
  } = {}
): Request {
  const headers = new Headers();
  if (options.origin !== null) {
    headers.set('Origin', options.origin ?? SPICYGOV_ORIGIN);
  }
  if (options.ip) headers.set('CF-Connecting-IP', options.ip);
  if (options.contentLength) headers.set('Content-Length', options.contentLength);

  const method = options.method ?? 'POST';
  const payload =
    body === null ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
  const req = new Request(options.url ?? ENDPOINT, {
    method,
    headers,
    body: method === 'GET' || method === 'OPTIONS' ? undefined : payload,
  });

  if (options.colo !== undefined) {
    Object.defineProperty(req, 'cf', {
      value: { colo: options.colo },
      enumerable: true,
      configurable: true,
    });
  }
  return req;
}

test('valid single event writes exact 14 blobs, 6 doubles, index1, and credentialed CORS headers', async () => {
  const handler = createHandler();
  const { env, points } = makeEnv();

  const res = await handler.fetch(
    makeRequest(
      {
        event: 'search',
        site: 'spoofed-site',
        surface: 'global_search',
        route_template: '#/search?q=secret',
        item_id: '',
        query_norm: '  HR   7866  ',
        engine_path: 'bm25+dense',
        result_kind: 'bill',
        action_name: 'submit',
        status: 'ok',
        search_id: 'srch-1234!@#$567890',
        filters: 'congress=119&chamber=house',
        referrer_kind: 'internal',
        colo: 'FAKE',
        latency_ms: 42.5,
        result_count: 17,
        rank: 0,
        bytes: 8192,
        http_status: 200,
        count: 999,
      },
      { origin: SPICYGOV_ORIGIN, ip: '198.51.100.7', colo: 'IAD' }
    ),
    env
  );

  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), SPICYGOV_ORIGIN);
  assert.equal(res.headers.get('Access-Control-Allow-Credentials'), 'true');
  assert.equal(res.headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS');
  assert.equal(res.headers.get('Access-Control-Allow-Headers'), 'Content-Type');
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.equal(res.headers.get('Vary'), 'Origin');

  assert.equal(points.length, 1);
  assert.deepEqual(points[0].indexes, ['spicygov:search']);
  assert.equal(points[0].blobs.length, 14);
  assert.deepEqual(points[0].blobs, [
    'search',
    'spicygov',
    'global_search',
    '#/search',
    '',
    'hr 7866',
    'bm25+dense',
    'bill',
    'submit',
    'ok',
    'srch-1234567890',
    'congress=119&chamber=house',
    'internal',
    'IAD',
  ]);
  assert.equal(points[0].doubles.length, 6);
  assert.deepEqual(points[0].doubles, [42.5, 17, 0, 8192, 200, 1]);
});

test('batch up to 10 events succeeds; 0, >10, or partially invalid batch returns 400 with zero writes', async () => {
  const handler = createHandler();
  const okRun = makeEnv();
  const batchTen = Array.from({ length: MAX_BATCH_SIZE }, (_, i) => ({
    event: 'result_click',
    surface: 'search_results',
    route_template: '#/search',
    item_id: `bill-${i}`,
    result_kind: 'bill',
    search_id: 'abc123',
    rank: i + 1,
  }));

  const resOk = await handler.fetch(makeRequest({ events: batchTen }), okRun.env);
  assert.equal(resOk.status, 204);
  assert.equal(okRun.points.length, MAX_BATCH_SIZE);
  assert.equal(okRun.points[0].doubles[1], -1);
  assert.equal(okRun.points[0].doubles[2], 1);
  assert.equal(okRun.points[9].doubles[2], 10);

  const tooMany = makeEnv();
  const resTooMany = await handler.fetch(
    makeRequest({ events: [...batchTen, { event: 'view_open' }] }),
    tooMany.env
  );
  assert.equal(resTooMany.status, 400);
  assert.equal(tooMany.points.length, 0);

  const emptyBatch = makeEnv();
  const resEmpty = await handler.fetch(makeRequest({ events: [] }), emptyBatch.env);
  assert.equal(resEmpty.status, 400);
  assert.equal(emptyBatch.points.length, 0);

  const partialBad = makeEnv();
  const resPartial = await handler.fetch(
    makeRequest({ events: [{ event: 'view_open' }, { event: 'api_call' }] }),
    partialBad.env
  );
  assert.equal(resPartial.status, 400);
  assert.equal(partialBad.points.length, 0);
});

test('ORIGIN_TO_SITE is authoritative and cannot be spoofed by request body', async () => {
  const handler = createHandler();
  for (const [origin, expectedSite] of Object.entries(ORIGIN_TO_SITE)) {
    const { env, points } = makeEnv();
    const res = await handler.fetch(
      makeRequest(
        { event: 'view_open', site: 'spicygov', route_template: '/home' },
        { origin }
      ),
      env
    );
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), origin);
    assert.equal(res.headers.get('Access-Control-Allow-Credentials'), 'true');
    assert.equal(points.length, 1);
    assert.equal(points[0].blobs[1], expectedSite);
    assert.deepEqual(points[0].indexes, [`${expectedSite}:view_open`]);
  }
});

test('methods, origin checks, payload size limits, invalid payloads, and rate limits return exact statuses and headers', async () => {
  const handler = createHandler();

  const preflightOk = await handler.fetch(
    makeRequest(null, { method: 'OPTIONS', origin: 'https://vote.civictechdc.org' }),
    makeEnv().env
  );
  assert.equal(preflightOk.status, 204);
  assert.equal(preflightOk.headers.get('Access-Control-Allow-Origin'), 'https://vote.civictechdc.org');
  assert.equal(preflightOk.headers.get('Access-Control-Allow-Credentials'), 'true');
  assert.equal(preflightOk.headers.get('Cache-Control'), 'no-store');
  assert.equal(preflightOk.headers.get('Vary'), 'Origin');

  const preflightBad = await handler.fetch(
    makeRequest(null, { method: 'OPTIONS', origin: 'https://evil.example' }),
    makeEnv().env
  );
  assert.equal(preflightBad.status, 403);
  assert.equal(preflightBad.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(preflightBad.headers.get('Cache-Control'), 'no-store');
  assert.equal(preflightBad.headers.get('Vary'), 'Origin');

  const missingOrigin = await handler.fetch(
    makeRequest({ event: 'view_open' }, { origin: null }),
    makeEnv().env
  );
  assert.equal(missingOrigin.status, 403);
  assert.equal(missingOrigin.headers.get('Cache-Control'), 'no-store');
  assert.equal(missingOrigin.headers.get('Vary'), 'Origin');

  const unlistedOrigin = await handler.fetch(
    makeRequest({ event: 'view_open' }, { origin: 'https://example.org' }),
    makeEnv().env
  );
  assert.equal(unlistedOrigin.status, 403);
  assert.equal(unlistedOrigin.headers.get('Access-Control-Allow-Origin'), null);

  const getRes = await handler.fetch(
    makeRequest(null, { method: 'GET', origin: SPICYGOV_ORIGIN }),
    makeEnv().env
  );
  assert.equal(getRes.status, 405);
  assert.equal(getRes.headers.get('Cache-Control'), 'no-store');
  assert.equal(getRes.headers.get('Vary'), 'Origin');

  const wrongPath = await handler.fetch(
    makeRequest({ event: 'view_open' }, { url: 'https://spicygov.ai/api/other' }),
    makeEnv().env
  );
  assert.equal(wrongPath.status, 404);

  const oversizeHeader = await handler.fetch(
    makeRequest({ event: 'view_open' }, { contentLength: String(MAX_BODY_BYTES + 1) }),
    makeEnv().env
  );
  assert.equal(oversizeHeader.status, 413);
  assert.equal(oversizeHeader.headers.get('Access-Control-Allow-Origin'), SPICYGOV_ORIGIN);

  // Multi-byte UTF-8 body: < 4096 UTF-16 code units, > 4096 UTF-8 bytes
  const multibyteBody = JSON.stringify({ event: 'search', query_norm: '\u00e9'.repeat(2100) });
  assert.ok(multibyteBody.length < MAX_BODY_BYTES);
  assert.ok(Buffer.byteLength(multibyteBody, 'utf8') > MAX_BODY_BYTES);
  const oversizeUtf8 = await handler.fetch(makeRequest(multibyteBody), makeEnv().env);
  assert.equal(oversizeUtf8.status, 413);

  for (const badBody of [
    '{not-json',
    'null',
    '["view_open"]',
    '"string"',
    JSON.stringify({ event: 'unknown_event' }),
    JSON.stringify({ event: 'api_call' }),
  ]) {
    const run = makeEnv();
    const res = await handler.fetch(makeRequest(badBody), run.env);
    assert.equal(res.status, 400);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    assert.equal(run.points.length, 0);
  }

  const ipLimited = makeEnv({ ipAllow: false });
  const resIp = await handler.fetch(
    makeRequest({ event: 'view_open' }, { ip: '198.51.100.42' }),
    ipLimited.env
  );
  assert.equal(resIp.status, 429);
  assert.equal(resIp.headers.get('Access-Control-Allow-Origin'), SPICYGOV_ORIGIN);
  assert.equal(ipLimited.IP_LIMIT.keys.length, 1);
  assert.ok(ipLimited.IP_LIMIT.keys[0].startsWith('ip:'));
  assert.ok(!ipLimited.IP_LIMIT.keys[0].includes('198.51.100.42'));
  assert.equal(ipLimited.points.length, 0);

  const totalLimited = makeEnv({ totalAllow: false });
  const resTotal = await handler.fetch(makeRequest({ event: 'view_open' }), totalLimited.env);
  assert.equal(resTotal.status, 429);
  assert.deepEqual(totalLimited.TOTAL_LIMIT.keys, ['global']);
  assert.equal(totalLimited.points.length, 0);
});

test('scrubQuery redacts PII, URLs, and ZIPs while preserving civic identifiers and phrases', () => {
  // Email redaction (including filter key=value preservation)
  assert.equal(scrubQuery('Alice.Smith@Example.GOV'), '[redacted]');
  assert.equal(scrubQuery('contact jane+tag@senate.gov please'), 'contact [redacted] please');
  assert.equal(scrubQuery('email=alice@example.com&state=dc'), 'email=[redacted]&state=dc');

  // SSN redaction (dashed and bare 9-digit fail-closed)
  assert.equal(scrubQuery('123-45-6789'), '[redacted]');
  assert.equal(scrubQuery('my ssn is 123-45-6789'), 'my ssn is [redacted]');
  assert.equal(scrubQuery('record 123456789 lookup'), 'record [redacted] lookup');
  assert.equal(scrubQuery('123456789'), '[redacted]');
  assert.equal(scrubQuery('200011234'), '[redacted]');

  // Formatted and unformatted 10/11-digit NANP phone numbers
  assert.equal(scrubQuery('call (202) 555-0147 now'), 'call [redacted] now');
  assert.equal(scrubQuery('+1-202-555-0147'), '[redacted]');
  assert.equal(scrubQuery('202.555.0147'), '[redacted]');
  assert.equal(scrubQuery('2025550147'), '[redacted]');
  assert.equal(scrubQuery('+12025550147'), '[redacted]');
  assert.equal(scrubQuery('(202)5551234'), '[redacted]');
  assert.equal(scrubQuery('phone=2025550147&state=dc'), 'phone=[redacted]&state=dc');

  // Street addresses (1 to 4 street tokens, including 2024 street numbers)
  assert.equal(scrubQuery('1600 Pennsylvania Ave'), '[redacted]');
  assert.equal(scrubQuery('123 N Main St.'), '[redacted]');
  assert.equal(scrubQuery('visit 742 Evergreen Terrace today'), 'visit [redacted] today');
  assert.equal(scrubQuery('500 Oak Park Ave'), '[redacted]');
  assert.equal(scrubQuery('1600 Martin Luther King Blvd'), '[redacted]');
  assert.equal(scrubQuery('123 West Oak Park Road'), '[redacted]');
  assert.equal(scrubQuery('2024 Oak Court'), '[redacted]');
  assert.equal(scrubQuery('2024 Maple Drive'), '[redacted]');

  // URL collapse (never retains credentials, path, query params, fragment, or raw IPs)
  assert.equal(scrubQuery('https://example.gov/bills?token=secret#frag'), 'url:example.gov');
  assert.equal(scrubQuery('https://user:pass@Example.Gov:8443/private?a=1'), 'url:example.gov');
  assert.equal(scrubQuery('see http://sub.example.gov/secret?key=abc'), 'url:sub.example.gov');
  assert.equal(scrubQuery('http://198.51.100.7/private'), '[redacted]');

  // Standalone 5-digit & separated 9-digit ZIPs, embedded ZIP+4, and keyed zip= filters
  assert.equal(scrubQuery('20001'), 'zip:200xx');
  assert.equal(scrubQuery('20001-1234'), 'zip:200xx');
  assert.equal(scrubQuery('20001 1234'), 'zip:200xx');
  assert.equal(scrubQuery('polling place 20001-1234 dc'), 'polling place zip:200xx dc');
  assert.equal(scrubQuery('zip=20001&state=dc'), 'zip=200xx&state=dc');
  assert.equal(scrubQuery('zipcode=20001-1234&state=dc'), 'zipcode=200xx&state=dc');
  assert.equal(scrubQuery('zip: 90210'), 'zip: 902xx');

  // Length cap
  assert.equal(scrubQuery('a'.repeat(200)).length, 120);

  // Negative controls: civic identifiers, FIPS codes, dates, and civic-year phrases stay intact
  assert.equal(scrubQuery('HR 7866'), 'hr 7866');
  assert.equal(scrubQuery('S 123'), 's 123');
  assert.equal(scrubQuery('42 U.S.C. 7401'), '42 u.s.c. 7401');
  assert.equal(scrubQuery('42 U.S.C. 12101'), '42 u.s.c. 12101');
  assert.equal(scrubQuery('40 CFR 60'), '40 cfr 60');
  assert.equal(scrubQuery('P.L. 117-58'), 'p.l. 117-58');
  assert.equal(scrubQuery('Senator Warren'), 'senator warren');
  assert.equal(scrubQuery('2026-12-31'), '2026-12-31');
  assert.equal(scrubQuery('fips=06037&state=ca'), 'fips=06037&state=ca');
  assert.equal(scrubQuery('2024 polling place'), '2024 polling place');
  assert.equal(scrubQuery('2024 election polling place'), '2024 election polling place');
  assert.equal(scrubQuery('2024 supreme court'), '2024 supreme court');
  assert.equal(scrubQuery('2024 district court'), '2024 district court');
  assert.equal(scrubQuery('2024 voter registration drive'), '2024 voter registration drive');
});

test('scrubQuery runs in linear time (< 2 ms) on 3.9 KB adversarial payloads', () => {
  // Warm up regex compilation before timing.
  scrubQuery('warmup@example.com');
  const payloads = [
    `a@${'.'.repeat(3900)}!`,
    'a!'.repeat(1950),
    `123 ${'a '.repeat(1900)}`,
  ];
  for (const payload of payloads) {
    const start = performance.now();
    const result = scrubQuery(payload);
    const elapsedMs = performance.now() - start;
    assert.ok(result.length <= 120);
    assert.ok(elapsedMs < 2, `Expected scrubQuery < 2ms, took ${elapsedMs.toFixed(3)}ms`);
  }
});

test('RefSpec /read/ guarantee, non-search query stripping, route sanitization, and numeric sentinels', () => {
  const refReadRoute = normalizeEvent(
    { event: 'search', route_template: '/read/42-usc-7401?q=secret', query_norm: '42 u.s.c. 7401' },
    'refspec'
  );
  assert.ok(refReadRoute);
  assert.equal(refReadRoute.blobs[3], '/read/42-usc-7401');
  assert.equal(refReadRoute.blobs[5], '');

  const refReadAction = normalizeEvent(
    { event: 'search', route_template: '/browse', action_name: 'read_passage', query_norm: 'clean air act' },
    'refspec'
  );
  assert.ok(refReadAction);
  assert.equal(refReadAction.blobs[5], '');

  // Regression: RefSpec /read/ case sensitivity, leading hash-route prefix, and action casing
  for (const variant of [
    { route_template: '/#/read/42-usc-7401', action_name: '' },
    { route_template: '/READ/42-usc-7401', action_name: '' },
    { route_template: '#/READ/42-usc-7401', action_name: '' },
    { route_template: '/browse', action_name: 'READ_PASSAGE' },
  ]) {
    const pt = normalizeEvent(
      { event: 'search', ...variant, query_norm: 'clean air act' },
      'refspec'
    );
    assert.ok(pt);
    assert.equal(pt.blobs[5], '');
  }

  // Non-RefSpec search keeps scrubbed query; non-search events force empty query_norm
  const refNormalSearch = normalizeEvent(
    { event: 'search', route_template: '/search', query_norm: '42 U.S.C. 7401', result_count: 0, status: 'zero' },
    'refspec'
  );
  assert.ok(refNormalSearch);
  assert.equal(refNormalSearch.blobs[5], '42 u.s.c. 7401');
  assert.equal(refNormalSearch.doubles[1], 0);

  for (const ev of ALLOWED_EVENTS.filter((e) => e !== 'search')) {
    const pt = normalizeEvent({ event: ev, query_norm: 'should not persist' }, 'spicygov');
    assert.ok(pt);
    assert.equal(pt.blobs[5], '');
  }

  // Route template preserves spicydash `#/...` but strips query strings and non-route fragments
  assert.equal(sanitizeRouteTemplate('#/topic/:slug?foo=secret'), '#/topic/:slug');
  assert.equal(sanitizeRouteTemplate('/#/entity/:id#anchor'), '/#/entity/:id');
  assert.equal(sanitizeRouteTemplate('/bills/:id?token=xyz#top'), '/bills/:id');
  assert.equal(sanitizeRouteTemplate('/path?next=#/secret'), '/path');

  // Invalid numeric values clamp safely
  const clamped = normalizeEvent(
    { event: 'data_perf', latency_ms: -5, result_count: 10, rank: -2, bytes: Number.NaN, http_status: 200.9 },
    'vote'
  );
  assert.ok(clamped);
  assert.deepEqual(clamped.doubles, [0, -1, 0, 0, 200, 1]);
});

test('failing Analytics Engine sink still returns 204 No Content with CORS headers', async () => {
  const handler = createHandler();
  const { env } = makeEnv({ throwOnWrite: true });
  const res = await handler.fetch(makeRequest({ event: 'view_open', route_template: '#/' }), env);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), SPICYGOV_ORIGIN);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
});

test('report.mjs --print-sql emits valid Analytics Engine SQL with sampling weights and guards', () => {
  const out = execFileSync(process.execPath, ['deploy/events/report.mjs', '--print-sql', '--days', '7'], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH },
  });

  assert.match(out, /FROM civic_product_events/);
  assert.match(out, /INTERVAL '7' DAY/);
  assert.match(out, /SUM\(_sample_interval\)/);
  assert.match(out, /quantileExactWeighted\(0\.50\)\(double1, _sample_interval\)/);
  assert.match(out, /quantileExactWeighted\(0\.95\)\(double1, _sample_interval\)/);
  assert.match(out, /blob1 = 'search'[\s\S]*double2 >= 0/);
  assert.match(out, /blob10 = 'zero'/);
  assert.match(out, /blob11 != ''/);
  assert.match(out, /blob1 = 'api_call' OR blob1 = 'data_perf'/);
  assert.match(out, /blob1 = 'client_error'/);
  // Regression [P2]: printed SQL must have no trailing semicolons for verbatim /analytics_engine/sql POST
  assert.ok(!out.includes(';'), 'Expected --print-sql output to contain no semicolons');

  // Regression [P0]: search_ctr must use sample-weighted CTR and never shadow inner subquery column names
  const queries = buildQueries({ days: 7 });
  const ctrQuery = queries.find((q) => q.name === 'search_ctr');
  assert.ok(ctrQuery);
  assert.match(ctrQuery.sql, /AS search_weight/);
  assert.match(ctrQuery.sql, /AS click_weight/);
  assert.match(ctrQuery.sql, /AS click_rows/);
  assert.match(ctrQuery.sql, /SUM\(search_weight\) AS weighted_searches/);
  assert.match(ctrQuery.sql, /SUM\(click_weight\) AS weighted_clicks/);
  assert.match(ctrQuery.sql, /sumIf\(search_weight, click_rows > 0\) AS clicked_weighted_searches/);
  assert.match(ctrQuery.sql, /sumIf\(search_weight, click_rows > 0\) \/ SUM\(search_weight\) AS search_ctr/);
  assert.doesNotMatch(ctrQuery.sql, /SUM\(weighted_searches\)\s+AS\s+weighted_searches/);
  assert.doesNotMatch(ctrQuery.sql, /SUM\(weighted_clicks\)\s+AS\s+weighted_clicks/);

  const siteOut = execFileSync(
    process.execPath,
    ['deploy/events/report.mjs', '--print-sql', '--days', '14', '--site', 'refspec'],
    { encoding: 'utf8', env: { PATH: process.env.PATH } }
  );
  assert.match(siteOut, /INTERVAL '14' DAY/);
  assert.match(siteOut, /blob2 = 'refspec'/);

  assert.equal(queries.length, 10);
  assert.throws(() => buildQueries({ days: 0 }), /days/);
  assert.throws(() => buildQueries({ days: 7, site: "spicygov'; DROP TABLE x;--" }), /Unknown site/);
});

test('runSqlQuery posts FORMAT JSON to Cloudflare Analytics Engine SQL API with bearer auth', async () => {
  const calls: Array<{ url: string; auth: string | null; body: string }> = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url: String(input),
      auth: headers.get('Authorization'),
      body: String(init?.body ?? ''),
    });
    return Response.json({ meta: [], data: [{ site: 'spicygov', events: 42 }], rows: 1 });
  };

  const result = await runSqlQuery('SELECT 1', {
    accountId: DEFAULT_ACCOUNT_ID,
    apiToken: 'cf-test-token',
    fetchImpl: fakeFetch,
  });
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    `https://api.cloudflare.com/client/v4/accounts/${DEFAULT_ACCOUNT_ID}/analytics_engine/sql`
  );
  assert.equal(calls[0].auth, 'Bearer cf-test-token');
  assert.equal(calls[0].body, 'SELECT 1\nFORMAT JSON');
  assert.deepEqual(result.data, [{ site: 'spicygov', events: 42 }]);
});

test('worker extractSafeUrlHost handles 3.9 KB dot-run URLs linearly and rejects invalid dot hosts', async () => {
  const dotUrl = `http://${'.'.repeat(3900)}a`;
  const startedAt = performance.now();
  assert.equal(scrubQuery(dotUrl), '[redacted]');
  const elapsedMs = performance.now() - startedAt;
  assert.ok(elapsedMs < 20, `Expected <20ms on 3.9 KB dot-run URL, took ${elapsedMs.toFixed(2)}ms`);

  assert.equal(scrubQuery('http://a..b.com/path'), '[redacted]');
  assert.equal(scrubQuery('http://.example.com/path'), '[redacted]');
  assert.equal(scrubQuery('http://---.---/path'), '[redacted]');
  assert.equal(scrubQuery('http://example.com..../path'), 'url:example.com');

  const handler = createHandler();
  const { env, points } = makeEnv();
  const res = await handler.fetch(
    makeRequest({ event: 'search', query_norm: dotUrl, latency_ms: 10, result_count: 0 }),
    env
  );
  assert.equal(res.status, 204);
  assert.equal(points[0].blobs[5], '[redacted]');
});

test('worker sanitizeItemId scrubs URLs, queries, fragments, and PII before 96-char cap while preserving civic IDs', () => {
  for (const preserved of [
    'federal-agency/epa',
    'org-a..org-b',
    'vote.civictechdc.org',
    'graph_nodes(range)',
    '48201',
    'tx/48201',
    'hr7866-119',
    'value:desc',
  ]) {
    assert.equal(sanitizeItemId(preserved), preserved);
  }

  assert.equal(
    sanitizeItemId('federal-agency/https://example.com/secret?token=abc'),
    'url:example.com'
  );
  assert.equal(
    sanitizeItemId('federal-agency/https%3A%2F%2Fexample.com%2Fsecret%3Ftoken%3Dabc'),
    'url:example.com'
  );
  assert.equal(sanitizeItemId('jane@example.com..123-45-6789'), '[redacted]..[redacted]');
  assert.equal(sanitizeItemId('org-a..jane@example.com'), 'org-a..[redacted]');
  assert.equal(sanitizeItemId('https://user:pass@192.168.1.1/admin'), '[redacted]');
  assert.equal(sanitizeItemId('item/slug?token=secret#frag'), 'item/slug');
  assert.equal(sanitizeItemId('1600 Pennsylvania Ave'), '[redacted]');
  assert.equal(sanitizeItemId('zip 20001'), 'zip 200xx');
  assert.equal(sanitizeItemId('dc/20001-1234'), 'dc/zip:200xx');
  assert.equal(sanitizeItemId('123456789'), '[redacted]');
  assert.equal(sanitizeItemId('202-555-0199'), '[redacted]');

  const preTruncated = sanitizeItemId(`${'a'.repeat(90)} https://example.com/secret`);
  assert.equal(preTruncated, 'url:example.com');

  const emailDotRun = `${'a.'.repeat(1950)}a!@`;
  const t0 = performance.now();
  const emailDotOut = sanitizeItemId(emailDotRun);
  const emailElapsedMs = performance.now() - t0;
  assert.equal(emailDotOut.length, 96);
  assert.ok(emailElapsedMs < 20, `Expected <20ms on 3.9 KB email dot-run, took ${emailElapsedMs.toFixed(2)}ms`);

  const point = normalizeEvent(
    {
      event: 'view_open',
      route_template: '/#/entities/six-degrees',
      item_id: 'jane@example.com..123-45-6789',
    },
    'spicygov',
    'IAD'
  );
  assert.ok(point);
  assert.equal(point.blobs[4], '[redacted]..[redacted]');
});
