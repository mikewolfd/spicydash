import { SPICYGOV_POINTER_URL } from '../../config/catalogUrls.ts';
import { asRawString as str, formatIsoDate } from '../../utils/civicPrimitives.ts';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer.ts';
import {
  FCC_FILINGS_BASE_COLUMNS,
  parseFccFilingRow,
} from '../core/fccFilings.ts';
import {
  readBoundedParquetSlice,
  type ExtendedManifestView,
} from '../core/parquetSlice.ts';
import { logDegradedRead } from '../logger.ts';
import { getCatalogManifest, type CatalogManifestCache } from '../manifestService.ts';
import type {
  AgencyActivitySlices,
  AgencyFccFilingRow,
  AgencyGaoRecRow,
  AgencyOiraReviewRow,
  GaoReportMeta,
} from './graphTypes.ts';
import {
  GRAPH_CACHE_TTL_MS,
  GRAPH_RETRY_MS,
  parseGraphBool,
  readManifestParquet,
} from './parquetLoaders.ts';
import { RefreshingSnapshot } from './refreshingSnapshot.ts';
import { NOT_REPORTED } from '../reportedText.ts';

/** Tables up to this size are read in full; larger ones as a labelled sample. */
const FULL_READ_MAX_ROWS = 100_000;
/** Recent FCC filings kept for display. Counts always use every row read. */
const FCC_DISPLAY_LIMIT = 300;

export function normalizeOiraActivityRows(
  rawRows: Record<string, unknown>[]
): AgencyOiraReviewRow[] {
  return rawRows
    .map((r) => ({
      rin: str(r.rin),
      agencyCode: str(r.agency_code),
      agencyName: str(r.agency_name),
      title: str(r.title),
      stage: str(r.stage) || NOT_REPORTED,
      status: str(r.review_status) || NOT_REPORTED,
      receivedDate: formatIsoDate(r.received_date),
      econSignificant: parseGraphBool(r.economically_significant),
    }))
    .filter((r) => Boolean(r.title))
    .sort((a, b) => b.receivedDate.localeCompare(a.receivedDate));
}

export function indexGaoReportsAndRecommendations(
  gaoReportsRaw: Record<string, unknown>[],
  gaoRawRows: Record<string, unknown>[]
): {
  gaoReportsByNumber: Map<string, GaoReportMeta>;
  gaoRecs: AgencyGaoRecRow[];
} {
  const gaoReportsById = new Map<string, GaoReportMeta>();
  const gaoReportsByNumber = new Map<string, GaoReportMeta>();

  for (const rep of gaoReportsRaw) {
    const reportId = str(rep.report_id).trim().toLowerCase();
    const reportNumber = str(rep.report_number).trim().toUpperCase();
    const title = str(rep.title).trim();
    const publishedDate = formatIsoDate(rep.published_date);
    const rawUrl = str(rep.url).trim();
    const url = /^https?:\/\//i.test(rawUrl)
      ? rawUrl
      : reportNumber
        ? `https://www.gao.gov/products/${encodeURIComponent(reportNumber.toLowerCase())}`
        : '';
    if (!reportId && !reportNumber) continue;
    const meta: GaoReportMeta = {
      reportId,
      reportNumber: reportNumber || reportId.toUpperCase(),
      title,
      publishedDate,
      url,
    };
    if (reportId) gaoReportsById.set(reportId, meta);
    if (meta.reportNumber) gaoReportsByNumber.set(meta.reportNumber, meta);
  }

  const gaoRecs: AgencyGaoRecRow[] = gaoRawRows
    .map((r) => {
      const reportId = str(r.report_id).trim().toLowerCase();
      const rawPubNum = str(r.publication_number).trim().toUpperCase();
      const joinedReport =
        (reportId ? gaoReportsById.get(reportId) : undefined) ??
        (rawPubNum ? gaoReportsByNumber.get(rawPubNum) : undefined);
      const pubNum =
        joinedReport?.reportNumber ||
        rawPubNum ||
        (reportId ? reportId.toUpperCase() : '');
      const title = joinedReport?.title || str(r.publication_title).trim();
      const status = str(r.status).trim();
      const listedOpen =
        r.listed_open === true ||
        r.listed_open === 'true' ||
        (r.listed_open == null && /^open\b/i.test(status));
      const fallbackLink = pubNum
        ? composeOfficialSourceLink(pubNum, 'gaoReport')?.url || ''
        : '';
      return {
        recId: str(r.recommendation_id),
        reportId,
        recNumber: str(r.recommendation_number).trim(),
        pubNum,
        title,
        recommendation: str(r.recommendation).trim(),
        date: formatIsoDate(r.publication_date) || joinedReport?.publishedDate || '',
        agency: str(r.agency).trim(),
        status: status || NOT_REPORTED,
        listedOpen,
        statusAsOf: formatIsoDate(r.status_as_of),
        priority: str(r.priority).trim(),
        url: joinedReport?.url || fallbackLink,
      };
    })
    .filter((r) => Boolean(r.title && r.agency))
    .sort((a, b) => b.date.localeCompare(a.date));

  return { gaoReportsByNumber, gaoRecs };
}

