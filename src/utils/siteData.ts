/**
 * The files that CI publishes next to the site: indexes and results that take too long to work
 * out in a browser. Everything else is read from the public Parquet files when a page opens.
 */
import { fetchApiJson } from './api.ts';
import { TtlCache } from './ttlCache.ts';
import { ApiError } from './userSafeError.ts';

/** Directory records share files, because one file per record would be far too many to publish. */
const DIRECTORY_FILES = 8192;

/** Large files can take a while on a phone connection. */
const FILE_TIMEOUT_MS = 90_000;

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

/** Loads one published file. Callers that ask at the same time share one download. */
export function loadSiteFile<T>(path: string, signal?: AbortSignal): Promise<T> {
  const load = recentFiles.getOrLoad(path, () =>
    fetchApiJson<unknown>(`${dataAddress}${path}.json.gz`, undefined, {
      cache: 'default',
      timeoutMs: FILE_TIMEOUT_MS,
    })
  ) as Promise<T>;
  if (!signal) return load;
  return load.then((value) => {
    signal.throwIfAborted();
    return value;
  });
}

/** Tests use this so that one test does not see the files of another. */
export function forgetSiteFiles(): void {
  recentFiles.clear();
}

export function isNotFound(err: unknown): boolean {
  return err instanceof ApiError && err.kind === 'not-found';
}
