import { containsLead, safeRecordTree } from './publicRecords.ts';
import { SPICYENTITIES_POWER_DIFF_INDEX_URL } from '../../config/catalogUrls.ts';
import type {
  ClientRequestOptions,
  PowerDiffIndex,
  PowerDiffIndexEntry,
  PowerDiffSplitItem,
  PowerDiffV1,
  PublicationPowerDiffPointer,
} from '../../types/spicyEntities.ts';
import {
  assertSameOriginUrl,
  fetchStrictJson,
  HEX64_RE,
  isNonNegSafeInt,
  isPlainRecord,
  isPosSafeInt,
  MAX_MANIFEST_BYTES,
  SpicyEntitiesClientError,
  validateRelativePath,
} from './transport.ts';

function parseReleaseIdField(
  item: Record<string, unknown>,
  snakeKey: string,
  camelKey: string,
  label: string
): string {
  const hasSnake = item[snakeKey] !== undefined;
  const hasCamel = item[camelKey] !== undefined;
  let snakeVal: string | undefined;
  let camelVal: string | undefined;

  if (hasSnake) {
    if (typeof item[snakeKey] !== 'string' || !item[snakeKey].trim()) {
      throw new SpicyEntitiesClientError(`${label}: invalid ${snakeKey}`);
    }
    snakeVal = item[snakeKey].trim();
  }
  if (hasCamel) {
    if (typeof item[camelKey] !== 'string' || !item[camelKey].trim()) {
      throw new SpicyEntitiesClientError(`${label}: invalid ${camelKey}`);
    }
    camelVal = item[camelKey].trim();
  }
  if (snakeVal !== undefined && camelVal !== undefined && snakeVal !== camelVal) {
    throw new SpicyEntitiesClientError(`${label}: conflicting ${snakeKey} and ${camelKey}`);
  }
  const resolved = snakeVal ?? camelVal;
  if (!resolved) {
    throw new SpicyEntitiesClientError(`${label}: missing prev/curr release ID`);
  }
  return resolved;
}

function parsePowerDiffIndexEntry(
  item: unknown,
  label: string,
  origin: string,
  baseDir: string,
  allowLocalHttp: boolean
): PowerDiffIndexEntry {
  if (!isPlainRecord(item)) {
    throw new SpicyEntitiesClientError(`${label}: expected object`);
  }
  const prevReleaseId = parseReleaseIdField(item, 'prev_release_id', 'prevReleaseId', label);
  const currReleaseId = parseReleaseIdField(item, 'curr_release_id', 'currReleaseId', label);
  let resolvedUrl: string;
  if (item.url !== undefined) {
    resolvedUrl = assertSameOriginUrl(item.url, origin, `${label}.url`, allowLocalHttp);
  } else {
    const relPath =
      item.path !== undefined
        ? validateRelativePath(item.path, `${label}.path`)
        : validateRelativePath(`${prevReleaseId}__to__${currReleaseId}.v1.json`, `${label}.path`);
    resolvedUrl = assertSameOriginUrl(`${baseDir}/${relPath}`, origin, `${label}.url`, allowLocalHttp);
  }
  let sha256: string | undefined;
  if (item.sha256 !== undefined) {
    if (typeof item.sha256 !== 'string' || !HEX64_RE.test(item.sha256)) {
      throw new SpicyEntitiesClientError(`${label}: invalid sha256`);
    }
    sha256 = item.sha256;
  }
  let bytes: number | undefined;
  if (item.bytes !== undefined) {
    if (!isPosSafeInt(item.bytes) || item.bytes > MAX_MANIFEST_BYTES) {
      throw new SpicyEntitiesClientError(`${label}: invalid bytes`);
    }
    bytes = item.bytes;
  }
  return {
    prevReleaseId,
    currReleaseId,
    diffId: typeof item.diff_id === 'string' ? item.diff_id : undefined,
    publishedAt:
      typeof item.published_at === 'string'
        ? item.published_at
        : typeof item.publishedAt === 'string'
          ? item.publishedAt
          : undefined,
    url: resolvedUrl,
    sha256,
    bytes,
  };
}

