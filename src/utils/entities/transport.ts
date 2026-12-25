import {
  parquetMetadataAsync,
  parquetReadObjects,
  type AsyncBuffer,
  type FileMetaData,
  type RowGroup,
} from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { ENTITY_ID_RE } from '../../data/spicyEntitiesMeta.ts';
import type {
  BoundedRangeReadOptions,
  ClientRequestOptions,
  DecodedBoundedParquetResult,
  DecodedParquetResult,
  FetchStrictOptions,
  PublicationArtifactPin,
  SpicyEntityKind,
} from '../../types/spicyEntities.ts';
import { strictBrowserFetch } from '../api.ts';
import { discardBody } from '../ddkFetch.ts';
import { exactParsers } from './exactParquet.ts';

export { ARCHIVE_KEY_RE, parseEvidenceLocator } from './receipts.ts';

export const MAX_PARQUET_BYTES = 20 * 1024 * 1024; // 20 MiB hard full-shard browser limit
export const MAX_TABLE_PARQUET_BYTES = 64 * 1024 * 1024; // 64 MiB v2 table shard cap for bounded row-group Range reads
export const MAX_MANIFEST_BYTES = 8 * 1024 * 1024; // 8 MiB hard JSON manifest/diff limit

export const HEX64_RE = /^[0-9a-f]{64}$/;
export const SAFE_SEGMENT_RE = /^[A-Za-z0-9._=-]{1,192}$/;

export type SpicyEntitiesClientErrorCode =
  | 'validation'
  | 'security'
  | 'integrity'
  | 'range_unavailable';

export class SpicyEntitiesClientError extends Error {
  readonly code: SpicyEntitiesClientErrorCode;
  constructor(message: string, code: SpicyEntitiesClientErrorCode = 'validation') {
    super(message);
    this.name = 'SpicyEntitiesClientError';
    this.code = code;
  }
}

/** True only for expected Range-unavailability/budget failures; never swallows abort, security, or integrity errors. */
export function isRangeFallbackError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return false;
  if (err instanceof Error && err.name === 'AbortError') return false;
  if (err instanceof SpicyEntitiesClientError) return err.code === 'range_unavailable';
  return err instanceof TypeError;
}

export function isValidEntityId(value: unknown): value is string {
  return typeof value === 'string' && ENTITY_ID_RE.test(value);
}

export function isTier2ReferenceId(entityId: string): boolean {
  return entityId.startsWith('ref_org:') || entityId.startsWith('ref_person:');
}

export function entityKindFromId(entityId: string): SpicyEntityKind {
  if (entityId.startsWith('gov_unit:')) return 'government_unit';
  if (entityId.startsWith('person:') || entityId.startsWith('ref_person:')) return 'person';
  return 'organization';
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Rejects booleans, NaN, Infinity, floats, and negative values. */
export function isNonNegSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Rejects booleans, NaN, Infinity, floats, and non-positive values. */
export function isPosSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** Rejects booleans, NaN, Infinity, and non-number types. */
export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function validateRelativePath(raw: unknown, label: string): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new SpicyEntitiesClientError(`${label}: missing relative path`);
  }
  if (raw.includes('\0') || raw.includes('\\') || raw.startsWith('/') || raw.endsWith('/')) {
    throw new SpicyEntitiesClientError(`${label}: unsafe relative path "${raw}"`);
  }
  for (const seg of raw.split('/')) {
    if (!seg || seg === '.' || seg === '..' || !SAFE_SEGMENT_RE.test(seg)) {
      throw new SpicyEntitiesClientError(`${label}: invalid path segment "${seg}"`);
    }
  }
  return raw;
}

