import { SPICYGOV_POINTER_URL } from '../../config/catalogUrls.ts';
import { asRawString as str, formatIsoDate } from '../../utils/civicPrimitives.ts';
import { parseExecutiveOrderRenditions } from '../../utils/officialUrlComposer.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import { kindKey, type FiledTable } from '../core/lookupFiles.ts';
import { logDegradedRead } from '../logger.ts';
import { getCatalogManifest } from '../manifestService.ts';
import type { ExecutiveOrderArchiveRow, StaleFallbackSlot } from './graphTypes.ts';
import { groupOrderDocuments } from './eoCorrections.ts';
import { GRAPH_CACHE_TTL_MS, readManifestParquet } from './parquetLoaders.ts';
import { loadWithStaleFallback } from './staleFallback.ts';

export const EXECUTIVE_ORDERS: FiledTable = {
  table: 'executive_order_observations',
  keyColumn: 'order',
  columns: [
    'executive_order_number', 'document_number', 'signing_date', 'publication_date', 'title',
    'president_name', 'body_text', 'offered_renditions_json', 'raw_metadata_json',
  ],
  keysOf: (row) => [str(row.executive_order_number), str(row.document_number), kindKey('title', str(row.title).trim())],
  // An order comes with its whole text
  rowsPerFile: 4,
};

const EO_ARCHIVE_STORE = new TtlCache<{
  rows: ExecutiveOrderArchiveRow[];
  failed: boolean;
  stale: boolean;
  asOf: string | null;
}>({
  ttlMs: GRAPH_CACHE_TTL_MS,
  maxEntries: 1,
});

let lastGoodEoArchive: StaleFallbackSlot<ExecutiveOrderArchiveRow[]> | null = null;

/** One entry per order, newest first, with any correction documents attached. */
export function transformExecutiveOrderRows(
  rawRows: Record<string, unknown>[]
): ExecutiveOrderArchiveRow[] {
  const documents = rawRows
    .map((r): ExecutiveOrderArchiveRow => {
      const eoNumber = str(r.executive_order_number);
      const documentNumber = str(r.document_number);
      const links = parseExecutiveOrderRenditions(
        r.offered_renditions_json,
        documentNumber,
        eoNumber
      );
      return {
        eoNumber,
        documentNumber,
        signingDate: formatIsoDate(r.signing_date),
        publicationDate: formatIsoDate(r.publication_date),
        title: str(r.title),
        president: str(r.president_name),
        bodyText: str(r.body_text),
        rawMetadataJson: str(r.raw_metadata_json),
        htmlUrl: links.htmlUrl,
        pdfUrl: links.pdfUrl,
      };
    })
    .filter((r) => Boolean(r.title || r.eoNumber));

  return groupOrderDocuments(documents)
    .map(({ original, corrections }) =>
      corrections.length === 0
        ? original
        : {
            ...original,
            corrections: corrections.map(({ documentNumber, publicationDate, htmlUrl, pdfUrl }) => ({
              documentNumber,
              publicationDate,
              htmlUrl,
              pdfUrl,
            })),
          }
    )
    .sort((a, b) =>
      (b.signingDate || b.publicationDate).localeCompare(
        a.signingDate || a.publicationDate
      )
    );
}

export async function getExecutiveOrderArchive(): Promise<{
  rows: ExecutiveOrderArchiveRow[];
  failed: boolean;
  stale: boolean;
  asOf: string | null;
}> {
  const cachedFresh = EO_ARCHIVE_STORE.get('eo-archive');
  if (cachedFresh) return cachedFresh;

  const outcome = await loadWithStaleFallback<ExecutiveOrderArchiveRow[]>({
    load: async () => {
      const cached = await EO_ARCHIVE_STORE.getOrLoad('eo-archive', async () => {
        const spicygovMan = await getCatalogManifest(SPICYGOV_POINTER_URL);
        const rawRows = await readManifestParquet(
          spicygovMan,
          'executive_order_observations',
          EXECUTIVE_ORDERS.columns
        );

        const rows = transformExecutiveOrderRows(rawRows);
        if (rows.length === 0) {
          throw new Error('Empty executive_order_observations result');
        }
        return {
          rows,
          failed: false,
          stale: false,
          asOf: new Date().toISOString(),
        };
      });
      return cached.rows;
    },
    getLastGood: () => lastGoodEoArchive,
    setLastGood: (slot) => {
      lastGoodEoArchive = slot;
    },
    emptyValue: [],
    onError: (err) => logDegradedRead('multiCatalog', 'executive_order_observations', err),
  });

  return {
    rows: outcome.data,
    failed: outcome.failed,
    stale: outcome.stale,
    asOf: outcome.asOf,
  };
}
