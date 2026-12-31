import type { BrowserEncoderConfig } from '../config/search.ts';
import { isAllowedDdkEndpointUrl, readBoundedJson, strictBrowserFetch } from './api.ts';
import { HEX64_RE, isPlainRecord } from './entities/transport.ts';

/** Check before loading the optional encoder chunk and before reading either asset. */
export function isBrowserEncoderConfigured(config?: BrowserEncoderConfig, allowLocalHttp = false): config is BrowserEncoderConfig {
  return Boolean(config && typeof config.vectorSpace === 'string' && config.vectorSpace.trim() &&
    HEX64_RE.test(config.modelSha256) && isAllowedDdkEndpointUrl(config.wasmUrl, allowLocalHttp) &&
    isAllowedDdkEndpointUrl(config.modelUrl, allowLocalHttp));
}

export async function searchRejection(res: Response): Promise<string> {
  if (res.redirected || ![400, 501].includes(res.status) || !res.body) return '';
  try {
    const rejection = await readBoundedJson(res, 8192, 'Search option error');
    if (!isPlainRecord(rejection)) return '';
    const error = isPlainRecord(rejection.error) ? rejection.error : rejection;
    return typeof error.message === 'string' ? error.message : '';
  } catch {
    // Expected: old services can return a non-JSON error. Keep the original status.
    return '';
  }
}

/** One wire request with the caller's original deadline. */
export function sendSearch(
  url: string, signal: AbortSignal, fetchImpl?: typeof fetch, body?: Record<string, unknown>
): Promise<Response> {
  signal.throwIfAborted();
  return strictBrowserFetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
    redirect: 'error', signal,
  }, fetchImpl);
}

/** Remove only named options from the next request. The shared title scope is mandatory. */
export function stripRejectedSearchFlags(message: string, target: URL, body?: Record<string, unknown>): boolean {
  const titles = body?.useSuperIndex === true || target.searchParams.get('useSuperIndex') === 'true';
  if (titles && message.includes('useSuperIndex')) return false;
  let changed = false;
  for (const field of ['collapseGroups', 'useSuperIndex']) {
    if (!message.includes(field) || !(body ? Object.hasOwn(body, field) : target.searchParams.has(field))) continue;
    if (body) delete body[field];
    target.searchParams.delete(field);
    changed = true;
  }
  return changed;
}

export async function fetchDdkSearchResource(
  url: string, signal: AbortSignal, fetchImpl?: typeof fetch, body?: Record<string, unknown>
): Promise<Response> {
  const res = await sendSearch(url, signal, fetchImpl, body);
  const message = await searchRejection(res);
  if (!message) return res;
  const target = new URL(url);
  const compatible = body && { ...body };
  if (res.status === 501 && target.searchParams.get('useSuperIndex') === 'true') return res;
  if (!stripRejectedSearchFlags(message, target, compatible)) return res;
  return sendSearch(target.href, signal, fetchImpl, compatible);
}
