import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { describe, it, type TestContext } from 'node:test';
import { createConnectionTable } from '../../server/publish/entityConnections.ts';
import { forgetSiteFiles, setSiteFileRetries } from '../siteData.ts';
import {
  addressOf,
  entityConnectionFileAt,
  entityConnectionFileOf,
  EXAMPLE_NAMES_FILE,
  loadExampleNames,
  loadFiledEntity,
  loadFiledName,
  searchEntityNames,
  type EntityConnectionFile,
} from './connectionFiles.ts';
import { loadEntityDossier } from './dossier.ts';
import { parsePublicationV2 } from './manifest.ts';
import {
  ENTITY_CONNECTION_FILES,
  ENTITY_SHARDS_CONFIG_FILE,
  loadEntityShardsConfig,
  parseEntityShardsConfig,
  resolveEntityConnectionBucketTarget,
  resolveEntityConnectionTarget,
  resolveEntityNameTarget,
  setEntityShardsBaseUrlOverride,
  SITE_SHARDS_SCHEMA_VERSION,
  validateEntityShardsBaseUrl,
} from './shardConfig.ts';

const ORIGIN = 'https://data.spicygov.ai';
const MANIFEST_URL = `${ORIGIN}/spicyentities/publication.v2.json`;
const REMOTE_BASE = `${ORIGIN}/spicyentities/releases/seed-v73/site-shards`;

function minimalManifest(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 'spicyentities.publication.v2',
    releaseId: 'seed-v73',
    lockSha256: 'a'.repeat(64),
    publishedAt: '2026-12-26T00:00:00Z',
    baseUrl: `${ORIGIN}/spicyentities`,
    privacyAudit: { passed: true },
    tables: {
      organizations: {
        audience: 'publishable',
        rows: 1,
        bytes: 128,
        partitionKeys: [],
        parts: [
          {
            partId: 'part-0',
            path: 'releases/seed-v73/tables/organizations/part-0.parquet',
            sha256: 'b'.repeat(64),
            bytes: 128,
            rows: 1,
            partitionValues: {},
          },
        ],
      },
    },
    ...extra,
  };
}

function mockGlobalFetch(t: TestContext, handler: (url: string, init?: RequestInit) => Promise<Response> | Response): void {
  const realFetch = globalThis.fetch;
  forgetSiteFiles();
  setEntityShardsBaseUrlOverride(undefined);
  setSiteFileRetries([]);
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return Promise.resolve(handler(url, init));
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
    forgetSiteFiles();
    setEntityShardsBaseUrlOverride(undefined);
    setSiteFileRetries([300, 1000, 2500]);
  });
}

