import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { DASHBOARD_CATALOG_BY_SLUG, DASHBOARD_GROUPS } from '../../data/dashboardCatalog.ts';
import { SOURCE_GUIDES } from '../../data/sourceRegistry.ts';
import { findSourceTable } from '../../utils/sourceTableNames.ts';
import type { ExtendedManifestView } from '../core/parquetSlice.ts';
import { countDegradedReads } from '../logger.ts';
import { getLiveManifest } from '../manifestService.ts';
import { describePublishedCopy, readPublishedCopies } from './catalogPublication.ts';
import { getSourceDetail, getSourcesIndex } from './sourceCoverageService.ts';
import { createYearTally, readSourceDate, tallyColumnByYear, tallyDistinctRecords, tallyRecords } from './yearTally.ts';

// Six dockets in two row groups, filed 2026-12-20, 2026-11-02, 2026-04-13, 2014, 2013 and 1981.
const DOCKETS = readFileSync(new URL('../core/fixtures/newest-first.parquet', import.meta.url));
const PREFIX = 'generations/courts/abc';
const DOCKETS_URL = `https://data.spicygov.ai/${PREFIX}/court_dockets.parquet`;

const MANIFEST: ExtendedManifestView = {
  releaseId: 'years',
  releaseShortId: 'years',
  updatedDate: 'Dec 22, 2026',
  byTableName: { court_dockets: { url: DOCKETS_URL, rowCount: 6, byteLength: DOCKETS.length } },
  tableRowCounts: { court_dockets: 6 },
};

const FAKE_JSON: Record<string, unknown> = {
  'current.json': { release_id: 'r1', release_manifest: { remote_key: 'm.json' } },
  'm.json': {
    logical_tables: [
      { table_name: 'court_dockets', members: [{ url: DOCKETS_URL, rows: 6, size: DOCKETS.length }] },
      { table_name: 'scorecards', members: [{ url: 'https://data.spicygov.ai/s.parquet', rows: 9 }] },
      { table_name: 'laws', members: [{ url: 'https://data.spicygov.ai/gone.parquet', rows: 4, size: 10 }] },
      {
        table_name: 'courtlistener_bankruptcy_dockets',
        members: [{ url: 'https://data.spicygov.ai/huge.parquet', rows: 34_000_000 }],
      },
    ],
  },
  'publication.v2.json': {
    families: {
      courts: { prefix: PREFIX, publishedAt: '2026-12-21T08:00:00Z', tables: { 'court_dockets.parquet': {} } },
    },
  },
  'explorer-metadata.v1.json': { tables: { court_dockets: { coverage: 'Suits of type `899`.' } } },
};

const originalFetch = globalThis.fetch;
before(() => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const name = String(input instanceof Request ? input.url : input).split('/').pop() ?? '';
    if (name === 'court_dockets.parquet') return new Response(new Uint8Array(DOCKETS));
    return name in FAKE_JSON ? Response.json(FAKE_JSON[name]) : new Response('', { status: 404 });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = originalFetch;
});

