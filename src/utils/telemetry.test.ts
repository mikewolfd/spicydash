import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { CIVIC_CROSS_SITE_HOSTS, EVENTS_ENDPOINT, EVENTS_PROD_HOST } from '../config/telemetry';
import { parseAppHashRoute } from './destinationModel';
import { openRangeParquet, readVerifiedParquet } from './entities/transport';
import {
  classifyReferrer,
  classifySearchResultKind,
  createTelemetryClient,
  describeAppView,
  isTelemetryEnabled,
  newSearchId,
  sanitizeItemId,
  scrubClientQuery,
  trackViewOpen,
  type TelemetryPayload,
} from './telemetry';

interface CapturedBeacon {
  url: string;
  raw: string;
  payload: TelemetryPayload;
}

function makeHarness(hostname = EVENTS_PROD_HOST, referrer = '') {
  const sent: CapturedBeacon[] = [];
  let currentNow = 1_700_000_000_000;
  const client = createTelemetryClient({
    getHostname: () => hostname,
    getReferrer: () => referrer,
    now: () => currentNow,
    sendBeacon: (url, data) => {
      assert.equal(typeof data, 'string', 'sendBeacon body must be a plain JSON string');
      sent.push({ url, raw: data, payload: JSON.parse(data) as TelemetryPayload });
      return true;
    },
  });
  return {
    client,
    sent,
    advance(ms: number) {
      currentNow += ms;
    },
    getNow: () => currentNow,
  };
}

describe('telemetry prod-host gating', () => {
  it('sends zero beacons on non-production hosts and sends plain-string JSON on govdataatlas.com', () => {
    for (const blockedHost of [
      '',
      'localhost',
      '127.0.0.1',
      'mikewolfd.github.io',
      'evil.govdataatlas.com',
      'govdataatlas.com.evil.com',
      'GOVDATAATLAS.COM',
    ]) {
      const { client, sent } = makeHarness(blockedHost);
      assert.equal(client.isEnabled(), false, `${blockedHost} must be disabled`);
      assert.equal(
        client.trackViewOpen({ surface: 'home', route_template: '/#/' }),
        false
      );
      assert.equal(sent.length, 0, `${blockedHost} must emit 0 sendBeacon calls`);
    }

    const { client, sent } = makeHarness(EVENTS_PROD_HOST);
    assert.equal(client.isEnabled(), true);
    assert.equal(
      client.trackViewOpen({ surface: 'home', route_template: '/#/' }),
      true
    );
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, EVENTS_ENDPOINT);
    assert.equal(sent[0].payload.event, 'view_open');
    assert.equal(sent[0].payload.route_template, '/#/');
    assert.equal(sent[0].payload.referrer_kind, 'direct');
  });

  it('checks real window.location.hostname and navigator.sendBeacon in isTelemetryEnabled()', (t) => {
    const origWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    t.after(() => {
      if (origWindow) Object.defineProperty(globalThis, 'window', origWindow);
      else Reflect.deleteProperty(globalThis, 'window');
      if (origNavigator) Object.defineProperty(globalThis, 'navigator', origNavigator);
      else Reflect.deleteProperty(globalThis, 'navigator');
    });

    const stubEnv = (hostname: string, withBeacon: boolean) => {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { location: { hostname } },
      });
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: withBeacon ? { sendBeacon: () => true } : {},
      });
    };

    stubEnv('127.0.0.1', true);
    assert.equal(isTelemetryEnabled(), false);
    stubEnv('localhost', true);
    assert.equal(isTelemetryEnabled(), false);
    stubEnv('mikewolfd.github.io', true);
    assert.equal(isTelemetryEnabled(), false);
    stubEnv('evil.govdataatlas.com', true);
    assert.equal(isTelemetryEnabled(), false);
    stubEnv('govdataatlas.com', false);
    assert.equal(isTelemetryEnabled(), false);
    stubEnv('govdataatlas.com', true);
    assert.equal(isTelemetryEnabled(), true);
  });
});