describe('SiteShardsConfig manifest parsing and host/protocol security', () => {
  it('parses valid siteShards with explicit or derived baseUrl', () => {
    const withBase = parsePublicationV2(
      minimalManifest({
        siteShards: {
          schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
          audience: 'publishable',
          baseUrl: `${REMOTE_BASE}/`,
          prefix: 'releases/seed-v73/site-shards',
          connectionsPrefix: 'entity-connections',
          namesPrefix: 'entity-names',
          connectionBuckets: ENTITY_CONNECTION_FILES,
          manifestPath: 'manifest.json',
        },
      }),
      MANIFEST_URL
    );
    assert.deepEqual(withBase.siteShards, {
      schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
      audience: 'publishable',
      baseUrl: REMOTE_BASE,
      prefix: 'releases/seed-v73/site-shards',
      connectionsPrefix: 'entity-connections',
      namesPrefix: 'entity-names',
      connectionBuckets: ENTITY_CONNECTION_FILES,
      manifestPath: 'manifest.json',
    });

    const derived = parsePublicationV2(
      minimalManifest({
        siteShards: {
          schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
          prefix: 'releases/seed-v73/site-shards',
          connectionsPrefix: 'entity-connections',
          namesPrefix: 'entity-names',
          connectionBuckets: ENTITY_CONNECTION_FILES,
        },
      }),
      MANIFEST_URL
    );
    assert.equal(derived.siteShards?.baseUrl, REMOTE_BASE);
    assert.equal(derived.siteShards?.manifestPath, undefined);

    // Defensive prefix-overlap stripping + manifest.path fallback (zero double-prefixing)
    const overlapped = parsePublicationV2(
      minimalManifest({
        siteShards: {
          schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
          prefix: 'releases/seed-v73/site-shards',
          connectionsPrefix: 'releases/seed-v73/site-shards/entity-connections',
          namesPrefix: 'releases/seed-v73/site-shards/entity-names',
          connectionBuckets: ENTITY_CONNECTION_FILES,
          manifest: {
            audience: 'publishable',
            path: 'releases/seed-v73/site-shards/manifest.json',
            url: `${REMOTE_BASE}/manifest.json`,
          },
        },
      }),
      MANIFEST_URL
    );
    assert.equal(overlapped.siteShards?.baseUrl, REMOTE_BASE);
    assert.equal(overlapped.siteShards?.connectionsPrefix, 'entity-connections');
    assert.equal(overlapped.siteShards?.namesPrefix, 'entity-names');
    assert.equal(overlapped.siteShards?.manifestPath, 'manifest.json');
  });

  it('rejects non-HTTPS, untrusted hosts, credentials, query strings, path traversal, and private audience', () => {
    for (const badUrl of [
      'http://data.spicygov.ai/spicyentities/releases/seed-v73/site-shards',
      'https://evil.example/spicyentities/releases/seed-v73/site-shards',
      'https://data.spicygov.ai.evil.example/site-shards',
      'https://user:pass@data.spicygov.ai/site-shards',
      'https://data.spicygov.ai/site-shards?token=1',
      'https://data.spicygov.ai/site-shards#frag',
      'https://data.spicygov.ai/spicyentities/../secret',
      'https://data.spicygov.ai/spicyentities/%2e%2e/secret',
      'javascript:alert(1)',
      '',
    ]) {
      assert.throws(
        () => validateEntityShardsBaseUrl(badUrl),
        /HTTPS|untrusted|credentials|query|unsafe|malformed|missing/i,
        `expected rejection for ${badUrl}`
      );
    }

    assert.throws(
      () =>
        parsePublicationV2(
          minimalManifest({
            siteShards: {
              schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
              audience: 'internal_evidence_only',
              prefix: 'releases/seed-v73/site-shards',
              connectionsPrefix: 'entity-connections',
              namesPrefix: 'entity-names',
              connectionBuckets: 8192,
            },
          }),
          MANIFEST_URL
        ),
      /privacy refusal/
    );

    assert.throws(
      () =>
        parsePublicationV2(
          minimalManifest({
            siteShards: {
              schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
              baseUrl: 'https://evil.example/site-shards',
              prefix: 'releases/seed-v73/site-shards',
              connectionsPrefix: 'entity-connections',
              namesPrefix: 'entity-names',
              connectionBuckets: 8192,
            },
          }),
          MANIFEST_URL
        ),
      /cross-origin/
    );

    assert.throws(
      () =>
        parsePublicationV2(
          minimalManifest({
            siteShards: {
              schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
              prefix: 'releases/seed-v73/site-shards',
              connectionsPrefix: '../escape',
              namesPrefix: 'entity-names',
              connectionBuckets: 8192,
            },
          }),
          MANIFEST_URL
        ),
      /invalid path segment|unsafe relative path/
    );

    assert.throws(
      () =>
        parseEntityShardsConfig({
          mode: 'remote',
          baseUrl: 'http://data.spicygov.ai/spicyentities/releases/seed-v73/site-shards',
          connectionsPrefix: 'entity-connections',
          namesPrefix: 'entity-names',
        }),
      /HTTPS/
    );

    assert.throws(
      () =>
        parseEntityShardsConfig({
          mode: 'remote',
          baseUrl: 'https://untrusted.example/shards',
          connectionsPrefix: 'entity-connections',
          namesPrefix: 'entity-names',
        }),
      /untrusted entity shard host/
    );
  });

  it('allows an explicitly configured HTTPS origin when supplied via expectedOrigin', () => {
    const stagingOrigin = 'https://staging-data.example.org';
    const validated = validateEntityShardsBaseUrl(`${stagingOrigin}/spicyentities/site-shards/`, {
      expectedOrigin: stagingOrigin,
    });
    assert.equal(validated, `${stagingOrigin}/spicyentities/site-shards`);
  });
});

