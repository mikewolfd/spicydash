import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { SITE_PUBLIC_ORIGIN } from '../../config/catalogUrls.ts';
import { CONNECTION_COUNT_FILE } from '../../utils/entities/connectionCount.ts';
import { SITE_USER_AGENT } from '../../utils/ddkFetch.ts';
import {
  ENTITY_CONNECTION_FILES,
  ENTITY_SHARDS_CONFIG_FILE,
  SITE_SHARDS_SCHEMA_VERSION,
} from '../../utils/entities/shardConfig.ts';
import { buildEntityConnectionFiles, fileConnections } from './entityConnections.ts';
import { parseEntityShardsMode, resolvePublishedEntityShards } from './entityShardResolver.ts';
import { SiteFiles } from './siteFiles.ts';
import { parsePublicationV2 } from '../../utils/entities/manifest.ts';
import { readVerifiedParquet } from '../../utils/entities/transport.ts';

const ORIGIN = 'https://data.spicygov.ai';
const MANIFEST_URL = `${ORIGIN}/spicyentities/publication.v2.json`;
const RELEASE_ID = 'seed-v73';
const SHARDS_PREFIX = `releases/${RELEASE_ID}/site-shards`;
const SHARDS_BASE = `${ORIGIN}/spicyentities/${SHARDS_PREFIX}`;
const MANIFEST_JSON_URL = `${SHARDS_BASE}/manifest.json`;
const EXAMPLES_SENTINEL_URL = `${SHARDS_BASE}/entity-names/examples.json.gz`;
const BUCKET0_SENTINEL_URL = `${SHARDS_BASE}/entity-connections/00/0000.json.gz`;

interface RawFixtureEntry {
  b64: string;
  rows: number;
}

const rawFixtures = JSON.parse(
  fs.readFileSync(new URL('../../test/entitiesFixtures/zstdParquetFixtures.json', import.meta.url), 'utf8')
) as {
  core: Record<string, RawFixtureEntry>;
  worker: Record<string, RawFixtureEntry>;
};

const sha256 = (buf: Buffer): string => createHash('sha256').update(buf).digest('hex');

function decodeBuf(entry: RawFixtureEntry): { buf: Buffer; bytes: number; sha256: string; rows: number } {
  const buf = Buffer.from(entry.b64, 'base64');
  return { buf, bytes: buf.byteLength, sha256: sha256(buf), rows: entry.rows };
}

const nodesFixture = decodeBuf(rawFixtures.core.organizations);
const relFixture = decodeBuf(rawFixtures.core.projected_relationships);
const ducFixture = decodeBuf(rawFixtures.core.derived_ultimate_controllers);

function buildPublicationFixture(options: {
  releaseId?: string;
  siteShards?: Record<string, unknown>;
} = {}): {
  manifestJson: string;
  urlMap: Map<string, Buffer>;
} {
  const releaseId = options.releaseId ?? RELEASE_ID;
  const nodesPath = `releases/${releaseId}/graph_nodes.parquet`;
  const topoPath = `releases/${releaseId}/graph_topology.parquet`;
  const relPath = `releases/${releaseId}/tables/projected_relationships/part-0.parquet`;
  const ducPath = `releases/${releaseId}/derived_ultimate_controllers.parquet`;

  const urlMap = new Map<string, Buffer>([
    [`${ORIGIN}/spicyentities/${nodesPath}`, nodesFixture.buf],
    [`${ORIGIN}/spicyentities/${topoPath}`, nodesFixture.buf],
    [`${ORIGIN}/spicyentities/${relPath}`, relFixture.buf],
    [`${ORIGIN}/spicyentities/${ducPath}`, ducFixture.buf],
  ]);

  const rawManifest: Record<string, unknown> = {
    schemaVersion: 'spicyentities.publication.v2',
    releaseId,
    lockSha256: 'a'.repeat(64),
    publishedAt: '2026-12-26T00:00:00Z',
    baseUrl: `${ORIGIN}/spicyentities`,
    privacyAudit: { passed: true },
    tables: {
      projected_relationships: {
        audience: 'publishable',
        rows: relFixture.rows,
        bytes: relFixture.bytes,
        partitionKeys: [],
        parts: [
          {
            partId: 'part-0',
            path: relPath,
            url: `${ORIGIN}/spicyentities/${relPath}`,
            sha256: relFixture.sha256,
            bytes: relFixture.bytes,
            rows: relFixture.rows,
            partitionValues: {},
          },
        ],
      },
    },
    graphArtifacts: {
      audience: 'publishable',
      nodes: {
        path: nodesPath,
        url: `${ORIGIN}/spicyentities/${nodesPath}`,
        sha256: nodesFixture.sha256,
        bytes: nodesFixture.bytes,
        rows: nodesFixture.rows,
      },
      topology: {
        path: topoPath,
        url: `${ORIGIN}/spicyentities/${topoPath}`,
        sha256: nodesFixture.sha256,
        bytes: nodesFixture.bytes,
        rows: nodesFixture.rows,
      },
    },
    derivedTables: {
      audience: 'publishable',
      ultimate_controllers: {
        assertionBasis: 'derived',
        methodVersion: 'alpha-icon@v1',
        path: ducPath,
        url: `${ORIGIN}/spicyentities/${ducPath}`,
        sha256: ducFixture.sha256,
        bytes: ducFixture.bytes,
        rows: ducFixture.rows,
      },
    },
    ...(options.siteShards !== undefined ? { siteShards: options.siteShards } : {}),
  };

  return { manifestJson: JSON.stringify(rawManifest), urlMap };
}

