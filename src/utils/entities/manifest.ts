import { checkGraphAccess } from './graphRequest.ts';
import { ALLOWED_DDK_HOSTS, SPICYENTITIES_PUBLICATION_URL } from '../../config/catalogUrls.ts';
import {
  FORBIDDEN_INTERNAL_TABLES,
  FORBIDDEN_TABLE_PREFIXES,
  RELATIONSHIP_FAMILY_IDS,
  VALID_CONTROL_STATUSES,
} from '../../data/spicyEntitiesMeta.ts';
import type {
  ActiveCsrArtifactsPin,
  ClientRequestOptions,
  ControlStatus,
  CsrSlimArtifactsPin,
  DerivedUltimateController,
  DerivedUltimateControllersPin,
  FamilyCsrShardPin,
  PublicationArtifactPin,
  PublicationDerivedTables,
  PublicationGraphArtifacts,
  PublicationPartPin,
  PublicationPowerDiffPointer,
  PublicationTablePin,
  PublicationV2Manifest,
  RelationshipFamily,
} from '../../types/spicyEntities.ts';
import { parseSiteShardsSection } from './shardConfig.ts';
import {
  assertSameOriginUrl,
  fetchStrictJson,
  HEX64_RE,
  isAllowedProtocol,
  isFiniteNumber,
  isNonNegSafeInt,
  isPlainRecord,
  isPosSafeInt,
  isValidEntityId,
  MAX_MANIFEST_BYTES,
  SpicyEntitiesClientError,
  validateRelativePath,
} from './transport.ts';

function isForbiddenTableName(name: string): boolean {
  const low = name.trim().toLowerCase();
  const alt = low.replace(/-/g, '_');
  if (FORBIDDEN_INTERNAL_TABLES.has(low) || FORBIDDEN_INTERNAL_TABLES.has(alt)) return true;
  return FORBIDDEN_TABLE_PREFIXES.some((pref) => low.startsWith(pref) || alt.startsWith(pref));
}

function parseArtifactPin(
  raw: unknown,
  label: string,
  baseUrl: string,
  expectedOrigin: string,
  allowLocalHttp: boolean
): PublicationArtifactPin {
  if (!isPlainRecord(raw)) {
    throw new SpicyEntitiesClientError(`${label}: expected artifact object`);
  }
  const relPath = validateRelativePath(raw.path, `${label}.path`);
  const sha = raw.sha256;
  if (typeof sha !== 'string' || !HEX64_RE.test(sha)) {
    throw new SpicyEntitiesClientError(`${label}: invalid sha256`);
  }
  if (!isPosSafeInt(raw.bytes)) {
    throw new SpicyEntitiesClientError(`${label}: invalid byte count (${String(raw.bytes)})`);
  }
  if (!isNonNegSafeInt(raw.rows)) {
    throw new SpicyEntitiesClientError(`${label}: invalid row count (${String(raw.rows)})`);
  }
  const resolvedUrl =
    raw.url !== undefined
      ? assertSameOriginUrl(raw.url, expectedOrigin, `${label}.url`, allowLocalHttp)
      : assertSameOriginUrl(
          `${baseUrl.replace(/\/+$/, '')}/${relPath}`,
          expectedOrigin,
          `${label}.url`,
          allowLocalHttp
        );

  return { path: relPath, url: resolvedUrl, sha256: sha, bytes: raw.bytes, rows: raw.rows };
}

