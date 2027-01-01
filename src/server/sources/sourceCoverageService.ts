import { getSourceGuide, SOURCE_GUIDES } from '../../data/sourceRegistry.ts';
import type {
  SourceCoverage,
  SourceDetailPayload,
  SourceGuide,
  SourcesPayload,
} from '../../types/sources.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import { logDegradedRead } from '../logger.ts';
import { getLiveManifest, type CatalogManifestCache } from '../manifestService.ts';
import {
  describePublishedCopy,
  getPublishedCopies,
  getTableNotes,
  type PublishedCopies,
} from './catalogPublication.ts';
import { tallyColumnByYear, tallyDistinctRecords, type YearTally } from './yearTally.ts';

/** Reading one date from every row of a larger table would keep readers waiting for minutes. */
const MAX_ROWS_TO_DATE = 5_000_000;
/** Sources read at the same time while the index is built. */
const CONCURRENT_SOURCES = 4;

/**
 * Files never change once published, so a new release re-reads only the tables it replaced.
 * A date that was still ahead when the file was read stays out of the count until then.
 */
const tallyCache = new TtlCache<YearTally>({ ttlMs: 7 * 24 * 60 * 60 * 1000, maxEntries: 128 });

type RecordCount = Pick<
  SourceCoverage,
  'recordCount' | 'dateState' | 'years' | 'newest' | 'unusableDates'
>;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** The list of published copies only adds dates, so the page works without it. */
async function getPublishedCopiesOrNone(): Promise<PublishedCopies> {
  try {
    return await getPublishedCopies();
  } catch (err) {
    logDegradedRead('sources', 'publication', err);
    return new Map();
  }
}

/** Counts each record once, for a table that keeps several copies of some records. */
async function countDistinctRecords(
  guide: SourceGuide,
  idColumn: string,
  manifest: CatalogManifestCache,
  asOf: string
): Promise<RecordCount> {
  const { table, dateColumn, earliestYear = 1789 } = guide.records;
  try {
    const tally = await tallyDistinctRecords(manifest, table, idColumn, dateColumn, { earliestYear, latestDay: asOf });
    return {
      recordCount: tally.records,
      dateState: tally.years.length > 0 ? 'dated' : 'no-dates',
      years: tally.years,
      newest: tally.newest,
      unusableDates: tally.unusable,
    };
  } catch (err) {
    // The number of rows would be a wrong count, so there is none.
    logDegradedRead('sources', `${table}.${idColumn}`, err);
    return { recordCount: null, dateState: 'unreadable', years: [], newest: null, unusableDates: 0 };
  }
}

async function readDates(
  guide: SourceGuide,
  manifest: CatalogManifestCache,
  asOf: string
): Promise<Pick<SourceCoverage, 'dateState' | 'years' | 'newest' | 'unusableDates'>> {
  const { table, dateColumn, earliestYear = 1789 } = guide.records;
  const none = { years: [], newest: null, unusableDates: 0 };
  if (!dateColumn) return { dateState: 'no-dates', ...none };
  const entry = manifest.byTableName[table];
  if (entry.rowCount > MAX_ROWS_TO_DATE) return { dateState: 'too-large', ...none };
  try {
    const files = (entry.parts ?? [entry]).map((part) => part.url).join('|');
    const key = `${dateColumn}::${files}`;
    const tally = await tallyCache.getOrLoad(key, () =>
      tallyColumnByYear(manifest, table, dateColumn, { earliestYear, latestDay: asOf })
    );
    return {
      dateState: tally.years.length > 0 ? 'dated' : 'no-dates',
      years: tally.years,
      newest: tally.newest,
      unusableDates: tally.unusable,
    };
  } catch (err) {
    logDegradedRead('sources', `${table}.${dateColumn}`, err);
    return { dateState: 'unreadable', ...none };
  }
}

async function measureSource(
  guide: SourceGuide,
  manifest: CatalogManifestCache,
  copies: PublishedCopies,
  asOf: string
): Promise<SourceCoverage> {
  const { table, idColumn } = guide.records;
  const entry = manifest.byTableName[table];
  if (!entry?.url) {
    logDegradedRead('sources', table, 'not listed in the catalog');
    return {
      id: guide.id,
      recordCount: null,
      dateState: 'unreadable',
      years: [],
      newest: null,
      unusableDates: 0,
      publishedOn: null,
      newerCopyPublished: false,
    };
  }
  return {
    id: guide.id,
    ...(idColumn
      ? await countDistinctRecords(guide, idColumn, manifest, asOf)
      : { recordCount: entry.rowCount, ...(await readDates(guide, manifest, asOf)) }),
    ...describePublishedCopy(entry, copies.get(table)),
  };
}

/**
 * How far back each main source goes, how recent it is, and how many records each year holds.
 * Optional staged sources whose tables are not yet in the live catalog are omitted cleanly until published.
 */
export async function getSourcesIndex(): Promise<SourcesPayload> {
  const [manifest, copies] = await Promise.all([getLiveManifest(), getPublishedCopiesOrNone()]);
  const asOf = today();
  const activeGuides = SOURCE_GUIDES.filter(
    (guide) => !guide.optional || Boolean(manifest.byTableName[guide.records.table]?.url)
  );
  const sources: SourceCoverage[] = new Array(activeGuides.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENT_SOURCES }, async () => {
      while (next < activeGuides.length) {
        const index = next++;
        sources[index] = await measureSource(activeGuides[index], manifest, copies, asOf);
      }
    })
  );
  return { asOf, updatedDate: manifest.updatedDate, sources };
}

/** One source with its tables, or null when there is no such source (or an optional staged source is not yet live). */
export async function getSourceDetail(id: string): Promise<SourceDetailPayload | null> {
  const guide = getSourceGuide(id);
  if (!guide) return null;
  const [manifest, copies, notes] = await Promise.all([
    getLiveManifest(),
    getPublishedCopiesOrNone(),
    getTableNotes().catch((err: unknown): ReadonlyMap<string, string> => {
      logDegradedRead('sources', 'table notes', err);
      return new Map();
    }),
  ]);
  if (guide.optional && !manifest.byTableName[guide.records.table]?.url) return null;
  const asOf = today();
  const tables = [guide.records.table, ...guide.otherTables].flatMap((tableName) => {
    const rowCount = manifest.byTableName[tableName]?.rowCount;
    if (rowCount === undefined) {
      if (!guide.optional) logDegradedRead('sources', tableName, 'not listed in the catalog');
      return [];
    }
    return [{ tableName, rowCount, note: notes.get(tableName) ?? null }];
  });
  return {
    asOf,
    updatedDate: manifest.updatedDate,
    coverage: await measureSource(guide, manifest, copies, asOf),
    tables,
  };
}