describe('scrubClientQuery PII/URL/ZIP scrubbing and civic negative controls', () => {
  it('scrubs URLs, ZIPs, emails, SSNs, phone numbers, and street addresses', () => {
    assert.equal(
      scrubClientQuery('https://congress.gov/bill/119th-congress/house-bill/7866?token=abc'),
      'url:congress.gov'
    );
    assert.equal(scrubClientQuery('http://192.168.1.10/private'), '[redacted]');
    assert.equal(scrubClientQuery('20001'), 'zip:200xx');
    assert.equal(scrubClientQuery('20001-1234'), 'zip:200xx');
    assert.equal(scrubClientQuery('20001 1234'), 'zip:200xx');
    assert.equal(scrubClientQuery('zip 20001'), 'zip 200xx');
    assert.equal(scrubClientQuery('dc 20001-1234'), 'dc zip:200xx');
    assert.equal(scrubClientQuery('jane.doe@example.org filing'), '[redacted] filing');
    assert.equal(scrubClientQuery('123-45-6789'), '[redacted]');
    assert.equal(scrubClientQuery('123456789'), '[redacted]');
    assert.equal(scrubClientQuery('call (202) 555-0199 now'), 'call [redacted] now');
    assert.equal(scrubClientQuery('1600 Pennsylvania Ave'), '[redacted]');
    assert.equal(scrubClientQuery('123 Main St'), '[redacted]');
    assert.equal(scrubClientQuery('a'.repeat(200)).length, 120);
  });

  it('handles 50k dot-run URLs in linear time (<20ms) and rejects leading/double/non-alnum dot hosts', () => {
    const dotRun = `http://${'.'.repeat(50_000)}a`;
    const startedAt = performance.now();
    const out = scrubClientQuery(dotRun);
    const elapsedMs = performance.now() - startedAt;
    assert.equal(out, '[redacted]');
    assert.ok(elapsedMs < 20, `Expected <20ms on 50k dot-run URL, took ${elapsedMs.toFixed(2)}ms`);

    assert.equal(scrubClientQuery('http://a..b.com/path'), '[redacted]');
    assert.equal(scrubClientQuery('http://.example.com/path'), '[redacted]');
    assert.equal(scrubClientQuery('http://---.---/path'), '[redacted]');
    assert.equal(scrubClientQuery('http://example.com..../path'), 'url:example.com');
  });

  it('sanitizes item_id centrally across emitters while preserving public civic IDs', () => {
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

    // Decoded hash routes containing embedded URL or PII in item_id
    const urlRoute = parseAppHashRoute('#/entity/federal-agency/https%3A%2F%2Fexample.com%2Fsecret%3Ftoken%3Dabc');
    assert.ok(urlRoute);
    const piiPairRoute = parseAppHashRoute('#/entities/six-degrees?src=jane@example.com&dst=123-45-6789');
    assert.ok(piiPairRoute);

    const { client, sent } = makeHarness();
    const urlView = describeAppView(urlRoute);
    client.trackViewOpen({ surface: urlView.surface, route_template: urlView.routeTemplate, item_id: urlView.itemId });
    const pairView = describeAppView(piiPairRoute);
    client.trackViewOpen({ surface: pairView.surface, route_template: pairView.routeTemplate, item_id: pairView.itemId });
    client.trackAction({ surface: 'proof', action_name: 'open_proof', item_id: 'https://user:secret@example.com/p?x=1' });
    client.trackResultClick({ result_kind: 'entity', item_id: 'federal-agency/https%3A%2F%2Fexample.com%2Fsecret%3Ftoken%3Dabc', rank: 1 });
    client.trackDataPerf({ surface: 'parquet', engine_path: 'hyparquet', item_id: 'a'.repeat(90) + ' jane@example.com', latency_ms: 100 });
    client.trackClientError({ surface: 'parquet', status: 'Error', item_id: '1600 Pennsylvania Ave?secret=1#frag' });

    assert.equal(sent[0].payload.item_id, 'url:example.com');
    assert.ok(!sent[0].raw.includes('secret') && !sent[0].raw.includes('token'));
    assert.equal(sent[1].payload.item_id, '[redacted]..[redacted]');
    assert.ok(!sent[1].raw.includes('jane@example.com') && !sent[1].raw.includes('123-45-6789'));
    assert.equal(sent[2].payload.item_id, 'url:example.com');
    assert.equal(sent[3].payload.item_id, 'url:example.com');
    assert.ok(!sent[4].raw.includes('jane@example.com'));
    assert.ok((sent[4].payload.item_id ?? '').length <= 96);
    assert.equal(sent[5].payload.item_id, '[redacted]');
    assert.equal(sanitizeItemId('zip 20001'), 'zip 200xx');
    assert.equal(sanitizeItemId('dc/20001-1234'), 'dc/zip:200xx');
    assert.equal(sanitizeItemId('call (202) 555-0199'), 'call [redacted]');
    assert.equal(sanitizeItemId('123456789'), '[redacted]');
    assert.equal(sanitizeItemId('org-a..jane@example.com'), 'org-a..[redacted]');

    const emailDotRun = `${'a.'.repeat(25_000)}a!@`;
    const t0 = performance.now();
    const emailDotOut = sanitizeItemId(emailDotRun);
    const emailElapsedMs = performance.now() - t0;
    assert.equal(emailDotOut.length, 96);
    assert.ok(emailElapsedMs < 20, `Expected <20ms on 50k email dot-run, took ${emailElapsedMs.toFixed(2)}ms`);
  });

  it('preserves civic queries, statutes, bills, and ambiguous civic phrases', () => {
    assert.equal(scrubClientQuery('  2024   Polling Place '), '2024 polling place');
    assert.equal(scrubClientQuery('42 U.S.C. 7401'), '42 u.s.c. 7401');
    assert.equal(scrubClientQuery('HR   7866'), 'hr 7866');
    assert.equal(scrubClientQuery('2024 Supreme Court'), '2024 supreme court');
    assert.equal(scrubClientQuery('2024 voter registration drive'), '2024 voter registration drive');
    assert.equal(scrubClientQuery('P.L. 117-58'), 'p.l. 117-58');
  });
});