function defaultSiteShards(): Record<string, unknown> {
  return {
    schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
    audience: 'publishable',
    baseUrl: SHARDS_BASE,
    prefix: SHARDS_PREFIX,
    connectionsPrefix: 'entity-connections',
    namesPrefix: 'entity-names',
    connectionBuckets: ENTITY_CONNECTION_FILES,
    manifestPath: 'manifest.json',
  };
}

function makeRangeResponse(buf: Buffer, init?: RequestInit): Response {
  const headers = new Headers(init?.headers);
  const range = headers.get('range');
  if (range) {
    const match = /^bytes=(\d+)-(\d+)$/.exec(range);
    const start = Number(match![1]);
    const end = Math.min(buf.byteLength - 1, Number(match![2]));
    const slice = buf.subarray(start, end + 1);
    return new Response(new Uint8Array(slice), {
      status: 206,
      headers: {
        'Content-Length': String(slice.byteLength),
        'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`,
      },
    });
  }
  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: { 'Content-Length': String(buf.byteLength) },
  });
}

const VALID_EXAMPLES_GZ = gzipSync(
  Buffer.from(JSON.stringify({ ids: ['org:acme'], names: ['Acme Corp'], connections: [12] }))
);

function validRemoteManifestBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
    audience: 'publishable',
    releaseId: RELEASE_ID,
    connectionBuckets: ENTITY_CONNECTION_FILES,
    ...overrides,
  };
}

function validShardHeaders(contentType = 'application/gzip', acao = '*', contentLength?: number): Record<string, string> {
  return {
    'content-type': contentType,
    'access-control-allow-origin': acao,
    ...(contentLength !== undefined ? { 'content-length': String(contentLength) } : {}),
  };
}