function parseTablePin(
  tableName: string,
  raw: unknown,
  baseUrl: string,
  expectedOrigin: string,
  allowLocalHttp: boolean
): PublicationTablePin {
  if (!isPlainRecord(raw)) {
    throw new SpicyEntitiesClientError(`tables.${tableName}: expected object`);
  }
  if (raw.audience !== 'publishable') {
    throw new SpicyEntitiesClientError(
      `Fail-closed privacy refusal: table "${tableName}" has audience=${String(raw.audience)}`
    );
  }
  if (!isNonNegSafeInt(raw.rows)) {
    throw new SpicyEntitiesClientError(`tables.${tableName}: invalid rows (${String(raw.rows)})`);
  }
  if (!isPosSafeInt(raw.bytes)) {
    throw new SpicyEntitiesClientError(`tables.${tableName}: invalid bytes (${String(raw.bytes)})`);
  }
  const rawPartitionKeys = raw.partitionKeys ?? [];
  if (!Array.isArray(rawPartitionKeys) || !rawPartitionKeys.every((k) => typeof k === 'string')) {
    throw new SpicyEntitiesClientError(
      `tables.${tableName}: partitionKeys must be an array of strings`
    );
  }
  const partitionKeys = [...rawPartitionKeys];
  if (new Set(partitionKeys).size !== partitionKeys.length) {
    throw new SpicyEntitiesClientError(`tables.${tableName}: duplicate key in partitionKeys`);
  }
  if (!Array.isArray(raw.parts) || raw.parts.length === 0) {
    throw new SpicyEntitiesClientError(`tables.${tableName}: must declare non-empty parts[]`);
  }

  const seenPartIds = new Set<string>();
  const seenPaths = new Set<string>();
  const parts: PublicationPartPin[] = [];
  let sumRows = 0;
  let sumBytes = 0;

  for (let i = 0; i < raw.parts.length; i++) {
    const rawPart = raw.parts[i];
    if (!isPlainRecord(rawPart)) {
      throw new SpicyEntitiesClientError(`tables.${tableName}.parts[${i}]: expected object`);
    }
    const partId = rawPart.partId;
    if (typeof partId !== 'string' || !partId.trim()) {
      throw new SpicyEntitiesClientError(`tables.${tableName}.parts[${i}]: missing partId`);
    }
    if (seenPartIds.has(partId)) {
      throw new SpicyEntitiesClientError(`tables.${tableName}: duplicate partId "${partId}"`);
    }
    seenPartIds.add(partId);

    const pin = parseArtifactPin(
      rawPart,
      `tables.${tableName}.parts[${i}]`,
      baseUrl,
      expectedOrigin,
      allowLocalHttp
    );
    if (seenPaths.has(pin.path)) {
      throw new SpicyEntitiesClientError(`tables.${tableName}: duplicate part path "${pin.path}"`);
    }
    seenPaths.add(pin.path);

    const rawPvals = rawPart.partitionValues ?? {};
    if (!isPlainRecord(rawPvals)) {
      throw new SpicyEntitiesClientError(
        `tables.${tableName}.parts[${i}]: partitionValues must be an object`
      );
    }
    const partitionValues: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawPvals)) partitionValues[k] = String(v);
    if (partitionKeys.length > 0) {
      const keys = Object.keys(partitionValues);
      if (
        keys.length !== partitionKeys.length ||
        !partitionKeys.every((k) => Object.hasOwn(partitionValues, k))
      ) {
        throw new SpicyEntitiesClientError(
          `tables.${tableName}.parts[${i}]: partitionValues keys do not match partitionKeys`
        );
      }
    }

    sumRows += pin.rows;
    sumBytes += pin.bytes;
    parts.push({ ...pin, partId, partitionValues });
  }

  if (sumRows !== raw.rows) {
    throw new SpicyEntitiesClientError(
      `tables.${tableName}: part row sum (${sumRows}) !== table rows (${raw.rows})`
    );
  }
  if (sumBytes !== raw.bytes) {
    throw new SpicyEntitiesClientError(
      `tables.${tableName}: part byte sum (${sumBytes}) !== table bytes (${raw.bytes})`
    );
  }

  return { tableName, audience: 'publishable', rows: raw.rows, bytes: raw.bytes, partitionKeys, parts };
}

