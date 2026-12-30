import { AI_CONNECTION_URL, DDK_ROW_SEARCH_ORIGIN } from '../../config/catalogUrls.ts';
import { isAllowedDdkEndpointUrl, readBoundedJson, strictBrowserFetch } from '../api.ts';
import { discardBody } from '../ddkFetch.ts';
import { isPlainRecord, SpicyEntitiesClientError } from './transport.ts';

export interface GraphRequestOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  allowLocalHttp?: boolean;
}

const MAX_GRAPH_RESPONSE = 2 * 1024 * 1024;
export const MAX_FSGX_RANGE = 16 * 1024 * 1024;

export class PrivateGraphError extends SpicyEntitiesClientError {
  readonly status = 403;
  constructor() { super('HTTP 403: private graph refused', 'security'); }
}

export interface FsgxRangeHandle {
  headerBytes?: number;
  sliceBytes?: number;
  audienceScope?: string;
  header_bytes?: number;
  slice_bytes?: number;
  audience_scope?: string;
}

/** A whole file may be larger. Neither its header nor a requested slice may exceed the worker limit. */
export function checkGraphAccess(handle: FsgxRangeHandle): void {
  if (handle.audienceScope === 'enclave_private' || handle.audience_scope === 'enclave_private') throw new PrivateGraphError();
  for (const bytes of [handle.headerBytes, handle.sliceBytes, handle.header_bytes, handle.slice_bytes]) {
    if (bytes !== undefined && (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > MAX_FSGX_RANGE)) {
      throw new SpicyEntitiesClientError('Graph range exceeds 16 MiB', 'integrity');
    }
  }
}

function checkGraphResponse(value: unknown): void {
  if (Array.isArray(value)) value.forEach(checkGraphResponse);
  if (!isPlainRecord(value)) return;
  checkGraphAccess(value);
  Object.values(value).forEach(checkGraphResponse);
}

export function serviceUnavailable(err: unknown): boolean {
  return (err instanceof Error && err.name === 'TimeoutError') ||
    (err instanceof SpicyEntitiesClientError && err.code === 'unavailable');
}

/** The direct row worker is allowed only for graph queries, never as a file or search origin. */
export function isAllowedGraphApiUrl(url: string, allowLocalHttp = false): boolean {
  if (isAllowedDdkEndpointUrl(url, allowLocalHttp)) return true;
  if (!URL.canParse(url)) return false;
  const endpoint = new URL(url);
  return endpoint.origin === DDK_ROW_SEARCH_ORIGIN && !endpoint.username && !endpoint.password &&
    /^\/[a-z0-9-]+\/graph\/(paths|neighbors)\/?$/.test(endpoint.pathname);
}

export async function postGraph(url: string, body: object, options: GraphRequestOptions = {}): Promise<unknown> {
  const mcp = url === AI_CONNECTION_URL;
  if (!mcp && !isAllowedGraphApiUrl(url, options.allowLocalHttp)) throw new Error('Disallowed graph API URL.');
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 4_000);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  signal.throwIfAborted();
  const response = await strictBrowserFetch(url, {
    method: 'POST', redirect: 'error', signal,
    headers: { 'Content-Type': 'application/json', Accept: mcp ? 'application/json, text/event-stream' : 'application/json' },
    body: JSON.stringify(body),
  }, options.fetchImpl).catch((error: unknown) => {
    if (error instanceof TypeError && !signal.aborted) throw new SpicyEntitiesClientError('Graph service unavailable', 'unavailable');
    throw error;
  });
  if (response.redirected || !response.ok || Number(response.headers.get('content-length')) > MAX_GRAPH_RESPONSE) {
    await discardBody(response);
    if (response.status === 403) throw new PrivateGraphError();
    const unavailable = !response.redirected && ([404, 408, 409, 429].includes(response.status) || response.status >= 500);
    throw new SpicyEntitiesClientError(`Graph request refused (HTTP ${response.status})`, unavailable ? 'unavailable' : 'integrity');
  }
  const payload = await readBoundedJson(response, MAX_GRAPH_RESPONSE, 'Graph response', mcp);
  checkGraphResponse(payload);
  return payload;
}