export function isAllowedProtocol(url: URL, allowLocalHttp: boolean): boolean {
  if (url.protocol === 'https:') return true;
  if (
    allowLocalHttp &&
    url.protocol === 'http:' &&
    (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
  ) {
    return true;
  }
  return false;
}

export function assertSameOriginUrl(
  urlStr: unknown,
  expectedOrigin: string,
  label: string,
  allowLocalHttp = false
): string {
  if (typeof urlStr !== 'string' || !urlStr.trim()) {
    throw new SpicyEntitiesClientError(`${label}: missing URL`);
  }
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    // Expected: convert URL syntax failures into SpicyEntitiesClientError.
    throw new SpicyEntitiesClientError(`${label}: malformed URL "${urlStr}"`);
  }
  if (!isAllowedProtocol(parsed, allowLocalHttp)) {
    throw new SpicyEntitiesClientError(`${label}: URL must use HTTPS (${parsed.protocol})`, 'security');
  }
  if (parsed.username || parsed.password) {
    throw new SpicyEntitiesClientError(`${label}: credentials in URL are forbidden`, 'security');
  }
  if (parsed.origin !== expectedOrigin) {
    throw new SpicyEntitiesClientError(
      `${label}: cross-origin URL refused (got ${parsed.origin}, expected ${expectedOrigin})`,
      'security'
    );
  }
  return parsed.href;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function readStreamWithCeiling(
  response: Response,
  maxBytes: number,
  label: string
): Promise<Uint8Array> {
  if (!response.body) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new SpicyEntitiesClientError(
        `${label}: response (${ab.byteLength} bytes) exceeds ${maxBytes} byte limit`
      );
    }
    return new Uint8Array(ab);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try {
        await reader.cancel();
      } catch {
        // Expected: canceling an oversized stream before failing closed.
      }
      throw new SpicyEntitiesClientError(
        `${label}: response exceeded ${maxBytes} byte limit while streaming`
      );
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Fetch bytes fail-closed with `redirect: 'error'`, same-origin verification,
 * streaming byte ceiling, and optional exact SHA-256 digest verification.
 */
export async function fetchStrictBytes(
  url: string,
  options: FetchStrictOptions
): Promise<Uint8Array> {
  const label = options.label ?? url;
  const allowLocalHttp = options.allowLocalHttp ?? false;
  const safeUrl = assertSameOriginUrl(url, options.expectedOrigin, label, allowLocalHttp);
  if (!isPosSafeInt(options.maxBytes)) {
    throw new SpicyEntitiesClientError(`${label}: invalid maxBytes`);
  }
  options.signal?.throwIfAborted();

  const response = await strictBrowserFetch(
    safeUrl,
    { method: 'GET', redirect: 'error', signal: options.signal },
    options.fetchImpl
  );

  if (response.redirected || (response.status >= 300 && response.status < 400)) {
    await discardBody(response);
    throw new SpicyEntitiesClientError(`${label}: HTTP redirects are refused fail-closed`);
  }
  if (response.url) {
    try {
      assertSameOriginUrl(response.url, options.expectedOrigin, `${label} response.url`, allowLocalHttp);
    } catch (error) {
      await discardBody(response);
      throw error;
    }
  }
  if (!response.ok) {
    await discardBody(response);
    throw new SpicyEntitiesClientError(`${label}: HTTP ${response.status}`);
  }

  const clHeader = response.headers.get('content-length');
  if (clHeader !== null) {
    if (!/^\d+$/.test(clHeader.trim())) {
      await discardBody(response);
      throw new SpicyEntitiesClientError(`${label}: malformed Content-Length header`);
    }
    const declared = Number(clHeader.trim());
    if (!Number.isSafeInteger(declared) || declared > options.maxBytes) {
      await discardBody(response);
      throw new SpicyEntitiesClientError(
        `${label}: payload (${declared} bytes) exceeds limit (${options.maxBytes} bytes)`
      );
    }
  }

  const bytes = await readStreamWithCeiling(response, options.maxBytes, label);
  if (options.expectedSha256) {
    const actualSha = await sha256Hex(bytes);
    if (actualSha !== options.expectedSha256) {
      throw new SpicyEntitiesClientError(
        `${label}: SHA-256 mismatch (expected ${options.expectedSha256}, got ${actualSha})`
      );
    }
  }
  return bytes;
}

export async function fetchStrictJson(
  url: string,
  options: FetchStrictOptions
): Promise<unknown> {
  const bytes = await fetchStrictBytes(url, options);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new SpicyEntitiesClientError(
      `${options.label ?? url}: invalid JSON (${error instanceof Error ? error.message : String(error)})`
    );
  }
}