export function parsePowerDiffIndex(
  raw: unknown,
  indexUrl: string,
  options: { allowLocalHttp?: boolean } = {}
): PowerDiffIndex {
  const allowLocalHttp = options.allowLocalHttp ?? false;
  const parsedUrl = new URL(indexUrl);
  const origin = parsedUrl.origin;
  const baseDir = new URL('./', parsedUrl).href.replace(/\/+$/, '');

  if (!isPlainRecord(raw)) {
    throw new SpicyEntitiesClientError('power_diff/index.json must be a JSON object');
  }
  if (raw.audience !== undefined && raw.audience !== 'publishable') {
    throw new SpicyEntitiesClientError(
      `Fail-closed privacy refusal: power_diff/index.json audience=${String(raw.audience)}`
    );
  }
  for (const listKey of ['diffs', 'entries', 'releases'] as const) {
    if (raw[listKey] !== undefined && !Array.isArray(raw[listKey])) {
      throw new SpicyEntitiesClientError(`power_diff/index.json.${listKey} must be an array`);
    }
  }
  const rawEntries = (raw.diffs ?? raw.entries ?? raw.releases) as unknown[] | undefined;
  if (raw.latest !== undefined && !isPlainRecord(raw.latest)) {
    throw new SpicyEntitiesClientError('power_diff/index.json.latest must be an object');
  }
  if (rawEntries === undefined && raw.latest === undefined) {
    throw new SpicyEntitiesClientError('power_diff/index.json missing entries/diffs array');
  }

  const entries: PowerDiffIndexEntry[] = [];
  const seen = new Set<string>();
  const appendUnique = (entry: PowerDiffIndexEntry) => {
    const key = `${entry.prevReleaseId}\0${entry.currReleaseId}\0${entry.url}`;
    if (!seen.has(key)) {
      seen.add(key);
      entries.push(entry);
    }
  };

  if (raw.latest !== undefined) {
    appendUnique(
      parsePowerDiffIndexEntry(raw.latest, 'power_diff/index.json.latest', origin, baseDir, allowLocalHttp)
    );
  }
  if (rawEntries !== undefined) {
    for (let i = 0; i < rawEntries.length; i++) {
      appendUnique(
        parsePowerDiffIndexEntry(rawEntries[i], `power_diff/index.json[${i}]`, origin, baseDir, allowLocalHttp)
      );
    }
  }

  return {
    schemaVersion:
      typeof raw.schema_version === 'string' ? raw.schema_version : 'spicyentities.power_diff_index.v1',
    entries,
  };
}

function parseNonEmptyStringArray(raw: unknown, label: string): string[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new SpicyEntitiesClientError(`${label} must be a non-empty array of strings`);
  }
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const val = raw[i];
    if (typeof val !== 'string' || !val.trim()) {
      throw new SpicyEntitiesClientError(`${label}[${i}] must be a non-empty string`);
    }
    out.push(val.trim());
  }
  return out;
}

function resolveSplitEntityId(item: Record<string, unknown>, prefix: string): string {
  let canonicalId: string | undefined;
  let legacyId: string | undefined;
  if (item.entity_id !== undefined) {
    if (typeof item.entity_id !== 'string' || !item.entity_id.trim()) {
      throw new SpicyEntitiesClientError(`${prefix} is invalid: entity_id must be a non-empty string`);
    }
    canonicalId = item.entity_id.trim();
  }
  if (item.superseded_id !== undefined) {
    if (typeof item.superseded_id !== 'string' || !item.superseded_id.trim()) {
      throw new SpicyEntitiesClientError(`${prefix} is invalid: superseded_id must be a non-empty string`);
    }
    legacyId = item.superseded_id.trim();
  }
  if (canonicalId !== undefined && legacyId !== undefined && canonicalId !== legacyId) {
    throw new SpicyEntitiesClientError(`${prefix} is invalid: conflicting entity_id and superseded_id`);
  }
  const entityId = canonicalId ?? legacyId;
  if (!entityId) {
    throw new SpicyEntitiesClientError(`${prefix} is invalid: missing entity_id/superseded_id`);
  }
  return entityId;
}

