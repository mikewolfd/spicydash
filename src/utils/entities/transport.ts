import {
  cachedAsyncBuffer,
  parquetMetadataAsync,
  parquetRead,
  parquetReadObjects,
  type AsyncBuffer,
  type FileMetaData,
} from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { SPICYGOV_RAW_ARCHIVE_BASE } from '../../config/catalogUrls.ts';
import { ENTITY_ID_RE } from '../../data/spicyEntitiesMeta.ts';
import type {
  BoundedRangeReadOptions,
  ClientRequestOptions,
  DecodedBoundedParquetResult,
  DecodedParquetResult,
  EvidenceReceipt,
  FetchStrictOptions,
  PublicationArtifactPin,
  SpicyEntityKind,
} from '../../types/spicyEntities.ts';
import { strictBrowserFetch } from '../api.ts';
import { discardBody } from '../ddkFetch.ts';
import { exactParsers } from './exactParquet.ts';
import { receiptOfTableRow } from './evidenceSources.ts';

export const MAX_PARQUET_BYTES = 20 * 1024 * 1024; // 20 MiB hard browser shard limit
export const MAX_MANIFEST_BYTES = 8 * 1024 * 1024; // 8 MiB hard JSON manifest/diff limit

export const HEX64_RE = /^[0-9a-f]{64}$/;
export const SAFE_SEGMENT_RE = /^[A-Za-z0-9._=-]{1,128}$/;
export const ARCHIVE_KEY_RE = /^(?:objects|acquisitions|raw)\/[A-Za-z0-9._/-]+$/;

