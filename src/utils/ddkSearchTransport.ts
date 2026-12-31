import type { BrowserEncoderConfig } from '../config/search.ts';
import { isAllowedDdkEndpointUrl, readBoundedJson, strictBrowserFetch } from './api.ts';
import { HEX64_RE, isPlainRecord } from './entities/transport.ts';

/** Check before loading the optional encoder chunk and before reading either asset. */
export function isBrowserEncoderConfigured(config?: BrowserEncoderConfig, allowLocalHttp = false): config is BrowserEncoderConfig {
  return Boolean(config && typeof config.vectorSpace === 'string' && config.vectorSpace.trim() &&
    HEX64_RE.test(config.modelSha256) && isAllowedDdkEndpointUrl(config.wasmUrl, allowLocalHttp) &&
    isAllowedDdkEndpointUrl(config.modelUrl, allowLocalHttp));
}

async function rejectedSearchOptions(res: Response): Promise<string[]> {
  if (res.redirected || ![400, 501].includes(res.status) || !res.body) return [];
  try {
    const rejection = await readBoundedJson(res, 8192, 'Search option error');
    if (!isPlainRecord(rejection)) return [];
    const error = isPlainRecord(rejection.error) ? rejection.error : rejection;
    if (typeof error.message !== 'string') return [];
    const fields = [];
    if (/\b(mode|hybrid)\b/i.test(error.message)) fields.push('mode');
    if (/\bcollapseGroups\b/i.test(error.message)) fields.push('collapseGroups');
    if (/\buseSuperIndex\b/i.test(error.message)) fields.push('useSuperIndex');
    return fields;
  } catch {
    // Expected: old services can return a non-JSON error. Keep the original status.
    return [];
  }
}

/** Some viewers reject unknown options instead of ignoring them. Only drop options
 * named in a validation error. Keep filters, literal search and vector pairs intact. */
export async function fetchDdkSearchResource(
  url: string, signal: AbortSignal, fetchImpl?: typeof fetch, body?: Record<string, unknown>
): Promise<Response> {
  const target = new URL(url);
  const send = (payload?: Record<string, unknown>) => strictBrowserFetch(target.href, {
    method: payload ? 'POST' : 'GET',
    headers: { Accept: 'application/json', ...(payload && { 'Content-Type': 'application/json' }) },
    ...(payload && { body: JSON.stringify(payload) }),
    redirect: 'error', signal,
  }, fetchImpl);
  const res = await send(body);
  const unsupported = (await rejectedSearchOptions(res)).filter((field) =>
    body ? Object.hasOwn(body, field) : target.searchParams.has(field)
  );
  if (!unsupported.length) return res;
  signal.throwIfAborted();
  const compatible = body && { ...body };
  for (const field of unsupported) {
    if (compatible) delete compatible[field];
    else target.searchParams.delete(field);
  }
  return send(compatible);
}
