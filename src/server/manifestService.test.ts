import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { DDK_POINTER_URL } from '../config/catalogUrls.ts';
import { forgetSiteFiles } from '../utils/siteData.ts';
import { useLookupFiles } from './core/lookupFiles.ts';
import {
  getCatalogManifest,
  holdCatalogReleases,
  readParquetTable,
  type CatalogManifestCache,
} from './manifestService.ts';

const RELEASE = {
  release_id: 'e9cd512eb2dfd28a654322d5',
  logical_tables: [
    {
      table_name: 'house_disbursements',
      members: [
        { url: 'https://data.spicygov.ai/h/0.parquet', rows: 3, size: 740 },
        { url: 'https://data.spicygov.ai/h/1.parquet', rows: 2, size: 727 },
      ],
    },
  ],
};

/** A catalog that can be switched off. `dates` are merged into the manifest document. */
function fakeCatalog(dates: Record<string, string> = {}) {
  const state = { online: true, requests: 0 };
  const fetchImpl: typeof fetch = async (input) => {
    state.requests += 1;
    if (!state.online) return new Response('bad gateway', { status: 502 });
    const body = String(input).endsWith('current.json')
      ? { release_id: RELEASE.release_id, release_manifest: { remote_key: 'r/manifest.json' } }
      : { ...RELEASE, ...dates };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return { state, fetchOptions: { fetchImpl, retries: 0 } };
}

describe('catalog manifest during an outage', () => {
  beforeEach(() => mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 22, 12) }));
  afterEach(() => mock.timers.reset());

  it('serves the last good release marked stale, then recovers', async () => {
    const url = 'https://data.spicygov.ai/outage/current.json';
    const { state, fetchOptions } = fakeCatalog({ published_at: '2026-12-21T04:00:00Z' });
    const first = await getCatalogManifest(url, false, fetchOptions);
    assert.equal(first.stale, undefined);

    state.online = false;
    mock.timers.tick(16 * 60 * 1000);
    const during = await getCatalogManifest(url, false, fetchOptions);
    assert.equal(during.stale, true);
    assert.equal(during.releaseId, RELEASE.release_id);
    assert.equal(during.fetchedAt, first.fetchedAt);

    // Readers arriving within the next minute do not each wait on the dead catalog.
    const requestsSoFar = state.requests;
    await getCatalogManifest(url, false, fetchOptions);
    assert.equal(state.requests, requestsSoFar);

    state.online = true;
    mock.timers.tick(61 * 1000);
    const after = await getCatalogManifest(url, false, fetchOptions);
    assert.equal(after.stale, undefined);
    assert.ok(after.fetchedAt > first.fetchedAt);
  });

  it('fails when the catalog was never reached', async () => {
    const { state, fetchOptions } = fakeCatalog();
    state.online = false;
    await assert.rejects(
      getCatalogManifest('https://data.spicygov.ai/cold/current.json', false, fetchOptions),
      /HTTP 502/
    );
  });

  it('leaves the release date empty when the catalog reports none', async () => {
    const undated = fakeCatalog();
    const dated = fakeCatalog({ published_at: '2026-12-21T04:00:00Z' });
    const get = (name: string, catalog: typeof undated) =>
      getCatalogManifest(`https://data.spicygov.ai/${name}/current.json`, false, catalog.fetchOptions);
    assert.equal((await get('undated', undated)).updatedDate, '');
    assert.equal((await get('dated', dated)).updatedDate, 'Dec 21, 2026');
  });
});

describe('the table list that the build keeps', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('is the release that pages read, until the build is 48 hours old', async () => {
    const newest = fakeCatalog();
    const visit = async (published?: { builtHoursAgo: number }) => {
      forgetSiteFiles();
      newest.state.requests = 0;
      const built = { releaseId: 'of-the-build', updatedDate: 'Dec 20, 2026', byTableName: {} };
      globalThis.fetch = (async () =>
        published
          ? Response.json({ ...built, fetchedAt: Date.now() - published.builtHoursAgo * 60 * 60 * 1000 })
          : new Response('', { status: 404 })) as typeof fetch;
      const manifest = await getCatalogManifest(DDK_POINTER_URL, true, newest.fetchOptions);
      return { manifest, requests: newest.state.requests };
    };

    // The build itself always reads the newest release.
    assert.equal((await visit({ builtHoursAgo: 1 })).manifest.releaseId, RELEASE.release_id);

    useLookupFiles();
    const { manifest, requests } = await visit({ builtHoursAgo: 47 });
    assert.deepEqual([manifest.releaseId, manifest.updatedDate, requests], ['of-the-build', 'Dec 20, 2026', 0]);
    assert.equal((await manifest.newest?.())?.releaseId, RELEASE.release_id);

    assert.equal((await visit({ builtHoursAgo: 49 })).manifest.releaseId, RELEASE.release_id);
    assert.equal((await visit()).manifest.releaseId, RELEASE.release_id);
  });
});

describe('readParquetTable', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('reads every file of a split table and refuses an incomplete one', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const part = String(input).endsWith('0.parquet') ? 'part-0' : 'part-1';
      return new Response(readFileSync(new URL(`./core/fixtures/${part}.parquet`, import.meta.url)));
    }) as typeof fetch;
    const manifest = await getCatalogManifest(
      'https://data.spicygov.ai/split/current.json', false, fakeCatalog().fetchOptions
    );
    const rows = await readParquetTable<{ id: string }>(manifest, 'house_disbursements', ['id']);
    assert.deepEqual(rows.map((r) => r.id), ['a1', 'a2', 'a3', 'b1', 'b2']);

    const table = manifest.byTableName.house_disbursements;
    const firstFileOnly: CatalogManifestCache = {
      ...manifest,
      byTableName: { house_disbursements: { ...table, parts: table.parts?.slice(0, 1) } },
    };
    await assert.rejects(
      readParquetTable(firstFileOnly, 'house_disbursements', ['id']),
      /Incomplete release table house_disbursements/
    );
  });
});

it('reads a held catalog at its fixed release, without asking for the newest', async () => {
  const url = 'https://data.spicygov.ai/ddk-catalogs/held/current.json';
  const asked: string[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    asked.push(String(input));
    return new Response(JSON.stringify({ logical_tables: RELEASE.logical_tables }), { status: 200 });
  };
  holdCatalogReleases({ [url]: 'older-release' });
  const manifest = await getCatalogManifest(url, false, { fetchImpl, retries: 0 });
  assert.equal(manifest.releaseId, 'older-release');
  assert.equal(manifest.byTableName.house_disbursements.rowCount, 5);
  assert.deepEqual(asked, ['https://data.spicygov.ai/ddk-catalogs/held/releases/older-release/catalog/release.manifest.json']);
});
