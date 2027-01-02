/**
 * Client for DDK query-conditioned dataset facets (`POST /api/facets`) and
 * dataset-scoped filtered searches (`POST /api/search`).
 *
 * Uses `strictBrowserFetch` and `readBoundedJson` from `api.ts`, validates
 * allowlisted HTTPS origins, verifies catalog/dataset identity and record
 * visibility (`safeRecordTree`), and degrades cleanly on `409`/`501`/`404`/`403`
 * without ever disrupting primary search results.
 */
import { DDK_FACETS_API_URL, DDK_SEARCH_API_URL } from '../config/catalogUrls.ts';
import type { LiveSearchMatch } from '../types/entities.ts';
import { isAllowedDdkEndpointUrl, readBoundedJson } from './api.ts';
import { discardBody } from './ddkFetch.ts';
import { fetchDdkSearchResource } from './ddkSearchTransport.ts';
import {
  mergeSearchMatchesSafely,
  normalizeDdkCatalogName,
  normalizeDdkSearchResponse,
} from './ddkSearchEngine.ts';
import { safeRecordTree } from './entities/publicRecords.ts';
import { isNonNegSafeInt, isPlainRecord } from './entities/transport.ts';
import {
  formatFacetBooleanLabel,
  humanizeSourceSlug,
  isHiddenInternalFacetField,
  isHiddenInternalFacetValue,
} from './searchDisplayHygiene.ts';
import { TtlCache } from './ttlCache.ts';

export const DEFAULT_FACETS_LIMIT = 50;
export const MAX_FACETS_LIMIT = 50;
const FACET_POOL_CAP = 100;
export const DEFAULT_FACETS_TIMEOUT_MS = 10_000;
const MAX_FACETS_RESPONSE_BYTES = 1 * 1024 * 1024;
const MAX_FILTERED_SEARCH_BYTES = 4 * 1024 * 1024;
const POSITIVE_CACHE_TTL_MS = 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 30 * 1000;
const CACHE_MAX_ENTRIES = 64;
const UNSAFE_OBJECT_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export type DdkFacetFilters = Readonly<Record<string, readonly string[]>>;

export interface DdkFacetValue {
  value: string;
  label: string;
  count: number;
}

export interface DdkFacetField {
  field: string;
  label: string;
  values: DdkFacetValue[];
}

export interface DdkFacetsRequest {
  catalogId: string;
  dataset: string;
  query?: string;
  filters?: DdkFacetFilters;
  field?: string;
  limit?: number;
}

export type DdkFacetsUnavailableReason =
  | 'catalog_mismatch'
  | 'unsupported'
  | 'not_indexed'
  | 'refused'
  | 'error';

export type DdkFacetsResult =
  | {
      status: 'ok';
      catalogId: string;
      dataset: string;
      totalMatching?: number;
      matchedComplete?: boolean;
      matchedDocIds?: number;
      unavailableShards?: number;
      countsTruncated: boolean;
      facets: DdkFacetField[];
    }
  | {
      status: 'unavailable';
      reason: DdkFacetsUnavailableReason;
      catalogId: string;
      dataset: string;
    };

export interface DdkFilteredSearchRequest {
  catalogId: string;
  dataset: string;
  query: string;
  exact?: boolean;
  collapseGroups?: boolean;
  filters: DdkFacetFilters;
  limit?: number;
}

export type DdkFilteredSearchResult =
  | {
      status: 'ok';
      catalogId: string;
      dataset: string;
      matches: LiveSearchMatch[];
      degraded: boolean;
    }
  | {
      status: 'unavailable';
      reason: DdkFacetsUnavailableReason;
      catalogId: string;
      dataset: string;
    };

export interface DdkFacetsClientOptions {
  facetsEndpointUrl?: string;
  searchEndpointUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  allowLocalHttp?: boolean;
  useCache?: boolean;
}

export interface DdkFacetsCallOptions {
  signal?: AbortSignal;
  skipCache?: boolean;
}

