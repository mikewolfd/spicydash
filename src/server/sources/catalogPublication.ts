import { CATALOG_PUBLICATION_URL, CATALOG_TABLE_NOTES_URL } from '../../config/catalogUrls.ts';
import { ddkFetchJson } from '../../utils/ddkFetch.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import type { ManifestTableEntry } from '../manifestService.ts';

interface RawPublication {
  families?: Record<
    string,
    { prefix?: string; publishedAt?: string; tables?: Record<string, unknown> }
  >;
}

interface RawTableNotes {
  tables?: Record<string, { coverage?: string }>;
}

interface PublishedFamily {
  prefix: string;
  publishedAt: string | undefined;
}

/** Which copy of each table the catalog published last, by table name. */
export type PublishedCopies = ReadonlyMap<string, PublishedFamily>;

const FETCH_OPTIONS = { timeoutMs: 20_000, retries: 2 };
const CACHE_OPTIONS = { ttlMs: 15 * 60 * 1000, maxEntries: 1 };

const publicationCache = new TtlCache<PublishedCopies>(CACHE_OPTIONS);
const notesCache = new TtlCache<ReadonlyMap<string, string>>(CACHE_OPTIONS);

export function readPublishedCopies(raw: RawPublication): PublishedCopies {
  const copies = new Map<string, PublishedFamily>();
  for (const { prefix, publishedAt, tables } of Object.values(raw.families ?? {})) {
    if (!prefix) continue;
    for (const fileName of Object.keys(tables ?? {})) {
      copies.set(fileName.replace(/\.parquet$/, ''), { prefix, publishedAt });
    }
  }
  return copies;
}

export function getPublishedCopies(): Promise<PublishedCopies> {
  return publicationCache.getOrLoad(CATALOG_PUBLICATION_URL, async () =>
    readPublishedCopies(await ddkFetchJson<RawPublication>(CATALOG_PUBLICATION_URL, FETCH_OPTIONS))
  );
}

/** The catalog's technical note on what each table covers, by table name. */
export function getTableNotes(): Promise<ReadonlyMap<string, string>> {
  return notesCache.getOrLoad(CATALOG_TABLE_NOTES_URL, async () => {
    const raw = await ddkFetchJson<RawTableNotes>(CATALOG_TABLE_NOTES_URL, FETCH_OPTIONS);
    return new Map(
      Object.entries(raw.tables ?? {}).flatMap(([table, { coverage }]): [string, string][] => {
        const note = coverage?.replace(/`/g, '').trim();
        return note ? [[table, note]] : [];
      })
    );
  });
}

/**
 * When the copy that the release points to was published. The publication list is updated
 * before the release is, so its date belongs to our copy only when both name the same files.
 */
export function describePublishedCopy(
  entry: ManifestTableEntry,
  latest: PublishedFamily | undefined
): { publishedOn: string | null; newerCopyPublished: boolean } {
  if (!latest) return { publishedOn: null, newerCopyPublished: false };
  if (!entry.url.includes(`/${latest.prefix}/`)) return { publishedOn: null, newerCopyPublished: true };
  const day = latest.publishedAt?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  return { publishedOn: day ?? null, newerCopyPublished: false };
}