describe('classifyReferrer and outbound actions', () => {
  it('classifies direct, internal, cross-site civic, and external referrers', () => {
    assert.equal(classifyReferrer('govdataatlas.com', ''), 'direct');
    assert.equal(classifyReferrer('govdataatlas.com', 'not-a-url'), 'direct');
    assert.equal(classifyReferrer('govdataatlas.com', 'https://govdataatlas.com/#/topics'), 'internal');
    for (const host of CIVIC_CROSS_SITE_HOSTS) {
      assert.equal(
        classifyReferrer('govdataatlas.com', `https://${host}/some/page?q=1`),
        `cross_site:${host}`
      );
    }
    assert.equal(
      classifyReferrer('govdataatlas.com', 'https://www.gao.gov/products/gao-24-1'),
      'external:www.gao.gov'
    );
  });

  it('classifies outbound clicks into cross_site vs outbound_source actions', () => {
    const { client, sent } = makeHarness();
    client.trackViewOpen({ surface: 'dashboard', route_template: '/#/dashboard/:id', item_id: 'spending' });
    client.trackOutboundClick('https://vote.civictechdc.org/#/state/VA');
    client.trackOutboundClick('https://www.federalregister.gov/d/2025-0001');

    assert.equal(sent.length, 3);
    assert.equal(sent[1].payload.event, 'action');
    assert.equal(sent[1].payload.action_name, 'cross_site');
    assert.equal(sent[1].payload.item_id, 'vote.civictechdc.org');
    assert.equal(sent[1].payload.referrer_kind, 'cross_site:vote.civictechdc.org');
    assert.equal(sent[1].payload.route_template, '/#/dashboard/:id');

    assert.equal(sent[2].payload.event, 'action');
    assert.equal(sent[2].payload.action_name, 'outbound_source');
    assert.equal(sent[2].payload.item_id, 'www.federalregister.gov');
    assert.equal(sent[2].payload.referrer_kind, 'external:www.federalregister.gov');
  });
});

