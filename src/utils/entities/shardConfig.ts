/**
 * Shared contract, fail-closed URL validation, and runtime config resolution for
 * offloaded SpicyEntities site-shards (`entity-connections/` and `entity-names/`).
 */
import {
  ALLOWED_ENTITY_SHARD_HOSTS,
  SPICYENTITIES_PUBLICATION_URL,
} from '../../config/catalogUrls.ts';
import type {
  EntityShardsConfig,
  EntityShardsRemoteConfig,
  PublicationV2Manifest,
  SiteShardsConfig,
} from '../../types/spicyEntities.ts';
import { loadOptionalSiteFile, shardOf } from '../siteData.ts';
import {
  assertSameOriginUrl,
  isAllowedProtocol,
  isFailClosedClientError,
  isPlainRecord,
  isPosSafeInt,
  SpicyEntitiesClientError,
  validateRelativePath,
} from './transport.ts';

export const SITE_SHARDS_SCHEMA_VERSION = 'spicyentities.site_shards.v1';
export const ENTITY_SHARDS_CONFIG_FILE = 'entity-shards-config';
export const ENTITY_CONNECTION_FILES = 8192;
export const MAX_ENTITY_CONNECTION_BUCKETS = 65536;
export const DEFAULT_CONNECTIONS_PREFIX = 'entity-connections';
export const DEFAULT_NAMES_PREFIX = 'entity-names';

export const LOCAL_ENTITY_SHARDS_CONFIG: EntityShardsConfig = Object.freeze({
  mode: 'local',
  schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
});

export interface ValidateEntityShardsBaseUrlOptions {
  label?: string;
  expectedOrigin?: string;
  allowedHosts?: ReadonlySet<string>;
  allowLocalHttp?: boolean;
}

export type EntityShardTarget =
  | { kind: 'local'; path: string }
  | { kind: 'remote'; url: string };

const buildSettings = import.meta.env as ImportMetaEnv | undefined;
let baseUrlOverride: string | undefined;

/** For unit tests that exercise explicit `VITE_ENTITY_SHARDS_BASE_URL` overrides without mutating `import.meta.env`. */
export function setEntityShardsBaseUrlOverride(url: string | undefined): void {
  baseUrlOverride = url;
}

function readConfiguredBaseUrlOverride(): string | undefined {
  const raw = baseUrlOverride !== undefined
    ? baseUrlOverride
    : (buildSettings?.VITE_ENTITY_SHARDS_BASE_URL as string | undefined);
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Hosts trusted to serve entity site-shards: `data.spicygov.ai` plus the HTTPS host of
 * an explicitly configured publication URL or caller-supplied origin.
 */
export function getAllowedEntityShardHosts(extraOrigin?: string): ReadonlySet<string> {
  const hosts = new Set<string>(ALLOWED_ENTITY_SHARD_HOSTS);
  const candidates = [
    extraOrigin,
    buildSettings?.VITE_SPICYENTITIES_PUBLICATION_URL as string | undefined,
    SPICYENTITIES_PUBLICATION_URL,
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
        hosts.add(parsed.hostname);
      }
    } catch {
      // Expected: ignore malformed optional configured URL; validation runs on the target baseUrl.
    }
  }
  return hosts;
}

const UNSAFE_BASE_URL_CHAR_RE = /[\\\u0000-\u001f\u007f\s]/;