function parseCsrSlimSection(
  rawSlim: unknown,
  baseUrl: string,
  origin: string,
  allowLocalHttp: boolean
): CsrSlimArtifactsPin {
  if (!isPlainRecord(rawSlim)) {
    throw new SpicyEntitiesClientError('graphArtifacts.slim must be an object');
  }
  if (rawSlim.audience !== undefined && rawSlim.audience !== 'publishable') {
    throw new SpicyEntitiesClientError(
      `Fail-closed privacy refusal: graphArtifacts.slim.audience=${String(rawSlim.audience)}`,
      'security'
    );
  }
  const artifact = parseArtifactPin(
    rawSlim.artifact ?? rawSlim,
    'graphArtifacts.slim.artifact',
    baseUrl,
    origin,
    allowLocalHttp
  );
  const nodeIdShardsPrefix =
    typeof rawSlim.nodeIdShardsPrefix === 'string' && rawSlim.nodeIdShardsPrefix.trim()
      ? validateRelativePath(rawSlim.nodeIdShardsPrefix.trim(), 'graphArtifacts.slim.nodeIdShardsPrefix')
      : undefined;
  let familyCodes: Record<string, RelationshipFamily> | undefined;
  if (rawSlim.familyCodes !== undefined) {
    if (!isPlainRecord(rawSlim.familyCodes)) {
      throw new SpicyEntitiesClientError('graphArtifacts.slim.familyCodes must be an object');
    }
    familyCodes = {};
    for (const [code, fam] of Object.entries(rawSlim.familyCodes)) {
      if (!/^\d+$/.test(code) || typeof fam !== 'string' || !RELATIONSHIP_FAMILY_IDS.has(fam as RelationshipFamily)) {
        throw new SpicyEntitiesClientError(`Invalid graphArtifacts.slim.familyCodes entry "${code}"`);
      }
      familyCodes[code] = fam as RelationshipFamily;
    }
  }
  return {
    artifact,
    ...(nodeIdShardsPrefix ? { nodeIdShardsPrefix } : {}),
    ...(familyCodes ? { familyCodes } : {}),
  };
}

function parseGraphApiUrl(rawUrl: unknown, allowLocalHttp: boolean): string | undefined {
  if (rawUrl === undefined) return undefined;
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new SpicyEntitiesClientError('graphArtifacts.graphApiUrl must be a non-empty string');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    // Expected: convert malformed URL into SpicyEntitiesClientError.
    throw new SpicyEntitiesClientError(`graphArtifacts.graphApiUrl: malformed URL "${rawUrl}"`);
  }
  if (!isAllowedProtocol(parsed, allowLocalHttp) || parsed.username || parsed.password) {
    throw new SpicyEntitiesClientError('graphArtifacts.graphApiUrl must use HTTPS without credentials', 'security');
  }
  const isLoopback =
    allowLocalHttp &&
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
  if (!isLoopback && !ALLOWED_DDK_HOSTS.has(parsed.hostname)) {
    throw new SpicyEntitiesClientError(
      `graphArtifacts.graphApiUrl host "${parsed.hostname}" is not allowlisted`,
      'security'
    );
  }
  return parsed.href;
}