describe('search_id correlation and flush-on-click', () => {
  it('links search -> result_click with same 12-char search_id, 1-based rank, and positive latency_ms', () => {
    assert.match(newSearchId(), /^[A-Za-z0-9]{12}$/);
    const { client, sent, advance } = makeHarness();

    const searchId = client.trackSearch({
      query: '  EPA  ',
      engine_path: 'ddk-search',
      status: 'ok',
      latency_ms: 85,
      result_count: 14,
    });
    assert.match(searchId, /^[A-Za-z0-9]{12}$/);

    advance(430);
    client.trackResultClick({
      result_kind: 'entity',
      item_id: 'federal-agency/epa',
      rank: 2,
    });

    assert.equal(sent.length, 2);
    assert.equal(sent[0].payload.event, 'search');
    assert.equal(sent[0].payload.query_norm, undefined);
    assert.equal(sent[0].payload.search_id, searchId);
    assert.equal(sent[0].payload.result_count, 14);
    assert.equal(sent[0].payload.latency_ms, 85);

    assert.equal(sent[1].payload.event, 'result_click');
    assert.equal(sent[1].payload.search_id, searchId);
    assert.equal(sent[1].payload.rank, 2);
    assert.equal(sent[1].payload.result_kind, 'entity');
    assert.equal(sent[1].payload.item_id, 'federal-agency/epa');
    assert.equal(sent[1].payload.latency_ms, 430);
  });

  it('flushes a pending typed search before emitting result_click with the same search_id', () => {
    const { client, sent, advance, getNow } = makeHarness();
    const settledAt = getNow();
    const pendingId = client.newSearchId();

    client.registerPendingSearch(() => {
      client.trackSearch({
        query_norm: 'clean air act',
        engine_path: 'ddk-search',
        status: 'ok',
        search_id: pendingId,
        latency_ms: 110,
        result_count: 6,
        startedAt: settledAt,
      });
    });

    advance(620);
    client.trackResultClick({
      result_kind: 'record',
      item_id: 'popular-act/clean-air-act',
      rank: 1,
    });

    assert.equal(sent.length, 2);
    assert.equal(sent[0].payload.event, 'search');
    assert.equal(sent[0].payload.search_id, pendingId);
    assert.equal(sent[1].payload.event, 'result_click');
    assert.equal(sent[1].payload.search_id, pendingId);
    assert.equal(sent[1].payload.rank, 1);
    assert.equal(sent[1].payload.latency_ms, 620);
  });

  it('does not link search_suggest clicks or stale queries to a prior search_id', () => {
    const { client, sent } = makeHarness();
    client.trackSearch({
      query: 'epa',
      engine_path: 'ddk-search',
      status: 'ok',
      latency_ms: 50,
      result_count: 5,
    });
    client.trackResultClick({
      surface: 'search_suggest',
      result_kind: 'dashboard',
      item_id: 'rulemaking',
      rank: 1,
    });
    assert.equal(sent[1].payload.search_id, undefined);

    client.resetActiveSearchForQuery('fda');
    client.trackResultClick({
      result_kind: 'entity',
      item_id: 'federal-agency/fda',
      rank: 1,
    });
    assert.equal(sent[2].payload.search_id, undefined);
  });
});

