/**
 * Build-time resolver and live R2 reachability probe for offloaded SpicyEntities site-shards.
 *
 * In default `auto` mode, uses remote R2 shards only when `publication.v2.json` advertises
 * a supported `siteShards` block (or `VITE_ENTITY_SHARDS_BASE_URL` is explicitly set) AND
 * live HTTP probes confirm that the remote manifest and sentinel shards are reachable.
 * Otherwise fails closed to local bundling so existing releases remain 100% unchanged.
 */
import { gunzipSync } from 'node:zlib';
import { SITE_PUBLIC_ORIGIN } from '../../config/catalogUrls.ts';
import type {
  ClientRequestOptions,
  EntityShardsConfig,
  EntityShardsMode,
  EntityShardsRemoteConfig,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import { ALLOWED_JSON_CONTENT_TYPE_RE } from '../../utils/api.ts';
import { discardBody, probePrevalidatedUrl } from '../../utils/ddkFetch.ts';
import {
  DEFAULT_CONNECTIONS_PREFIX,
  DEFAULT_NAMES_PREFIX,
  ENTITY_CONNECTION_FILES,
  entityConnectionSubpathAt,
  getAllowedEntityShardHosts,
  SITE_SHARDS_SCHEMA_VERSION,
  validateEntityShardsBaseUrl,
} from '../../utils/entities/shardConfig.ts';
import {
  isPlainRecord,
  MAX_MANIFEST_BYTES,
  SpicyEntitiesClientError,
} from '../../utils/entities/transport.ts';

const PROBE_TIMEOUT_MS = 15_000;
const PROBE_RETRIES = 1;

export interface ResolveEntityShardsOptions extends ClientRequestOptions {
  /** Override `SPICYGOV_ENTITY_SHARDS_MODE` (`auto` | `remote` | `local`). */
  shardsMode?: EntityShardsMode | string;
  /** Override `VITE_ENTITY_SHARDS_BASE_URL`. Pass `''` to ignore the process environment. */
  shardsBaseUrl?: string;
}

interface RemoteShardCandidate {
  config: EntityShardsRemoteConfig;
  manifestPath?: string;
}

export function parseEntityShardsMode(raw: string | undefined): EntityShardsMode {
  const normalized = (raw ?? '').trim().toLowerCase();
  if (!normalized || normalized === 'auto') return 'auto';
  if (normalized === 'remote' || normalized === 'local') return normalized;
  throw new Error(
    `Invalid SPICYGOV_ENTITY_SHARDS_MODE="${raw}"; expected "auto", "remote", or "local"`
  );
}

function assertBrowserReadableShardHeaders(res: Response, url: string): void {
  const acao = (res.headers.get('access-control-allow-origin') ?? '').trim();
  if (acao !== '*' && acao !== SITE_PUBLIC_ORIGIN) {
    throw new Error(
      `Remote site-shard CORS check failed (access-control-allow-origin="${acao || '(missing)'}") at ${url}`
    );
  }
  const contentType = (res.headers.get('content-type') ?? '').trim();
  if (!contentType || !ALLOWED_JSON_CONTENT_TYPE_RE.test(contentType)) {
    throw new Error(
      `Remote site-shard Content-Type "${contentType || '(missing)'}" is not readable by browser JSON/gzip loader at ${url}`
    );
  }
  const cl = res.headers.get('content-length');
  if (cl !== null && Number(cl.trim()) === 0) {
    throw new Error(`Remote site-shard sentinel is empty (0 bytes) at ${url}`);
  }
}

function decodeBoundedJsonOrGzip(buf: Buffer, url: string, label: string): Record<string, unknown> {
  if (buf.byteLength === 0 || buf.byteLength > MAX_MANIFEST_BYTES) {
    throw new Error(`${label} size (${buf.byteLength} bytes) out of bounds at ${url}`);
  }
  let parsed: unknown;
  try {
    const bytes =
      buf[0] === 0x1f && buf[1] === 0x8b
        ? gunzipSync(buf, { maxOutputLength: MAX_MANIFEST_BYTES })
        : buf;
    parsed = JSON.parse(bytes.toString('utf8')) as unknown;
  } catch (err) {
    throw new Error(
      `${label} failed gunzip/JSON decode at ${url}: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  if (!isPlainRecord(parsed)) {
    throw new Error(`${label} must decode to a JSON object at ${url}`);
  }
  return parsed;
}

async function probeManifestJson(
  url: string,
  expectedReleaseId: string,
  expectedBuckets: number,
  options: ClientRequestOptions
): Promise<void> {
  const res = await probePrevalidatedUrl(
    url,
    {
      method: 'GET',
      signal: options.signal,
      headers: { Accept: 'application/json', Origin: SITE_PUBLIC_ORIGIN },
    },
    { retries: PROBE_RETRIES, timeoutMs: PROBE_TIMEOUT_MS, maxBytes: MAX_MANIFEST_BYTES, fetchImpl: options.fetchImpl }
  );
  if (res.redirected || (res.status >= 300 && res.status < 400)) {
    await discardBody(res);
    throw new Error(`Remote site-shards manifest redirected (${res.status}) at ${url}`);
  }
  if (!res.ok) {
    await discardBody(res);
    throw new Error(`Remote site-shards manifest returned HTTP ${res.status} at ${url}`);
  }
  const parsed = decodeBoundedJsonOrGzip(
    Buffer.from(await res.arrayBuffer()),
    url,
    'Remote site-shards manifest'
  );
  if (parsed.schemaVersion !== SITE_SHARDS_SCHEMA_VERSION) {
    throw new Error(
      `Remote site-shards manifest schemaVersion="${String(parsed.schemaVersion)}" !== "${SITE_SHARDS_SCHEMA_VERSION}"`
    );
  }
  if (parsed.releaseId !== expectedReleaseId) {
    throw new Error(
      `Remote site-shards manifest releaseId="${String(parsed.releaseId)}" !== publication releaseId "${expectedReleaseId}"`
    );
  }
  if (parsed.audience !== 'publishable') {
    throw new Error(
      `Fail-closed privacy refusal: remote site-shards manifest audience="${String(parsed.audience)}" at ${url}`
    );
  }
  if (parsed.connectionBuckets !== undefined && parsed.connectionBuckets !== expectedBuckets) {
    throw new Error(
      `Remote site-shards manifest connectionBuckets=${String(parsed.connectionBuckets)} !== ${expectedBuckets}`
    );
  }
}

async function probeExamplesShard(url: string, options: ClientRequestOptions): Promise<void> {
  const res = await probePrevalidatedUrl(
    url,
    {
      method: 'GET',
      signal: options.signal,
      headers: { Origin: SITE_PUBLIC_ORIGIN },
    },
    { retries: PROBE_RETRIES, timeoutMs: PROBE_TIMEOUT_MS, maxBytes: MAX_MANIFEST_BYTES, fetchImpl: options.fetchImpl }
  );
  if (res.redirected || (res.status >= 300 && res.status < 400)) {
    await discardBody(res);
    throw new Error(`Remote site-shard sentinel redirected (${res.status}) at ${url}`);
  }
  if (!res.ok) {
    await discardBody(res);
    throw new Error(`Remote site-shard sentinel returned HTTP ${res.status} at ${url}`);
  }
  assertBrowserReadableShardHeaders(res, url);
  const parsed = decodeBoundedJsonOrGzip(
    Buffer.from(await res.arrayBuffer()),
    url,
    'Remote entity-names sentinel'
  );
  if (!Array.isArray(parsed.ids) || !Array.isArray(parsed.names) || !Array.isArray(parsed.connections)) {
    throw new Error(`Remote entity-names sentinel missing ids/names/connections arrays at ${url}`);
  }
}

async function probeSentinelShard(url: string, options: ClientRequestOptions): Promise<void> {
  const headRes = await probePrevalidatedUrl(
    url,
    {
      method: 'HEAD',
      signal: options.signal,
      headers: { Origin: SITE_PUBLIC_ORIGIN },
    },
    { retries: PROBE_RETRIES, timeoutMs: PROBE_TIMEOUT_MS, maxBytes: MAX_MANIFEST_BYTES, fetchImpl: options.fetchImpl }
  );
  if (headRes.status !== 405) {
    await discardBody(headRes);
    if (headRes.redirected || (headRes.status >= 300 && headRes.status < 400)) {
      throw new Error(`Remote site-shard sentinel redirected (${headRes.status}) at ${url}`);
    }
    if (!headRes.ok) {
      throw new Error(`Remote site-shard sentinel returned HTTP ${headRes.status} at ${url}`);
    }
    assertBrowserReadableShardHeaders(headRes, url);
    return;
  }
  await discardBody(headRes);

  const getRes = await probePrevalidatedUrl(
    url,
    {
      method: 'GET',
      signal: options.signal,
      headers: { Origin: SITE_PUBLIC_ORIGIN, Range: 'bytes=0-1' },
    },
    { retries: PROBE_RETRIES, timeoutMs: PROBE_TIMEOUT_MS, maxBytes: MAX_MANIFEST_BYTES, fetchImpl: options.fetchImpl }
  );
  await discardBody(getRes);
  if (getRes.redirected || (getRes.status >= 300 && getRes.status < 400)) {
    throw new Error(`Remote site-shard sentinel redirected (${getRes.status}) at ${url}`);
  }
  if (!getRes.ok && getRes.status !== 206) {
    throw new Error(`Remote site-shard sentinel returned HTTP ${getRes.status} at ${url}`);
  }
  assertBrowserReadableShardHeaders(getRes, url);
}

/** Verifies via browser-CORS + Content-Type + gunzip/JSON HTTP probes that remote R2 site-shards are live. */
export async function verifyRemoteSiteShards(
  candidate: RemoteShardCandidate,
  expectedReleaseId: string,
  options: ClientRequestOptions = {}
): Promise<void> {
  const { config, manifestPath } = candidate;
  if (manifestPath) {
    await probeManifestJson(
      `${config.baseUrl}/${manifestPath}`,
      expectedReleaseId,
      config.connectionBuckets,
      options
    );
  }
  await probeExamplesShard(`${config.baseUrl}/${config.namesPrefix}/examples.json.gz`, options);
  await probeSentinelShard(
    `${config.baseUrl}/${config.connectionsPrefix}/${entityConnectionSubpathAt(0, config.connectionBuckets)}.json.gz`,
    options
  );
}

function buildRemoteCandidate(
  manifest: PublicationV2Manifest,
  baseUrlOverride: string | undefined,
  mode: EntityShardsMode,
  allowLocalHttp: boolean
): RemoteShardCandidate | null {
  const allowedHosts = getAllowedEntityShardHosts(manifest.origin);
  if (manifest.siteShards && manifest.siteShards.schemaVersion !== SITE_SHARDS_SCHEMA_VERSION) {
    const detail = `Unsupported siteShards.schemaVersion="${manifest.siteShards.schemaVersion}" (expected "${SITE_SHARDS_SCHEMA_VERSION}")`;
    if (mode === 'remote' || baseUrlOverride) {
      throw new SpicyEntitiesClientError(detail, 'integrity');
    }
    console.warn(`[publish] entities: ${detail}; falling back to local bundling`);
    return null;
  }
  if (baseUrlOverride) {
    const validated = validateEntityShardsBaseUrl(baseUrlOverride, {
      label: 'VITE_ENTITY_SHARDS_BASE_URL',
      allowedHosts,
      allowLocalHttp,
    });
    return {
      config: {
        mode: 'remote',
        schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
        baseUrl: validated,
        releaseId: manifest.releaseId,
        connectionsPrefix: manifest.siteShards?.connectionsPrefix ?? DEFAULT_CONNECTIONS_PREFIX,
        namesPrefix: manifest.siteShards?.namesPrefix ?? DEFAULT_NAMES_PREFIX,
        connectionBuckets: manifest.siteShards?.connectionBuckets ?? ENTITY_CONNECTION_FILES,
      },
      manifestPath: manifest.siteShards?.manifestPath,
    };
  }
  if (!manifest.siteShards) return null;
  const validated = validateEntityShardsBaseUrl(manifest.siteShards.baseUrl, {
    label: 'siteShards.baseUrl',
    expectedOrigin: manifest.origin,
    allowedHosts,
    allowLocalHttp,
  });
  return {
    config: {
      mode: 'remote',
      schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
      baseUrl: validated,
      releaseId: manifest.releaseId,
      connectionsPrefix: manifest.siteShards.connectionsPrefix,
      namesPrefix: manifest.siteShards.namesPrefix,
      connectionBuckets: manifest.siteShards.connectionBuckets,
    },
    manifestPath: manifest.siteShards.manifestPath,
  };
}

/**
 * Decides whether `npm run data` should emit remote R2 shard config only or bundle
 * `entity-connections/` and `entity-names/` locally.
 */
export async function resolvePublishedEntityShards(
  manifest: PublicationV2Manifest,
  options: ResolveEntityShardsOptions = {}
): Promise<EntityShardsConfig> {
  const rawMode = options.shardsMode !== undefined ? options.shardsMode : process.env.SPICYGOV_ENTITY_SHARDS_MODE;
  const mode = parseEntityShardsMode(rawMode);
  const localConfig: EntityShardsConfig = {
    mode: 'local',
    schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
    releaseId: manifest.releaseId,
  };
  if (mode === 'local') return localConfig;

  const rawOverride =
    options.shardsBaseUrl !== undefined ? options.shardsBaseUrl : process.env.VITE_ENTITY_SHARDS_BASE_URL;
  const baseUrlOverride = rawOverride?.trim() || undefined;
  const candidate = buildRemoteCandidate(manifest, baseUrlOverride, mode, options.allowLocalHttp ?? false);

  if (!candidate) {
    if (mode === 'remote') {
      throw new Error(
        'SPICYGOV_ENTITY_SHARDS_MODE=remote requested, but publication.v2.json has no siteShards and VITE_ENTITY_SHARDS_BASE_URL is not set'
      );
    }
    return localConfig;
  }

  try {
    await verifyRemoteSiteShards(candidate, manifest.releaseId, options);
    return candidate.config;
  } catch (err) {
    if (
      options.signal?.aborted ||
      (err instanceof Error && err.name === 'AbortError') ||
      (err instanceof SpicyEntitiesClientError && err.code === 'security')
    ) {
      throw err;
    }
    if (mode === 'remote') throw err;
    const reason = err instanceof Error ? err.message : String(err);
    console.warn(`[publish] entities: remote site-shards probe failed (${reason}); falling back to local bundling`);
    return localConfig;
  }
}
