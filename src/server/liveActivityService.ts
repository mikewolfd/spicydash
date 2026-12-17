import type {
  LiveActivityFeedPayload,
  LiveActivityItem,
  LiveStarterChip,
} from '../types/civic.ts';
import { formatUsdCompact } from '../utils/formatters.ts';
import {
  formatAdministrationTag,
  formatOrdinal,
  parseCommitteeActivityReportMeta,
} from '../utils/homepageFormatting.ts';
import {
  composeFccFilingUrl,
  composeFccProceedingUrl,
  composeOfficialSourceLink,
  parseExecutiveOrderRenditions,
} from '../utils/officialUrlComposer.ts';
import { readBoundedParquetSlice } from './extendedLiveInsights.ts';
import { getLiveManifest } from './liveInsightsService.ts';

const CACHE_TTL_MS = 15 * 60 * 1000;

interface CachedActivity {
  releaseId: string;
  computedAtMs: number;
  payload: LiveActivityFeedPayload;
}

let cachedActivity: CachedActivity | null = null;
let inFlightActivity: Promise<LiveActivityFeedPayload> | null = null;

function str(v: unknown, fallback = ''): string {
  if (v === null || v === undefined) return fallback;
  const s = String(v).trim();
  return s || fallback;
}

function num(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'string') {
    const cleaned = v.replace(/[$,\s]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export const RECENT_ACTIVITY_WINDOW_DAYS = 365;

/**
 * Parses a strict full ISO calendar date (YYYY-MM-DD) and caps it at maxIsoDate
 * (defaulting to today in UTC). Rejects year-only strings ("2024"), invalid dates,
 * and future dates.
 */
export function parseStrictIsoDate(
  v: unknown,
  maxIsoDate: string = new Date().toISOString().slice(0, 10)
): string {
  if (!v) return '';
  let iso = '';
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    iso = v.toISOString().slice(0, 10);
  } else {
    const s = String(v).trim();
    const match = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/);
    if (!match) return '';
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
      return '';
    }
    const verify = new Date(Date.UTC(year, month - 1, day));
    if (
      verify.getUTCFullYear() !== year ||
      verify.getUTCMonth() + 1 !== month ||
      verify.getUTCDate() !== day
    ) {
      return '';
    }
    iso = `${match[1]}-${match[2]}-${match[3]}`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  if (maxIsoDate && iso > maxIsoDate) return '';
  return iso;
}

export function subtractUtcDays(isoDate: string, days: number): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() - days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Filters candidate activity items to strictly dated records within a trailing
 * window relative to the latest actual dated record. Excludes historical/stale
 * rows (e.g. 1942 FARA, 1981 OIRA, 2013 CourtListener) and year-only entries.
 */
export function filterRecentActivityWindow(
  items: LiveActivityItem[],
  windowDays: number = RECENT_ACTIVITY_WINDOW_DAYS,
  maxIsoDate: string = new Date().toISOString().slice(0, 10)
): {
  items: LiveActivityItem[];
  windowStart: string;
  windowEnd: string;
  windowDays: number;
  excludedOlderCount: number;
} {
  const strictlyDated = items
    .map((item) => ({
      item,
      iso: parseStrictIsoDate(item.date, maxIsoDate),
    }))
    .filter((entry) => Boolean(entry.iso));

  if (strictlyDated.length === 0) {
    return {
      items: [],
      windowStart: '',
      windowEnd: '',
      windowDays,
      excludedOlderCount: items.length,
    };
  }

  let windowEnd = strictlyDated[0].iso;
  for (const entry of strictlyDated) {
    if (entry.iso > windowEnd) windowEnd = entry.iso;
  }
  const windowStart = subtractUtcDays(windowEnd, windowDays);

  const recent = strictlyDated
    .filter((entry) => entry.iso >= windowStart && entry.iso <= windowEnd)
    .sort((a, b) => b.iso.localeCompare(a.iso))
    .map((entry) => ({ ...entry.item, date: entry.iso }));

  return {
    items: recent,
    windowStart,
    windowEnd,
    windowDays,
    excludedOlderCount: items.length - recent.length,
  };
}