describe('Parquet anti-storm capping, view templates, and fail-safe errors', () => {
  it('caps data_perf to first cold read per page plus slow >=500ms reads and ignores AbortError', () => {
    const { client, sent } = makeHarness();
    client.trackViewOpen({ surface: 'entities', route_template: '/#/entities', item_id: '' });

    assert.equal(client.trackParquetRead('nodes.parquet', 120, 65536), true);
    assert.equal(client.trackParquetRead('edges.parquet', 90, 32768), false);
    assert.equal(client.trackParquetRead('big.parquet', 740, 131072), true);

    client.trackViewOpen({
      surface: 'entities',
      route_template: '/#/entities/six-degrees',
      item_id: 'a..b',
    });
    assert.equal(client.trackParquetRead('paths.parquet', 80, 16384), true);

    const abortErr = new Error('aborted');
    abortErr.name = 'AbortError';
    assert.equal(client.trackParquetError('paths.parquet', abortErr, 0), false);

    const rangeErr = Object.assign(new Error('HTTP 503 with secret details'), {
      code: 'range_unavailable',
    });
    assert.equal(client.trackParquetError('paths.parquet', rangeErr, 4096), true);

    const perfEvents = sent.filter((s) => s.payload.event === 'data_perf');
    assert.equal(perfEvents.length, 3);
    assert.equal(perfEvents[0].payload.status, 'cold');
    assert.equal(perfEvents[1].payload.status, 'slow');
    assert.equal(perfEvents[2].payload.status, 'cold');

    const errorEvents = sent.filter((s) => s.payload.event === 'client_error');
    assert.equal(errorEvents.length, 1);
    assert.equal(errorEvents[0].payload.engine_path, 'hyparquet');
    assert.equal(errorEvents[0].payload.status, 'range_unavailable');
    assert.equal(errorEvents[0].payload.bytes, 4096);
    assert.ok(!errorEvents[0].raw.includes('secret details'));
  });

  it('never throws to callers when sendBeacon throws', () => {
    const client = createTelemetryClient({
      getHostname: () => EVENTS_PROD_HOST,
      sendBeacon: () => {
        throw new Error('QuotaExceededError');
      },
    });
    assert.doesNotThrow(() => {
      assert.equal(client.trackViewOpen({ surface: 'home', route_template: '/#/' }), false);
      assert.equal(client.trackAction({ surface: 'ai', action_name: 'ask_ai_open' }), false);
      assert.equal(
        client.trackClientError({ surface: 'error_boundary', status: 'TypeError' }),
        false
      );
    });
  });

  it('maps views and archetypes to clean templates and result kinds', () => {
    assert.deepEqual(describeAppView({ kind: 'insight', insightId: 'tariffs' }), {
      surface: 'dashboard',
      routeTemplate: '/#/dashboard/:id',
      itemId: 'tariffs',
    });
    assert.deepEqual(
      describeAppView({ kind: 'entities', tab: 'six-degrees', src: 'org-a', dst: 'org-b' }),
      {
        surface: 'entities',
        routeTemplate: '/#/entities/six-degrees',
        itemId: 'org-a..org-b',
      }
    );
    assert.deepEqual(
      describeAppView({ kind: 'entities', tab: 'dossier', entityId: 'org-123' }),
      {
        surface: 'entities',
        routeTemplate: '/#/entities/:id',
        itemId: 'org-123',
      }
    );
    assert.deepEqual(describeAppView({ kind: 'records', archetype: 'bill-diff' }), {
      surface: 'records',
      routeTemplate: '/#/records/:type',
      itemId: 'bill-diff',
    });
    assert.deepEqual(
      describeAppView({ kind: 'archetype', archetype: 'federal-agency', key: 'epa' }),
      {
        surface: 'record',
        routeTemplate: '/#/record/:type/:id',
        itemId: 'federal-agency/epa',
      }
    );
    assert.deepEqual(describeAppView({ kind: 'results', query: 'secret pii' }), {
      surface: 'search',
      routeTemplate: '/#/search',
      itemId: '',
    });
    assert.equal(classifySearchResultKind('federal-agency'), 'entity');
    assert.equal(classifySearchResultKind('bill-diff'), 'record');
  });

  it('emits data_perf and client_error from live readVerifiedParquet and openRangeParquet', async (t) => {
    const origWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const origDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    t.after(() => {
      if (origWindow) Object.defineProperty(globalThis, 'window', origWindow);
      else Reflect.deleteProperty(globalThis, 'window');
      if (origNavigator) Object.defineProperty(globalThis, 'navigator', origNavigator);
      else Reflect.deleteProperty(globalThis, 'navigator');
      if (origDocument) Object.defineProperty(globalThis, 'document', origDocument);
      else Reflect.deleteProperty(globalThis, 'document');
    });

    const sent: CapturedBeacon[] = [];
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { location: { hostname: EVENTS_PROD_HOST } },
    });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { referrer: '' },
    });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        sendBeacon: (url: string, data: unknown) => {
          assert.equal(typeof data, 'string');
          sent.push({ url, raw: data as string, payload: JSON.parse(data as string) as TelemetryPayload });
          return true;
        },
      },
    });

    const fixtures = JSON.parse(
      readFileSync(new URL('../test/entitiesFixtures/zstdParquetFixtures.json', import.meta.url), 'utf8')
    ) as { worker: { nodes: { b64: string } } };
    const parquetBytes = Buffer.from(fixtures.worker.nodes.b64, 'base64');
    const sha256 = createHash('sha256').update(parquetBytes).digest('hex');
    const origin = 'https://data.spicygov.ai';
    const artifact = {
      path: 'nodes.parquet',
      url: `${origin}/nodes.parquet`,
      rows: 3,
      bytes: parquetBytes.length,
      sha256,
    };
    const mockFetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      const range = /bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('range') ?? '');
      if (!range) return new Response(new Uint8Array(parquetBytes));
      const [start, end] = [Number(range[1]), Number(range[2])];
      return new Response(new Uint8Array(parquetBytes.subarray(start, end + 1)), {
        status: 206,
        headers: { 'content-range': `bytes ${start}-${end}/${parquetBytes.length}` },
      });
    }) as typeof fetch;

    // 1. Live readVerifiedParquet cold read on a new view
    trackViewOpen({ surface: 'entities', route_template: '/#/entities/:id', item_id: 'parquet-live-1' });
    const decoded = await readVerifiedParquet(artifact, origin, { fetchImpl: mockFetch, label: 'nodes' });
    assert.equal(decoded.rows.length, 3);

    // 2. Live openRangeParquet cold footer open + row read on a new view
    trackViewOpen({ surface: 'entities', route_template: '/#/entities/:id', item_id: 'parquet-live-2' });
    const ranged = await openRangeParquet(artifact, origin, { fetchImpl: mockFetch, label: 'nodes-range' });
    const row0 = await ranged.readRow(0);
    assert.ok(row0);

    // 3. Live readVerifiedParquet integrity error emits client_error
    await assert.rejects(() =>
      readVerifiedParquet({ ...artifact, rows: 999 }, origin, { fetchImpl: mockFetch, label: 'nodes-bad' })
    );

    // 4. Live openRangeParquet range failure emits client_error
    const failingFetch = (async () => new Response(null, { status: 503 })) as typeof fetch;
    await assert.rejects(() =>
      openRangeParquet(artifact, origin, { fetchImpl: failingFetch, label: 'nodes-fail' })
    );

    const perfEvents = sent.filter((s) => s.payload.event === 'data_perf');
    assert.equal(perfEvents.length, 2);
    assert.equal(perfEvents[0].payload.engine_path, 'hyparquet');
    assert.equal(perfEvents[0].payload.item_id, 'nodes');
    assert.equal(perfEvents[0].payload.bytes, parquetBytes.length);
    assert.equal(perfEvents[1].payload.item_id, 'nodes-range');
    assert.ok((perfEvents[1].payload.bytes ?? 0) > 0);

    const errorEvents = sent.filter((s) => s.payload.event === 'client_error');
    assert.equal(errorEvents.length, 2);
    assert.equal(errorEvents[0].payload.engine_path, 'hyparquet');
    assert.equal(errorEvents[0].payload.item_id, 'nodes-bad');
    assert.equal(errorEvents[0].payload.status, 'integrity');
    assert.equal(errorEvents[1].payload.item_id, 'nodes-fail');
    assert.equal(errorEvents[1].payload.status, 'range_unavailable');
  });
});