function intersectSchemaColumns(metadata: FileMetaData, requested?: string[]): string[] | undefined {
  if (!requested || requested.length === 0) return undefined;
  const schemaCols = new Set(metadata.schema.map((s) => s.name));
  const filtered = requested.filter((c) => schemaCols.has(c));
  return filtered.length > 0 ? filtered : undefined;
}

function extractKeyValueMetadata(metadata: FileMetaData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const kv of metadata.key_value_metadata ?? []) {
    if (kv && typeof kv.key === 'string' && typeof kv.value === 'string') {
      out[kv.key] = kv.value;
    }
  }
  return out;
}

export async function decodeParquetBuffer(
  input: ArrayBuffer | Uint8Array,
  options: { columns?: string[]; expectedRows?: number } = {}
): Promise<DecodedParquetResult> {
  const buffer =
    input instanceof ArrayBuffer
      ? input
      : (input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) as ArrayBuffer);

  const metadata = await parquetMetadataAsync(buffer, { geoparquet: false });
  const numRows = Number(metadata.num_rows);
  if (!Number.isSafeInteger(numRows) || numRows < 0) {
    throw new SpicyEntitiesClientError('Invalid Parquet num_rows in file metadata');
  }
  if (options.expectedRows !== undefined && numRows !== options.expectedRows) {
    throw new SpicyEntitiesClientError(
      `Parquet row count mismatch (expected ${options.expectedRows}, footer reported ${numRows})`
    );
  }

  const keyValueMetadata = extractKeyValueMetadata(metadata);
  const resolvedColumns = intersectSchemaColumns(metadata, options.columns);
  const rows =
    numRows === 0
      ? []
      : ((await parquetReadObjects({
          file: buffer,
          metadata,
          compressors,
          parsers: exactParsers,
          columns: resolvedColumns,
          geoparquet: false,
        })) as Record<string, unknown>[]);

  return { metadata, keyValueMetadata, rows };
}

/**
 * Fetch, verify (same-origin, no-redirect, <= MAX_PARQUET_BYTES, exact bytes + SHA-256 + row count),
 * and decode a pinned ZSTD Parquet artifact via hyparquet.
 */
export async function readVerifiedParquet(
  artifact: PublicationArtifactPin,
  expectedOrigin: string,
  options: ClientRequestOptions & { columns?: string[]; label?: string } = {}
): Promise<DecodedParquetResult> {
  const maxBytes = Math.min(options.maxParquetBytes ?? MAX_PARQUET_BYTES, MAX_PARQUET_BYTES);
  const label = options.label ?? artifact.path;
  if (artifact.bytes > maxBytes) {
    throw new SpicyEntitiesClientError(
      `${label}: shard (${(artifact.bytes / (1024 * 1024)).toFixed(1)} MiB) exceeds browser limit (${(maxBytes / (1024 * 1024)).toFixed(1)} MiB)`
    );
  }
  const bytes = await fetchStrictBytes(artifact.url, {
    fetchImpl: options.fetchImpl,
    signal: options.signal,
    maxBytes,
    expectedOrigin,
    expectedSha256: artifact.sha256,
    allowLocalHttp: options.allowLocalHttp,
    label,
  });
  if (bytes.byteLength !== artifact.bytes) {
    throw new SpicyEntitiesClientError(
      `${label}: byte length mismatch (expected ${artifact.bytes}, got ${bytes.byteLength})`
    );
  }
  return decodeParquetBuffer(bytes, {
    columns: options.columns,
    expectedRows: artifact.rows,
  });
}

