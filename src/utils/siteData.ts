/**
 * The files that CI publishes next to the site: indexes and results that take too long to work
 * out in a browser. Everything else is read from the public Parquet files when a page opens.
 */
import { fetchApiJson } from './api.ts';
import { TtlCache } from './ttlCache.ts';
import { ApiError } from './userSafeError.ts';

/** Directory records share files, because one file per record would be far too many to publish. */
const DIRECTORY_FILES = 8192;

/** Large files can take a while on a phone connection, so only a download that stops is given up early. */
const FILE_TIMEOUT_MS = 300_000;
const FILE_STALL_MS = 30_000;

/** A page can ask for hundreds of files, and the host now and then refuses one of them for a moment. */
let retryDelaysMs: readonly number[] = [300, 1000, 2500];

/** One file of the directory. `ids` leads from an official number or a term to its records. */
export interface DirectoryFile<Entry> {
  entries: Record<string, Entry>;
  ids: Record<string, string[]>;
}

function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** The number, as text, of the file that holds a value when values are spread over `files` files. */
export function shardOf(value: string, files: number): string {
  return (hashText(value) % files).toString(16).padStart(4, '0');
}

/** The file that holds a directory ID, an official number or a term. All are in lower case. */
export function directoryFileOf(value: string): string {
  const file = shardOf(value, DIRECTORY_FILES);
  return `directory/${file.slice(0, 2)}/${file}`;
}

/** File for a long list of relationships. */
export function edgesFileOf(id: string): string {
  return `relationships/${id.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
}

/** The whole profile of an agency, whose sources are too large to read for one page. */
export function agencyFileOf(resourceIri: string): string {
  return `agencies/${resourceIri.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
}

const recentFiles = new TtlCache<unknown>({ ttlMs: 10 * 60 * 1000, maxEntries: 80 });

// Set by Vite. Scripts and tests run without it.
const buildSettings = import.meta.env as ImportMetaEnv | undefined;
let dataAddress = buildSettings?.VITE_DATA_URL || 'data/';

/** For scripts, which have no page address to start from. */
export function setDataAddress(address: string): void {
  dataAddress = address;
}

/**
 * Added to the address of each file, so that a page never mixes its own files with those that a
 * cache kept from an earlier build. The page names its build (see vite.config.ts); scripts and
 * tests have no page.
 */
function buildMark(): string {
  const build = typeof document === 'undefined' ? '' : document.querySelector<HTMLMetaElement>('meta[name="site-build"]')?.content;
  return build ? `?build=${encodeURIComponent(build)}` : '';
}

async function fetchSiteUrl(url: string, options?: { redirect?: RequestRedirect }): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchApiJson<unknown>(url, undefined, {
        cache: 'default',
        ...(options?.redirect ? { redirect: options.redirect } : {}),
        timeoutMs: FILE_TIMEOUT_MS,
        stallMs: FILE_STALL_MS,
      });
    } catch (err) {
      // A download that took too long has already kept the reader waiting.
      const canRetry = err instanceof ApiError && err.retryable && err.kind !== 'timeout';
      if (!canRetry || attempt >= retryDelaysMs.length) throw err;
      await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
    }
  }
}

function fetchSiteFile(path: string): Promise<unknown> {
  return fetchSiteUrl(`${dataAddress}${path}.json.gz${buildMark()}`);
}

function withAbortSignal<T>(load: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return load;
  return load.then((value) => {
    signal.throwIfAborted();
    return value;
  });
}

/** Loads one published file. Callers that ask at the same time share one download. */
export function loadSiteFile<T>(path: string, signal?: AbortSignal): Promise<T> {
  return withAbortSignal(recentFiles.getOrLoad(path, () => fetchSiteFile(path)) as Promise<T>, signal);
}

/**
 * Loads one optional published file and validates it before caching. A missing file (404) caches
 * `onNotFound()` so repeated lookups do not re-request a 404.
 */
export function loadOptionalSiteFile<T>(
  path: string,
  parse: (raw: unknown) => T,
  onNotFound: () => T,
  signal?: AbortSignal
): Promise<T> {
  const load = recentFiles.getOrLoad(`optional:${path}`, async () => {
    try {
      return parse(await fetchSiteFile(path));
    } catch (err) {
      if (isNotFound(err)) return onNotFound();
      throw err;
    }
  }) as Promise<T>;
  return withAbortSignal(load, signal);
}

/** Loads one immutable remote JSON/gzip file by full URL with `redirect: 'error'` and shared caching. */
export function loadSiteUrl<T>(url: string, signal?: AbortSignal): Promise<T> {
  const load = recentFiles.getOrLoad(`url:${url}`, () => fetchSiteUrl(url, { redirect: 'error' })) as Promise<T>;
  return withAbortSignal(load, signal);
}

/** Component tests use this to see an error at once. */
export function setSiteFileRetries(delaysMs: readonly number[]): void {
  retryDelaysMs = delaysMs;
}

/** Tests use this so that one test does not see the files of another. */
export function forgetSiteFiles(): void {
  recentFiles.clear();
}

export function isNotFound(err: unknown): boolean {
  return err instanceof ApiError && err.kind === 'not-found';
}