function resolveSplitSuccessors(item: Record<string, unknown>, prefix: string): string[] {
  const canonicalSuccs =
    item.split_successors !== undefined
      ? parseNonEmptyStringArray(item.split_successors, `${prefix}.split_successors`)
      : undefined;
  const legacySuccs =
    item.successor_ids !== undefined
      ? parseNonEmptyStringArray(item.successor_ids, `${prefix}.successor_ids`)
      : undefined;
  if (
    canonicalSuccs !== undefined &&
    legacySuccs !== undefined &&
    (canonicalSuccs.length !== legacySuccs.length ||
      canonicalSuccs.some((val, idx) => val !== legacySuccs[idx]))
  ) {
    throw new SpicyEntitiesClientError(`${prefix} is invalid: conflicting split_successors and successor_ids`);
  }
  const successors = canonicalSuccs ?? legacySuccs;
  if (!successors) {
    throw new SpicyEntitiesClientError(`${prefix} is invalid: missing split_successors/successor_ids`);
  }
  return successors;
}

function parsePowerDiffSplitItem(item: unknown, index: number): PowerDiffSplitItem {
  const prefix = `power_diff.entities_split[${index}]`;
  if (!isPlainRecord(item)) {
    throw new SpicyEntitiesClientError(`${prefix} is invalid`);
  }
  const entityId = resolveSplitEntityId(item, prefix);
  const successors = resolveSplitSuccessors(item, prefix);

  const normalized: PowerDiffSplitItem = {
    entity_id: entityId,
    superseded_id: entityId,
    split_successors: [...successors],
    successor_ids: [...successors],
  };

  if (item.entity_kind !== undefined) {
    if (typeof item.entity_kind !== 'string' || !item.entity_kind.trim()) {
      throw new SpicyEntitiesClientError(`${prefix} is invalid: entity_kind must be a non-empty string`);
    }
    normalized.entity_kind = item.entity_kind.trim();
  }
  if (item.canonical_name !== undefined && item.canonical_name !== null) {
    if (typeof item.canonical_name !== 'string') {
      throw new SpicyEntitiesClientError(`${prefix} is invalid: canonical_name must be a string`);
    }
    const trimmed = item.canonical_name.trim();
    if (trimmed) normalized.canonical_name = trimmed;
  }
  if (item.reason !== undefined) {
    if (item.reason !== null && typeof item.reason !== 'string') {
      throw new SpicyEntitiesClientError(`${prefix} is invalid: reason must be a string or null`);
    }
    normalized.reason = item.reason;
  }
  if (item.locators !== undefined) {
    if (
      !Array.isArray(item.locators) ||
      !item.locators.every((loc) => typeof loc === 'string' && loc.trim().length > 0)
    ) {
      throw new SpicyEntitiesClientError(`${prefix} is invalid: locators must be an array of non-empty strings`);
    }
    normalized.locators = item.locators.map((loc) => (loc as string).trim());
  }
  return normalized;
}

const POWER_DIFF_SUMMARY_KEYS = [
  'entities_added',
  'entities_redirected',
  'entities_split',
  'edges_added',
  'edges_ended',
  'edges_reopened',
  'edges_newly_conflicted',
  'leadership_changes',
  'ownership_changes',
  'lobbying_changes',
  'sanctions_exclusions_changes',
] as const;

