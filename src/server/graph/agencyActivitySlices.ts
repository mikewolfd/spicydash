import { SPICYGOV_POINTER_URL } from '../../config/catalogUrls.ts';
import { asRawString as str, formatIsoDate } from '../../utils/civicPrimitives.ts';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import {
  readBoundedParquetSlice,
  type ExtendedManifestView,
} from '../core/parquetSlice.ts';
import { logDegradedRead } from '../logger.ts';
import { getCatalogManifest } from '../manifestService.ts';
import type {
  AgencyActivitySlices,
  AgencyFccFilingRow,
  AgencyGaoRecRow,
  AgencyOiraReviewRow,
  GaoReportMeta,
  StaleFallbackSlot,
} from './graphTypes.ts';
import {
  GRAPH_CACHE_TTL_MS,
  parseGraphBool,
  readManifestParquet,
  readParquetColumnsRange,
} from './parquetLoaders.ts';
import { loadWithStaleFallback } from './staleFallback.ts';

const AGENCY_ACTIVITY_STORE = new TtlCache<AgencyActivitySlices>({
  ttlMs: GRAPH_CACHE_TTL_MS,
  maxEntries: 1,
});

let lastGoodAgencyActivity: StaleFallbackSlot<AgencyActivitySlices> | null = null;

export function normalizeOiraActivityRows(
  rawRows: Record<string, unknown>[]
): AgencyOiraReviewRow[] {
  return rawRows
    .map((r) => ({
      rin: str(r.rin),
      agencyCode: str(r.agency_code),
      agencyName: str(r.agency_name),
      title: str(r.title),
      stage: str(r.stage) || 'Rulemaking',
      status: str(r.review_status) || 'Active',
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
      const status = str(r.status).trim() || 'Open';
      const listedOpen =
        r.listed_open === true ||
        r.listed_open === 'true' ||
        (r.listed_open == null && /open/i.test(status));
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
        status,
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
    const procs = Array.isArray(r.proceedings)
      ? (r.proceedings as Record<string, unknown>[])
      : [];
    const filers = Array.isArray(r.filers)
      ? (r.filers as Record<string, unknown>[])
      : [];
    const bureaus = Array.isArray(r.bureaus)
      ? (r.bureaus as Record<string, unknown>[])
      : [];

    const seenProcsInRow = new Set<string>();
    for (const p of procs) {
      const pName = str(p?.name || p?.id_proceeding).trim();
      if (pName && !seenProcsInRow.has(pName)) {
        seenProcsInRow.add(pName);
        fccProceedingCounts.set(pName, (fccProceedingCounts.get(pName) ?? 0) + 1);
      }
    }

    const p0 = procs[0] ?? {};
    const f0 = filers[0] ?? {};
    const b0 = bureaus[0] ?? {};
    const row: AgencyFccFilingRow = {
      submissionId: str(r.id_submission).trim(),
      docket: str(p0.name || p0.id_proceeding).trim(),
      filer: str(f0.name || p0.description_display || p0.description).trim(),
      bureau: str(b0.name || p0.bureau_name).trim() || 'FCC',
      date: formatIsoDate(r.date_received || p0.created_date),
      submissionType: str(r.submission_type).trim() || 'Filing',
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
    if (fccFilings.length >= 300) break;
    if (row.submissionId) {
      if (seenFccSubId.has(row.submissionId)) continue;
      seenFccSubId.add(row.submissionId);
    }
    fccFilings.push(row);
  }

  return { fccFilings, fccProceedingCounts };
}

function createEmptyAgencyActivitySlices(): AgencyActivitySlices {
  return {
    oiraRules: [],
    oiraAgencyPairs: null,
    oiraSampleSize: 0,
    oiraTableTotalRows: 0,
    oiraFailed: true,
    gaoRecs: [],
    gaoReportsByNumber: new Map(),
    gaoSampleSize: 0,
    gaoTableTotalRows: 0,
    gaoIsExact: false,
    gaoFailed: true,
    fccFilings: [],
    fccProceedingCounts: new Map(),
    fccReleaseTotalRows: 0,
    fccSampleSize: 0,
    fccFailed: true,
    stale: false,
    staleAsOf: null,
  };
}

export async function getAgencyActivitySlices(): Promise<AgencyActivitySlices> {
  const cachedFresh = AGENCY_ACTIVITY_STORE.get('agency-activity');
  if (cachedFresh) return cachedFresh;

  const outcome = await loadWithStaleFallback<AgencyActivitySlices>({
    load: async () =>
      AGENCY_ACTIVITY_STORE.getOrLoad('agency-activity', async () => {
        const spicygovMan = await getCatalogManifest(SPICYGOV_POINTER_URL);
        const manifestView: ExtendedManifestView = {
          releaseId: spicygovMan.releaseId,
          releaseShortId: spicygovMan.releaseShortId,
          updatedDate: new Date().toISOString().slice(0, 10),
          byTableName: spicygovMan.byTableName,
          tableRowCounts: spicygovMan.tableRowCounts,
        };

        const oiraEntry = spicygovMan.byTableName['oira_reviews'];
        const gaoEntry = spicygovMan.byTableName['gao_recommendations'];
        const gaoReportsEntry = spicygovMan.byTableName['gao_reports'];
        const fccEntry = spicygovMan.byTableName['fcc_filings'];

        const oiraTableTotalRows = oiraEntry?.rowCount ?? 0;
        const gaoTableTotalRows = gaoEntry?.rowCount ?? 0;
        const fccReleaseTotalRows = fccEntry?.rowCount ?? 0;

        const oiraCols = [
          'rin',
          'agency_code',
          'agency_name',
          'title',
          'stage',
          'review_status',
          'received_date',
          'economically_significant',
        ];
        const gaoCols = [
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
        ];
        const fccCols = [
          'id_submission',
          'proceedings',
          'filers',
          'bureaus',
          'date_received',
          'submission_type',
        ];

        const [oiraRes, oiraExactColsRes, gaoFullRes, gaoReportsRes, fccRes] = await Promise.allSettled([
          oiraEntry?.url && oiraTableTotalRows > 0
            ? readParquetColumnsRange(oiraEntry.url, oiraCols, Math.min(oiraTableTotalRows, 1500))
            : readBoundedParquetSlice(manifestView, 'oira_reviews', oiraCols, 1500).then((res) => res.rows),
          oiraEntry?.url && oiraTableTotalRows > 0 && oiraTableTotalRows <= 100_000
            ? readParquetColumnsRange(oiraEntry.url, ['rin', 'agency_code', 'agency_name'], oiraTableTotalRows)
            : Promise.resolve(null),
          gaoEntry?.url && gaoTableTotalRows > 0 && gaoTableTotalRows <= 15_000
            ? readManifestParquet(spicygovMan, 'gao_recommendations', gaoCols)
            : readBoundedParquetSlice(manifestView, 'gao_recommendations', gaoCols, 1500).then((res) => res.rows),
          gaoReportsEntry?.url
            ? readManifestParquet(spicygovMan, 'gao_reports', [
                'report_id',
                'report_number',
                'title',
                'published_date',
                'url',
              ])
            : Promise.resolve([]),
          fccEntry?.url && fccReleaseTotalRows > 0 && fccReleaseTotalRows <= 40_000
            ? readManifestParquet(spicygovMan, 'fcc_filings', fccCols)
            : readBoundedParquetSlice(manifestView, 'fcc_filings', fccCols, 300).then((res) => res.rows),
        ]);

        const oiraFailed = oiraRes.status === 'rejected';
        const oiraRawRows = oiraRes.status === 'fulfilled' ? oiraRes.value : [];
        const oiraRules = normalizeOiraActivityRows(oiraRawRows);
        const oiraAgencyPairs =
          oiraExactColsRes.status === 'fulfilled' &&
          Array.isArray(oiraExactColsRes.value) &&
          oiraExactColsRes.value.length > 0
            ? oiraExactColsRes.value.map((r) => ({
                rin: str(r.rin),
                agencyCode: str(r.agency_code),
                agencyName: str(r.agency_name),
              }))
            : null;

        const gaoReportsRaw = gaoReportsRes.status === 'fulfilled' ? gaoReportsRes.value : [];
        const gaoFailed = gaoFullRes.status === 'rejected';
        const gaoRawRows = gaoFullRes.status === 'fulfilled' ? gaoFullRes.value : [];
        const { gaoReportsByNumber, gaoRecs } = indexGaoReportsAndRecommendations(gaoReportsRaw, gaoRawRows);
        const gaoIsExact = !gaoFailed && gaoTableTotalRows > 0 && gaoRawRows.length >= gaoTableTotalRows;

        const fccFailed = fccRes.status === 'rejected';
        const fccRawRows = fccRes.status === 'fulfilled' ? fccRes.value : [];
        const { fccFilings, fccProceedingCounts } = normalizeFccActivityFilings(fccRawRows);

        return {
          oiraRules,
          oiraAgencyPairs,
          oiraSampleSize: oiraRawRows.length,
          oiraTableTotalRows,
          oiraFailed,
          gaoRecs,
          gaoReportsByNumber,
          gaoSampleSize: gaoRawRows.length,
          gaoTableTotalRows,
          gaoIsExact,
          gaoFailed,
          fccFilings,
          fccProceedingCounts,
          fccReleaseTotalRows,
          fccSampleSize: fccFilings.length,
          fccFailed,
          stale: false,
          staleAsOf: new Date().toISOString(),
        };
      }),
    getLastGood: () => lastGoodAgencyActivity,
    setLastGood: (slot) => {
      lastGoodAgencyActivity = slot;
    },
    emptyValue: createEmptyAgencyActivitySlices(),
    onError: (err) => logDegradedRead('multiCatalog', 'agencyActivitySlices', err),
  });

  if (outcome.stale) {
    return {
      ...outcome.data,
      stale: true,
      staleAsOf: outcome.asOf,
    };
  }
  return outcome.data;
}