export function normalizeFccActivityFilings(
  fccRawRows: Record<string, unknown>[]
): {
  fccFilings: AgencyFccFilingRow[];
  fccProceedingCounts: Map<string, number>;
} {
  const fccProceedingCounts = new Map<string, number>();
  const normalizedFccAll: AgencyFccFilingRow[] = [];

  for (const r of fccRawRows) {
    const parsed = parseFccFilingRow(r);

    const seenProcsInRow = new Set<string>();
    for (const pName of parsed.proceedingIds) {
      if (pName && !seenProcsInRow.has(pName)) {
        seenProcsInRow.add(pName);
        fccProceedingCounts.set(pName, (fccProceedingCounts.get(pName) ?? 0) + 1);
      }
    }

    const row: AgencyFccFilingRow = {
      submissionId: parsed.submissionId,
      docket: parsed.firstProceedingName || parsed.firstProceedingId,
      filer: parsed.firstFilerName || parsed.firstProceedingDescription,
      bureau: parsed.firstBureauName || parsed.firstProceedingBureauName || 'FCC',
      date: formatIsoDate(
        parsed.rawDateReceived || parsed.firstProceedingCreatedDate
      ),
      submissionType: parsed.submissionType || 'Filing',
    };
    if (row.filer || row.docket || row.submissionId) {
      normalizedFccAll.push(row);
    }
  }

  normalizedFccAll.sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    if (cmp !== 0) return cmp;
    return b.submissionId.localeCompare(a.submissionId);
  });

  const seenFccSubId = new Set<string>();
  const fccFilings: AgencyFccFilingRow[] = [];
  for (const row of normalizedFccAll) {
    if (fccFilings.length >= FCC_DISPLAY_LIMIT) break;
    if (row.submissionId) {
      if (seenFccSubId.has(row.submissionId)) continue;
      seenFccSubId.add(row.submissionId);
    }
    fccFilings.push(row);
  }

  return { fccFilings, fccProceedingCounts };
}

type OiraSlice = Pick<
  AgencyActivitySlices,
  'oiraRules' | 'oiraAgencyPairs' | 'oiraSampleSize' | 'oiraTableTotalRows' | 'oiraFailed'
>;
type GaoSlice = Pick<
  AgencyActivitySlices,
  'gaoRecs' | 'gaoReportsByNumber' | 'gaoSampleSize' | 'gaoTableTotalRows' | 'gaoIsExact' | 'gaoFailed'
>;
type FccSlice = Pick<
  AgencyActivitySlices,
  'fccFilings' | 'fccProceedingCounts' | 'fccReleaseTotalRows' | 'fccSampleSize' | 'fccFailed'
>;

const EMPTY_OIRA: OiraSlice = {
  oiraRules: [],
  oiraAgencyPairs: null,
  oiraSampleSize: 0,
  oiraTableTotalRows: 0,
  oiraFailed: true,
};

function emptyGao(): GaoSlice {
  return {
    gaoRecs: [],
    gaoReportsByNumber: new Map(),
    gaoSampleSize: 0,
    gaoTableTotalRows: 0,
    gaoIsExact: false,
    gaoFailed: true,
  };
}

function emptyFcc(): FccSlice {
  return {
    fccFilings: [],
    fccProceedingCounts: new Map(),
    fccReleaseTotalRows: 0,
    fccSampleSize: 0,
    fccFailed: true,
  };
}

async function readActivityRows(
  manifest: CatalogManifestCache,
  table: string,
  newestBy: string,
  columns: string[]
): Promise<{ rows: Record<string, unknown>[]; totalRows: number; isWhole: boolean }> {
  const totalRows = manifest.byTableName[table]?.rowCount ?? 0;
  if (totalRows > 0 && totalRows <= FULL_READ_MAX_ROWS) {
    return { rows: await readManifestParquet(manifest, table, columns), totalRows, isWhole: true };
  }
  const view: ExtendedManifestView = {
    releaseId: manifest.releaseId,
    releaseShortId: manifest.releaseShortId,
    updatedDate: manifest.updatedDate,
    byTableName: manifest.byTableName,
    tableRowCounts: manifest.tableRowCounts,
  };
  const slice = await readBoundedParquetSlice(view, table, columns, FULL_READ_MAX_ROWS, FULL_READ_MAX_ROWS, {
    newestBy,
  });
  return { rows: slice.rows, totalRows, isWhole: slice.coverage.state !== 'partial_sample' };
}

export function buildOiraSlice(rows: Record<string, unknown>[], totalRows: number): OiraSlice {
  const readEveryRow = totalRows > 0 && rows.length >= totalRows;
  return {
    oiraRules: normalizeOiraActivityRows(rows),
    oiraAgencyPairs: readEveryRow
      ? rows.map((r) => ({
          rin: str(r.rin),
          agencyCode: str(r.agency_code),
          agencyName: str(r.agency_name),
        }))
      : null,
    oiraSampleSize: rows.length,
    oiraTableTotalRows: totalRows,
    oiraFailed: false,
  };
}

