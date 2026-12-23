/**
 * The files that CI publishes next to the site, and how the browser reads them. The site has no
 * server: `scripts/build-data.ts` writes these files once per build, and pages only load them.
 */
import type { EntityArchetypeId } from '../types/navigation.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import { fetchApiJson } from './api.ts';
import type { EntityRelationshipSet } from './relationshipPages.ts';
import { TtlCache } from './ttlCache.ts';
import { ApiError } from './userSafeError.ts';

/** Records share files, because one file per record would be far too many to publish. */
const RECORD_FILES = 8192;

/** Large files can take a while on a phone connection. */
const FILE_TIMEOUT_MS = 90_000;

/** One published record. */
export interface PublishedRecord {
  dossier: LiveArchetypeDossier;
  /** Its relationships; a long list is in a file of its own, named by `linksFile`. */
  links?: EntityRelationshipSet;
  linksFile?: string;
  /** The publisher's summary of a bill. */
  summary?: string;
}

/** Records by ID. A text value is the ID under which the same record is published. */
export type RecordFile = Record<string, PublishedRecord | string>;

/** Directory IDs name one record whichever record type a link gives. */
export function recordId(archetype: EntityArchetypeId, key: string): string {
  const cleanKey = key.trim().toLowerCase();
  return /^(?:org|person):/.test(cleanKey) ? cleanKey : `${archetype}|${cleanKey}`;
}

function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function recordFileOf(id: string): string {
  const file = (hashText(id) % RECORD_FILES).toString(16).padStart(4, '0');
  return `records/${file.slice(0, 2)}/${file}`;
}

/** File name for a long relationship list. */
export function linksFileOf(id: string): string {
  return `links/${id.replace(/[^a-z0-9]+/g, '-')}-${hashText(id).toString(16)}`;
}

/** Other spellings of a table name open the same preview. */
export function previewFileOf(tableName: string): string {
  return `previews/${tableName.trim().replace(/^[a-z0-9_-]+\./i, '').replace(/[-_]/g, '').toLowerCase()}`;
}

const recentFiles = new TtlCache<unknown>({ ttlMs: 10 * 60 * 1000, maxEntries: 24 });

function dataAddress(): string {
  // Set by Vite. Scripts and tests run without it.
  const env = import.meta.env as ImportMetaEnv | undefined;
  return env?.VITE_DATA_URL || 'data/';
}

/** Loads one published file. Callers that ask at the same time share one download. */
export function loadSiteFile<T>(path: string, signal?: AbortSignal): Promise<T> {
  const load = recentFiles.getOrLoad(path, () =>
    fetchApiJson<unknown>(`${dataAddress()}${path}.json.gz`, undefined, {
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

export function isNotFound(err: unknown): boolean {
  return err instanceof ApiError && err.kind === 'not-found';
}

/** Null when the record has no page. */
export async function findRecord(
  archetype: EntityArchetypeId,
  key: string,
  signal?: AbortSignal
): Promise<PublishedRecord | null> {
  let id = recordId(archetype, key);
  for (let step = 0; step < 3; step++) {
    let file: RecordFile;
    try {
      file = await loadSiteFile<RecordFile>(recordFileOf(id), signal);
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
    const found = Object.hasOwn(file, id) ? file[id] : null;
    if (typeof found !== 'string') return found;
    id = found;
  }
  return null;
}