function hasUnsafeRawPathSegments(rawUrl: string): boolean {
  const withoutScheme = rawUrl.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
  const slashIdx = withoutScheme.indexOf('/');
  if (slashIdx < 0) return false;
  const rawPath = withoutScheme.slice(slashIdx).split(/[?#]/)[0];
  if (/%(?:2e|2f|5c)/i.test(rawPath)) return true;
  return rawPath.split('/').some((seg) => seg === '..' || seg === '.');
}

/**
 * Validates an entity site-shards base URL fail-closed:
 * - No backslashes, ASCII control characters, or whitespace anywhere in the URL
 * - HTTPS required (unless `allowLocalHttp` is set for loopback test servers)
 * - No credentials, no query string, no fragment, no `.`/`..` path segments
 * - No non-default port on default allowlisted HTTPS hosts when `expectedOrigin` is unset
 * - Hostname must be allowlisted (or match `expectedOrigin`)
 */
export function validateEntityShardsBaseUrl(
  rawUrl: unknown,
  options: ValidateEntityShardsBaseUrlOptions = {}
): string {
  const label = options.label ?? 'siteShards.baseUrl';
  const allowLocalHttp = options.allowLocalHttp ?? false;
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new SpicyEntitiesClientError(`${label}: missing URL`, 'security');
  }
  const trimmed = rawUrl.trim();
  if (UNSAFE_BASE_URL_CHAR_RE.test(trimmed) || hasUnsafeRawPathSegments(trimmed)) {
    throw new SpicyEntitiesClientError(`${label}: unsafe path in URL "${trimmed}"`, 'security');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    // Expected: convert malformed URL syntax into a fail-closed security error.
    throw new SpicyEntitiesClientError(`${label}: malformed URL "${trimmed}"`, 'security');
  }
  if (!isAllowedProtocol(parsed, allowLocalHttp)) {
    throw new SpicyEntitiesClientError(`${label}: URL must use HTTPS (${parsed.protocol})`, 'security');
  }
  if (parsed.username || parsed.password) {
    throw new SpicyEntitiesClientError(`${label}: credentials in URL are forbidden`, 'security');
  }
  if (parsed.search || parsed.hash) {
    throw new SpicyEntitiesClientError(`${label}: query string and hash are forbidden in baseUrl`, 'security');
  }
  if (options.expectedOrigin) {
    assertSameOriginUrl(parsed.href, options.expectedOrigin, label, allowLocalHttp);
  }
  const isLoopbackHttp =
    allowLocalHttp &&
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
  if (!isLoopbackHttp) {
    if (!options.expectedOrigin && parsed.port !== '') {
      throw new SpicyEntitiesClientError(
        `${label}: non-default port "${parsed.port}" is forbidden for entity shard host "${parsed.hostname}"`,
        'security'
      );
    }
    const allowedHosts = options.allowedHosts ?? getAllowedEntityShardHosts(options.expectedOrigin);
    if (!allowedHosts.has(parsed.hostname)) {
      throw new SpicyEntitiesClientError(
        `${label}: untrusted entity shard host "${parsed.hostname}"`,
        'security'
      );
    }
  }
  return parsed.href.replace(/\/+$/, '');
}

function stripLeadingPrefixOverlap(relPath: string, prefix: string, label: string): string {
  const overlap = `${prefix}/`;
  if (!relPath.startsWith(overlap)) return relPath;
  return validateRelativePath(relPath.slice(overlap.length), label);
}

function extractSiteShardsManifestPath(
  raw: Record<string, unknown>,
  prefix: string,
  origin: string,
  allowLocalHttp: boolean
): string | undefined {
  const fromManifestPath =
    raw.manifestPath !== undefined
      ? stripLeadingPrefixOverlap(
          validateRelativePath(raw.manifestPath, 'siteShards.manifestPath'),
          prefix,
          'siteShards.manifestPath'
        )
      : undefined;

  let fromManifestObject: string | undefined;
  if (raw.manifest !== undefined) {
    if (!isPlainRecord(raw.manifest)) {
      throw new SpicyEntitiesClientError('siteShards.manifest must be an object');
    }
    if (raw.manifest.audience !== undefined && raw.manifest.audience !== 'publishable') {
      throw new SpicyEntitiesClientError(
        `Fail-closed privacy refusal: siteShards.manifest.audience=${String(raw.manifest.audience)}`,
        'security'
      );
    }
    if (raw.manifest.url !== undefined) {
      validateEntityShardsBaseUrl(raw.manifest.url, {
        label: 'siteShards.manifest.url',
        expectedOrigin: origin,
        allowLocalHttp,
      });
    }
    if (raw.manifest.path !== undefined) {
      fromManifestObject = stripLeadingPrefixOverlap(
        validateRelativePath(raw.manifest.path, 'siteShards.manifest.path'),
        prefix,
        'siteShards.manifest.path'
      );
    }
  }

  if (
    fromManifestPath !== undefined &&
    fromManifestObject !== undefined &&
    fromManifestPath !== fromManifestObject
  ) {
    throw new SpicyEntitiesClientError(
      `siteShards.manifestPath ("${fromManifestPath}") disagrees with siteShards.manifest.path ("${fromManifestObject}")`,
      'integrity'
    );
  }
  return fromManifestPath ?? fromManifestObject;
}

/** Parses and fail-closed validates the optional `siteShards` block in `publication.v2.json`. */
export function parseSiteShardsSection(
  raw: unknown,
  manifestBaseUrl: string,
  origin: string,
  allowLocalHttp = false,
  expectedReleaseId?: string
): SiteShardsConfig {
  if (!isPlainRecord(raw)) {
    throw new SpicyEntitiesClientError('siteShards must be an object');
  }
  if (raw.audience !== undefined && raw.audience !== 'publishable') {
    throw new SpicyEntitiesClientError(
      `Fail-closed privacy refusal: siteShards.audience=${String(raw.audience)}`,
      'security'
    );
  }
  if (typeof raw.schemaVersion !== 'string' || !raw.schemaVersion.trim()) {
    throw new SpicyEntitiesClientError('siteShards.schemaVersion must be a non-empty string');
  }
  let releaseId: string | undefined;
  if (raw.releaseId !== undefined) {
    if (typeof raw.releaseId !== 'string' || !raw.releaseId.trim()) {
      throw new SpicyEntitiesClientError('siteShards.releaseId must be a non-empty string', 'integrity');
    }
    releaseId = raw.releaseId.trim();
    if (expectedReleaseId !== undefined && releaseId !== expectedReleaseId) {
      throw new SpicyEntitiesClientError(
        `siteShards.releaseId="${releaseId}" !== publication releaseId "${expectedReleaseId}"`,
        'integrity'
      );
    }
  }
  const prefix = validateRelativePath(raw.prefix, 'siteShards.prefix');
  const connectionsPrefix = stripLeadingPrefixOverlap(
    validateRelativePath(raw.connectionsPrefix, 'siteShards.connectionsPrefix'),
    prefix,
    'siteShards.connectionsPrefix'
  );
  const namesPrefix = stripLeadingPrefixOverlap(
    validateRelativePath(raw.namesPrefix, 'siteShards.namesPrefix'),
    prefix,
    'siteShards.namesPrefix'
  );
  if (!isPosSafeInt(raw.connectionBuckets) || raw.connectionBuckets > MAX_ENTITY_CONNECTION_BUCKETS) {
    throw new SpicyEntitiesClientError(
      `siteShards.connectionBuckets must be an integer in [1, ${MAX_ENTITY_CONNECTION_BUCKETS}] (got ${String(raw.connectionBuckets)})`
    );
  }
  const manifestPath = extractSiteShardsManifestPath(raw, prefix, origin, allowLocalHttp);
  const candidateBaseUrl =
    raw.baseUrl !== undefined ? raw.baseUrl : `${manifestBaseUrl.replace(/\/+$/, '')}/${prefix}`;
  const resolvedBaseUrl = validateEntityShardsBaseUrl(candidateBaseUrl, {
    label: 'siteShards.baseUrl',
    expectedOrigin: origin,
    allowLocalHttp,
  });

  return {
    schemaVersion: raw.schemaVersion.trim(),
    ...(raw.audience === 'publishable' ? { audience: 'publishable' } : {}),
    ...(releaseId ? { releaseId } : {}),
    baseUrl: resolvedBaseUrl,
    prefix,
    connectionsPrefix,
    namesPrefix,
    connectionBuckets: raw.connectionBuckets,
    ...(manifestPath ? { manifestPath } : {}),
  };
}

/** Parses and fail-closed validates `data/entity-shards-config.json.gz`. */
export function parseEntityShardsConfig(
  raw: unknown,
  options: { allowedHosts?: ReadonlySet<string>; allowLocalHttp?: boolean } = {}
): EntityShardsConfig {
  if (!isPlainRecord(raw)) {
    throw new SpicyEntitiesClientError('entity-shards-config must be a JSON object', 'integrity');
  }
  if (raw.mode === 'local') {
    return {
      mode: 'local',
      ...(typeof raw.schemaVersion === 'string' && raw.schemaVersion.trim()
        ? { schemaVersion: raw.schemaVersion.trim() }
        : {}),
      ...(typeof raw.releaseId === 'string' && raw.releaseId.trim()
        ? { releaseId: raw.releaseId.trim() }
        : {}),
    };
  }
  if (raw.mode !== 'remote') {
    throw new SpicyEntitiesClientError(
      `entity-shards-config has unsupported mode "${String(raw.mode)}"`,
      'integrity'
    );
  }
  if (
    raw.schemaVersion !== undefined &&
    (typeof raw.schemaVersion !== 'string' || raw.schemaVersion.trim() !== SITE_SHARDS_SCHEMA_VERSION)
  ) {
    throw new SpicyEntitiesClientError(
      `entity-shards-config has unsupported schemaVersion "${String(raw.schemaVersion)}"`,
      'integrity'
    );
  }
  const baseUrl = validateEntityShardsBaseUrl(raw.baseUrl, {
    label: 'entity-shards-config.baseUrl',
    allowedHosts: options.allowedHosts,
    allowLocalHttp: options.allowLocalHttp,
  });
  const connectionsPrefix =
    raw.connectionsPrefix !== undefined
      ? validateRelativePath(raw.connectionsPrefix, 'entity-shards-config.connectionsPrefix')
      : DEFAULT_CONNECTIONS_PREFIX;
  const namesPrefix =
    raw.namesPrefix !== undefined
      ? validateRelativePath(raw.namesPrefix, 'entity-shards-config.namesPrefix')
      : DEFAULT_NAMES_PREFIX;
  const connectionBuckets = raw.connectionBuckets ?? ENTITY_CONNECTION_FILES;
  if (!isPosSafeInt(connectionBuckets) || connectionBuckets > MAX_ENTITY_CONNECTION_BUCKETS) {
    throw new SpicyEntitiesClientError(
      `entity-shards-config has invalid connectionBuckets (${String(raw.connectionBuckets)})`,
      'integrity'
    );
  }
  const releaseId =
    typeof raw.releaseId === 'string' && raw.releaseId.trim() ? raw.releaseId.trim() : undefined;

  const config: EntityShardsRemoteConfig = {
    mode: 'remote',
    schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
    baseUrl,
    ...(releaseId ? { releaseId } : {}),
    connectionsPrefix,
    namesPrefix,
    connectionBuckets,
  };
  return config;
}

export type LiveManifestShardsSource = Pick<PublicationV2Manifest, 'releaseId' | 'origin' | 'siteShards'>;

/** Converts a live `publication.v2.json` `siteShards` block into an active remote config, if supported. */
export function entityShardsConfigFromManifest(
  manifest?: LiveManifestShardsSource,
  options: { allowLocalHttp?: boolean } = {}
): EntityShardsRemoteConfig | undefined {
  const shards = manifest?.siteShards;
  if (!shards || shards.schemaVersion !== SITE_SHARDS_SCHEMA_VERSION) return undefined;
  if (shards.releaseId !== undefined && shards.releaseId !== manifest.releaseId) {
    throw new SpicyEntitiesClientError(
      `manifest.siteShards.releaseId="${shards.releaseId}" !== manifest.releaseId "${manifest.releaseId}"`,
      'integrity'
    );
  }
  const baseUrl = validateEntityShardsBaseUrl(shards.baseUrl, {
    label: 'manifest.siteShards.baseUrl',
    expectedOrigin: manifest.origin,
    allowLocalHttp: options.allowLocalHttp,
  });
  return {
    mode: 'remote',
    schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
    baseUrl,
    releaseId: manifest.releaseId,
    connectionsPrefix: shards.connectionsPrefix,
    namesPrefix: shards.namesPrefix,
    connectionBuckets: shards.connectionBuckets,
  };
}

function withBaseUrlOverride(
  baseConfig: EntityShardsConfig,
  validatedBaseUrl: string
): EntityShardsRemoteConfig {
  if (baseConfig.mode === 'remote') {
    return { ...baseConfig, baseUrl: validatedBaseUrl };
  }
  return {
    mode: 'remote',
    schemaVersion: SITE_SHARDS_SCHEMA_VERSION,
    baseUrl: validatedBaseUrl,
    ...(baseConfig.releaseId ? { releaseId: baseConfig.releaseId } : {}),
    connectionsPrefix: DEFAULT_CONNECTIONS_PREFIX,
    namesPrefix: DEFAULT_NAMES_PREFIX,
    connectionBuckets: ENTITY_CONNECTION_FILES,
  };
}

async function readPublishedShardsConfig(
  signal?: AbortSignal,
  options: { allowLocalHttp?: boolean } = {}
): Promise<EntityShardsConfig> {
  try {
    return await loadOptionalSiteFile(
      ENTITY_SHARDS_CONFIG_FILE,
      (raw) => parseEntityShardsConfig(raw, { allowLocalHttp: options.allowLocalHttp }),
      () => LOCAL_ENTITY_SHARDS_CONFIG,
      signal
    );
  } catch (err) {
    if (signal?.aborted || isFailClosedClientError(err, signal)) throw err;
    // Expected: if optional shard config cannot be fetched transiently, fall back to local shard paths.
    return LOCAL_ENTITY_SHARDS_CONFIG;
  }
}

/**
 * Resolves the active entity-shards config once per session:
 * - Prefers live `manifest.siteShards` when already loaded in memory (so an R2 release cutover
 *   serves the new release immediately before the next static site rebuild).
 * - Otherwise loads and caches `data/entity-shards-config.json.gz`.
 * - When `VITE_ENTITY_SHARDS_BASE_URL` is set, validates it fail-closed and overrides only
 *   `baseUrl` while preserving `connectionBuckets` and prefixes from the active config.
 */
export async function loadEntityShardsConfig(
  signal?: AbortSignal,
  manifest?: LiveManifestShardsSource,
  options: { allowLocalHttp?: boolean } = {}
): Promise<EntityShardsConfig> {
  signal?.throwIfAborted();
  const envBaseUrl = readConfiguredBaseUrlOverride();
  const validatedOverride = envBaseUrl
    ? validateEntityShardsBaseUrl(envBaseUrl, {
        label: 'VITE_ENTITY_SHARDS_BASE_URL',
        allowLocalHttp: options.allowLocalHttp,
      })
    : undefined;
  const liveRemote = entityShardsConfigFromManifest(manifest, options);
  if (liveRemote) {
    return validatedOverride ? withBaseUrlOverride(liveRemote, validatedOverride) : liveRemote;
  }
  const published = await readPublishedShardsConfig(signal, options);
  return validatedOverride ? withBaseUrlOverride(published, validatedOverride) : published;
}

export function connectionBucketCountOf(config: EntityShardsConfig): number {
  return config.mode === 'remote' ? config.connectionBuckets : ENTITY_CONNECTION_FILES;
}

export function entityConnectionSubpathAt(
  bucket: number,
  buckets = ENTITY_CONNECTION_FILES
): string {
  if (!Number.isInteger(bucket) || bucket < 0 || bucket >= buckets) {
    throw new SpicyEntitiesClientError(
      `Invalid entity connection bucket ${String(bucket)} (expected integer in [0, ${buckets - 1}])`,
      'integrity'
    );
  }
  const shard = bucket.toString(16).padStart(4, '0');
  return `${shard.slice(0, 2)}/${shard}`;
}

export function entityConnectionSubpathOf(
  entityId: string,
  buckets = ENTITY_CONNECTION_FILES
): string {
  const shard = shardOf(entityId, buckets);
  return `${shard.slice(0, 2)}/${shard}`;
}

export function resolveEntityConnectionBucketTarget(
  config: EntityShardsConfig,
  bucket: number
): EntityShardTarget {
  const subpath = entityConnectionSubpathAt(bucket, connectionBucketCountOf(config));
  if (config.mode === 'remote') {
    return {
      kind: 'remote',
      url: `${config.baseUrl}/${config.connectionsPrefix}/${subpath}.json.gz`,
    };
  }
  return { kind: 'local', path: `${DEFAULT_CONNECTIONS_PREFIX}/${subpath}` };
}

export function resolveEntityConnectionTarget(
  config: EntityShardsConfig,
  entityId: string
): EntityShardTarget {
  const subpath = entityConnectionSubpathOf(entityId, connectionBucketCountOf(config));
  if (config.mode === 'remote') {
    return {
      kind: 'remote',
      url: `${config.baseUrl}/${config.connectionsPrefix}/${subpath}.json.gz`,
    };
  }
  return { kind: 'local', path: `${DEFAULT_CONNECTIONS_PREFIX}/${subpath}` };
}

export function resolveEntityNameTarget(
  config: EntityShardsConfig,
  shardKey: string
): EntityShardTarget {
  const cleanKey = validateRelativePath(shardKey, 'entity-names shard');
  if (config.mode === 'remote') {
    return {
      kind: 'remote',
      url: `${config.baseUrl}/${config.namesPrefix}/${cleanKey}.json.gz`,
    };
  }
  return { kind: 'local', path: `${DEFAULT_NAMES_PREFIX}/${cleanKey}` };
}