export class SpicyEntitiesClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpicyEntitiesClientError';
  }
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
    throw new SpicyEntitiesClientError(`${label}: URL must use HTTPS (${parsed.protocol})`);
  }
  if (parsed.username || parsed.password) {
    throw new SpicyEntitiesClientError(`${label}: credentials in URL are forbidden`);
  }
  if (parsed.origin !== expectedOrigin) {
    throw new SpicyEntitiesClientError(
      `${label}: cross-origin URL refused (got ${parsed.origin}, expected ${expectedOrigin})`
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
      throw new SpicyEntitiesClientError(`${label}: malformed Content-Length header`);
    }
    const declared = Number(clHeader.trim());
    if (!Number.isSafeInteger(declared) || declared !== expectedLength) {
      await discardBody(response);
      throw new SpicyEntitiesClientError(
        `${label}: Content-Length (${declared}) !== expected (${expectedLength})`
      );
    }
  }
  const bytes = await readStreamWithCeiling(response, expectedLength, label);
  if (bytes.byteLength !== expectedLength) {
    throw new SpicyEntitiesClientError(
      `${label}: payload length (${bytes.byteLength}) !== expected (${expectedLength})`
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
          `${label}: single byte-range request (${span} bytes) exceeds 20 MiB ceiling`
        );
      }
      if (bytesReserved + span > maxBudget) {
        throw new SpicyEntitiesClientError(
          `${label}: cumulative byte-range budget (${(maxBudget / (1024 * 1024)).toFixed(1)} MiB) exceeded`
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
          throw new SpicyEntitiesClientError(`${label}: HTTP redirects are refused fail-closed`);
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
            throw new SpicyEntitiesClientError(rangeError);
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
                `${label}: server returned 200 instead of 206 Range for oversized shard`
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
        throw new SpicyEntitiesClientError(`${label}: HTTP ${response.status} on Range request`);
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

export interface RangeParquetFile {
  readonly metadata: FileMetaData;
  /** Column values over whole row groups, handed over in runs so no row objects are built. */
  readRuns: (
    columns: string[],
    range: { rowStart: number; rowEnd: number },
    onRun: (column: string, values: ArrayLike<unknown>, rowStart: number) => void
  ) => Promise<void>;
  /** Whole rows. No columns means all of them. */
  readRows: (
    columns: string[],
    range: { rowStart: number; rowEnd: number }
  ) => Promise<Record<string, unknown>[]>;
  /** Rows whose column holds one of these values, downloading only the pages that can hold them. */
  findRows: (column: string, values: readonly string[], columns: string[]) => Promise<Record<string, unknown>[]>;
  /** One row, downloading only the pages that hold it. */
  readRow: (row: number, columns?: string[]) => Promise<Record<string, unknown> | undefined>;
}

/**
 * Open a pinned Parquet artifact that is too large to download whole, for reads by byte range.
 * Each opened file has its own byte budget, so open one per question asked of it.
 */
export async function openRangeParquet(
  artifact: PublicationArtifactPin,
  expectedOrigin: string,
  options: Omit<BoundedRangeReadOptions, 'columns' | 'rowStart' | 'rowEnd'> & { metadata?: FileMetaData } = {}
): Promise<RangeParquetFile> {
  const file = cachedAsyncBuffer(createBoundedRangeAsyncBuffer(artifact, expectedOrigin, options), {
    minSize: 0,
  });
  const metadata =
    options.metadata ??
    (await parquetMetadataAsync(file, { geoparquet: false, initialFetchSize: 64 * 1024 }));
  if (Number(metadata.num_rows) !== artifact.rows) {
    throw new SpicyEntitiesClientError(
      `Parquet row count mismatch (expected ${artifact.rows}, footer reported ${metadata.num_rows})`
    );
  }
  const base = { file, metadata, compressors, parsers: exactParsers, geoparquet: false };
  return {
    metadata,
    readRuns: (columns, range, onRun) =>
      parquetRead({
        ...base,
        columns,
        ...range,
        onChunk: (chunk) => onRun(chunk.columnName, chunk.columnData, chunk.rowStart),
      }),
    readRows: (columns, range) =>
      parquetReadObjects({ ...base, columns: intersectSchemaColumns(metadata, columns), ...range }),
    findRows: (column, values, columns) =>
      parquetReadObjects({
        ...base,
        columns: intersectSchemaColumns(metadata, columns),
        filter: { [column]: { $in: [...values] } },
        // Reads the few pages that can hold the values, and not the whole column of a block.
        useOffsetIndex: true,
        usePageIndex: true,
      }),
    readRow: async (row, columns) =>
      (await parquetReadObjects({
        ...base,
        columns,
        rowStart: row,
        rowEnd: row + 1,
        useOffsetIndex: true,
      }))[0],
  };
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

type PrefixReceiptRule = {
  sourceTag: string;
  resolveHref?: (rest: string) => string | undefined;
};

const PREFIX_RECEIPT_RULES: Readonly<Record<string, PrefixReceiptRule>> = {
  sec: {
    sourceTag: 'SEC EDGAR',
    resolveHref: (rest) => {
      const accession = /\b(\d{10}-\d{2}-\d{6})\b/.exec(rest)?.[1];
      return accession
        ? `https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(accession)}`
        : 'https://www.sec.gov/edgar/searchedgar/companysearch';
    },
  },
  edgar: {
    sourceTag: 'SEC EDGAR',
    resolveHref: (rest) => {
      const accession = /\b(\d{10}-\d{2}-\d{6})\b/.exec(rest)?.[1];
      return accession
        ? `https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(accession)}`
        : 'https://www.sec.gov/edgar/searchedgar/companysearch';
    },
  },
  lda: {
    sourceTag: 'Senate LDA',
    resolveHref: (rest) => {
      const uuid = /\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i.exec(rest)?.[1];
      return uuid
        ? `https://lda.senate.gov/filings/public/filing/${uuid}/print/`
        : 'https://lda.senate.gov/system/public/';
    },
  },
  fara: { sourceTag: 'DOJ FARA', resolveHref: () => 'https://efile.fara.gov/ords/fara/f?p=1381:1' },
  gleif: {
    sourceTag: 'GLEIF',
    resolveHref: (rest) => {
      const lei = /\b([A-Z0-9]{20})\b/.exec(rest)?.[1];
      return lei ? `https://search.gleif.org/#/record/${lei}` : 'https://search.gleif.org/';
    },
  },
  lei: {
    sourceTag: 'GLEIF',
    resolveHref: (rest) => {
      const lei = /\b([A-Z0-9]{20})\b/.exec(rest)?.[1];
      return lei ? `https://search.gleif.org/#/record/${lei}` : 'https://search.gleif.org/';
    },
  },
  cms: { sourceTag: 'CMS', resolveHref: () => 'https://data.cms.gov/' },
  pecos: { sourceTag: 'CMS', resolveHref: () => 'https://data.cms.gov/' },
  ofac: { sourceTag: 'OFAC SDN', resolveHref: () => 'https://sanctionssearch.ofac.treas.gov/' },
  sdn: { sourceTag: 'OFAC SDN', resolveHref: () => 'https://sanctionssearch.ofac.treas.gov/' },
  sam: { sourceTag: 'SAM.gov', resolveHref: () => 'https://sam.gov/content/exclusions' },
  state_charter: { sourceTag: 'State Charter' },
  charter: { sourceTag: 'State Charter' },
  epa: { sourceTag: 'EPA TRI', resolveHref: () => 'https://enviro.epa.gov/triexplorer/tri_release.chemical' },
  epa_tri: { sourceTag: 'EPA TRI', resolveHref: () => 'https://enviro.epa.gov/triexplorer/tri_release.chemical' },
  tri: { sourceTag: 'EPA TRI', resolveHref: () => 'https://enviro.epa.gov/triexplorer/tri_release.chemical' },
  fcc: { sourceTag: 'FCC', resolveHref: () => 'https://apps.fcc.gov/cores/publicHome.do' },
  opm: { sourceTag: 'OPM Plum', resolveHref: () => 'https://www.opm.gov/about-us/open-government/plum-reporting/' },
  plum: { sourceTag: 'OPM Plum', resolveHref: () => 'https://www.opm.gov/about-us/open-government/plum-reporting/' },
  irs: { sourceTag: 'IRS 990', resolveHref: () => 'https://apps.irs.gov/app/eos/' },
  irs990: { sourceTag: 'IRS 990', resolveHref: () => 'https://apps.irs.gov/app/eos/' },
  fec: { sourceTag: 'FEC', resolveHref: () => 'https://www.fec.gov/data/' },
  pudl: { sourceTag: 'SEC Ex. 21', resolveHref: () => 'https://www.sec.gov/edgar/searchedgar/companysearch' },
};

/**
 * Parse a verbatim `relationship_episodes.evidence_locator` string into a structured
 * primary-source receipt with a safe HTTPS link. Never emits unsafe URL schemes.
 */
export function parseEvidenceLocator(
  rawLocator: string,
  archiveBase = SPICYGOV_RAW_ARCHIVE_BASE
): EvidenceReceipt {
  const trimmed = rawLocator.trim();
  if (!trimmed) {
    return { rawLocator: '', sourceTag: 'Filing', label: 'Empty locator' };
  }
  if (/^https:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      if (u.protocol === 'https:' && !u.username && !u.password) {
        const host = u.hostname.replace(/^www\./, '');
        return {
          rawLocator: trimmed,
          sourceTag: host.toUpperCase().split('.')[0] || 'HTTPS',
          label: `${host}${u.pathname}${u.search ? '…' : ''}`,
          href: u.href,
        };
      }
    } catch {
      // Expected: malformed https locator falls through to a plain non-link receipt.
    }
  }
  if (ARCHIVE_KEY_RE.test(trimmed) && !trimmed.includes('..')) {
    const cleanBase = archiveBase.endsWith('/') ? archiveBase : `${archiveBase}/`;
    return {
      rawLocator: trimmed,
      sourceTag: 'Archive',
      label: trimmed,
      href: `${cleanBase}${trimmed.replace(/^raw\//, '')}`,
    };
  }
  const tableRow = receiptOfTableRow(trimmed);
  if (tableRow) return tableRow;
  const prefixMatch = /^([a-z0-9_-]{2,24})[:/|](.+)$/i.exec(trimmed);
  if (prefixMatch) {
    const prefix = prefixMatch[1].toLowerCase();
    const rest = prefixMatch[2].trim();
    const rule = PREFIX_RECEIPT_RULES[prefix];
    if (rule) {
      return {
        rawLocator: trimmed,
        sourceTag: rule.sourceTag,
        label: rest,
        href: rule.resolveHref ? rule.resolveHref(rest) : undefined,
      };
    }
    return { rawLocator: trimmed, sourceTag: prefix.toUpperCase(), label: rest };
  }
  return { rawLocator: trimmed, sourceTag: 'Filing', label: trimmed };
}