describe('dates read from source columns', () => {
  it('reads days, years and timestamps, and refuses anything else', () => {
    assert.equal(readSourceDate('2026-12-20'), '2026-12-20');
    assert.equal(readSourceDate('2026-12-20T10:00:00Z'), '2026-12-20');
    assert.equal(readSourceDate(new Date('2026-12-20T23:00:00Z')), '2026-12-20');
    assert.equal(readSourceDate(2024n), '2024');
    assert.equal(readSourceDate('2016'), '2016');
    for (const bad of [null, '', '12/20/2026', '2026-13-01', 'n/a', 20, '20261220']) {
      assert.equal(readSourceDate(bad), null, String(bad));
    }
  });

  it('keeps typing errors and future dates out of the counts', () => {
    const tally = createYearTally({ earliestYear: 1990, latestDay: '2026-12-22' });
    for (const v of ['0205-01-01', '3312-01-01', '2026-12-23', null, '1990-05-01', '2026-12-22']) tally.add(v);
    assert.deepEqual(tally.result(), {
      years: [{ year: 1990, count: 1 }, { year: 2026, count: 1 }],
      newest: '2026-12-22',
      unusable: 4,
    });
  });

  it('accepts the current year from a column of years', () => {
    const tally = createYearTally({ earliestYear: 1990, latestDay: '2026-01-02' });
    [2026, 2027].forEach(tally.add);
    assert.deepEqual(tally.result(), { years: [{ year: 2026, count: 1 }], newest: '2026', unusable: 1 });
  });

  it('counts every row group of a real file', async () => {
    const tally = await tallyColumnByYear(MANIFEST, 'court_dockets', 'date_filed', {
      earliestYear: 1938,
      latestDay: '2026-12-22',
    });
    assert.deepEqual(tally.years.map((y) => [y.year, y.count]), [[1981, 1], [2013, 1], [2014, 1], [2026, 3]]);
    assert.equal(tally.newest, '2026-12-20');
  });
});

describe('records that the data holds more than once', () => {
  it('counts each ID once, by its latest usable date, and skips rows without an ID', () => {
    const rows = [
      { id: 'a', date: '2024-05-02' },
      { id: 'a', date: '2023-05-01' },
      { id: 'b', date: null },
      { id: 'b', date: '2026-01-01' },
      { id: 'c', date: null },
      { id: '', date: '2025-01-01' },
    ];
    assert.deepEqual(tallyRecords(rows, { earliestYear: 1789, latestDay: '2026-12-22' }), {
      records: 3,
      years: [{ year: 2024, count: 1 }, { year: 2026, count: 1 }],
      newest: '2026-01-01',
      unusable: 1,
    });
  });

  it('reads the ID and date columns of a real file', async () => {
    const tally = await tallyDistinctRecords(MANIFEST, 'court_dockets', 'date_filed', 'date_filed', {
      earliestYear: 1938,
      latestDay: '2026-12-22',
    });
    assert.equal(tally.records, 6);
    assert.equal(tally.newest, '2026-12-20');
  });
});

describe('the date a copy was published', () => {
  const copies = readPublishedCopies({
    families: { a: { prefix: 'generations/a/new', publishedAt: '2026-12-22T01:00:00Z', tables: { 't.parquet': {} } } },
  });
  const entry = (digest: string) => ({ url: `https://data.spicygov.ai/generations/a/${digest}/t.parquet`, rowCount: 1 });

  it('is given only when the release points to that same copy', () => {
    assert.deepEqual(describePublishedCopy(entry('new'), copies.get('t')), {
      publishedOn: '2026-12-22',
      newerCopyPublished: false,
    });
    assert.deepEqual(describePublishedCopy(entry('old'), copies.get('t')), {
      publishedOn: null,
      newerCopyPublished: true,
    });
    assert.deepEqual(describePublishedCopy(entry('old'), undefined), {
      publishedOn: null,
      newerCopyPublished: false,
    });
  });
});