function parseGraphArtifactsSection(
  rawGa: unknown,
  baseUrl: string,
  origin: string,
  allowLocalHttp: boolean
): PublicationGraphArtifacts {
  if (!isPlainRecord(rawGa)) {
    throw new SpicyEntitiesClientError('graphArtifacts must be an object');
  }
  if (rawGa.audience !== 'publishable') {
    throw new SpicyEntitiesClientError(
      `Fail-closed privacy refusal: graphArtifacts.audience=${String(rawGa.audience)}`
    );
  }
  const topology = parseArtifactPin(rawGa.topology, 'graphArtifacts.topology', baseUrl, origin, allowLocalHttp);
  const nodes = parseArtifactPin(rawGa.nodes, 'graphArtifacts.nodes', baseUrl, origin, allowLocalHttp);
  let active: ActiveCsrArtifactsPin | undefined;
  if (rawGa.active !== undefined) {
    if (!isPlainRecord(rawGa.active)) {
      throw new SpicyEntitiesClientError('graphArtifacts.active must be an object');
    }
    const allowedActiveKeys = new Set(['audience', 'topology', 'nodes']);
    for (const key of Object.keys(rawGa.active)) {
      if (!allowedActiveKeys.has(key)) {
        throw new SpicyEntitiesClientError(`Disallowed graphArtifacts.active key "${key}"`, 'validation');
      }
    }
    if (rawGa.active.audience !== undefined && rawGa.active.audience !== 'publishable') {
      throw new SpicyEntitiesClientError(
        `Fail-closed privacy refusal: graphArtifacts.active.audience=${String(rawGa.active.audience)}`,
        'security'
      );
    }
    active = {
      topology: parseArtifactPin(
        rawGa.active.topology,
        'graphArtifacts.active.topology',
        baseUrl,
        origin,
        allowLocalHttp
      ),
      nodes: parseArtifactPin(
        rawGa.active.nodes,
        'graphArtifacts.active.nodes',
        baseUrl,
        origin,
        allowLocalHttp
      ),
    };
  }
  const slim =
    rawGa.slim !== undefined
      ? parseCsrSlimSection(rawGa.slim, baseUrl, origin, allowLocalHttp)
      : undefined;
  const graphApiUrl = parseGraphApiUrl(rawGa.graphApiUrl, allowLocalHttp);
  const familyShards: Partial<Record<RelationshipFamily, FamilyCsrShardPin>> = {};

  if (rawGa.familyShards !== undefined) {
    if (!isPlainRecord(rawGa.familyShards)) {
      throw new SpicyEntitiesClientError('graphArtifacts.familyShards must be an object');
    }
    for (const [famKey, famRaw] of Object.entries(rawGa.familyShards)) {
      if (!RELATIONSHIP_FAMILY_IDS.has(famKey as RelationshipFamily)) {
        throw new SpicyEntitiesClientError(`Unknown relationship family shard "${famKey}"`);
      }
      const fam = famKey as RelationshipFamily;
      if (!isPlainRecord(famRaw)) {
        throw new SpicyEntitiesClientError(`graphArtifacts.familyShards.${fam}: expected object`);
      }
      if (famRaw.audience !== undefined && famRaw.audience !== 'publishable') {
        throw new SpicyEntitiesClientError(
          `Fail-closed privacy refusal: familyShards.${fam}.audience=${String(famRaw.audience)}`
        );
      }
      const topoPin =
        famRaw.topology !== undefined
          ? parseArtifactPin(famRaw.topology, `graphArtifacts.familyShards.${fam}.topology`, baseUrl, origin, allowLocalHttp)
          : parseArtifactPin(famRaw, `graphArtifacts.familyShards.${fam}`, baseUrl, origin, allowLocalHttp);
      const nodesPin =
        famRaw.nodes !== undefined
          ? parseArtifactPin(famRaw.nodes, `graphArtifacts.familyShards.${fam}.nodes`, baseUrl, origin, allowLocalHttp)
          : undefined;
      familyShards[fam] = { family: fam, topology: topoPin, nodes: nodesPin };
    }
  }
  return {
    audience: 'publishable',
    topology,
    nodes,
    ...(active ? { active } : {}),
    ...(slim ? { slim } : {}),
    ...(graphApiUrl ? { graphApiUrl } : {}),
    familyShards,
  };
}