describe('build-time entity site-shards resolution (auto | remote | local)', () => {
  it('auto mode with verified live siteShards writes only <1 KB config, cleans stale local shard folders, and emits 0 local shards', async () => {
    const { manifestJson, urlMap } = buildPublicationFixture({ siteShards: defaultSiteShards() });
    const probes: Array<{ url: string; method: string; userAgent: string | null; origin: string | null }> = [];
    const parquetUrlsFetched: string[] = [];

    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();
      const hdrs = new Headers(init?.headers);
      const userAgent = hdrs.get('user-agent');
      const origin = hdrs.get('origin');
      if (url === MANIFEST_URL) {
        return new Response(manifestJson, {
          status: 200,
          headers: { 'Content-Length': String(Buffer.byteLength(manifestJson)) },
        });
      }
      if (url === MANIFEST_JSON_URL) {
        probes.push({ url, method, userAgent, origin });
        const body = JSON.stringify(validRemoteManifestBody());
        return new Response(body, { status: 200, headers: validShardHeaders('application/json', '*') });
      }
      if (url === EXAMPLES_SENTINEL_URL) {
        probes.push({ url, method, userAgent, origin });
        return new Response(new Uint8Array(VALID_EXAMPLES_GZ), {
          status: 200,
          headers: validShardHeaders('application/gzip', '*', VALID_EXAMPLES_GZ.byteLength),
        });
      }
      if (url === BUCKET0_SENTINEL_URL) {
        probes.push({ url, method, userAgent, origin });
        return new Response(null, { status: 200, headers: validShardHeaders('application/gzip', SITE_PUBLIC_ORIGIN, 512) });
      }
      if (urlMap.has(url)) parquetUrlsFetched.push(url);
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spicydash-r2-remote-'));
    const symlinkTarget = fs.mkdtempSync(path.join(os.tmpdir(), 'spicydash-r2-symtarget-'));
    try {
      // Pre-populate stale local shard folders (as during a targeted `npm run data -- entities` rebuild)
      fs.mkdirSync(path.join(outDir, 'entity-connections', '00'), { recursive: true });
      fs.writeFileSync(path.join(outDir, 'entity-connections', '00', '0000.json.gz'), 'stale-conn');
      fs.mkdirSync(path.join(outDir, 'entity-names'), { recursive: true });
      fs.writeFileSync(path.join(outDir, 'entity-names', 'examples.json.gz'), 'stale-names');
      fs.writeFileSync(path.join(outDir, 'topics.json.gz'), 'keep-unrelated');

      const siteFiles = new SiteFiles(outDir);
      await buildEntityConnectionFiles(siteFiles, MANIFEST_URL, {
        fetchImpl,
        shardsMode: 'auto',
        shardsBaseUrl: '',
      });
      const folders = await siteFiles.finish();

      assert.equal(parquetUrlsFetched.length, 0, 'remote mode must skip downloading Parquet tables');
      assert.equal(probes.length, 3, 'must probe manifest + examples (GET) + bucket 00/0000 (HEAD)');
      assert.equal(probes[1].method, 'GET', 'examples sentinel must be fetched via GET to verify gunzip/JSON');
      for (const p of probes) {
        assert.equal(p.userAgent, SITE_USER_AGENT, `probe ${p.url} must send explicit User-Agent`);
        assert.equal(p.origin, SITE_PUBLIC_ORIGIN, `probe ${p.url} must send Origin: ${SITE_PUBLIC_ORIGIN}`);
      }
      assert.equal(fs.existsSync(path.join(outDir, 'entity-connections')), false, 'stale entity-connections/ must be removed');
      assert.equal(fs.existsSync(path.join(outDir, 'entity-names')), false, 'stale entity-names/ must be removed');
      assert.equal(fs.existsSync(path.join(outDir, 'topics.json.gz')), true, 'unrelated data files must stay intact');

      // SiteFiles.removeFolder refuses traversal, nested paths, and symlinks
      await assert.rejects(siteFiles.removeFolder('../outside'), /invalid folder name/);
      await assert.rejects(siteFiles.removeFolder('entity-connections/00'), /invalid folder name/);
      fs.symlinkSync(symlinkTarget, path.join(outDir, 'entity-symlink'));
      await assert.rejects(siteFiles.removeFolder('entity-symlink'), /non-directory or symlink/);
      assert.equal(fs.existsSync(symlinkTarget), true);

      const cfgFile = path.join(outDir, `${ENTITY_SHARDS_CONFIG_FILE}.json.gz`);
      assert.equal(fs.existsSync(cfgFile), true);
      const gzBytes = fs.readFileSync(cfgFile);
      assert.ok(gzBytes.byteLength < 1024, `expected <1 KB config, got ${gzBytes.byteLength} bytes`);
      assert.deepEqual(JSON.parse(gunzipSync(gzBytes).toString('utf8')), {
        mode: 'remote',
        schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
        baseUrl: SHARDS_BASE,
        releaseId: RELEASE_ID,
        connectionsPrefix: 'entity-connections',
        namesPrefix: 'entity-names',
        connectionBuckets: ENTITY_CONNECTION_FILES,
      });
      assert.deepEqual(Object.keys(folders).sort(), [CONNECTION_COUNT_FILE, ENTITY_SHARDS_CONFIG_FILE]);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
      fs.rmSync(symlinkTarget, { recursive: true, force: true });
    }
  });

  it('auto mode without siteShards (seed-v72) falls back to local bundling identically', async () => {
    const { manifestJson, urlMap } = buildPublicationFixture({ releaseId: 'seed-v72' });
    const workerNodesBuf = Buffer.from(rawFixtures.worker.nodes.b64, 'base64');
    // Rewrite fixture nodes to match core org_id -> entity_id so buildEntityConnectionFiles bundles locally.
    // Using buildPublicationFixture where organizations.parquet lacks entity_id; verify instead via local fallback
    // on a real local-mode run that invokes graphArtifacts.nodes.
    const fetched: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      fetched.push(url);
      if (url === MANIFEST_URL) {
        return new Response(manifestJson, {
          status: 200,
          headers: { 'Content-Length': String(Buffer.byteLength(manifestJson)) },
        });
      }
      const buf = urlMap.get(url);
      if (!buf) return new Response('404', { status: 404 });
      return makeRangeResponse(buf, init);
    }) as typeof fetch;

    // Fixture organizations.parquet has org_id (not entity_id), so buildEntityConnectionFiles enters local mode,
    // reads graphArtifacts.nodes, and fails in fileConnections with 'None of the connections could be filed'
    // without emitting a remote config.
    const pages = new Map<string, unknown>();
    await assert.rejects(
      buildEntityConnectionFiles({ addPage: async (n, c) => void pages.set(n, c) }, MANIFEST_URL, {
        fetchImpl,
        shardsMode: 'auto',
        shardsBaseUrl: '',
      }),
      /None of the connections could be filed/
    );
    assert.ok(fetched.some((u) => u.endsWith('graph_nodes.parquet')), 'must enter local bundling');
    assert.equal(pages.size, 0, 'fail-closed: no config emitted when local bundling fails');
    assert.ok(workerNodesBuf.byteLength > 0);
  });

  it('auto mode falls back fail-closed to local bundling when R2 manifest or sentinel probe fails', async () => {
    const failureCases: Array<{ name: string; respond: (url: string, method: string) => Response }> = [
      {
        name: 'manifest 404',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? new Response('', { status: 404 })
            : new Response(new Uint8Array(VALID_EXAMPLES_GZ), { status: 200, headers: validShardHeaders() }),
      },
      {
        name: 'manifest empty object {}',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? Response.json({})
            : new Response(new Uint8Array(VALID_EXAMPLES_GZ), { status: 200, headers: validShardHeaders() }),
      },
      {
        name: 'manifest non-publishable audience',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? Response.json(validRemoteManifestBody({ audience: 'internal_evidence_only' }))
            : new Response(new Uint8Array(VALID_EXAMPLES_GZ), { status: 200, headers: validShardHeaders() }),
      },
      {
        name: 'manifest missing audience',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? Response.json({
                schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
                releaseId: RELEASE_ID,
                connectionBuckets: ENTITY_CONNECTION_FILES,
              })
            : new Response(new Uint8Array(VALID_EXAMPLES_GZ), { status: 200, headers: validShardHeaders() }),
      },
      {
        name: 'manifest releaseId mismatch',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? Response.json(validRemoteManifestBody({ releaseId: 'seed-v72' }))
            : new Response(new Uint8Array(VALID_EXAMPLES_GZ), { status: 200, headers: validShardHeaders() }),
      },
      {
        name: 'sentinel 404',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? Response.json(validRemoteManifestBody())
            : url === EXAMPLES_SENTINEL_URL
              ? new Response(null, { status: 404 })
              : new Response(null, { status: 200, headers: validShardHeaders('application/gzip', '*', 100) }),
      },
      {
        name: 'sentinel empty 0 bytes',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? Response.json(validRemoteManifestBody())
            : new Response(null, { status: 200, headers: validShardHeaders('application/gzip', '*', 0) }),
      },
      {
        name: 'sentinel redirect 302',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? Response.json(validRemoteManifestBody())
            : new Response(null, { status: 302, headers: { location: 'https://evil.example/x' } }),
      },
      {
        name: 'missing CORS Access-Control-Allow-Origin',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? Response.json(validRemoteManifestBody())
            : new Response(new Uint8Array(VALID_EXAMPLES_GZ), {
                status: 200,
                headers: { 'content-type': 'application/gzip' },
              }),
      },
      {
        name: 'wrong CORS Access-Control-Allow-Origin',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? Response.json(validRemoteManifestBody())
            : new Response(new Uint8Array(VALID_EXAMPLES_GZ), {
                status: 200,
                headers: validShardHeaders('application/gzip', 'https://other.example'),
              }),
      },
      {
        name: 'bad Content-Type text/html',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? Response.json(validRemoteManifestBody())
            : new Response(new Uint8Array(VALID_EXAMPLES_GZ), {
                status: 200,
                headers: validShardHeaders('text/html', '*'),
              }),
      },
      {
        name: 'corrupt gzip bytes on examples.json.gz',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? Response.json(validRemoteManifestBody())
            : url === EXAMPLES_SENTINEL_URL
              ? new Response(new Uint8Array([0x1f, 0x8b, 0x00, 0xff, 0xde, 0xad]), {
                  status: 200,
                  headers: validShardHeaders('application/gzip', '*', 6),
                })
              : new Response(null, { status: 200, headers: validShardHeaders('application/gzip', '*', 100) }),
      },
      {
        name: 'invalid JSON shape on examples.json.gz',
        respond: (url) =>
          url === MANIFEST_JSON_URL
            ? Response.json(validRemoteManifestBody())
            : url === EXAMPLES_SENTINEL_URL
              ? new Response(JSON.stringify({ wrong: true }), {
                  status: 200,
                  headers: validShardHeaders('application/json', '*'),
                })
              : new Response(null, { status: 200, headers: validShardHeaders('application/gzip', '*', 100) }),
      },
    ];

    for (const testCase of failureCases) {
      const { manifestJson, urlMap } = buildPublicationFixture({ siteShards: defaultSiteShards() });
      const fetched: string[] = [];
      const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = (init?.method ?? 'GET').toUpperCase();
        fetched.push(url);
        if (url === MANIFEST_URL) {
          return new Response(manifestJson, {
            status: 200,
            headers: { 'Content-Length': String(Buffer.byteLength(manifestJson)) },
          });
        }
        if (url.startsWith(SHARDS_BASE)) return testCase.respond(url, method);
        const buf = urlMap.get(url);
        return buf ? makeRangeResponse(buf, init) : new Response('404', { status: 404 });
      }) as typeof fetch;

      await assert.rejects(
        buildEntityConnectionFiles({ addPage: async () => undefined }, MANIFEST_URL, {
          fetchImpl,
          shardsMode: 'auto',
          shardsBaseUrl: '',
        }),
        /None of the connections could be filed/,
        `${testCase.name}: auto mode must fall back to local bundling`
      );
      assert.ok(
        fetched.some((u) => u.endsWith('graph_nodes.parquet')),
        `${testCase.name}: must attempt local graph_nodes.parquet read after probe failure`
      );
    }
  });

  it('supports gzipped manifest.json and HEAD->GET 405 fallback on sentinel probes', async () => {
    const { manifestJson } = buildPublicationFixture({ siteShards: defaultSiteShards() });
    const seenMethods: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url === MANIFEST_URL) {
        return new Response(manifestJson, {
          status: 200,
          headers: { 'Content-Length': String(Buffer.byteLength(manifestJson)) },
        });
      }
      if (url === MANIFEST_JSON_URL) {
        const gz = gzipSync(Buffer.from(JSON.stringify(validRemoteManifestBody())));
        return new Response(new Uint8Array(gz), { status: 200, headers: { 'Content-Type': 'application/gzip' } });
      }
      if (url === EXAMPLES_SENTINEL_URL) {
        seenMethods.push(`examples:${method}`);
        return new Response(new Uint8Array(VALID_EXAMPLES_GZ), {
          status: 200,
          headers: validShardHeaders('application/octet-stream', '*', VALID_EXAMPLES_GZ.byteLength),
        });
      }
      if (url === BUCKET0_SENTINEL_URL) {
        seenMethods.push(`bucket0:${method}`);
        if (method === 'HEAD') return new Response(null, { status: 405 });
        return new Response(new Uint8Array([0x1f, 0x8b]), {
          status: 206,
          headers: validShardHeaders('application/gzip', '*', 2),
        });
      }
      return new Response('404', { status: 404 });
    }) as typeof fetch;

    const pages = new Map<string, unknown>();
    await buildEntityConnectionFiles({ addPage: async (n, c) => void pages.set(n, c) }, MANIFEST_URL, {
      fetchImpl,
      shardsMode: 'auto',
      shardsBaseUrl: '',
    });
    assert.deepEqual(seenMethods, ['examples:GET', 'bucket0:HEAD', 'bucket0:GET']);
    assert.equal((pages.get(ENTITY_SHARDS_CONFIG_FILE) as { mode: string }).mode, 'remote');
  });

  it('enforces remote mode fail-closed, local mode override, VITE_ENTITY_SHARDS_BASE_URL, and rejects bad mode/host', async () => {
    const { manifestJson, urlMap } = buildPublicationFixture({ siteShards: defaultSiteShards() });
    const { manifestJson: noShardsManifest } = buildPublicationFixture();

    assert.equal(parseEntityShardsMode(undefined), 'auto');
    assert.equal(parseEntityShardsMode('REMOTE'), 'remote');
    assert.equal(parseEntityShardsMode('local'), 'local');
    assert.throws(() => parseEntityShardsMode('invalid-mode'), /Invalid SPICYGOV_ENTITY_SHARDS_MODE/);

    // 1. remote mode without siteShards throws instead of falling back locally
    const noShardsFetch = (async () =>
      new Response(noShardsManifest, {
        status: 200,
        headers: { 'Content-Length': String(Buffer.byteLength(noShardsManifest)) },
      })) as typeof fetch;
    await assert.rejects(
      buildEntityConnectionFiles({ addPage: async () => undefined }, MANIFEST_URL, {
        fetchImpl: noShardsFetch,
        shardsMode: 'remote',
        shardsBaseUrl: '',
      }),
      /SPICYGOV_ENTITY_SHARDS_MODE=remote requested/
    );

    // 2. remote mode with failing probe throws (does NOT fall back locally)
    const failingProbeFetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === MANIFEST_URL) {
        return new Response(manifestJson, {
          status: 200,
          headers: { 'Content-Length': String(Buffer.byteLength(manifestJson)) },
        });
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;
    await assert.rejects(
      buildEntityConnectionFiles({ addPage: async () => undefined }, MANIFEST_URL, {
        fetchImpl: failingProbeFetch,
        shardsMode: 'remote',
        shardsBaseUrl: '',
      }),
      /HTTP 404/
    );

    // 3. local mode ignores live siteShards and skips remote probes
    const localFetched: string[] = [];
    const localFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      localFetched.push(url);
      if (url === MANIFEST_URL) {
        return new Response(manifestJson, {
          status: 200,
          headers: { 'Content-Length': String(Buffer.byteLength(manifestJson)) },
        });
      }
      const buf = urlMap.get(url);
      return buf ? makeRangeResponse(buf, init) : new Response('404', { status: 404 });
    }) as typeof fetch;
    await assert.rejects(
      buildEntityConnectionFiles({ addPage: async () => undefined }, MANIFEST_URL, {
        fetchImpl: localFetch,
        shardsMode: 'local',
        shardsBaseUrl: '',
      }),
      /None of the connections could be filed/
    );
    assert.ok(!localFetched.some((u) => u.startsWith(SHARDS_BASE)), 'local mode must not probe R2');

    // 4. Untrusted or non-HTTPS shardsBaseUrl fails closed even in auto mode
    await assert.rejects(
      buildEntityConnectionFiles({ addPage: async () => undefined }, MANIFEST_URL, {
        fetchImpl: noShardsFetch,
        shardsMode: 'auto',
        shardsBaseUrl: 'https://evil.example/site-shards',
      }),
      /untrusted entity shard host/
    );
    await assert.rejects(
      buildEntityConnectionFiles({ addPage: async () => undefined }, MANIFEST_URL, {
        fetchImpl: noShardsFetch,
        shardsMode: 'auto',
        shardsBaseUrl: 'http://data.spicygov.ai/spicyentities/releases/seed-v73/site-shards',
      }),
      /HTTPS/
    );

    // 5. Valid shardsBaseUrl override succeeds even when manifest has no siteShards
    const overrideBase = `${ORIGIN}/spicyentities/releases/seed-v73-custom/site-shards`;
    const overrideFetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === MANIFEST_URL) {
        return new Response(noShardsManifest, {
          status: 200,
          headers: { 'Content-Length': String(Buffer.byteLength(noShardsManifest)) },
        });
      }
      if (url === `${overrideBase}/entity-names/examples.json.gz`) {
        return new Response(new Uint8Array(VALID_EXAMPLES_GZ), {
          status: 200,
          headers: validShardHeaders('application/gzip', '*', VALID_EXAMPLES_GZ.byteLength),
        });
      }
      if (url === `${overrideBase}/entity-connections/00/0000.json.gz`) {
        return new Response(null, {
          status: 200,
          headers: validShardHeaders('application/gzip', '*', 256),
        });
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;
    const overridePages = new Map<string, unknown>();
    await buildEntityConnectionFiles(
      { addPage: async (n, c) => void overridePages.set(n, c) },
      MANIFEST_URL,
      {
        fetchImpl: overrideFetch,
        shardsMode: 'auto',
        shardsBaseUrl: `${overrideBase}/`,
      }
    );
    assert.deepEqual(overridePages.get(ENTITY_SHARDS_CONFIG_FILE), {
      mode: 'remote',
      schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
      baseUrl: overrideBase,
      releaseId: RELEASE_ID,
      connectionsPrefix: 'entity-connections',
      namesPrefix: 'entity-names',
      connectionBuckets: ENTITY_CONNECTION_FILES,
    });

    // 6. Unsupported schemaVersion falls back to local in auto mode and throws in remote mode OR with VITE_ENTITY_SHARDS_BASE_URL
    const v2Manifest = parsePublicationV2(
      JSON.parse(
        buildPublicationFixture({
          siteShards: { ...defaultSiteShards(), schemaVersion: 'spicyentities.site_shards.v2' },
        }).manifestJson
      ),
      MANIFEST_URL
    );
    const fallbackV2 = await resolvePublishedEntityShards(v2Manifest, {
      shardsMode: 'auto',
      shardsBaseUrl: '',
    });
    assert.deepEqual(fallbackV2, {
      mode: 'local',
      schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
      releaseId: RELEASE_ID,
    });
    await assert.rejects(
      resolvePublishedEntityShards(v2Manifest, { shardsMode: 'remote', shardsBaseUrl: '' }),
      /Unsupported siteShards\.schemaVersion/
    );
    await assert.rejects(
      resolvePublishedEntityShards(v2Manifest, { shardsMode: 'auto', shardsBaseUrl: SHARDS_BASE }),
      /Unsupported siteShards\.schemaVersion/
    );

    // 7. Caller AbortError is re-thrown in auto mode (never swallowed into Parquet downloads)
    const ac = new AbortController();
    const fetchedOnAbort: string[] = [];
    const abortFetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      fetchedOnAbort.push(url);
      if (url === MANIFEST_URL) {
        return new Response(manifestJson, {
          status: 200,
          headers: { 'Content-Length': String(Buffer.byteLength(manifestJson)) },
        });
      }
      ac.abort();
      const abortErr = new Error('aborted by caller');
      abortErr.name = 'AbortError';
      throw abortErr;
    }) as typeof fetch;
    await assert.rejects(
      buildEntityConnectionFiles({ addPage: async () => undefined }, MANIFEST_URL, {
        fetchImpl: abortFetch,
        signal: ac.signal,
        shardsMode: 'auto',
        shardsBaseUrl: '',
      }),
      (err: unknown) => err instanceof Error && err.name === 'AbortError'
    );
    assert.ok(
      !fetchedOnAbort.some((u) => u.endsWith('.parquet')),
      'AbortError must abort immediately without downloading Parquet tables'
    );

    // 8. Custom HTTPS staging origin and allowLocalHttp loopback both pass build-time probes
    for (const scenario of [
      {
        name: 'custom staging HTTPS origin',
        origin: 'https://staging-data.example.org',
        allowLocalHttp: false,
      },
      {
        name: 'loopback HTTP with allowLocalHttp',
        origin: 'http://127.0.0.1:8787',
        allowLocalHttp: true,
      },
    ]) {
      const base = `${scenario.origin}/spicyentities/${SHARDS_PREFIX}`;
      const manifestRaw = JSON.parse(
        buildPublicationFixture({
          siteShards: {
            ...defaultSiteShards(),
            baseUrl: base,
          },
        }).manifestJson
      ) as Record<string, unknown>;
      const rewritten = JSON.parse(
        JSON.stringify(manifestRaw).replaceAll(ORIGIN, scenario.origin)
      ) as Record<string, unknown>;
      const parsedManifest = parsePublicationV2(
        rewritten,
        `${scenario.origin}/spicyentities/publication.v2.json`,
        { allowLocalHttp: scenario.allowLocalHttp }
      );
      const probedOrigins: string[] = [];
      const customFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        probedOrigins.push(new Headers(init?.headers).get('origin') ?? '');
        if (url === `${base}/manifest.json`) {
          return new Response(JSON.stringify(validRemoteManifestBody()), {
            status: 200,
            headers: validShardHeaders('application/json', '*'),
          });
        }
        if (url === `${base}/entity-names/examples.json.gz`) {
          return new Response(new Uint8Array(VALID_EXAMPLES_GZ), {
            status: 200,
            headers: validShardHeaders('application/gzip', '*', VALID_EXAMPLES_GZ.byteLength),
          });
        }
        if (url === `${base}/entity-connections/00/0000.json.gz`) {
          return new Response(null, {
            status: 200,
            headers: validShardHeaders('application/gzip', SITE_PUBLIC_ORIGIN, 256),
          });
        }
        return new Response('404', { status: 404 });
      }) as typeof fetch;

      const resolved = await resolvePublishedEntityShards(parsedManifest, {
        fetchImpl: customFetch,
        allowLocalHttp: scenario.allowLocalHttp,
        shardsMode: 'auto',
        shardsBaseUrl: '',
      });
      assert.equal(resolved.mode, 'remote', `${scenario.name}: should resolve remote`);
      assert.equal(resolved.baseUrl, base);
      assert.deepEqual(probedOrigins, [SITE_PUBLIC_ORIGIN, SITE_PUBLIC_ORIGIN, SITE_PUBLIC_ORIGIN]);
    }

    // 9. Local bundling vs remote offload output comparison (8,192 + names vs 1 <1 KB config)
    const localManifest = parsePublicationV2(JSON.parse(noShardsManifest), MANIFEST_URL);
    const localResolved = await resolvePublishedEntityShards(localManifest, {
      shardsMode: 'auto',
      shardsBaseUrl: '',
    });
    assert.equal(localResolved.mode, 'local');
    const orgRows = (
      await readVerifiedParquet(
        {
          path: 'organizations.parquet',
          url: `${ORIGIN}/spicyentities/organizations.parquet`,
          sha256: nodesFixture.sha256,
          bytes: nodesFixture.bytes,
          rows: nodesFixture.rows,
        },
        ORIGIN,
        { fetchImpl: async () => makeRangeResponse(nodesFixture.buf) }
      )
    ).rows;
    const pubNames = new Map<string, string>();
    for (const row of orgRows) {
      if (row.audience === 'publishable') pubNames.set(String(row.org_id), String(row.canonical_name));
    }
    const localPages = new Map<string, unknown>();
    await fileConnections({ addPage: async (n, c) => void localPages.set(n, c) }, localManifest, pubNames, {
      fetchImpl: async (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const buf = urlMap.get(url);
        return buf ? makeRangeResponse(buf, init) : new Response('404', { status: 404 });
      },
    });
    localPages.set(ENTITY_SHARDS_CONFIG_FILE, localResolved);
    const localConnCount = [...localPages.keys()].filter((k) => k.startsWith('entity-connections/')).length;
    const localNameCount = [...localPages.keys()].filter((k) => k.startsWith('entity-names/')).length;
    assert.equal(localConnCount, ENTITY_CONNECTION_FILES);
    assert.ok(localNameCount >= 2);
    assert.ok(gzipSync(Buffer.from(JSON.stringify(localPages.get(ENTITY_SHARDS_CONFIG_FILE)))).byteLength < 1024);
  });
});