describe('client-side R2 and local entity shard resolution', () => {
  it('resolves remote R2 URLs vs local site paths cleanly', () => {
    const remoteCfg = parseEntityShardsConfig({
      mode: 'remote',
      schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
      baseUrl: REMOTE_BASE,
      releaseId: 'seed-v73',
      connectionsPrefix: 'entity-connections',
      namesPrefix: 'entity-names',
      connectionBuckets: ENTITY_CONNECTION_FILES,
    });
    const localCfg = parseEntityShardsConfig({ mode: 'local' });

    const bucket0Remote = resolveEntityConnectionBucketTarget(remoteCfg, 0);
    assert.deepEqual(bucket0Remote, {
      kind: 'remote',
      url: `${REMOTE_BASE}/entity-connections/00/0000.json.gz`,
    });
    assert.deepEqual(resolveEntityConnectionBucketTarget(localCfg, 0), {
      kind: 'local',
      path: 'entity-connections/00/0000',
    });

    const entityRemote = resolveEntityConnectionTarget(remoteCfg, 'org:acme_corp');
    assert.equal(entityRemote.kind, 'remote');
    assert.equal(
      entityRemote.url,
      `${REMOTE_BASE}/${entityConnectionFileOf('org:acme_corp')}.json.gz`
    );

    assert.deepEqual(resolveEntityNameTarget(remoteCfg, 'examples'), {
      kind: 'remote',
      url: `${REMOTE_BASE}/entity-names/examples.json.gz`,
    });
    assert.deepEqual(resolveEntityNameTarget(localCfg, 'acm'), {
      kind: 'local',
      path: 'entity-names/acm',
    });
  });

  it('reads gzip-compressed cross-origin R2 shards for dossiers, cross-file names, examples, and search', async (t) => {
    const names = new Map<string, string>([
      ['org:acme', 'Acme Energy Corp'],
      ['org:parent', 'Beacon Holdings LLC'],
    ]);
    const table = createConnectionTable(names);
    table.addConnection({
      relationship_type: 'subsidiary_of',
      subject_entity_id: 'org:acme',
      object_entity_id: 'org:parent',
      is_current: true,
      audience: 'publishable',
    });

    const remoteFiles = new Map<string, Uint8Array>();
    for (const [name, content] of [...table.connectionFiles('seed-v73'), ...table.searchFiles()]) {
      remoteFiles.set(`${REMOTE_BASE}/${name}.json.gz`, gzipSync(Buffer.from(JSON.stringify(content))));
    }

    const fetchedUrls: string[] = [];
    const seenRedirects: Array<RequestRedirect | undefined> = [];
    mockGlobalFetch(t, (url, init) => {
      fetchedUrls.push(url);
      seenRedirects.push(init?.redirect);
      if (url === `data/${ENTITY_SHARDS_CONFIG_FILE}.json.gz`) {
        return Response.json({
          schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
          mode: 'remote',
          baseUrl: REMOTE_BASE,
          releaseId: 'seed-v73',
          connectionsPrefix: 'entity-connections',
          namesPrefix: 'entity-names',
          connectionBuckets: ENTITY_CONNECTION_FILES,
        });
      }
      const gz = remoteFiles.get(url);
      if (!gz) return new Response('', { status: 404 });
      return new Response(new Uint8Array(gz), {
        status: 200,
        headers: {
          'content-type': 'application/gzip',
          'access-control-allow-origin': '*',
        },
      });
    });

    // 1. Dossier load + cross-shard completeConnection (both orgs have few connections!)
    const { releaseId, entity } = await loadFiledEntity('org:parent');
    assert.equal(releaseId, 'seed-v73');
    assert.equal(entity?.name, 'Beacon Holdings LLC');
    assert.equal(entity?.groups[0].rows[0].otherId, 'org:acme');
    assert.equal(entity?.groups[0].rows[0].otherName, 'Acme Energy Corp');

    // 2. Filed name lookup
    assert.equal(await loadFiledName('org:acme'), 'Acme Energy Corp');

    // 3. Example names
    const examples = await loadExampleNames();
    assert.equal(examples.length, 2);
    assert.ok(examples.some((item) => item.entityId === 'org:acme'));

    // 4. Search entity names (hit + missing prefix 404 -> [])
    const hits = await searchEntityNames('acme');
    assert.deepEqual(hits.map((h) => h.entityId), ['org:acme']);
    assert.deepEqual(await searchEntityNames('zzzzz'), []);

    // Verify config fetched only ONCE per session and all shard fetches targeted R2 with redirect:'error'
    const configRequests = fetchedUrls.filter((u) => u.includes(ENTITY_SHARDS_CONFIG_FILE));
    assert.equal(configRequests.length, 1);
    assert.ok(
      fetchedUrls.includes(`${REMOTE_BASE}/${EXAMPLE_NAMES_FILE}.json.gz`),
      'examples shard must come from remote R2 baseUrl'
    );
    assert.ok(
      fetchedUrls.includes(`${REMOTE_BASE}/${entityConnectionFileOf('org:parent')}.json.gz`),
      'connection shard must come from remote R2 baseUrl'
    );
    assert.ok(
      !fetchedUrls.some((u) => u.startsWith('data/entity-connections/') || u.startsWith('data/entity-names/')),
      'must not request local entity shards when remote mode is active'
    );
    const remoteIndices = fetchedUrls
      .map((u, idx) => (u.startsWith(REMOTE_BASE) ? idx : -1))
      .filter((idx) => idx >= 0);
    assert.ok(remoteIndices.length >= 4);
    for (const idx of remoteIndices) {
      assert.equal(seenRedirects[idx], 'error');
    }
  });

  it('falls back seamlessly to local shards when entity-shards-config is absent (404) or mode=local', async (t) => {
    const names = new Map<string, string>([
      ['org:a', 'Alpha Systems'],
      ['org:b', 'Beta Power'],
    ]);
    const table = createConnectionTable(names);
    table.addConnection({
      relationship_type: 'subsidiary_of',
      subject_entity_id: 'org:a',
      object_entity_id: 'org:b',
      is_current: true,
      audience: 'publishable',
    });
    const localPages = new Map<string, unknown>([
      ...table.connectionFiles('seed-v72'),
      ...table.searchFiles(),
    ]);

    const fetchedUrls: string[] = [];
    mockGlobalFetch(t, (url) => {
      fetchedUrls.push(url);
      const key = url.replace(/^data\/|\.json\.gz$/g, '');
      const content = localPages.get(key);
      return content ? Response.json(content) : new Response('', { status: 404 });
    });

    const { entity } = await loadFiledEntity('org:a');
    assert.equal(entity?.name, 'Alpha Systems');
    assert.equal((await loadExampleNames()).length, 2);
    assert.equal((await searchEntityNames('beta'))[0].entityId, 'org:b');

    // Config 404 must be cached so it is fetched only ONCE even across multiple shard calls
    assert.equal(fetchedUrls.filter((u) => u.includes(ENTITY_SHARDS_CONFIG_FILE)).length, 1);
    assert.ok(fetchedUrls.includes(`data/${entityConnectionFileOf('org:a')}.json.gz`));
    assert.ok(fetchedUrls.includes(`data/${EXAMPLE_NAMES_FILE}.json.gz`));
  });

  it('honors VITE_ENTITY_SHARDS_BASE_URL override without clobbering config prefixes/buckets and rejects untrusted overrides fail-closed', async (t) => {
    const fetchedUrls: string[] = [];
    mockGlobalFetch(t, (url) => {
      fetchedUrls.push(url);
      if (url === `data/${ENTITY_SHARDS_CONFIG_FILE}.json.gz`) {
        return Response.json({
          schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
          mode: 'remote',
          baseUrl: REMOTE_BASE,
          releaseId: 'seed-v73',
          connectionsPrefix: 'custom-conn',
          namesPrefix: 'custom-names',
          connectionBuckets: 4096,
        });
      }
      if (url === `${ORIGIN}/spicyentities/releases/override/site-shards/custom-names/examples.json.gz`) {
        return Response.json({ ids: ['org:1'], names: ['Test Org'], connections: [5] });
      }
      return new Response('', { status: 404 });
    });

    const overrideBase = `${ORIGIN}/spicyentities/releases/override/site-shards`;
    setEntityShardsBaseUrlOverride(`${overrideBase}/`);
    const cfg = await loadEntityShardsConfig();
    assert.equal(cfg.mode, 'remote');
    assert.equal(cfg.baseUrl, overrideBase);
    assert.equal(cfg.connectionsPrefix, 'custom-conn');
    assert.equal(cfg.namesPrefix, 'custom-names');
    assert.equal(cfg.connectionBuckets, 4096);
    const items = await loadExampleNames();
    assert.equal(items[0].canonicalName, 'Test Org');

    setEntityShardsBaseUrlOverride('https://evil.example/shards');
    await assert.rejects(loadEntityShardsConfig(), /untrusted entity shard host/);

    setEntityShardsBaseUrlOverride(undefined);
    forgetSiteFiles();
    mockGlobalFetch(t, (url) => {
      if (url === `data/${ENTITY_SHARDS_CONFIG_FILE}.json.gz`) {
        return Response.json({
          mode: 'remote',
          baseUrl: 'https://evil.example/shards',
          connectionsPrefix: 'entity-connections',
          namesPrefix: 'entity-names',
        });
      }
      return new Response('', { status: 404 });
    });
    await assert.rejects(loadFiledEntity('org:1'), /untrusted entity shard host/);
  });

  it('uses active connectionBuckets consistently in addressOf and completeConnection across custom bucket counts', async (t) => {
    const customBuckets = 4096;
    const targetBucket = 7;
    const targetPos = 2;
    const encodedAddress = addressOf(targetBucket, targetPos, customBuckets);
    assert.equal(encodedAddress, targetPos * customBuckets + targetBucket);
    assert.equal(encodedAddress % customBuckets, targetBucket);
    assert.equal(Math.floor(encodedAddress / customBuckets), targetPos);

    const ownerFilePath = `${REMOTE_BASE}/${entityConnectionFileOf('org:child', customBuckets)}.json.gz`;
    const otherFilePath = `${REMOTE_BASE}/${entityConnectionFileAt(targetBucket)}.json.gz`;

    const ownerFile: EntityConnectionFile = {
      releaseId: 'seed-v73',
      ids: ['org:child'],
      names: ['Child Co'],
      groupsPerName: [1],
      groupKinds: [0],
      groupRows: [1],
      groupCounts: [0],
      kinds: [['subsidiary_of', 'outgoing']],
      others: [encodedAddress],
      otherNames: [],
      places: [-1],
      packed: { states: [1], froms: [-1], throughs: [-1], episodes: [-1], precisions: [-1], details: [-1], sources: [-1] },
      texts: [],
      controllers: {},
    };
    const otherFile: EntityConnectionFile = {
      releaseId: 'seed-v73',
      ids: ['org:pad0', 'org:pad1', 'org:parent'],
      names: ['Pad 0', 'Pad 1', 'Parent Co'],
      groupsPerName: [0, 0, 0],
      groupKinds: [],
      groupRows: [],
      groupCounts: [],
      kinds: [],
      others: [],
      otherNames: [],
      places: [],
      packed: { states: [], froms: [], throughs: [], episodes: [], precisions: [], details: [], sources: [] },
      texts: [],
      controllers: {},
    };

    mockGlobalFetch(t, (url) => {
      if (url === `data/${ENTITY_SHARDS_CONFIG_FILE}.json.gz`) {
        return Response.json({
          schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
          mode: 'remote',
          baseUrl: REMOTE_BASE,
          connectionsPrefix: 'entity-connections',
          namesPrefix: 'entity-names',
          connectionBuckets: customBuckets,
        });
      }
      if (url === ownerFilePath) return Response.json(ownerFile);
      if (url === otherFilePath) return Response.json(otherFile);
      return new Response('', { status: 404 });
    });

    const loaded = await loadFiledEntity('org:child');
    assert.equal(loaded.entity?.groups[0].rows[0].otherId, 'org:parent');
    assert.equal(loaded.entity?.groups[0].rows[0].otherName, 'Parent Co');
  });

  it('prefers live manifest.siteShards in loadEntityDossier so an R2 cutover serves the new release immediately', async (t) => {
    const v74Base = `${ORIGIN}/spicyentities/releases/seed-v74/site-shards`;
    const names = new Map<string, string>([
      ['org:acme', 'Acme Energy Corp'],
      ['org:parent', 'Beacon Holdings LLC'],
    ]);
    const table = createConnectionTable(names);
    table.addConnection({
      relationship_type: 'subsidiary_of',
      subject_entity_id: 'org:acme',
      object_entity_id: 'org:parent',
      is_current: true,
      audience: 'publishable',
    });
    const v74Files = new Map<string, unknown>(table.connectionFiles('seed-v74'));

    const fetchedUrls: string[] = [];
    mockGlobalFetch(t, (url) => {
      fetchedUrls.push(url);
      if (url === `data/${ENTITY_SHARDS_CONFIG_FILE}.json.gz`) {
        // Static GitHub Pages build still points to older seed-v73 shards
        return Response.json({
          schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
          mode: 'remote',
          baseUrl: REMOTE_BASE,
          releaseId: 'seed-v73',
          connectionsPrefix: 'entity-connections',
          namesPrefix: 'entity-names',
          connectionBuckets: ENTITY_CONNECTION_FILES,
        });
      }
      if (url.startsWith(`${v74Base}/`)) {
        const key = url.slice(`${v74Base}/`.length).replace(/\.json\.gz$/, '');
        const content = v74Files.get(key);
        return content ? Response.json(content) : new Response('', { status: 404 });
      }
      return new Response('', { status: 404 });
    });

    const liveV74Manifest = {
      ...parsePublicationV2(
        minimalManifest({
          releaseId: 'seed-v74',
          siteShards: {
            schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
            audience: 'publishable',
            baseUrl: v74Base,
            prefix: 'releases/seed-v74/site-shards',
            connectionsPrefix: 'entity-connections',
            namesPrefix: 'entity-names',
            connectionBuckets: ENTITY_CONNECTION_FILES,
          },
        }),
        MANIFEST_URL
      ),
      tables: {},
      derivedTables: undefined,
    };

    const dossier = await loadEntityDossier(liveV74Manifest, 'org:acme', {});
    assert.equal(dossier.found, true);
    assert.equal(dossier.canonicalName, 'Acme Energy Corp');
    assert.equal(dossier.connectionsReleaseId, null, 'must serve live seed-v74 shards with zero release mismatch');
    assert.equal(dossier.ownershipTree.parents[0].canonicalName, 'Beacon Holdings LLC');
    assert.ok(
      fetchedUrls.some((u) => u.startsWith(`${v74Base}/entity-connections/`)),
      'must fetch directly from live manifest.siteShards v74 URL'
    );
    assert.ok(
      !fetchedUrls.some((u) => u.startsWith(REMOTE_BASE)),
      'must not use stale seed-v73 entity-shards-config when live manifest.siteShards is present'
    );
  });

  it('refuses HTTP redirects on remote R2 shard fetches fail-closed', async (t) => {
    mockGlobalFetch(t, (url) => {
      if (url === `data/${ENTITY_SHARDS_CONFIG_FILE}.json.gz`) {
        return Response.json({
          schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
          mode: 'remote',
          baseUrl: REMOTE_BASE,
          connectionsPrefix: 'entity-connections',
          namesPrefix: 'entity-names',
          connectionBuckets: ENTITY_CONNECTION_FILES,
        });
      }
      return new Response('', { status: 302, headers: { location: 'https://evil.example/bad.json.gz' } });
    });

    await assert.rejects(loadFiledEntity('org:acme'));
    assert.equal(entityConnectionFileAt(0), 'entity-connections/00/0000');
  });
});