function parseDerivedTablesSection(
  rawDt: unknown,
  baseUrl: string,
  origin: string,
  allowLocalHttp: boolean
): PublicationDerivedTables {
  if (!isPlainRecord(rawDt)) {
    throw new SpicyEntitiesClientError('derivedTables must be an object');
  }
  if (rawDt.audience !== 'publishable') {
    throw new SpicyEntitiesClientError(
      `Fail-closed privacy refusal: derivedTables.audience=${String(rawDt.audience)}`
    );
  }
  const allowedKeys = new Set(['audience', 'ultimate_controllers']);
  for (const key of Object.keys(rawDt)) {
    if (!allowedKeys.has(key)) {
      throw new SpicyEntitiesClientError(`Disallowed derivedTables key "${key}"`);
    }
  }
  let ultimate_controllers: DerivedUltimateControllersPin | undefined;
  if (rawDt.ultimate_controllers !== undefined) {
    const rawUc = rawDt.ultimate_controllers;
    if (!isPlainRecord(rawUc)) {
      throw new SpicyEntitiesClientError('derivedTables.ultimate_controllers must be an object');
    }
    if (rawUc.assertionBasis !== 'derived') {
      throw new SpicyEntitiesClientError(
        `derivedTables.ultimate_controllers.assertionBasis must be "derived" (got ${String(rawUc.assertionBasis)})`
      );
    }
    if (typeof rawUc.methodVersion !== 'string' || !rawUc.methodVersion.trim()) {
      throw new SpicyEntitiesClientError('derivedTables.ultimate_controllers missing methodVersion');
    }
    const pin = parseArtifactPin(rawUc, 'derivedTables.ultimate_controllers', baseUrl, origin, allowLocalHttp);
    ultimate_controllers = { ...pin, assertionBasis: 'derived', methodVersion: rawUc.methodVersion.trim() };
  }
  return { audience: 'publishable', ultimate_controllers };
}

function parsePowerDiffSection(
  rawPd: unknown,
  baseUrl: string,
  origin: string,
  allowLocalHttp: boolean
): PublicationPowerDiffPointer {
  if (!isPlainRecord(rawPd)) {
    throw new SpicyEntitiesClientError('powerDiff must be an object');
  }
  if (rawPd.audience !== undefined && rawPd.audience !== 'publishable') {
    throw new SpicyEntitiesClientError(
      `Fail-closed privacy refusal: powerDiff.audience=${String(rawPd.audience)}`
    );
  }
  let indexUrl: string | undefined;
  let indexSha256: string | undefined;
  if (isPlainRecord(rawPd.index)) {
    if (rawPd.index.sha256 !== undefined) {
      if (typeof rawPd.index.sha256 !== 'string' || !HEX64_RE.test(rawPd.index.sha256)) {
        throw new SpicyEntitiesClientError('powerDiff.index.sha256 is invalid');
      }
      indexSha256 = rawPd.index.sha256;
    }
    const p = rawPd.index.path ? validateRelativePath(rawPd.index.path, 'powerDiff.index.path') : undefined;
    indexUrl =
      rawPd.index.url !== undefined
        ? assertSameOriginUrl(rawPd.index.url, origin, 'powerDiff.index.url', allowLocalHttp)
        : p
          ? assertSameOriginUrl(`${baseUrl}/${p}`, origin, 'powerDiff.index.url', allowLocalHttp)
          : undefined;
  } else if (typeof rawPd.indexUrl === 'string') {
    indexUrl = assertSameOriginUrl(rawPd.indexUrl, origin, 'powerDiff.indexUrl', allowLocalHttp);
  }

  let latestUrl: string | undefined;
  let latestSha256: string | undefined;
  let latestBytes: number | undefined;
  if (isPlainRecord(rawPd.latest)) {
    const p = rawPd.latest.path ? validateRelativePath(rawPd.latest.path, 'powerDiff.latest.path') : undefined;
    latestUrl =
      rawPd.latest.url !== undefined
        ? assertSameOriginUrl(rawPd.latest.url, origin, 'powerDiff.latest.url', allowLocalHttp)
        : p
          ? assertSameOriginUrl(`${baseUrl}/${p}`, origin, 'powerDiff.latest.url', allowLocalHttp)
          : undefined;
    if (rawPd.latest.sha256 !== undefined) {
      if (typeof rawPd.latest.sha256 !== 'string' || !HEX64_RE.test(rawPd.latest.sha256)) {
        throw new SpicyEntitiesClientError('powerDiff.latest.sha256 is invalid');
      }
      latestSha256 = rawPd.latest.sha256;
    }
    if (rawPd.latest.bytes !== undefined) {
      if (!isPosSafeInt(rawPd.latest.bytes) || rawPd.latest.bytes > MAX_MANIFEST_BYTES) {
        throw new SpicyEntitiesClientError('powerDiff.latest.bytes is invalid or exceeds limit');
      }
      latestBytes = rawPd.latest.bytes;
    }
  }
  return { audience: 'publishable', indexUrl, indexSha256, latestUrl, latestSha256, latestBytes };
}