describe('sources service', () => {
  it('gives each source its own state, omits absent optional staged sources cleanly, and fails closed on missing core sources', async () => {
    const beforeDegraded = { ...countDegradedReads() };
    const { sources } = await getSourcesIndex();
    const afterDegraded = countDegradedReads();
    const newlyDegradedKeys = Object.keys(afterDegraded).filter((k) => (afterDegraded[k] ?? 0) > (beforeDegraded[k] ?? 0));
    const requiredGuides = SOURCE_GUIDES.filter((g) => !g.optional);
    const optionalGuides = SOURCE_GUIDES.filter((g) => g.optional);
    assert.ok(optionalGuides.length >= 5);
    assert.equal(sources.length, requiredGuides.length);
    for (const staged of optionalGuides) {
      assert.equal(sources.some((s) => s.id === staged.id), false, `${staged.id} should be omitted until live`);
      assert.equal(
        newlyDegradedKeys.some((k) => k.includes(staged.records.table)),
        false,
        `${staged.id} must not log degraded reads while unpublished`
      );
    }
    assert.equal(
      newlyDegradedKeys.some((k) => k.includes('sources/nominations:')),
      true,
      'missing required core source must still log degraded read'
    );
    const state = (id: string) => {
      const found = sources.find((s) => s.id === id);
      return [found?.recordCount, found?.dateState];
    };
    assert.deepEqual(state('agency-lawsuits'), [6, 'dated']);
    assert.deepEqual(state('scorecards'), [9, 'no-dates']);
    assert.deepEqual(state('bankruptcy-dockets'), [34_000_000, 'too-large']);
    assert.deepEqual(state('enacted-laws'), [4, 'unreadable']);
    assert.deepEqual(state('nominations'), [null, 'unreadable']);
  });

  it('describes one source with its tables, returns null for unpublished optional sources, and knows nothing of others', async () => {
    const detail = await getSourceDetail('agency-lawsuits');
    assert.equal(detail?.coverage.publishedOn, '2026-12-21');
    assert.deepEqual(detail?.tables, [
      { tableName: 'court_dockets', rowCount: 6, note: 'Suits of type 899.' },
    ]);
    const beforeDegraded = { ...countDegradedReads() };
    assert.equal(await getSourceDetail('usda-fns-snap'), null);
    const afterDegraded = countDegradedReads();
    const newlyDegradedKeys = Object.keys(afterDegraded).filter((k) => (afterDegraded[k] ?? 0) > (beforeDegraded[k] ?? 0));
    assert.deepEqual(newlyDegradedKeys, []);
    assert.equal(await getSourceDetail('no-such-source'), null);
  });

  it('includes an optional staged source as soon as its primary table appears in the live manifest', async () => {
    const prev = FAKE_JSON['m.json'];
    FAKE_JSON['current.json'] = { release_id: 'r2', release_manifest: { remote_key: 'm.json' } };
    FAKE_JSON['m.json'] = {
      logical_tables: [
        ...((prev as { logical_tables: unknown[] }).logical_tables),
        { table_name: 'usda_fns_snap_state_monthly', members: [{ url: 'https://data.spicygov.ai/snap.parquet', rows: 6_000_000 }] },
      ],
    };
    try {
      await getLiveManifest(true);
      const { sources } = await getSourcesIndex();
      const snap = sources.find((s) => s.id === 'usda-fns-snap');
      assert.deepEqual([snap?.recordCount, snap?.dateState], [6_000_000, 'too-large']);
      const detail = await getSourceDetail('usda-fns-snap');
      assert.deepEqual(detail?.tables, [{ tableName: 'usda_fns_snap_state_monthly', rowCount: 6_000_000, note: null }]);
    } finally {
      FAKE_JSON['current.json'] = { release_id: 'r1', release_manifest: { remote_key: 'm.json' } };
      FAKE_JSON['m.json'] = prev;
      await getLiveManifest(true);
    }
  });
});

describe('source list', () => {
  it('has unique addresses, and only names groups, dashboards and tables that exist', () => {
    const ids = SOURCE_GUIDES.map((g) => g.id);
    assert.equal(new Set(ids).size, ids.length);
    const groupIds = new Set<string>(DASHBOARD_GROUPS.map((g) => g.id));
    const tables = SOURCE_GUIDES.flatMap((g) => [g.records.table, ...g.otherTables]);
    assert.deepEqual(tables.filter((t, i) => tables.indexOf(t) !== i), [], 'a table belongs to one source');
    assert.deepEqual(tables.filter((t) => !findSourceTable(t)), [], 'every table has a reader name');
    for (const guide of SOURCE_GUIDES) {
      assert.match(guide.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      assert.ok(groupIds.has(guide.groupId), guide.id);
      assert.ok(guide.knownLimits.length > 0, guide.id);
      for (const slug of guide.dashboards) assert.ok(DASHBOARD_CATALOG_BY_SLUG.has(slug), `${guide.id}: ${slug}`);
    }
  });
});