export function parsePowerDiffV1(raw: unknown): PowerDiffV1 {
  if (!isPlainRecord(raw)) {
    throw new SpicyEntitiesClientError('power_diff payload must be a JSON object');
  }
  if (raw.schema_version !== 'spicyentities.power_diff.v1') {
    throw new SpicyEntitiesClientError(`Unsupported power_diff schema_version "${String(raw.schema_version)}"`);
  }
  if (
    !safeRecordTree(raw) || containsLead(raw) ||
    !isPlainRecord(raw.privacy) ||
    raw.privacy.audience !== 'publishable' ||
    raw.privacy.contains_private_individuals !== false
  ) {
    throw new SpicyEntitiesClientError(
      'Fail-closed privacy refusal: power_diff requires privacy.audience === "publishable" and contains_private_individuals === false'
    );
  }
  if (!isPlainRecord(raw.summary)) {
    throw new SpicyEntitiesClientError('power_diff missing summary object');
  }
  for (const key of POWER_DIFF_SUMMARY_KEYS) {
    if (!isNonNegSafeInt(raw.summary[key])) {
      throw new SpicyEntitiesClientError(`power_diff.summary.${key}: invalid integer count`);
    }
  }
  if (
    !isPlainRecord(raw.prev_release) ||
    typeof raw.prev_release.release_id !== 'string' ||
    !raw.prev_release.release_id.trim()
  ) {
    throw new SpicyEntitiesClientError('power_diff missing valid prev_release.release_id');
  }
  if (
    !isPlainRecord(raw.curr_release) ||
    typeof raw.curr_release.release_id !== 'string' ||
    !raw.curr_release.release_id.trim()
  ) {
    throw new SpicyEntitiesClientError('power_diff missing valid curr_release.release_id');
  }
  if (!Array.isArray(raw.entities_redirected)) {
    throw new SpicyEntitiesClientError('power_diff.entities_redirected must be an array');
  }
  for (let i = 0; i < raw.entities_redirected.length; i++) {
    const item = raw.entities_redirected[i];
    if (
      !isPlainRecord(item) ||
      typeof item.superseded_id !== 'string' ||
      !item.superseded_id.trim() ||
      typeof item.current_id !== 'string' ||
      !item.current_id.trim()
    ) {
      throw new SpicyEntitiesClientError(`power_diff.entities_redirected[${i}] is invalid`);
    }
  }
  if (!Array.isArray(raw.entities_split)) {
    throw new SpicyEntitiesClientError('power_diff.entities_split must be an array');
  }
  const normalizedSplits: PowerDiffSplitItem[] = raw.entities_split.map((item, i) =>
    parsePowerDiffSplitItem(item, i)
  );
  if (!isPlainRecord(raw.buckets)) {
    throw new SpicyEntitiesClientError('power_diff missing buckets object');
  }
  for (const b of ['ownership', 'leadership', 'lobbying', 'sanctions_exclusions'] as const) {
    if (!Array.isArray(raw.buckets[b])) {
      throw new SpicyEntitiesClientError(`power_diff.buckets.${b} must be an array`);
    }
  }
  return {
    ...(raw as unknown as PowerDiffV1),
    entities_split: normalizedSplits,
  };
}

export async function fetchPowerDiffIndex(
  indexUrl = SPICYENTITIES_POWER_DIFF_INDEX_URL,
  options: ClientRequestOptions & { expectedSha256?: string } = {}
): Promise<PowerDiffIndex> {
  const allowLocalHttp = options.allowLocalHttp ?? false;
  const parsed = new URL(indexUrl);
  const raw = await fetchStrictJson(indexUrl, {
    fetchImpl: options.fetchImpl,
    signal: options.signal,
    maxBytes: MAX_MANIFEST_BYTES,
    expectedOrigin: parsed.origin,
    expectedSha256: options.expectedSha256,
    allowLocalHttp,
    label: 'power_diff/index.json',
  });
  return parsePowerDiffIndex(raw, indexUrl, { allowLocalHttp });
}

export async function fetchPowerDiff(
  diffUrl: string,
  expectedOrigin: string,
  options: ClientRequestOptions & { expectedSha256?: string } = {}
): Promise<PowerDiffV1> {
  const raw = await fetchStrictJson(diffUrl, {
    fetchImpl: options.fetchImpl,
    signal: options.signal,
    maxBytes: MAX_MANIFEST_BYTES,
    expectedOrigin,
    expectedSha256: options.expectedSha256,
    allowLocalHttp: options.allowLocalHttp,
    label: 'power_diff.v1.json',
  });
  return parsePowerDiffV1(raw);
}

/** Never substitute another file after an invalid index, a privacy refusal or a failed digest. */
export async function powerDiffChoices(
  pointer: PublicationPowerDiffPointer | undefined,
  origin: string,
  options: ClientRequestOptions
): Promise<{ entries: PowerDiffIndexEntry[]; selectedUrl: string }> {
  const indexUrl = assertSameOriginUrl(pointer?.indexUrl ?? SPICYENTITIES_POWER_DIFF_INDEX_URL, origin, 'Change history');
  try {
    const { entries } = await fetchPowerDiffIndex(indexUrl, { ...options, expectedSha256: pointer?.indexSha256 });
    if (entries.length) return { entries, selectedUrl: entries[0].url };
  } catch (error) {
    // A missing file or network failure can fall back only to a pinned public comparison.
    if (options.signal?.aborted || !(error instanceof TypeError ||
      (error instanceof SpicyEntitiesClientError && error.code === 'unavailable'))) throw error;
  }
  if (!pointer?.latestUrl || !pointer.latestSha256 || !HEX64_RE.test(pointer.latestSha256)) {
    throw new SpicyEntitiesClientError('No verified comparison available');
  }
  return { entries: [], selectedUrl: assertSameOriginUrl(pointer.latestUrl, origin, 'Latest changes') };
}