/**
 * Parse and fail-closed validate a `spicyentities.publication.v2` manifest.
 */
export function parsePublicationV2(
  raw: unknown,
  manifestUrl: string,
  options: { allowLocalHttp?: boolean } = {}
): PublicationV2Manifest {
  const allowLocalHttp = options.allowLocalHttp ?? false;
  let parsedManifestUrl: URL;
  try {
    parsedManifestUrl = new URL(manifestUrl);
  } catch {
    // Expected: convert malformed URL into SpicyEntitiesClientError.
    throw new SpicyEntitiesClientError(`Invalid manifest URL: "${manifestUrl}"`);
  }
  if (!isAllowedProtocol(parsedManifestUrl, allowLocalHttp)) {
    throw new SpicyEntitiesClientError(`Manifest URL must use HTTPS (${parsedManifestUrl.protocol})`);
  }
  const origin = parsedManifestUrl.origin;

  if (!isPlainRecord(raw)) {
    throw new SpicyEntitiesClientError('publication.v2.json must be a JSON object');
  }
  checkGraphAccess(raw);
  if (isPlainRecord(raw.graphArtifacts)) checkGraphAccess(raw.graphArtifacts);
  if (raw.schemaVersion !== 'spicyentities.publication.v2') {
    throw new SpicyEntitiesClientError(
      `Unsupported schemaVersion "${String(raw.schemaVersion)}"; expected "spicyentities.publication.v2"`
    );
  }
  if (!isPlainRecord(raw.privacyAudit) || raw.privacyAudit.passed !== true) {
    throw new SpicyEntitiesClientError(
      'Fail-closed privacy refusal: publication.v2.json requires privacyAudit.passed === true'
    );
  }
  if (typeof raw.releaseId !== 'string' || !raw.releaseId.trim()) {
    throw new SpicyEntitiesClientError('publication.v2.json missing valid releaseId');
  }
  if (typeof raw.lockSha256 !== 'string' || !HEX64_RE.test(raw.lockSha256)) {
    throw new SpicyEntitiesClientError('publication.v2.json has invalid lockSha256');
  }
  if (typeof raw.publishedAt !== 'string' || !raw.publishedAt.trim()) {
    throw new SpicyEntitiesClientError('publication.v2.json missing valid publishedAt');
  }

  const defaultBase = new URL('./', parsedManifestUrl).href.replace(/\/+$/, '');
  const baseUrl =
    raw.baseUrl !== undefined
      ? assertSameOriginUrl(raw.baseUrl, origin, 'baseUrl', allowLocalHttp).replace(/\/+$/, '')
      : defaultBase;

  if (!isPlainRecord(raw.tables) || Object.keys(raw.tables).length === 0) {
    throw new SpicyEntitiesClientError('publication.v2.json missing non-empty tables mapping');
  }

  const tables: Record<string, PublicationTablePin> = {};
  for (const [name, entry] of Object.entries(raw.tables)) {
    if (isForbiddenTableName(name)) {
      throw new SpicyEntitiesClientError(
        `Fail-closed privacy refusal: forbidden internal table "${name}" in publication.v2.json`
      );
    }
    tables[name] = parseTablePin(name, entry, baseUrl, origin, allowLocalHttp);
  }

  return {
    schemaVersion: 'spicyentities.publication.v2',
    releaseId: raw.releaseId.trim(),
    lockSha256: raw.lockSha256,
    publishedAt: raw.publishedAt.trim(),
    origin,
    baseUrl,
    statutoryNotice:
      typeof raw.statutoryNotice === 'string' && raw.statutoryNotice.trim()
        ? raw.statutoryNotice.trim()
        : 'Public publishable SpicyEntities release. Excludes private individuals, campaign contribution edges, and financial disclosures.',
    ...(isPlainRecord(raw.coverageLedger) && typeof raw.coverageLedger.sha256 === 'string' && HEX64_RE.test(raw.coverageLedger.sha256)
      ? { coverageLedger: { url: assertSameOriginUrl(raw.coverageLedger.url, origin, 'coverage ledger', allowLocalHttp), sha256: raw.coverageLedger.sha256 } }
      : {}),
    ...(isPlainRecord(raw.attr_groups) ? { attrGroups: Object.fromEntries(Object.entries(raw.attr_groups)
      .filter((entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].every((id) => typeof id === 'string'))) } : {}),
    privacyAudit: raw.privacyAudit as { passed: true; [key: string]: unknown },
    tables,
    searchEntities:
      raw.searchEntities !== undefined
        ? parseTablePin('searchEntities', raw.searchEntities, baseUrl, origin, allowLocalHttp)
        : undefined,
    graphArtifacts:
      raw.graphArtifacts !== undefined
        ? parseGraphArtifactsSection(raw.graphArtifacts, baseUrl, origin, allowLocalHttp)
        : undefined,
    derivedTables:
      raw.derivedTables !== undefined
        ? parseDerivedTablesSection(raw.derivedTables, baseUrl, origin, allowLocalHttp)
        : undefined,
    powerDiff:
      raw.powerDiff !== undefined
        ? parsePowerDiffSection(raw.powerDiff, baseUrl, origin, allowLocalHttp)
        : undefined,
    siteShards:
      raw.siteShards !== undefined
        ? parseSiteShardsSection(raw.siteShards, baseUrl, origin, allowLocalHttp, raw.releaseId.trim())
        : undefined,
  };
}