function humanizeSnakeCase(raw: string): string {
  return raw
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export function formatFecMatterLabel(rawType: string): string {
  const norm = rawType.trim().toLowerCase().replace(/[\s-]+/g, '_');
  switch (norm) {
    case 'administrative_fine':
    case 'admin_fine':
    case 'af':
      return 'Administrative Fine';
    case 'mur':
    case 'matter_under_review':
      return 'Enforcement Matter (MUR)';
    case 'adr':
    case 'alternative_dispute_resolution':
      return 'Alternative Dispute Resolution (ADR)';
    case 'audit':
      return 'Audit';
    case 'ao':
    case 'advisory_opinion':
      return 'Advisory Opinion';
    case '':
      return 'Enforcement Matter';
    default:
      return humanizeSnakeCase(rawType);
  }
}

export function formatFecStatusLabel(rawStatus: string): string {
  const s = rawStatus.trim();
  if (!s) return '';
  if (/[_-]/.test(s) || s === s.toLowerCase()) {
    return humanizeSnakeCase(s);
  }
  return s;
}

/**
 * Uses the real cleaned report title from house_activity_reports when present
 * instead of fabricating "<Committee> Activity Report".
 */
export function buildHouseActivityReportTitle(
  rawTitle: string,
  citation: string,
  maxLen = 112
): string {
  const cleanRaw = rawTitle.replace(/\s+/g, ' ').trim();
  if (cleanRaw) {
    const hasCitation =
      citation && cleanRaw.toLowerCase().includes(citation.toLowerCase());
    if (citation && !hasCitation) {
      const budget = Math.max(40, maxLen - citation.length - 3);
      return `${clip(cleanRaw, budget)} (${citation})`;
    }
    return clip(cleanRaw, maxLen);
  }
  return citation ? `Congressional Committee Report (${citation})` : 'Congressional Committee Report';
}

function fmtDate(v: unknown): string {
  return parseStrictIsoDate(v);
}

function clip(text: string, maxLen = 112): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen - 3);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,;:\-–]+$/, '').trimEnd()}...`;
}

function compareDescDate(a: string, b: string): number {
  return b.localeCompare(a);
}

function isHttpUrl(v: string): boolean {
  return /^https?:\/\//i.test(v.trim());
}

async function computeLiveActivityFeed(
  forceRefresh = false
): Promise<LiveActivityFeedPayload> {
  const manifest = await getLiveManifest(forceRefresh);

  const [
    oiraRes,
    fccRes,
    eoRes,
    sapRes,
    docketRes,
    scdbRes,
    senateTxRes,
    fecRes,
    faraRes,
    gaoRes,
    houseActRes,
  ] = await Promise.allSettled([
    readBoundedParquetSlice(
      manifest,
      'oira_reviews',
      [
        'rin',
        'agency_code',
        'agency_name',
        'title',
        'stage',
        'review_status',
        'received_date',
        'economically_significant',
      ],
      600
    ),
    readBoundedParquetSlice(
      manifest,
      'fcc_filings',
      [
        'id_submission',
        'proceedings',
        'filers',
        'bureaus',
        'date_received',
        'submission_type',
      ],
      20_000,
      20_000
    ),
    readBoundedParquetSlice(
      manifest,
      'executive_order_observations',
      [
        'executive_order_number',
        'document_number',
        'signing_date',
        'title',
        'president_name',
        'offered_renditions_json',
      ],
      400
    ),
    readBoundedParquetSlice(
      manifest,
      'administration_policy_statements',
      [
        'statement_id',
        'administration',
        'congress',
        'document_title',
        'date_issued',
        'archived_pdf_url',
      ],
      400
    ),
    readBoundedParquetSlice(
      manifest,
      'court_dockets',
      [
        'cl_docket_id',
        'case_name',
        'court',
        'docket_number',
        'date_filed',
        'nature_of_suit',
      ],
      500
    ),
    readBoundedParquetSlice(
      manifest,
      'scdb_cases',
      ['case_id', 'term', 'case_name', 'date_decision', 'maj_votes', 'min_votes', 'us_cite'],
      400
    ),
    readBoundedParquetSlice(
      manifest,
      'senate_disclosure_transactions',
      [
        'report_id',
        'row_number',
        'source_url',
        'transaction_date',
        'owner',
        'ticker',
        'asset_name',
        'transaction_type',
        'amount',
      ],
      500
    ),
    readBoundedParquetSlice(
      manifest,
      'fec_legal_matters',
      [
        'matter_id',
        'native_matter_id',
        'matter_type',
        'title',
        'status',
        'final_determination_amount',
        'report_year',
        'source_url',
      ],
      400
    ),
    readBoundedParquetSlice(
      manifest,
      'fara_foreign_principals',
      [
        'registration_number',
        'principal_name',
        'country',
        'registration_date',
        'relationship_status',
      ],
      400
    ),
    readBoundedParquetSlice(
      manifest,
      'gao_recommendations',
      [
        'publication_number',
        'publication_title',
        'publication_date',
        'agency',
        'status',
        'priority',
      ],
      10_000,
      10_000
    ),
    readBoundedParquetSlice(
      manifest,
      'house_activity_reports',
      [
        'package_id',
        'congress',
        'covered_congress',
        'title',
        'committee_name',
        'date_issued',
        'distinct_bills',
      ],
      300
    ),
  ]);

  const items: LiveActivityItem[] = [];

  // 1. Rulemaking: OIRA reviews (deduplicated strictly on stable RIN; generic RegInfo browser kept separate from title)
  if (oiraRes.status === 'fulfilled') {
    const valid = oiraRes.value.rows
      .map((r) => ({
        rin: str(r.rin),
        agencyCode: str(r.agency_code).toUpperCase(),
        agency: str(r.agency_name || r.agency_code),
        title: str(r.title),
        stage: str(r.stage, 'Rulemaking review'),
        status: str(r.review_status),
        date: fmtDate(r.received_date),
        econ: Boolean(r.economically_significant),
      }))
      .filter((r) => r.title && r.agency && r.date)
      .sort((a, b) => compareDescDate(a.date, b.date));

    const seenRins = new Set<string>();
    let added = 0;
    for (const r of valid) {
      if (added >= 4) break;
      if (r.rin) {
        if (seenRins.has(r.rin)) continue;
        seenRins.add(r.rin);
      }
      const detailParts = [
        r.agency,
        r.rin ? `RIN ${r.rin}` : '',
        r.status,
      ].filter(Boolean);
      items.push({
        id: `oira-${r.rin || `${r.date}-${added}`}`,
        date: r.date,
        branch: 'executive',
        stream: 'rulemaking',
        title: clip(r.title, 112),
        entityName: r.agency,
        entitySubtitle: 'OIRA rulemaking review',
        outcome: r.econ ? 'Major rule' : clip(r.stage, 28),
        tone: r.econ ? 'caution' : 'neutral',
        plainDetail: detailParts.join(' · '),
        stafferCitation: `RIN ${r.rin || 'Unassigned'} | ${r.stage}${r.status ? ` | ${r.status}` : ''}`,
        ddkTable: 'oira_reviews',
        targetInsightId: 'insight-rulemaking',
        targetArchetype: r.agencyCode ? 'federal-agency' : undefined,
        targetKey: r.agencyCode || undefined,
        sourceBrowse: {
          url: 'https://www.reginfo.gov/public/do/eoPackageMain',
          publisher: 'RegInfo.gov',
          label: 'Browse OIRA RegInfo.gov',
        },
      });
      added++;
    }
  }

  // 2. Rulemaking: FCC filings (deduplicated strictly on stable id_submission)
  if (fccRes.status === 'fulfilled') {
    const valid = fccRes.value.rows
      .map((r) => {
        const procs = Array.isArray(r.proceedings)
          ? (r.proceedings as Record<string, unknown>[])
          : [];
        const filers = Array.isArray(r.filers)
          ? (r.filers as Record<string, unknown>[])
          : [];
        const bureaus = Array.isArray(r.bureaus)
          ? (r.bureaus as Record<string, unknown>[])
          : [];
        const firstProc = procs[0] ?? {};
        const firstFiler = filers[0] ?? {};
        const firstBureau = bureaus[0] ?? {};
        return {
          submissionId: str(r.id_submission),
          name: str(firstFiler.name || firstProc.description_display || firstProc.description),
          proc: str(firstProc.name || firstProc.id_proceeding),
          bureau: str(firstBureau.name || firstProc.bureau_name),
          date: fmtDate(r.date_received || firstProc.created_date),
          subType: str(r.submission_type, 'Filing'),
        };
      })
      .filter((r) => r.name && r.date)
      .sort((a, b) => compareDescDate(a.date, b.date));

    const seenSub = new Set<string>();
    let added = 0;
    for (const r of valid) {
      if (added >= 2) break;
      if (r.submissionId) {
        if (seenSub.has(r.submissionId)) continue;
        seenSub.add(r.submissionId);
      }
      const detailParts = [
        r.bureau ? `FCC ${r.bureau}` : 'Federal Communications Commission',
        r.proc ? `Docket ${r.proc}` : '',
        r.subType,
      ].filter(Boolean);
      const filingUrl = r.submissionId
        ? composeFccFilingUrl(r.submissionId)
        : r.proc
          ? composeFccProceedingUrl(r.proc)
          : undefined;
      items.push({
        id: `fcc-${r.submissionId || `${r.date}-${added}`}`,
        date: r.date,
        branch: 'executive',
        stream: 'rulemaking',
        title: clip(r.name, 108),
        entityName: 'Federal Communications Commission',
        entitySubtitle: r.bureau || 'FCC ECFS',
        outcome: r.proc ? `Docket ${r.proc}` : r.subType,
        tone: 'neutral',
        plainDetail: detailParts.join(' · '),
        stafferCitation: `FCC ECFS | Proceeding ${r.proc || 'N/A'} | ${r.subType}`,
        ddkTable: 'fcc_filings',
        targetInsightId: 'insight-telecom-independent',
        targetArchetype: 'federal-agency',
        targetKey: 'Federal Communications Commission',
        externalUrl: filingUrl,
        externalLabel: r.submissionId ? 'FCC ECFS Filing' : r.proc ? 'FCC ECFS' : undefined,
      });
      added++;
    }
  }

  // 3. Executive Orders (deduplicated strictly on stable document_number / EO number)
  if (eoRes.status === 'fulfilled') {
    const valid = eoRes.value.rows
      .map((r) => ({
        num: str(r.executive_order_number),
        docNum: str(r.document_number),
        title: str(r.title),
        date: fmtDate(r.signing_date),
        president: str(r.president_name),
        renditionsJson: r.offered_renditions_json,
      }))
      .filter((r) => r.title && r.date)
      .sort((a, b) => compareDescDate(a.date, b.date));

    const seenEo = new Set<string>();
    let added = 0;
    for (const r of valid) {
      if (added >= 3) break;
      const stableId = r.docNum || r.num;
      if (stableId) {
        if (seenEo.has(stableId)) continue;
        seenEo.add(stableId);
      }
      const links = parseExecutiveOrderRenditions(
        r.renditionsJson,
        r.docNum,
        r.num
      );
      const detailParts = [
        r.president,
        r.docNum ? `FR Doc. ${r.docNum}` : '',
      ].filter(Boolean);
      items.push({
        id: `eo-${stableId || `${r.date}-${added}`}`,
        date: r.date,
        branch: 'executive',
        stream: 'rulemaking',
        title: r.num
          ? `Executive Order ${r.num}: ${clip(r.title, 90)}`
          : clip(r.title, 108),
        entityName: r.num ? `Executive Order ${r.num}` : r.president || 'Executive Office of the President',
        entitySubtitle: r.president || 'Presidential directive',
        outcome: 'Signed order',
        tone: 'neutral',
        plainDetail: detailParts.join(' · '),
        stafferCitation: `EO ${r.num || 'N/A'} | FR Doc ${r.docNum || 'N/A'} | Signed ${r.date}`,
        ddkTable: 'executive_order_observations',
        targetInsightId: 'insight-exec-leg-friction',
        targetArchetype: 'executive-order',
        targetKey: r.num || r.docNum || r.title,
        externalUrl: links.htmlUrl,
        externalLabel: 'FederalRegister.gov',
      });
      added++;
    }
  }

  // 4. Legislation: Statements of Administration Policy (deduplicated strictly on statement_id)
  if (sapRes.status === 'fulfilled') {
    const valid = sapRes.value.rows
      .map((r) => ({
        statementId: str(r.statement_id),
        title: str(r.document_title),
        admin: str(r.administration),
        congress: str(r.congress),
        date: fmtDate(r.date_issued),
        pdfUrl: str(r.archived_pdf_url),
      }))
      .filter((r) => r.title && r.date)
      .sort((a, b) => compareDescDate(a.date, b.date));

    const seenSap = new Set<string>();
    let added = 0;
    for (const r of valid) {
      if (added >= 3) break;
      if (r.statementId) {
        if (seenSap.has(r.statementId)) continue;
        seenSap.add(r.statementId);
      }
      const cleanAdmin = formatAdministrationTag(r.admin);
      const cleanTitle = r.title
        .replace(/\s*\([A-Z][a-z]+\s+\d{1,2},\s*\d{4}\)\s*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
      const detailParts = [
        cleanAdmin,
        r.congress ? `${formatOrdinal(r.congress)} Congress` : '',
      ].filter(Boolean);
      items.push({
        id: `sap-${r.statementId || `${r.date}-${added}`}`,
        date: r.date,
        branch: 'legislative',
        stream: 'legislation',
        title: clip(cleanTitle, 112),
        entityName: cleanAdmin,
        entitySubtitle: r.congress
          ? `${formatOrdinal(r.congress)} Congress`
          : 'Statement of Administration Policy',
        outcome: '',
        tone: 'neutral',
        plainDetail: detailParts.join(' · '),
        stafferCitation: `SAP | ${cleanAdmin} | ${r.congress ? `${formatOrdinal(r.congress)} Congress` : 'Congress'} | ${r.date}`,
        ddkTable: 'administration_policy_statements',
        targetInsightId: 'insight-bill-diffs',
        externalUrl: isHttpUrl(r.pdfUrl) ? r.pdfUrl : undefined,
        externalLabel: isHttpUrl(r.pdfUrl) ? 'Source PDF' : undefined,
      });
      added++;
    }
  }

  // 5. Courts: Federal Court Dockets (deduplicated strictly on cl_docket_id)
  if (docketRes.status === 'fulfilled') {
    const valid = docketRes.value.rows
      .map((r) => ({
        docketId: str(r.cl_docket_id),
        caseName: str(r.case_name),
        court: str(r.court, 'Federal court'),
        docket: str(r.docket_number),
        date: fmtDate(r.date_filed),
        suit: str(r.nature_of_suit),
      }))
      .filter((r) => r.caseName && r.date)
      .sort((a, b) => compareDescDate(a.date, b.date));

    const seenDockets = new Set<string>();
    let added = 0;
    for (const r of valid) {
      if (added >= 3) break;
      if (r.docketId) {
        if (seenDockets.has(r.docketId)) continue;
        seenDockets.add(r.docketId);
      }
      const detailParts = [
        r.court.toUpperCase(),
        r.docket ? `No. ${r.docket}` : '',
        r.suit,
      ].filter(Boolean);
      items.push({
        id: `docket-${r.docketId || `${r.date}-${added}`}`,
        date: r.date,
        branch: 'judicial',
        stream: 'courts',
        title: clip(r.caseName, 108),
        entityName: r.court.toUpperCase(),
        entitySubtitle: r.suit || 'Federal court docket',
        outcome: '',
        tone: 'neutral',
        plainDetail: detailParts.join(' · '),
        stafferCitation: `Court: ${r.court} | Docket ${r.docket || 'N/A'} | Filed ${r.date}`,
        ddkTable: 'court_dockets',
        targetInsightId: 'insight-loper-bright-risk',
        sourceBrowse: {
          url: 'https://www.courtlistener.com/',
          publisher: 'CourtListener',
          label: 'Browse CourtListener',
        },
      });
      added++;
    }
  }

  // 6. Courts: Supreme Court Rulings (deduplicated strictly on case_id)
  if (scdbRes.status === 'fulfilled') {
    const valid = scdbRes.value.rows
      .map((r) => ({
        caseId: str(r.case_id),
        caseName: str(r.case_name),
        date: fmtDate(r.date_decision),
        term: str(r.term),
        maj: num(r.maj_votes),
        min: num(r.min_votes),
        usCite: str(r.us_cite),
      }))
      .filter((r) => r.caseName && r.date)
      .sort((a, b) => compareDescDate(a.date, b.date));

    const seenCases = new Set<string>();
    let added = 0;
    for (const r of valid) {
      if (added >= 2) break;
      if (r.caseId) {
        if (seenCases.has(r.caseId)) continue;
        seenCases.add(r.caseId);
      }
      const voteLabel = r.maj > 0 ? `${r.maj}-${r.min} vote` : '';
      const detailParts = [
        'U.S. Supreme Court',
        r.term ? `OT ${r.term}` : '',
        voteLabel,
        r.usCite,
      ].filter(Boolean);
      items.push({
        id: `scdb-${r.caseId || `${r.date}-${added}`}`,
        date: r.date,
        branch: 'judicial',
        stream: 'courts',
        title: clip(r.caseName, 108),
        entityName: 'U.S. Supreme Court',
        entitySubtitle: r.term ? `OT ${r.term}` : 'Supreme Court',
        outcome: voteLabel,
        tone: r.min >= 3 ? 'caution' : 'neutral',
        plainDetail: detailParts.join(' · '),
        stafferCitation: `SCDB ${r.caseId || ''} | Term ${r.term} | ${voteLabel}`,
        ddkTable: 'scdb_cases',
        targetInsightId: 'insight-judiciary-precedent',
      });
      added++;
    }
  }

  // 7. Money: Senate Stock Disclosures (deduplicated strictly on report_id:row_number)
  if (senateTxRes.status === 'fulfilled') {
    const valid = senateTxRes.value.rows
      .map((r) => ({
        reportId: str(r.report_id),
        rowNum: str(r.row_number),
        sourceUrl: str(r.source_url),
        date: fmtDate(r.transaction_date),
        asset: str(r.asset_name),
        ticker: str(r.ticker),
        txType: str(r.transaction_type, 'Transaction'),
        amount: str(r.amount),
        owner: str(r.owner),
      }))
      .filter((r) => r.asset && r.date)
      .sort((a, b) => compareDescDate(a.date, b.date));

    const seenTx = new Set<string>();
    let added = 0;
    for (const r of valid) {
      if (added >= 3) break;
      const stableId = r.reportId
        ? `${r.reportId}:${r.rowNum || added}`
        : '';
      if (stableId) {
        if (seenTx.has(stableId)) continue;
        seenTx.add(stableId);
      }
      const tickerLabel = r.ticker && r.ticker !== '--' ? ` (${r.ticker})` : '';
      const detailParts = [
        r.txType,
        r.amount,
        r.owner ? `Owner: ${r.owner}` : '',
      ].filter(Boolean);
      items.push({
        id: `senate-tx-${stableId || `${r.date}-${added}`}`,
        date: r.date,
        branch: 'money',
        stream: 'money',
        title: `${clip(r.asset, 84)}${tickerLabel}`,
        entityName: 'Senate Financial Disclosures',
        entitySubtitle: r.txType,
        outcome: r.amount,
        tone: 'neutral',
        plainDetail: detailParts.join(' · '),
        stafferCitation: `STOCK Act PTR | ${r.txType} | ${r.amount}`,
        ddkTable: 'senate_disclosure_transactions',
        targetInsightId: 'insight-three-branch-trading',
        externalUrl: isHttpUrl(r.sourceUrl) ? r.sourceUrl : undefined,
        externalLabel: isHttpUrl(r.sourceUrl) ? 'Senate eFD' : undefined,
      });
      added++;
    }
  }

  // 8. Money: FEC Enforcement Matters (deduplicated strictly on matter_id / native_matter_id; strict full ISO date only)
  if (fecRes.status === 'fulfilled') {
    const valid = fecRes.value.rows
      .map((r) => ({
        matterId: str(r.matter_id || r.native_matter_id),
        nativeId: str(r.native_matter_id),
        typeLabel: formatFecMatterLabel(str(r.matter_type)),
        title: str(r.title),
        statusLabel: formatFecStatusLabel(str(r.status)),
        penalty: num(r.final_determination_amount),
        date: fmtDate(r.report_year),
        sourceUrl: str(r.source_url),
      }))
      .filter((r) => r.title && r.date)
      .sort((a, b) => compareDescDate(a.date, b.date) || b.penalty - a.penalty);

    const seenFec = new Set<string>();
    let added = 0;
    for (const r of valid) {
      if (added >= 2) break;
      if (r.matterId) {
        if (seenFec.has(r.matterId)) continue;
        seenFec.add(r.matterId);
      }
      const detailParts = [
        'Federal Election Commission',
        r.typeLabel,
        r.statusLabel,
        r.penalty > 0 ? `${formatUsdCompact(r.penalty)} civil penalty` : '',
      ].filter(Boolean);
      items.push({
        id: `fec-${r.matterId || added}`,
        date: r.date,
        branch: 'money',
        stream: 'money',
        title: r.nativeId
          ? `FEC ${r.typeLabel} ${r.nativeId}: ${clip(r.title, 78)}`
          : clip(r.title, 108),
        entityName: 'Federal Election Commission',
        entitySubtitle: r.typeLabel,
        outcome: r.penalty > 0 ? `${formatUsdCompact(r.penalty)} penalty` : '',
        tone: r.penalty > 0 ? 'negative' : 'neutral',
        plainDetail: detailParts.join(' · '),
        stafferCitation: `FEC ${r.typeLabel} ${r.nativeId} | ${r.statusLabel}`,
        ddkTable: 'fec_legal_matters',
        targetInsightId: 'insight-fec-fara-enforcement',
        externalUrl: isHttpUrl(r.sourceUrl) ? r.sourceUrl : undefined,
        externalLabel: isHttpUrl(r.sourceUrl) ? 'FEC.gov' : undefined,
      });
      added++;
    }
  }

  // 9. Money: FARA Foreign Principals (deduplicated strictly on registration_number; generic registry in sourceBrowse)
  if (faraRes.status === 'fulfilled') {
    const valid = faraRes.value.rows
      .map((r) => ({
        reg: str(r.registration_number),
        principal: str(r.principal_name),
        country: str(r.country),
        date: fmtDate(r.registration_date),
        status: str(r.relationship_status),
      }))
      .filter((r) => r.principal && r.date)
      .sort((a, b) => compareDescDate(a.date, b.date));

    const seenFara = new Set<string>();
    let added = 0;
    for (const r of valid) {
      if (added >= 2) break;
      if (r.reg) {
        if (seenFara.has(r.reg)) continue;
        seenFara.add(r.reg);
      }
      const detailParts = [
        r.country,
        r.reg ? `Reg. #${r.reg}` : '',
        r.status,
      ].filter(Boolean);
      items.push({
        id: `fara-${r.reg || `${r.date}-${added}`}`,
        date: r.date,
        branch: 'money',
        stream: 'money',
        title: clip(r.principal, 104),
        entityName: r.principal,
        entitySubtitle: r.country || 'FARA foreign principal',
        outcome: r.country,
        tone: 'neutral',
        plainDetail: detailParts.join(' · '),
        stafferCitation: `DOJ FARA | Reg #${r.reg || 'N/A'} | ${r.country}`,
        ddkTable: 'fara_foreign_principals',
        targetInsightId: 'insight-foreign-footprint',
        sourceBrowse: {
          url: 'https://efile.fara.gov/ords/fara/f?p=1381:1',
          publisher: 'DOJ FARA',
          label: 'Browse DOJ FARA registry',
        },
      });
      added++;
    }
  }

  // 10. Oversight: GAO Watchdog Recommendations (deduplicated strictly on publication_number)
  if (gaoRes.status === 'fulfilled') {
    const valid = gaoRes.value.rows
      .map((r) => ({
        pub: str(r.publication_number),
        title: str(r.publication_title),
        date: fmtDate(r.publication_date),
        agency: str(r.agency),
        status: str(r.status),
        priority: str(r.priority),
      }))
      .filter((r) => r.title && r.date)
      .sort((a, b) => compareDescDate(a.date, b.date));

    const seenPub = new Set<string>();
    let added = 0;
    for (const r of valid) {
      if (added >= 4) break;
      if (r.pub) {
        if (seenPub.has(r.pub)) continue;
        seenPub.add(r.pub);
      }
      const isOpen = r.status.toLowerCase().includes('open');
      const detailParts = [r.agency, r.status].filter(Boolean);
      const gaoUrl = r.pub
        ? composeOfficialSourceLink(r.pub, 'gaoReport')?.url ??
          `https://www.gao.gov/products/${encodeURIComponent(r.pub.toLowerCase())}`
        : undefined;
      items.push({
        id: `gao-${r.pub || `${r.date}-${added}`}`,
        date: r.date,
        branch: 'legislative',
        stream: 'oversight',
        title: r.pub ? `${r.pub}: ${clip(r.title, 90)}` : clip(r.title, 108),
        entityName: r.agency || 'Federal agency',
        entitySubtitle: 'GAO oversight recommendation',
        outcome: clip(r.status, 24),
        tone: isOpen ? 'caution' : 'positive',
        plainDetail: detailParts.join(' · '),
        stafferCitation: `GAO ${r.pub || 'N/A'} | ${r.status}`,
        ddkTable: 'gao_recommendations',
        targetInsightId: 'insight-gao-oversight',
        externalUrl: gaoUrl,
        externalLabel: gaoUrl ? 'GAO.gov' : undefined,
      });
      added++;
    }
  }

  // 11. Oversight: Congressional Committee Reports (deduplicated strictly on stable package_id; uses real rawTitle)
  if (houseActRes.status === 'fulfilled') {
    const valid = houseActRes.value.rows
      .map((r) => ({
        packageId: str(r.package_id),
        congress: str(r.congress),
        coveredCongress: str(r.covered_congress),
        rawTitle: str(r.title),
        committee: str(r.committee_name),
        date: fmtDate(r.date_issued),
        bills: num(r.distinct_bills),
      }))
      .filter((r) => (r.rawTitle || r.committee) && r.date)
      .sort((a, b) => compareDescDate(a.date, b.date));

    const seenPackages = new Set<string>();
    let added = 0;
    for (const r of valid) {
      if (added >= 3) break;
      if (r.packageId) {
        if (seenPackages.has(r.packageId)) continue;
        seenPackages.add(r.packageId);
      }
      const meta = parseCommitteeActivityReportMeta({
        packageId: r.packageId,
        congress: r.congress,
        coveredCongress: r.coveredCongress,
        title: r.rawTitle,
      });
      const displayTitle = buildHouseActivityReportTitle(
        r.rawTitle,
        meta.reportCitation
      );
      const detailParts = [
        meta.chamber && r.committee
          ? `${meta.chamber} ${r.committee}`
          : r.committee,
        meta.periodLabel ? `Covering ${meta.periodLabel}` : '',
        r.bills > 0 ? `${r.bills} bills cited` : '',
      ].filter(Boolean);
      items.push({
        id: `committee-report-${r.packageId || `${r.date}-${added}`}`,
        date: r.date,
        branch: 'legislative',
        stream: 'oversight',
        title: displayTitle,
        entityName:
          meta.chamber && r.committee
            ? `${meta.chamber} ${r.committee}`
            : r.committee || 'Congressional Committee',
        entitySubtitle: [meta.chamber, meta.reportCitation].filter(Boolean).join(' · '),
        outcome: r.bills > 0 ? `${r.bills} bills cited` : '',
        tone: 'neutral',
        plainDetail: detailParts.join(' · '),
        stafferCitation: [meta.reportCitation || r.packageId, r.committee, meta.periodLabel]
          .filter(Boolean)
          .join(' | '),
        ddkTable: 'house_activity_reports',
        targetInsightId: 'insight-office-spending',
        externalUrl: meta.govInfoUrl,
        externalLabel: meta.govInfoUrl ? 'GovInfo' : undefined,
      });
      added++;
    }
  }

  // Enforce strict full ISO date recent window so historical rows (1942/1981/2013) never pollute Recent activity
  const windowed = filterRecentActivityWindow(
    items,
    RECENT_ACTIVITY_WINDOW_DAYS
  );
  const recentItems = windowed.items;

  if (recentItems.length === 0) {
    throw new Error(
      'Unable to load recent federal activity from the public catalog.'
    );
  }

  // Guarantee unique React keys across the feed
  const usedIds = new Set<string>();
  for (let i = 0; i < recentItems.length; i++) {
    let candidate = recentItems[i].id;
    if (usedIds.has(candidate)) {
      candidate = `${candidate}-${i}`;
      recentItems[i] = { ...recentItems[i], id: candidate };
    }
    usedIds.add(candidate);
  }

  const starterChips: LiveStarterChip[] = [
    {
      label: 'FCC',
      query: 'Federal Communications Commission',
      archetype: 'federal-agency',
      entityKey: 'Federal Communications Commission',
    },
    {
      label: 'EPA',
      query: 'Environmental Protection Agency',
      archetype: 'federal-agency',
      entityKey: 'Environmental Protection Agency',
    },
    {
      label: 'Clean Water Act',
      query: 'Clean Water Act',
      archetype: 'popular-act',
      entityKey: 'Clean Water Act',
    },
    {
      label: 'Eli Lilly & Co (SEC)',
      query: 'Eli Lilly & Co',
      archetype: 'corporate-family',
      entityKey: 'org:24d2f6d5d536fbb2',
    },
    {
      label: 'Senate Commerce',
      query: 'Senate Commerce',
      archetype: 'congressional-committee',
      entityKey: 'org:4c41c16f45592986',
    },
  ];

  const payload: LiveActivityFeedPayload = {
    releaseId: manifest.releaseId,
    releaseShortId: manifest.releaseShortId,
    computedAt: new Date().toISOString(),
    source: 'live',
    windowStart: windowed.windowStart,
    windowEnd: windowed.windowEnd,
    windowDays: windowed.windowDays,
    excludedOlderCount: windowed.excludedOlderCount,
    sampledScopeNote:
      windowed.windowStart && windowed.windowEnd
        ? `Sampled federal filings with full dates in the latest ${windowed.windowDays}-day window. Older and full-history records are available in the dashboards above.`
        : 'Sampled recent federal filings from public catalog tables.',
    items: recentItems,
    starterChips,
  };

  cachedActivity = {
    releaseId: manifest.releaseId,
    computedAtMs: Date.now(),
    payload,
  };

  return payload;
}

export async function getLiveActivityFeed(
  forceRefresh = false
): Promise<LiveActivityFeedPayload> {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedActivity &&
    now - cachedActivity.computedAtMs < CACHE_TTL_MS
  ) {
    return cachedActivity.payload;
  }

  if (!inFlightActivity) {
    inFlightActivity = computeLiveActivityFeed(forceRefresh).finally(() => {
      inFlightActivity = null;
    });
  }

  return inFlightActivity;
}