async function readBoundedResponseBody(
  response: Response,
  expectedLength: number,
  label: string
): Promise<ArrayBuffer> {
  const clHeader = response.headers.get('content-length');
  if (clHeader !== null) {
    if (!/^\d+$/.test(clHeader.trim())) {
      await discardBody(response);
      throw new SpicyEntitiesClientError(`${label}: malformed Content-Length header`, 'integrity');
    }
    const declared = Number(clHeader.trim());
    if (!Number.isSafeInteger(declared) || declared !== expectedLength) {
      await discardBody(response);
      throw new SpicyEntitiesClientError(
        `${label}: Content-Length (${declared}) !== expected (${expectedLength})`,
        'integrity'
      );
    }
  }
  const bytes = await readStreamWithCeiling(response, expectedLength, label);
  if (bytes.byteLength !== expectedLength) {
    throw new SpicyEntitiesClientError(
      `${label}: payload length (${bytes.byteLength}) !== expected (${expectedLength})`,
      'integrity'
    );
  }
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function validateRangeHeaders(
  response: Response,
  clampedStart: number,
  clampedEnd: number,
  totalBytes: number,
  label: string
): string | null {
  const cr = response.headers.get('content-range') ?? '';
  const crMatch = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(cr.trim());
  if (!crMatch) {
    return `${label}: malformed Content-Range header "${cr}"`;
  }
  const rStart = Number(crMatch[1]);
  const rEnd = Number(crMatch[2]);
  const rTotal = Number(crMatch[3]);
  if (rStart !== clampedStart || rEnd !== clampedEnd - 1 || rTotal !== totalBytes) {
    return `${label}: Content-Range "${cr}" disagreed with pinned bytes (${clampedStart}-${clampedEnd - 1}/${totalBytes})`;
  }
  return null;
}

/**
 * Create a fail-closed HTTP Byte-Range AsyncBuffer for hyparquet over a pinned Parquet artifact.
 * Enforces same-origin, redirect: 'error', single-range <= MAX_PARQUET_BYTES, synchronous
 * reservation against a cumulative byte budget ceiling, streaming body cap, and exact Content-Range.
 */
export function createBoundedRangeAsyncBuffer(
  artifact: PublicationArtifactPin,
  expectedOrigin: string,
  options: {
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    allowLocalHttp?: boolean;
    maxRangeBudgetBytes?: number;
    label?: string;
  } = {}
): AsyncBuffer & { readonly bytesRead: number } {
  const label = options.label ?? artifact.path;
  const allowLocalHttp = options.allowLocalHttp ?? false;
  const safeUrl = assertSameOriginUrl(artifact.url, expectedOrigin, label, allowLocalHttp);
  const maxBudget = Math.max(
    64 * 1024,
    Math.min(options.maxRangeBudgetBytes ?? 8 * 1024 * 1024, MAX_PARQUET_BYTES)
  );
  let bytesReserved = 0;
  let bytesRead = 0;

  return {
    byteLength: artifact.bytes,
    get bytesRead() {
      return bytesRead;
    },
    async slice(start: number, end?: number): Promise<ArrayBuffer> {
      options.signal?.throwIfAborted();
      const clampedStart = Math.max(0, Math.trunc(start));
      const clampedEnd = Math.min(artifact.bytes, end === undefined ? artifact.bytes : Math.trunc(end));
      if (clampedEnd <= clampedStart) return new ArrayBuffer(0);
      const span = clampedEnd - clampedStart;
      if (span > MAX_PARQUET_BYTES) {
        throw new SpicyEntitiesClientError(
          `${label}: single byte-range request (${span} bytes) exceeds 20 MiB ceiling`,
          'range_unavailable'
        );
      }
      if (bytesReserved + span > maxBudget) {
        throw new SpicyEntitiesClientError(
          `${label}: cumulative byte-range budget (${(maxBudget / (1024 * 1024)).toFixed(1)} MiB) exceeded`,
          'range_unavailable'
        );
      }

      let reservedForCall = span;
      bytesReserved += span;

      try {
        const response = await strictBrowserFetch(
          safeUrl,
          {
            method: 'GET',
            redirect: 'error',
            signal: options.signal,
            headers: { Range: `bytes=${clampedStart}-${clampedEnd - 1}` },
          },
          options.fetchImpl
        );

        if (response.redirected || (response.status >= 300 && response.status < 400)) {
          await discardBody(response);
          throw new SpicyEntitiesClientError(`${label}: HTTP redirects are refused fail-closed`, 'security');
        }
        if (response.url) {
          try {
            assertSameOriginUrl(response.url, expectedOrigin, `${label} response.url`, allowLocalHttp);
          } catch (error) {
            await discardBody(response);
            throw error;
          }
        }
        if (response.status === 206) {
          const rangeError = validateRangeHeaders(
            response,
            clampedStart,
            clampedEnd,
            artifact.bytes,
            label
          );
          if (rangeError) {
            await discardBody(response);
            throw new SpicyEntitiesClientError(rangeError, 'integrity');
          }
          const ab = await readBoundedResponseBody(response, span, label);
          bytesRead += ab.byteLength;
          return ab;
        }
        if (response.status === 200) {
          const extraNeeded = artifact.bytes - reservedForCall;
          if (extraNeeded > 0) {
            if (bytesReserved + extraNeeded > maxBudget) {
              await discardBody(response);
              throw new SpicyEntitiesClientError(
                `${label}: server returned 200 instead of 206 Range for oversized shard`,
                'range_unavailable'
              );
            }
            bytesReserved += extraNeeded;
            reservedForCall += extraNeeded;
          }
          const ab = await readBoundedResponseBody(response, artifact.bytes, label);
          bytesRead += ab.byteLength;
          return ab.slice(clampedStart, clampedEnd);
        }
        await discardBody(response);
        throw new SpicyEntitiesClientError(
          `${label}: HTTP ${response.status} on Range request`,
          response.status === 416 ? 'range_unavailable' : 'integrity'
        );
      } catch (error) {
        bytesReserved = Math.max(bytesRead, bytesReserved - reservedForCall);
        throw error;
      }
    },
  };
}

export async function readBoundedParquetRows(
  artifact: PublicationArtifactPin,
  expectedOrigin: string,
  options: BoundedRangeReadOptions = {}
): Promise<DecodedBoundedParquetResult> {
  const asyncBuf = createBoundedRangeAsyncBuffer(artifact, expectedOrigin, {
    fetchImpl: options.fetchImpl,
    signal: options.signal,
    allowLocalHttp: options.allowLocalHttp,
    maxRangeBudgetBytes: options.maxRangeBudgetBytes,
    label: options.label,
  });
  const metadata = await parquetMetadataAsync(asyncBuf, { geoparquet: false });
  const numRows = Number(metadata.num_rows);
  if (!Number.isSafeInteger(numRows) || numRows < 0) {
    throw new SpicyEntitiesClientError('Invalid Parquet num_rows in file metadata');
  }
  if (numRows !== artifact.rows) {
    throw new SpicyEntitiesClientError(
      `Parquet row count mismatch (expected ${artifact.rows}, footer reported ${numRows})`
    );
  }
  const keyValueMetadata = extractKeyValueMetadata(metadata);
  if (numRows === 0) {
    return { metadata, keyValueMetadata, rows: [], bytesRead: asyncBuf.bytesRead };
  }
  const rowStart = Math.max(0, Math.trunc(options.rowStart ?? 0));
  const rowEnd = Math.min(numRows, Math.trunc(options.rowEnd ?? Math.min(numRows, rowStart + 5000)));
  if (rowEnd <= rowStart) {
    return { metadata, keyValueMetadata, rows: [], bytesRead: asyncBuf.bytesRead };
  }
  const resolvedColumns = intersectSchemaColumns(metadata, options.columns);
  const rows = (await parquetReadObjects({
    file: asyncBuf,
    metadata,
    compressors,
    parsers: exactParsers,
    columns: resolvedColumns,
    rowStart,
    rowEnd,
    geoparquet: false,
  })) as Record<string, unknown>[];
  return { metadata, keyValueMetadata, rows, bytesRead: asyncBuf.bytesRead };
}

export interface KeyLookupSpec {
  columns: readonly string[];
  values: ReadonlySet<string>;
}

export interface BoundedMatchingParquetResult {
  status: 'ok' | 'unprunable' | 'too_large';
  rows: Record<string, unknown>[];
  bytesRead: number;
}

const UTF8_ENCODER = new TextEncoder();

function isUtf8InBounds(target: Uint8Array, minBytes: Uint8Array, maxBytes: Uint8Array): boolean {
  const minLen = Math.min(target.length, minBytes.length);
  let minCmp = target.length - minBytes.length;
  for (let i = 0; i < minLen; i++) {
    if (target[i] !== minBytes[i]) {
      minCmp = target[i] - minBytes[i];
      break;
    }
  }
  if (minCmp < 0) return false;

  const maxLen = Math.min(target.length, maxBytes.length);
  let maxCmp = target.length - maxBytes.length;
  for (let i = 0; i < maxLen; i++) {
    if (target[i] !== maxBytes[i]) {
      maxCmp = target[i] - maxBytes[i];
      break;
    }
  }
  return maxCmp <= 0;
}

function statToUtf8Bytes(raw: unknown, allowNonAscii: boolean): Uint8Array | null {
  let bytes: Uint8Array;
  if (raw instanceof Uint8Array) bytes = raw;
  else if (typeof raw === 'string') bytes = UTF8_ENCODER.encode(raw);
  else return null;
  if (!allowNonAscii) {
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] >= 0x80) return null;
    }
  }
  return bytes;
}