export interface DdkFacetsClient {
  fetchFacets(request: DdkFacetsRequest, options?: DdkFacetsCallOptions): Promise<DdkFacetsResult>;
  fetchFilteredMatches(
    request: DdkFilteredSearchRequest,
    options?: DdkFacetsCallOptions
  ): Promise<DdkFilteredSearchResult>;
}

const FACET_FIELD_LABELS: Readonly<Record<string, string>> = {
  agency_code: 'Agency',
  chamber: 'Chamber',
  congress: 'Congress',
  current_term_party: 'Party',
  current_term_state: 'State',
  current_term_type: 'Chamber',
  docket_type: 'Docket type',
  grouping_basis: 'Grouping basis',
  is_government_grantee: 'Government recipient',
  origin_chamber: 'Chamber',
  policy_area: 'Policy area',
  recipient_state: 'State',
  result: 'Result',
  significant: 'Economic significance',
  source_system: 'Source',
  stage: 'Stage',
  tax_year: 'Tax year',
};

const BOOLEAN_VALUE_FIELDS = /^(?:is|has)_/;

function normalizeDatasetSlug(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase().replaceAll('_', '-') : '';
}

function clampFacetLimit(raw?: number): number {
  if (raw === undefined || !Number.isFinite(raw)) return DEFAULT_FACETS_LIMIT;
  return Math.max(1, Math.min(MAX_FACETS_LIMIT, Math.trunc(raw)));
}

function sanitizeFilters(filters?: DdkFacetFilters): Record<string, string[]> | undefined {
  if (!filters) return undefined;
  const cleaned: Record<string, string[]> = {};
  for (const [key, values] of Object.entries(filters)) {
    const field = key.trim();
    if (!field || UNSAFE_OBJECT_KEYS.has(field) || !Array.isArray(values)) continue;
    const unique = [...new Set(values.map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean))].sort();
    if (unique.length > 0) cleaned[field] = unique;
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function buildFacetsCacheKey(
  catalogId: string,
  dataset: string,
  query: string,
  field: string | undefined,
  limit: number,
  filters: Record<string, string[]> | undefined
): string {
  const orderedFilters = filters
    ? Object.keys(filters)
        .sort()
        .map((key) => [key, filters[key]] as const)
    : null;
  return JSON.stringify([catalogId, dataset, query.toLowerCase(), field ?? null, limit, orderedFilters]);
}

function reasonForStatus(status: number): DdkFacetsUnavailableReason {
  if (status === 409) return 'catalog_mismatch';
  if (status === 501) return 'unsupported';
  if (status === 404) return 'not_indexed';
  if (status === 403) return 'refused';
  return 'error';
}

function isAbortForCaller(signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted);
}