export function buildFccSlice(rows: Record<string, unknown>[], totalRows: number): FccSlice {
  return {
    ...normalizeFccActivityFilings(rows),
    fccReleaseTotalRows: totalRows,
    fccSampleSize: rows.length,
    fccFailed: false,
  };
}

async function loadOiraSlice(manifest: CatalogManifestCache): Promise<OiraSlice> {
  const { rows, totalRows } = await readActivityRows(manifest, 'oira_reviews', 'received_date', [
    'rin',
    'agency_code',
    'agency_name',
    'title',
    'stage',
    'review_status',
    'received_date',
    'economically_significant',
  ]);
  return buildOiraSlice(rows, totalRows);
}

async function loadGaoSlice(manifest: CatalogManifestCache): Promise<GaoSlice> {
  const [recommendations, reports] = await Promise.all([
    readActivityRows(manifest, 'gao_recommendations', 'publication_date', [
      'recommendation_id',
      'report_id',
      'recommendation_number',
      'publication_number',
      'publication_title',
      'publication_date',
      'agency',
      'recommendation',
      'status',
      'listed_open',
      'status_as_of',
      'priority',
    ]),
    manifest.byTableName.gao_reports
      ? readManifestParquet(manifest, 'gao_reports', [
          'report_id',
          'report_number',
          'title',
          'published_date',
          'url',
        ])
      : [],
  ]);
  const { rows, totalRows, isWhole } = recommendations;
  return {
    ...indexGaoReportsAndRecommendations(reports, rows),
    gaoSampleSize: rows.length,
    gaoTableTotalRows: totalRows,
    gaoIsExact: isWhole && totalRows > 0,
    gaoFailed: false,
  };
}

async function loadFccSlice(manifest: CatalogManifestCache): Promise<FccSlice> {
  const { rows, totalRows } = await readActivityRows(manifest, 'fcc_filings', 'date_received', [
    ...FCC_FILINGS_BASE_COLUMNS,
  ]);
  return buildFccSlice(rows, totalRows);
}

/**
 * Joins freshly loaded slices. A slice that failed (`null`) keeps the last good
 * copy, and the result is then marked stale with the date of that copy.
 */
export function mergeAgencyActivitySlices(
  fresh: { oira: OiraSlice | null; gao: GaoSlice | null; fcc: FccSlice | null },
  previous: AgencyActivitySlices | null,
  loadedAt: string
): AgencyActivitySlices {
  const canReuse = {
    oira: Boolean(previous && !previous.oiraFailed),
    gao: Boolean(previous && !previous.gaoFailed),
    fcc: Boolean(previous && !previous.fccFailed),
  };
  const pick = <T extends object>(slice: T | null, reusable: boolean, empty: T): T => {
    if (slice) return slice;
    if (!reusable || !previous) return empty;
    const kept = Object.keys(empty).map((key) => [key, previous[key as keyof AgencyActivitySlices]]);
    return Object.fromEntries(kept) as T;
  };
  const reused =
    (!fresh.oira && canReuse.oira) || (!fresh.gao && canReuse.gao) || (!fresh.fcc && canReuse.fcc);
  return {
    ...pick(fresh.oira, canReuse.oira, EMPTY_OIRA),
    ...pick(fresh.gao, canReuse.gao, emptyGao()),
    ...pick(fresh.fcc, canReuse.fcc, emptyFcc()),
    stale: reused,
    staleAsOf: reused ? (previous?.staleAsOf ?? null) : loadedAt,
  };
}

async function loadAgencyActivity(
  previous: AgencyActivitySlices | null
): Promise<AgencyActivitySlices> {
  const manifest = await getCatalogManifest(SPICYGOV_POINTER_URL);
  const attempt = <T>(table: string, load: Promise<T>): Promise<T | null> =>
    load.catch((err: unknown) => {
      logDegradedRead('multiCatalog', `agencyActivity:${table}`, err);
      return null;
    });
  const [oira, gao, fcc] = await Promise.all([
    attempt('oira_reviews', loadOiraSlice(manifest)),
    attempt('gao', loadGaoSlice(manifest)),
    attempt('fcc_filings', loadFccSlice(manifest)),
  ]);
  return mergeAgencyActivitySlices({ oira, gao, fcc }, previous, new Date().toISOString());
}

const AGENCY_ACTIVITY = new RefreshingSnapshot<AgencyActivitySlices>({
  ttlMs: GRAPH_CACHE_TTL_MS,
  retryMs: GRAPH_RETRY_MS,
  load: ({ previous }) => loadAgencyActivity(previous),
  isPartial: (slices) => slices.stale || slices.oiraFailed || slices.gaoFailed || slices.fccFailed,
  onError: (err) => logDegradedRead('multiCatalog', 'agencyActivitySlices', err),
});

export async function getAgencyActivitySlices(): Promise<AgencyActivitySlices> {
  try {
    const { value, stale, asOf } = await AGENCY_ACTIVITY.get();
    return stale && !value.stale ? { ...value, stale: true, staleAsOf: asOf } : value;
  } catch {
    // Expected: already logged by the snapshot; every slice is reported as failed.
    return { ...EMPTY_OIRA, ...emptyGao(), ...emptyFcc(), stale: false, staleAsOf: null };
  }
}