export function classifyRowGroupForKeys(
  rg: RowGroup,
  keyCols: ReadonlySet<string>,
  targetValues: readonly string[]
): 'match' | 'skip' | 'unprunable' {
  const targetBytes = targetValues.map((v) => UTF8_ENCODER.encode(v));
  let sawStringBounds = false;
  let sawUnboundedKeyCol = false;
  let sawKeyCol = false;
  let allKeyColsNull = true;

  for (const col of rg.columns) {
    const path = col.meta_data?.path_in_schema;
    if (!path || path.length !== 1 || !keyCols.has(path[0])) continue;
    sawKeyCol = true;
    const stats = col.meta_data?.statistics;
    if (stats?.null_count != null && BigInt(stats.null_count) === BigInt(rg.num_rows)) continue;
    allKeyColsNull = false;
    const useExact = stats?.min_value !== undefined && stats?.max_value !== undefined;
    const minBytes = useExact
      ? statToUtf8Bytes(stats.min_value, true)
      : statToUtf8Bytes(stats?.min, false);
    const maxBytes = useExact
      ? statToUtf8Bytes(stats.max_value, true)
      : statToUtf8Bytes(stats?.max, false);
    if (minBytes === null || maxBytes === null) {
      sawUnboundedKeyCol = true;
      continue;
    }
    sawStringBounds = true;
    if (targetBytes.some((vb) => isUtf8InBounds(vb, minBytes, maxBytes))) {
      return 'match';
    }
  }
  if (!sawUnboundedKeyCol && sawStringBounds) return 'skip';
  if (!sawUnboundedKeyCol && sawKeyCol && allKeyColsNull) return 'skip';
  return 'unprunable';
}