/** Converts a wire facet column name into a plain-English label. */
export function formatFacetFieldLabel(field: string): string {
  const norm = field.trim().toLowerCase().replaceAll('-', '_');
  if (Object.hasOwn(FACET_FIELD_LABELS, norm)) return FACET_FIELD_LABELS[norm];
  const words = norm.split('_').filter(Boolean);
  if (words.length === 0) return 'Filter';
  const sentence = words.join(' ');
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

/** Converts a raw facet value to reader-friendly text while keeping wire values intact. */
export function formatFacetValueLabel(field: string, value: string): string {
  const boolLabel = formatFacetBooleanLabel(field, value);
  if (boolLabel) {
    const normField = field.trim().toLowerCase().replaceAll('-', '_');
    if (BOOLEAN_VALUE_FIELDS.test(normField) || normField === 'significant' || normField === 'economically_significant') {
      return boolLabel;
    }
    return boolLabel;
  }
  return humanizeSourceSlug(value) || value;
}

function parseFacetValues(field: string, rawValues: unknown): DdkFacetValue[] | null {
  if (!Array.isArray(rawValues)) return null;
  const counts = new Map<string, number>();
  for (const item of rawValues) {
    if (!isPlainRecord(item) || !isNonNegSafeInt(item.count)) continue;
    const rawVal = item.value;
    const value =
      typeof rawVal === 'string'
        ? rawVal.trim()
        : typeof rawVal === 'boolean' || Number.isSafeInteger(rawVal)
          ? String(rawVal)
          : '';
    if (!value || isHiddenInternalFacetValue(field, value)) continue;
    const prior = counts.get(value);
    if (prior !== undefined && prior !== item.count) return null;
    counts.set(value, item.count);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, label: formatFacetValueLabel(field, value), count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

function parseFacetCoverageMeta(
  payload: Record<string, unknown>,
  hasQuery: boolean,
  totalMatching: number | undefined
): {
  matchedComplete?: boolean;
  matchedDocIds?: number;
  unavailableShards?: number;
  countsTruncated: boolean;
} {
  let invalidCoverageMeta = false;
  let matchedComplete: boolean | undefined;
  if (Object.hasOwn(payload, 'matchedComplete') && payload.matchedComplete !== undefined) {
    if (typeof payload.matchedComplete === 'boolean') matchedComplete = payload.matchedComplete;
    else invalidCoverageMeta = true;
  }
  let matchedDocIds: number | undefined;
  if (Object.hasOwn(payload, 'matchedDocIds') && payload.matchedDocIds !== undefined) {
    if (isNonNegSafeInt(payload.matchedDocIds)) matchedDocIds = payload.matchedDocIds;
    else invalidCoverageMeta = true;
  }
  let unavailableShards: number | undefined;
  if (Object.hasOwn(payload, 'unavailableShards') && payload.unavailableShards !== undefined) {
    if (isNonNegSafeInt(payload.unavailableShards)) unavailableShards = payload.unavailableShards;
    else invalidCoverageMeta = true;
  }
  const countsTruncated =
    invalidCoverageMeta ||
    matchedComplete === false ||
    (unavailableShards !== undefined && unavailableShards > 0) ||
    (matchedDocIds !== undefined && matchedDocIds >= FACET_POOL_CAP && matchedComplete !== true) ||
    (hasQuery && totalMatching !== undefined && totalMatching >= FACET_POOL_CAP && matchedComplete !== true);
  return {
    ...(matchedComplete !== undefined ? { matchedComplete } : {}),
    ...(matchedDocIds !== undefined ? { matchedDocIds } : {}),
    ...(unavailableShards !== undefined ? { unavailableShards } : {}),
    countsTruncated,
  };
}

function normalizeFacetsPayload(
  payload: unknown,
  catalogId: string,
  dataset: string,
  hasQuery: boolean
): DdkFacetsResult {
  if (!isPlainRecord(payload) || !safeRecordTree(payload)) {
    return { status: 'unavailable', reason: 'refused', catalogId, dataset };
  }
  const respCatalog = normalizeDdkCatalogName(payload.catalog ?? payload.catalogId);
  const respDataset = normalizeDatasetSlug(payload.dataset);
  if (respCatalog !== catalogId || respDataset !== dataset || !isPlainRecord(payload.facets)) {
    return { status: 'unavailable', reason: 'error', catalogId, dataset };
  }
  const facets: DdkFacetField[] = [];
  for (const field of Object.keys(payload.facets)) {
    if (!field || UNSAFE_OBJECT_KEYS.has(field) || !Object.hasOwn(payload.facets, field)) continue;
    if (isHiddenInternalFacetField(field)) continue;
    const values = parseFacetValues(field, payload.facets[field]);
    if (!values || values.length === 0) continue;
    facets.push({ field, label: formatFacetFieldLabel(field), values });
  }
  facets.sort((a, b) => a.label.localeCompare(b.label) || a.field.localeCompare(b.field));
  const totalMatching = isNonNegSafeInt(payload.totalMatching) ? payload.totalMatching : undefined;
  const coverage = parseFacetCoverageMeta(payload, hasQuery, totalMatching);
  return {
    status: 'ok',
    catalogId,
    dataset,
    ...(totalMatching !== undefined ? { totalMatching } : {}),
    ...coverage,
    facets,
  };
}

function buildDeadlineSignal(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function postJsonBounded(
  url: string,
  body: Record<string, unknown>,
  maxBytes: number,
  label: string,
  timeoutMs: number,
  fetchImpl: typeof fetch | undefined,
  signal?: AbortSignal
): Promise<{ ok: true; payload: unknown } | { ok: false; reason: DdkFacetsUnavailableReason }> {
  const deadline = buildDeadlineSignal(timeoutMs, signal);
  const res = await fetchDdkSearchResource(url, deadline, fetchImpl, body);
  if (res.redirected || (res.status >= 300 && res.status < 400)) {
    await discardBody(res);
    return { ok: false, reason: 'error' };
  }
  if (!res.ok) {
    await discardBody(res);
    return { ok: false, reason: reasonForStatus(res.status) };
  }
  const payload = await readBoundedJson(res, maxBytes, label);
  signal?.throwIfAborted();
  return { ok: true, payload };
}

export function createDdkFacetsClient(options: DdkFacetsClientOptions = {}): DdkFacetsClient {
  const facetsEndpointUrl = options.facetsEndpointUrl ?? DDK_FACETS_API_URL;
  const searchEndpointUrl = options.searchEndpointUrl ?? DDK_SEARCH_API_URL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_FACETS_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl;
  const allowLocalHttp = options.allowLocalHttp ?? false;
  const positiveCache =
    options.useCache === false
      ? null
      : new TtlCache<Extract<DdkFacetsResult, { status: 'ok' }>>({
          ttlMs: POSITIVE_CACHE_TTL_MS,
          maxEntries: CACHE_MAX_ENTRIES,
        });
  const unavailableDatasets =
    options.useCache === false
      ? null
      : new TtlCache<DdkFacetsUnavailableReason>({
          ttlMs: NEGATIVE_CACHE_TTL_MS,
          maxEntries: CACHE_MAX_ENTRIES,
        });

  function isNegativeCacheable(reason: DdkFacetsUnavailableReason): boolean {
    return (
      reason === 'catalog_mismatch' ||
      reason === 'unsupported' ||
      reason === 'not_indexed' ||
      reason === 'refused'
    );
  }

  return {
    async fetchFacets(request, callOptions = {}): Promise<DdkFacetsResult> {
      const { signal, skipCache = false } = callOptions;
      signal?.throwIfAborted();
      const catalogId = normalizeDdkCatalogName(request.catalogId);
      const dataset = normalizeDatasetSlug(request.dataset);
      if (!catalogId || catalogId === 'curated' || !dataset) {
        return { status: 'unavailable', reason: 'error', catalogId: request.catalogId, dataset };
      }
      if (!isAllowedDdkEndpointUrl(facetsEndpointUrl, allowLocalHttp)) {
        return { status: 'unavailable', reason: 'error', catalogId, dataset };
      }

      const datasetKey = JSON.stringify([catalogId, dataset]);
      if (!skipCache && unavailableDatasets) {
        const cachedReason = unavailableDatasets.get(datasetKey);
        if (cachedReason) {
          return { status: 'unavailable', reason: cachedReason, catalogId, dataset };
        }
      }

      const query = request.query?.trim() ?? '';
      const filters = sanitizeFilters(request.filters);
      const field = request.field?.trim() || undefined;
      const limit = clampFacetLimit(request.limit);
      const cacheKey = buildFacetsCacheKey(catalogId, dataset, query, field, limit, filters);
      if (!skipCache && positiveCache) {
        const cached = positiveCache.get(cacheKey);
        if (cached) return cached;
      }

      const body: Record<string, unknown> = {
        catalogId,
        dataset,
        ...(query ? { query } : {}),
        ...(filters ? { filters } : {}),
        ...(field ? { field } : {}),
        limit,
      };
      try {
        const response = await postJsonBounded(
          new URL(facetsEndpointUrl).href,
          body,
          MAX_FACETS_RESPONSE_BYTES,
          'Facet counts response',
          timeoutMs,
          fetchImpl,
          signal
        );
        if (!response.ok) {
          if (isNegativeCacheable(response.reason)) {
            unavailableDatasets?.set(datasetKey, response.reason);
          }
          return { status: 'unavailable', reason: response.reason, catalogId, dataset };
        }
        const normalized = normalizeFacetsPayload(response.payload, catalogId, dataset, Boolean(query));
        if (normalized.status === 'ok') {
          unavailableDatasets?.delete(datasetKey);
          positiveCache?.set(cacheKey, normalized);
        } else if (isNegativeCacheable(normalized.reason)) {
          unavailableDatasets?.set(datasetKey, normalized.reason);
        }
        return normalized;
      } catch (err) {
        if (isAbortForCaller(signal)) throw err;
        console.warn('[ddkFacetsClient] facets unavailable', {
          source: 'ddk-facets',
          catalogId,
          errorClass: err instanceof Error ? err.name : 'UnknownError',
        });
        return { status: 'unavailable', reason: 'error', catalogId, dataset };
      }
    },

    async fetchFilteredMatches(request, callOptions = {}): Promise<DdkFilteredSearchResult> {
      const { signal } = callOptions;
      signal?.throwIfAborted();
      const catalogId = normalizeDdkCatalogName(request.catalogId);
      const dataset = normalizeDatasetSlug(request.dataset);
      const filters = sanitizeFilters(request.filters);
      if (!catalogId || catalogId === 'curated' || !dataset || !filters) {
        return { status: 'unavailable', reason: 'error', catalogId: request.catalogId, dataset };
      }
      if (!isAllowedDdkEndpointUrl(searchEndpointUrl, allowLocalHttp)) {
        return { status: 'unavailable', reason: 'error', catalogId, dataset };
      }
      const limit = Math.max(1, Math.min(MAX_FACETS_LIMIT, Math.trunc(request.limit ?? MAX_FACETS_LIMIT)));
      const query = request.query.trim();
      const body: Record<string, unknown> = {
        catalogId,
        dataset,
        ...(query ? { query } : {}),
        ...(request.exact && { searchMode: 'literal' }),
        useSuperIndex: false,
        collapseGroups: request.collapseGroups ?? true,
        filters,
        limit,
        page: 1,
      };
      try {
        const response = await postJsonBounded(
          new URL(searchEndpointUrl).href,
          body,
          MAX_FILTERED_SEARCH_BYTES,
          'Filtered search response',
          timeoutMs,
          fetchImpl,
          signal
        );
        if (!response.ok) {
          return { status: 'unavailable', reason: response.reason, catalogId, dataset };
        }
        const normalized = normalizeDdkSearchResponse(response.payload, catalogId);
        const scopedCandidates = normalized.candidates.filter(
          (item) => item.match.catalog === catalogId && item.match.dataset === dataset
        );
        const matches = mergeSearchMatchesSafely([], scopedCandidates, {
          limit,
          maxPerCatalog: Math.max(limit, 4),
          query,
          dampRepeatedTitles: false,
        });
        return {
          status: 'ok',
          catalogId,
          dataset,
          matches,
          degraded: normalized.degraded,
        };
      } catch (err) {
        if (isAbortForCaller(signal)) throw err;
        console.warn('[ddkFacetsClient] filtered search unavailable', {
          source: 'ddk-search-filtered',
          catalogId,
          errorClass: err instanceof Error ? err.name : 'UnknownError',
        });
        return { status: 'unavailable', reason: 'error', catalogId, dataset };
      }
    },
  };
}

export const ddkFacetsClient: DdkFacetsClient = createDdkFacetsClient();

export function fetchDdkFacets(
  request: DdkFacetsRequest,
  options?: DdkFacetsClientOptions & DdkFacetsCallOptions
): Promise<DdkFacetsResult> {
  if (
    !options ||
    (options.facetsEndpointUrl === undefined &&
      options.searchEndpointUrl === undefined &&
      options.timeoutMs === undefined &&
      options.fetchImpl === undefined &&
      options.allowLocalHttp === undefined &&
      options.useCache === undefined)
  ) {
    return ddkFacetsClient.fetchFacets(request, options);
  }
  const client = createDdkFacetsClient(options);
  return client.fetchFacets(request, { signal: options.signal, skipCache: options.skipCache });
}