export async function fetchPublicationV2(
  manifestUrl = SPICYENTITIES_PUBLICATION_URL,
  options: ClientRequestOptions = {}
): Promise<PublicationV2Manifest> {
  const allowLocalHttp = options.allowLocalHttp ?? false;
  let parsed: URL;
  try {
    parsed = new URL(manifestUrl);
  } catch {
    // Expected: convert malformed URL into SpicyEntitiesClientError.
    throw new SpicyEntitiesClientError(`Invalid publication URL: "${manifestUrl}"`);
  }
  const raw = await fetchStrictJson(manifestUrl, {
    fetchImpl: options.fetchImpl,
    signal: options.signal,
    maxBytes: MAX_MANIFEST_BYTES,
    expectedOrigin: parsed.origin,
    allowLocalHttp,
    label: 'publication.v2.json',
  });
  return parsePublicationV2(raw, manifestUrl, { allowLocalHttp });
}

function toStringArrayStrict(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) {
    throw new SpicyEntitiesClientError(`${label}: expected array of strings`);
  }
  return value.map((item, idx) => {
    if (typeof item !== 'string' || !item.trim()) {
      throw new SpicyEntitiesClientError(`${label}[${idx}]: expected non-empty string`);
    }
    return item.trim();
  });
}

/**
 * Validate and extract a single `derived_ultimate_controllers.parquet` row fail-closed.
 */