function estimateRowGroupCompressedBytes(rg: RowGroup, resolvedColumns?: readonly string[]): number {
  const colSet = resolvedColumns ? new Set(resolvedColumns) : null;
  let sum = 0;
  for (const col of rg.columns) {
    const name = col.meta_data?.path_in_schema?.[0];
    if (colSet && (!name || !colSet.has(name))) continue;
    sum += Number(col.meta_data?.total_compressed_size ?? 0);
  }
  return sum;
}

/**
 * Bounded row-group-pruned HTTP Byte-Range lookup for sorted v2 table shards (20-64 MiB).
 * Reads only the Parquet footer and the small subset of row groups whose UTF-8 min/max
 * statistics overlap `keyLookup.values`, staying strictly within `maxRangeBudgetBytes`.
 */
export async function readBoundedMatchingParquetRows(
  artifact: PublicationArtifactPin,
  expectedOrigin: string,
  options: BoundedRangeReadOptions & {
    keyLookup: KeyLookupSpec;
    maxMatchingRowGroups?: number;
  }
): Promise<BoundedMatchingParquetResult> {
  if (options.keyLookup.values.size === 0) {
    return { status: 'ok', rows: [], bytesRead: 0 };
  }
  const maxBudget = Math.max(
    512 * 1024,
    Math.min(options.maxRangeBudgetBytes ?? 4 * 1024 * 1024, MAX_PARQUET_BYTES)
  );
  const maxGroups = Math.max(1, Math.min(12, Math.trunc(options.maxMatchingRowGroups ?? 4)));
  const asyncBuf = createBoundedRangeAsyncBuffer(artifact, expectedOrigin, {
    fetchImpl: options.fetchImpl,
    signal: options.signal,
    allowLocalHttp: options.allowLocalHttp,
    maxRangeBudgetBytes: maxBudget,
    label: options.label,
  });
  const metadata = await parquetMetadataAsync(asyncBuf, { geoparquet: false });
  const numRows = Number(metadata.num_rows);
  if (!Number.isSafeInteger(numRows) || numRows < 0) {
    throw new SpicyEntitiesClientError('Invalid Parquet num_rows in file metadata', 'integrity');
  }
  if (numRows !== artifact.rows) {
    throw new SpicyEntitiesClientError(
      `Parquet row count mismatch (expected ${artifact.rows}, footer reported ${numRows})`,
      'integrity'
    );
  }
  if (numRows === 0) {
    return { status: 'ok', rows: [], bytesRead: asyncBuf.bytesRead };
  }

  const keyCols = new Set(options.keyLookup.columns);
  const targetValues = Array.from(options.keyLookup.values);
  const requestedColumns = options.columns
    ? Array.from(new Set([...options.columns, ...options.keyLookup.columns]))
    : undefined;
  const resolvedColumns = intersectSchemaColumns(metadata, requestedColumns);
  const matchedRanges: Array<{ rowStart: number; rowEnd: number }> = [];
  let rowOffset = 0;
  let estBytes = 0;

  for (const rg of metadata.row_groups) {
    const rgRows = Number(rg.num_rows);
    const verdict = classifyRowGroupForKeys(rg, keyCols, targetValues);
    if (verdict === 'unprunable') {
      return { status: 'unprunable', rows: [], bytesRead: asyncBuf.bytesRead };
    }
    if (verdict === 'match') {
      matchedRanges.push({ rowStart: rowOffset, rowEnd: rowOffset + rgRows });
      estBytes += estimateRowGroupCompressedBytes(rg, resolvedColumns);
      if (matchedRanges.length > maxGroups || asyncBuf.bytesRead + estBytes > maxBudget) {
        return { status: 'too_large', rows: [], bytesRead: asyncBuf.bytesRead };
      }
    }
    rowOffset += rgRows;
  }

  if (matchedRanges.length === 0) {
    return { status: 'ok', rows: [], bytesRead: asyncBuf.bytesRead };
  }

  const rows: Record<string, unknown>[] = [];
  for (const range of matchedRanges) {
    const batch = (await parquetReadObjects({
      file: asyncBuf,
      metadata,
      compressors,
      parsers: exactParsers,
      columns: resolvedColumns,
      rowStart: range.rowStart,
      rowEnd: range.rowEnd,
      geoparquet: false,
    })) as Record<string, unknown>[];
    for (const row of batch) {
      const hit = options.keyLookup.columns.some((col) => {
        const val = row[col];
        return val != null && options.keyLookup.values.has(String(val).trim());
      });
      if (hit) rows.push(row);
    }
  }
  return { status: 'ok', rows, bytesRead: asyncBuf.bytesRead };
}

export function parseRelTypeVocab(keyValueMetadata: Record<string, string>): string[] {
  const raw = keyValueMetadata['spicyentities.rel_type_vocab'];
  if (!raw) {
    throw new SpicyEntitiesClientError(
      'graph_topology.parquet is missing spicyentities.rel_type_vocab metadata'
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Expected: corrupt vocabulary metadata fails closed.
    throw new SpicyEntitiesClientError('Invalid JSON in spicyentities.rel_type_vocab metadata');
  }
  if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string')) {
    throw new SpicyEntitiesClientError('spicyentities.rel_type_vocab must be an array of strings');
  }
  return parsed;
}