export function parseDerivedUltimateControllerRow(
  row: Record<string, unknown>,
  expectedSubjectId: string
): Omit<DerivedUltimateController, 'ultimateControllerName' | 'conduitNames'> {
  if (row.assertion_basis !== 'derived') {
    throw new SpicyEntitiesClientError(
      `Fail-closed derived-table violation: expected assertion_basis="derived", got "${String(row.assertion_basis)}"`,
      'integrity'
    );
  }
  if (row.audience !== 'publishable') {
    throw new SpicyEntitiesClientError(
      `Fail-closed privacy refusal: derived_ultimate_controllers row has audience="${String(row.audience)}"`,
      'security'
    );
  }
  const subjectEntityId = String(row.subject_entity_id ?? '').trim();
  if (!isValidEntityId(subjectEntityId) || subjectEntityId !== expectedSubjectId) {
    throw new SpicyEntitiesClientError(
      `Invalid subject_entity_id in derived_ultimate_controllers: "${subjectEntityId}"`,
      'integrity'
    );
  }
  const ucRaw = row.ultimate_controller_entity_id;
  const ultimateControllerEntityId = ucRaw == null || ucRaw === '' ? null : String(ucRaw).trim();
  if (ultimateControllerEntityId !== null) {
    if (!isValidEntityId(ultimateControllerEntityId)) {
      throw new SpicyEntitiesClientError(
        `Invalid ultimate_controller_entity_id: "${ultimateControllerEntityId}"`,
        'integrity'
      );
    }
    if (ultimateControllerEntityId === subjectEntityId) {
      throw new SpicyEntitiesClientError(
        'Invalid self-controller row in derived_ultimate_controllers',
        'integrity'
      );
    }
  }
  if (typeof row.method_version !== 'string' || !row.method_version.trim()) {
    throw new SpicyEntitiesClientError(
      'Fail-closed derived-table violation: derived_ultimate_controllers row is missing method_version',
      'integrity'
    );
  }
  const alphaThreshold = row.alpha_threshold;
  if (!isFiniteNumber(alphaThreshold) || alphaThreshold <= 0 || alphaThreshold > 1) {
    throw new SpicyEntitiesClientError(`Invalid alpha_threshold: ${String(alphaThreshold)}`, 'integrity');
  }
  const share = row.integrated_ownership_share;
  if (!isFiniteNumber(share) || share < 0 || share > 1.000001) {
    throw new SpicyEntitiesClientError(`Invalid integrated_ownership_share: ${String(share)}`, 'integrity');
  }
  const status = String(row.control_status ?? '') as ControlStatus;
  if (!VALID_CONTROL_STATUSES.has(status)) {
    throw new SpicyEntitiesClientError(`Invalid control_status: "${status}"`, 'integrity');
  }
  const hopCountRaw = typeof row.hop_count === 'bigint' ? Number(row.hop_count) : row.hop_count;
  if (!isNonNegSafeInt(hopCountRaw)) {
    throw new SpicyEntitiesClientError(`Invalid hop_count: ${String(row.hop_count)}`, 'integrity');
  }
  const conduitEntityIds = toStringArrayStrict(row.conduit_entity_ids ?? [], 'conduit_entity_ids');
  for (const cid of conduitEntityIds) {
    if (!isValidEntityId(cid) || cid === subjectEntityId) {
      throw new SpicyEntitiesClientError(`Invalid conduit_entity_id: "${cid}"`, 'integrity');
    }
  }
  const supportingRelationshipKeys = toStringArrayStrict(
    row.supporting_relationship_keys ?? [],
    'supporting_relationship_keys'
  );
  if (ultimateControllerEntityId !== null && supportingRelationshipKeys.length === 0) {
    throw new SpicyEntitiesClientError(
      'Resolved derived ultimate controller is missing supporting_relationship_keys',
      'integrity'
    );
  }

  return {
    subjectEntityId,
    ultimateControllerEntityId,
    assertionBasis: 'derived',
    methodVersion: row.method_version.trim(),
    alphaThreshold,
    integratedOwnershipShare: Math.min(1, share),
    controlStatus: status,
    hopCount: hopCountRaw,
    crossedCycleScc: Boolean(row.crossed_cycle_scc),
    weightsNormalized: Boolean(row.weights_normalized),
    conduitEntityIds,
    supportingRelationshipKeys,
    asOf: row.as_of == null ? null : String(row.as_of),
    audience: 'publishable',
  };
}
