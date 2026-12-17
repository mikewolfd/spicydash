import { asyncBufferFromUrl, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { ALL_22_ARCHETYPES } from '../data/archetypeRegistry.ts';
import { EXPANDED_24_INSIGHTS } from '../data/expandedInsightsRegistry.ts';
import type {
  AtlasConceptHit,
  CatalogStatusSummary,
  ConflictTriangleItem,
  EntityArchetypeId,
  FederationGraphPayload,
  FederationRoutePayload,
  GraphEdgeRecord,
  GraphNodeSummary,
  GraphPathResult,
  InsightDashboard,
  LifecycleTimelineItem,
  LiveArchetypeDossier,
  LiveSearchMatch,
  PopularActLineageItem,
  RollupMode,
} from '../types/civic.ts';
import {
  buildCsrGraphIndex,
  type CsrGraphIndex,
} from '../utils/csrGraphIndex.ts';
import {
  ddkFetchArrayBuffer,
  ddkFetchJsonWithMeta,
} from '../utils/ddkFetch.ts';
import {
  matchEntityGraphEdges,
  normalizeEntityMatchText,
} from '../utils/entityGraphMatching.ts';
import { isIdentifierLikeQuery } from '../utils/entityLinkResolver.ts';
import { matchesBoundaryAwareQuery } from '../utils/searchMatching.ts';
import {
  DDK_FEDERATION_POINTER_URL,
  findFederationRoute,
  parseFederationRecordGraph,
} from '../utils/federationGraph.ts';
import {
  formatIdentifierName,
  formatLifecycleEventKind,
  formatRelationshipLabel,
} from '../utils/formatters.ts';
import {
  buildAgencyLineageStages,
  detectRefspecIdentifier,
  extractConflictTriangles,
  queryAtlasVocabularyBridge,
  resolveUltimateParent,
} from '../utils/graphKernel.ts';
import { mergeCompatiblePopularActRows } from '../utils/popularActsMerge.ts';
import {
  extractExecutiveOrderReferences,
  parseExecutiveOrderMetadata,
  parseExecutiveOrderSections,
} from '../utils/executiveOrderParser.ts';
import {
  buildFederalAgencyStats,
  buildFederalAgencySummary,
  extractCfrNotation,
  findAgencyRecord,
  formatNominationRecordLabel,
  getAgencyNameVariants,
  matchesExternalAgencyName,
  matchesOiraAgency,
} from '../utils/federalAgencyProfile.ts';
import {
  composeFccFilingUrl,
  composeFccProceedingUrl,
  composeOfficialSourceLink,
  parseExecutiveOrderRenditions,
} from '../utils/officialUrlComposer.ts';
import { assertAllowedParquetUrl } from '../utils/parquetRangeReader.ts';
import {
  readBoundedParquetSlice,
  type ExtendedManifestView,
} from './extendedLiveInsights.ts';

const REFSPEC_POINTER_URL =
  'https://data.spicygov.ai/ddk-catalogs/refspec/current.json';
const SPICYENTITIES_POINTER_URL =
  'https://data.spicygov.ai/ddk-catalogs/spicyentities/current.json';
const SPICYGOV_POINTER_URL =
  'https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json';
const CONGRESSIONAL_TECH_URL =
  'https://ddk.spicygov.ai/api/catalogs/congressional-tech';

const CACHE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 20_000;
const PARQUET_FETCH_TIMEOUT_MS = 45_000;
const MAX_CONCURRENT_PARQUET_FETCHES = 4;

let activeParquetFetches = 0;
const parquetFetchQueue: Array<() => void> = [];

async function withParquetSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeParquetFetches >= MAX_CONCURRENT_PARQUET_FETCHES) {
    await new Promise<void>((resolve) => parquetFetchQueue.push(resolve));
  }
  activeParquetFetches += 1;
  try {
    return await fn();
  } finally {
    activeParquetFetches -= 1;
    const next = parquetFetchQueue.shift();
    if (next) next();
  }
}

interface ManifestTableEntry {
  url: string;
  rowCount: number;
}

interface CatalogManifest {
  releaseId: string;
  releaseShortId: string;
  updatedDate: string;
  tableCount: number;
  totalRows: number;
  byTable: Record<string, ManifestTableEntry>;
}

interface RefspecIdentifierRow {
  name: string;
  concept: string;
  description: string;
  pattern: string | null;
  multiplicity: string;
}

interface RefspecAgencyRow {
  resource_iri: string;
  fr_id: string;
  slug: string;
  name: string;
  short_name: string;
  parent: string;
  regulations_gov_codes: string[];
  current_successors: string[];
}

interface RefspecAliasRow {
  alias_id: string;
  name_key: string;
  fr_resource: string;
  fr_publisher_name: string;
  fr_relation: string;
  reasoning: string;
}

interface RefspecSuccessorRow {
  original: string;
  successor: string;
}

interface RefspecAgencyEventRow {
  event_id: string;
  effective_date: string;
  date_basis: string;
  originals: string[];
  result: string;
}

interface RefspecPopularActRow {
  name: string;
  name_key: string;
  content_type?: string;
  table3_key: string;
  usc_title: string;
  usc_section: string;
  see_also?: string;
  see_also_key?: string;
  release_point: string;
  statutes_at_large_volume: string;
  statutes_at_large_page: string;
}

interface RefspecAtlasSchemeRow {
  scheme: string;
  name: string;
}

interface RefspecAtlasConceptRow {
  resource: string;
  pref_label: string;
  definition: string;
  scheme: string;
  notations_json: string;
}

interface RefspecAtlasRelationRow {
  statement_id: string;
  subject: string;
  predicate: string;
  object: string;
}

export interface WitnessDecisionRow {
  decision_event_id: string;
  as_of: string;
  decision: string;
  rule: string;
  witness_key: string;
  witness_key_current: string;
  lda_lobbyist_id: string;
  occasion: string;
  chamber: string;
  witness_name?: string;
  witness_org?: string;
  witness_position?: string;
  witness_package_id?: string;
}

interface LifecycleEventRow {
  event_id: string;
  entity_id: string;
  entity_kind: string;
  event_kind: string;
  effective_on: string;
  related_entity_id: string;
  evidence: string;
}

interface EntityRedirectRow {
  superseded_id: string;
  entity_kind: string;
  current_id: string;
  reason: string;
  since: string;
}

interface CongressionalCommitteeRow {
  system_code: string;
  name: string;
  chamber: string;
  committee_type: string;
  website: string;
  is_current: boolean;
}

interface CongressionalChannelRow {
  handle: string;
  channel_id: string;
  system_code: string;
  committee_label: string;
  role: string;
  title: string;
}

interface OrgEntityMeta {
  orgId: string;
  canonicalName: string;
  orgKind: string;
  parentOrgId: string;
  secCik: string;
  uei: string;
  ein: string;
  fecCommitteeId: string;
  ldaRegistrantId: string;
  ldaClientId: string;
  agencyCode: string;
  state: string;
  edgeCount: number;
  committeeSystemCode?: string;
}

interface GaoReportMeta {
  reportId: string;
  reportNumber: string;
  title: string;
  publishedDate: string;
  url: string;
}

interface MultiCatalogDataCache {
  loadedAt: number;
  isFallback?: boolean;
  statuses: CatalogStatusSummary[];
  federationGraph: FederationGraphPayload | null;
  refspecRelease: string;
  entitiesRelease: string;
  refspecUpdatedDate: string;
  entitiesUpdatedDate: string;
  projectedAsOfDate: string;
  witnessAsOfDate: string;
  identifierDefinitions: RefspecIdentifierRow[];
  agencies: RefspecAgencyRow[];
  agencyAliases: RefspecAliasRow[];
  agencySuccessors: RefspecSuccessorRow[];
  agencyEvents: RefspecAgencyEventRow[];
  popularActs: RefspecPopularActRow[];
  atlasSchemes: RefspecAtlasSchemeRow[];
  atlasConcepts: RefspecAtlasConceptRow[];
  atlasRelations: RefspecAtlasRelationRow[];
  edges: GraphEdgeRecord[];
  csrIndex: CsrGraphIndex;
  relationshipCounts: Record<string, number>;
  conflictEdgeCount: number;
  witnessDecisions: WitnessDecisionRow[];
  lifecycleEvents: LifecycleEventRow[];
  entityRedirects: EntityRedirectRow[];
  congressionalCommittees: CongressionalCommitteeRow[];
  congressionalChannels: CongressionalChannelRow[];
  congressionalRecordingCount: number;
  personNameById: Map<string, string>;
  orgMetaById: Map<string, OrgEntityMeta>;
  orgSearchRows: OrgEntityMeta[];
  orgIdByExternalId: Map<string, string>;
  committeeOrgIdByCode: Map<string, string>;
  edgeCountByEntityId: Map<string, number>;
}

interface ExecutiveOrderArchiveRow {
  eoNumber: string;
  documentNumber: string;
  signingDate: string;
  publicationDate: string;
  title: string;
  president: string;
  bodyText: string;
  rawMetadataJson: string;
  htmlUrl: string;
  pdfUrl?: string;
}

interface AgencyOiraReviewRow {
  rin: string;
  agencyCode: string;
  agencyName: string;
  title: string;
  stage: string;
  status: string;
  receivedDate: string;
  econSignificant: boolean;
}

interface AgencyGaoRecRow {
  recId: string;
  reportId: string;
  recNumber: string;
  pubNum: string;
  title: string;
  recommendation: string;
  date: string;
  agency: string;
  status: string;
  listedOpen: boolean;
  statusAsOf: string;
  priority: string;
  url: string;
}

interface AgencyFccFilingRow {
  submissionId: string;
  docket: string;
  filer: string;
  bureau: string;
  date: string;
  submissionType: string;
}

interface AgencyActivitySlices {
  oiraRules: AgencyOiraReviewRow[];
  oiraAgencyPairs: { rin: string; agencyCode: string; agencyName: string }[] | null;
  oiraSampleSize: number;
  oiraTableTotalRows: number;
  oiraFailed: boolean;
  gaoRecs: AgencyGaoRecRow[];
  gaoReportsByNumber: Map<string, GaoReportMeta>;
  gaoSampleSize: number;
  gaoTableTotalRows: number;
  gaoIsExact: boolean;
  gaoFailed: boolean;
  fccFilings: AgencyFccFilingRow[];
  fccProceedingCounts: Map<string, number>;
  fccReleaseTotalRows: number;
  fccSampleSize: number;
  fccFailed: boolean;
}

let dataCache: MultiCatalogDataCache | null = null;
let dataInFlight: Promise<MultiCatalogDataCache> | null = null;

let eoArchiveCache: {
  loadedAt: number;
  rows: ExecutiveOrderArchiveRow[];
  failed: boolean;
} | null = null;
let eoArchiveInFlight: Promise<{
  rows: ExecutiveOrderArchiveRow[];
  failed: boolean;
}> | null = null;

let agencyActivityCache: { loadedAt: number; slices: AgencyActivitySlices } | null = null;
let agencyActivityInFlight: Promise<AgencyActivitySlices> | null = null;

const ARCHETYPE_BY_ID = new Map(ALL_22_ARCHETYPES.map((a) => [a.id, a]));

function str(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'bigint') return v.toString();
  return String(v);
}

function strArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((item) => str(item)).filter(Boolean);
  if (typeof v === 'string' && v.trim()) return [v.trim()];
  return [];
}

function bool(v: unknown): boolean {
  return v === true || v === 'true' || v === 1;
}

function formatUtcShortDate(raw: string | null | undefined): string {
  const s = (raw ?? '').trim();
  if (!s) return '';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

async function safeFetchJsonWithMeta(
  rawUrl: string
): Promise<{ data: unknown; lastModified: string | null }> {
  return ddkFetchJsonWithMeta(rawUrl, { timeoutMs: FETCH_TIMEOUT_MS, retries: 2 });
}

async function safeFetchJson(rawUrl: string): Promise<unknown> {
  const { data } = await safeFetchJsonWithMeta(rawUrl);
  return data;
}

async function fetchCatalogManifest(pointerUrl: string): Promise<CatalogManifest> {
  const { data: ptrRaw, lastModified: ptrLastMod } = await safeFetchJsonWithMeta(pointerUrl);
  const ptr = ptrRaw as {
    release_id?: string;
    published_at?: string;
    created_at?: string;
    release_manifest?: { remote_key?: string };
  };
  const remoteKey = ptr.release_manifest?.remote_key;
  if (!remoteKey) throw new Error(`Missing remote_key for ${pointerUrl}`);

  const manifestUrl = `https://data.spicygov.ai/${remoteKey.replace(/^\/+/, '')}`;
  const { data: manifestRaw, lastModified: manLastMod } = await safeFetchJsonWithMeta(manifestUrl);
  const manifest = manifestRaw as {
    release_id?: string;
    published_at?: string;
    created_at?: string;
    logical_tables?: {
      table_name: string;
      members?: { url: string; rows?: number }[];
    }[];
  };

  const byTable: Record<string, ManifestTableEntry> = {};
  let totalRows = 0;
  for (const lt of manifest.logical_tables ?? []) {
    const members = lt.members ?? [];
    const rowCount = members.reduce((sum, m) => sum + Number(m.rows ?? 0), 0);
    totalRows += rowCount;
    byTable[lt.table_name] = {
      url: members[0]?.url ?? '',
      rowCount,
    };
  }
  const releaseId = ptr.release_id || manifest.release_id || '';
  const updatedDate =
    formatUtcShortDate(
      manifest.published_at ||
        manifest.created_at ||
        ptr.published_at ||
        ptr.created_at ||
        manLastMod ||
        ptrLastMod
    ) || '';
  return {
    releaseId,
    releaseShortId: releaseId.slice(0, 12),
    updatedDate,
    tableCount: Object.keys(byTable).length,
    totalRows,
    byTable,
  };
}

async function readParquetFromUrl(
  url: string,
  columns: string[],
  label: string
): Promise<Record<string, unknown>[]> {
  if (!url) return [];
  assertAllowedParquetUrl(url);

  return withParquetSlot(async () => {
    try {
      const buffer = await ddkFetchArrayBuffer(url, {
        timeoutMs: PARQUET_FETCH_TIMEOUT_MS,
        retries: 2,
      });
      const rows = await parquetReadObjects({
        file: buffer,
        compressors,
        columns,
      });
      return rows as unknown as Record<string, unknown>[];
    } catch (err) {
      console.warn(`[multi-catalog] Failed reading ${label}:`, err);
      return [];
    }
  });
}

async function readManifestParquet(
  manifest: CatalogManifest,
  tableName: string,
  columns: string[]
): Promise<Record<string, unknown>[]> {
  const entry = manifest.byTable[tableName];
  if (!entry?.url) return [];
  return readParquetFromUrl(entry.url, columns, tableName);
}

function fmtIsoDate(v: unknown): string {
  if (!v) return '';
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return v.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  return '';
}

async function readParquetColumnsRange(
  url: string,
  columns: string[],
  maxRows: number
): Promise<Record<string, unknown>[]> {
  assertAllowedParquetUrl(url);
  return withParquetSlot(async () => {
    const file = await asyncBufferFromUrl({ url });
    const rows = await parquetReadObjects({
      file,
      compressors,
      columns,
      rowStart: 0,
      rowEnd: maxRows,
    });
    return rows as unknown as Record<string, unknown>[];
  });
}

async function getExecutiveOrderArchive(): Promise<{
  rows: ExecutiveOrderArchiveRow[];
  failed: boolean;
}> {
  const now = Date.now();
  if (eoArchiveCache && !eoArchiveCache.failed && now - eoArchiveCache.loadedAt < CACHE_TTL_MS) {
    return { rows: eoArchiveCache.rows, failed: false };
  }
  if (eoArchiveInFlight) return eoArchiveInFlight;

  eoArchiveInFlight = (async () => {
    try {
      const spicygovMan = await fetchCatalogManifest(SPICYGOV_POINTER_URL);
      const rawRows = await readManifestParquet(
        spicygovMan,
        'executive_order_observations',
        [
          'executive_order_number',
          'document_number',
          'signing_date',
          'publication_date',
          'title',
          'president_name',
          'body_text',
          'offered_renditions_json',
          'raw_metadata_json',
        ]
      );

      const rows: ExecutiveOrderArchiveRow[] = rawRows
        .map((r) => {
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
            signingDate: fmtIsoDate(r.signing_date),
            publicationDate: fmtIsoDate(r.publication_date),
            title: str(r.title),
            president: str(r.president_name) || 'White House',
            bodyText: str(r.body_text),
            rawMetadataJson: str(r.raw_metadata_json),
            htmlUrl: links.htmlUrl,
            pdfUrl: links.pdfUrl,
          };
        })
        .filter((r) => Boolean(r.title || r.eoNumber))
        .sort((a, b) =>
          (b.signingDate || b.publicationDate).localeCompare(
            a.signingDate || a.publicationDate
          )
        );

      eoArchiveCache = { loadedAt: Date.now(), rows, failed: rows.length === 0 };
      return { rows, failed: rows.length === 0 };
    } catch (err) {
      console.warn('[multi-catalog] Failed loading executive_order_observations:', err);
      if (eoArchiveCache && eoArchiveCache.rows.length > 0) {
        return { rows: eoArchiveCache.rows, failed: false };
      }
      return { rows: [], failed: true };
    }
  })().finally(() => {
    eoArchiveInFlight = null;
  });

  return eoArchiveInFlight;
}

async function getAgencyActivitySlices(): Promise<AgencyActivitySlices> {
  const now = Date.now();
  if (agencyActivityCache && now - agencyActivityCache.loadedAt < CACHE_TTL_MS) {
    return agencyActivityCache.slices;
  }
  if (agencyActivityInFlight) return agencyActivityInFlight;

  agencyActivityInFlight = (async () => {
    try {
      const spicygovMan = await fetchCatalogManifest(SPICYGOV_POINTER_URL);
      const manifestView: ExtendedManifestView = {
        releaseId: spicygovMan.releaseId,
        releaseShortId: spicygovMan.releaseShortId,
        updatedDate: new Date().toISOString().slice(0, 10),
        byTableName: spicygovMan.byTable,
        tableRowCounts: Object.fromEntries(
          Object.entries(spicygovMan.byTable).map(([k, v]) => [k, v.rowCount])
        ),
      };

      const oiraEntry = spicygovMan.byTable['oira_reviews'];
      const gaoEntry = spicygovMan.byTable['gao_recommendations'];
      const gaoReportsEntry = spicygovMan.byTable['gao_reports'];
      const fccEntry = spicygovMan.byTable['fcc_filings'];

      const oiraTableTotalRows = oiraEntry?.rowCount ?? 0;
      const gaoTableTotalRows = gaoEntry?.rowCount ?? 0;
      const fccReleaseTotalRows = fccEntry?.rowCount ?? 0;

      // Bounded columnar reads:
      // - gao_recommendations (~1.8 MB, 5.7K rows) + gao_reports (53.7K rows, 5 light columns) -> exact agency counts + authoritative GAO.gov URLs & report numbers.
      // - oira_reviews display slice stays bounded at 1,500 rows; lightweight 3-column index gives exact counts.
      // - fcc_filings (~4 MB, 14.8K rows, 1 row group) -> full columnar read to sort genuinely by date_received DESC (max Dec 16) and count exact filings per proceeding (e.g. 24-30 -> 70).
      const [oiraRes, oiraExactColsRes, gaoFullRes, gaoReportsRes, fccRes] = await Promise.allSettled([
        oiraEntry?.url && oiraTableTotalRows > 0
          ? readParquetColumnsRange(
              oiraEntry.url,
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
              Math.min(oiraTableTotalRows, 1500)
            )
          : readBoundedParquetSlice(
              manifestView,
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
              1500
            ).then((res) => res.rows),
        oiraEntry?.url && oiraTableTotalRows > 0 && oiraTableTotalRows <= 100_000
          ? readParquetColumnsRange(
              oiraEntry.url,
              ['rin', 'agency_code', 'agency_name'],
              oiraTableTotalRows
            )
          : Promise.resolve(null),
        gaoEntry?.url && gaoTableTotalRows > 0 && gaoTableTotalRows <= 15_000
          ? readManifestParquet(spicygovMan, 'gao_recommendations', [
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
            ])
          : readBoundedParquetSlice(
              manifestView,
              'gao_recommendations',
              [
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
              ],
              1500
            ).then((res) => res.rows),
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
          ? readManifestParquet(spicygovMan, 'fcc_filings', [
              'id_submission',
              'proceedings',
              'filers',
              'bureaus',
              'date_received',
              'submission_type',
            ])
          : readBoundedParquetSlice(
              manifestView,
              'fcc_filings',
              [
                'id_submission',
                'proceedings',
                'filers',
                'bureaus',
                'date_received',
                'submission_type',
              ],
              300
            ).then((res) => res.rows),
      ]);

      const oiraFailed = oiraRes.status === 'rejected';
      const oiraRawRows = oiraRes.status === 'fulfilled' ? oiraRes.value : [];
      const oiraRules: AgencyOiraReviewRow[] =
        oiraRawRows
          .map((r) => ({
            rin: str(r.rin),
            agencyCode: str(r.agency_code),
            agencyName: str(r.agency_name),
            title: str(r.title),
            stage: str(r.stage) || 'Rulemaking',
            status: str(r.review_status) || 'Active',
            receivedDate: fmtIsoDate(r.received_date),
            econSignificant: bool(r.economically_significant),
          }))
          .filter((r) => Boolean(r.title))
          .sort((a, b) => b.receivedDate.localeCompare(a.receivedDate));
      const oiraSampleSize = oiraRawRows.length;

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

      // Index gao_reports by lowercase report_id and uppercase report_number
      const gaoReportsById = new Map<string, GaoReportMeta>();
      const gaoReportsByNumber = new Map<string, GaoReportMeta>();
      const gaoReportsRaw =
        gaoReportsRes.status === 'fulfilled' ? gaoReportsRes.value : [];
      for (const rep of gaoReportsRaw) {
        const reportId = str(rep.report_id).trim().toLowerCase();
        const reportNumber = str(rep.report_number).trim().toUpperCase();
        const title = str(rep.title).trim();
        const publishedDate = fmtIsoDate(rep.published_date);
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

      const gaoFailed = gaoFullRes.status === 'rejected';
      const gaoRawRows = gaoFullRes.status === 'fulfilled' ? gaoFullRes.value : [];
      const gaoSampleSize = gaoRawRows.length;
      const gaoIsExact =
        !gaoFailed &&
        gaoTableTotalRows > 0 &&
        gaoSampleSize >= gaoTableTotalRows;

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
            date: fmtIsoDate(r.publication_date) || joinedReport?.publishedDate || '',
            agency: str(r.agency).trim(),
            status,
            listedOpen,
            statusAsOf: fmtIsoDate(r.status_as_of),
            priority: str(r.priority).trim(),
            url: joinedReport?.url || fallbackLink,
          };
        })
        .filter((r) => Boolean(r.title && r.agency))
        .sort((a, b) => b.date.localeCompare(a.date));

      const fccFailed = fccRes.status === 'rejected';
      const fccRawRows = fccRes.status === 'fulfilled' ? fccRes.value : [];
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
          date: fmtIsoDate(r.date_received || p0.created_date),
          submissionType: str(r.submission_type).trim() || 'Filing',
        };
        if (row.filer || row.docket || row.submissionId) {
          normalizedFccAll.push(row);
        }
      }

      // Sort ALL release filings genuinely by date_received DESC before slicing the recent 300 display rows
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
      const fccSampleSize = fccFilings.length;

      const slices: AgencyActivitySlices = {
        oiraRules,
        oiraAgencyPairs,
        oiraSampleSize,
        oiraTableTotalRows,
        oiraFailed,
        gaoRecs,
        gaoReportsByNumber,
        gaoSampleSize,
        gaoTableTotalRows,
        gaoIsExact,
        gaoFailed,
        fccFilings,
        fccProceedingCounts,
        fccReleaseTotalRows,
        fccSampleSize,
        fccFailed,
      };
      agencyActivityCache = { loadedAt: Date.now(), slices };
      return slices;
    } catch (err) {
      console.warn('[multi-catalog] Failed loading agency activity slices:', err);
      return (
        agencyActivityCache?.slices ?? {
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
        }
      );
    }
  })().finally(() => {
    agencyActivityInFlight = null;
  });

  return agencyActivityInFlight;
}

async function fetchLiveFederationGraph(): Promise<FederationGraphPayload | null> {
  try {
    const pointer = (await safeFetchJson(DDK_FEDERATION_POINTER_URL)) as {
      release_id?: string;
      federation?: { url?: string };
    };
    const fedUrl = pointer.federation?.url;
    if (!fedUrl) return null;

    const fedManifest = (await safeFetchJson(fedUrl)) as {
      graph?: { url?: string };
    };
    const graphUrl = fedManifest.graph?.url;
    if (!graphUrl) return null;

    const recordGraph = await safeFetchJson(graphUrl);
    return parseFederationRecordGraph(
      fedManifest,
      recordGraph,
      pointer.release_id || 'live'
    );
  } catch (err) {
    console.warn('[multi-catalog] Failed fetching DDK federation graph:', err);
    return null;
  }
}

function cleanNodeLabel(rawId: string, system: string, kind: string): string {
  const trimmed = rawId.trim();
  if (!trimmed) return `${kind || 'Entity'} (${system || 'registry'})`;
  const nomLabel = formatNominationRecordLabel(trimmed);
  if (nomLabel) return nomLabel;
  if (trimmed.includes(':')) {
    const tail = trimmed.split(':').pop() || trimmed;
    const tailNom = formatNominationRecordLabel(tail);
    if (tailNom) return tailNom;
    return tail
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return trimmed;
}

function formatShortNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${Math.round(n / 1_000)}K`;
  return n.toLocaleString('en-US');
}

function formatUscCitation(act: RefspecPopularActRow | undefined): string {
  if (!act) return 'U.S. Code';
  if (act.usc_title && act.usc_section) {
    return `${act.usc_title} U.S.C. § ${act.usc_section}`;
  }
  if (act.usc_title) return `Title ${act.usc_title} U.S.C.`;
  if (act.table3_key) return `Public Law Ref ${act.table3_key}`;
  return 'U.S. Code Cross-Reference';
}

function formatPopularActSubtitle(act: RefspecPopularActRow): string {
  const parts: string[] = [];
  if (act.usc_title && act.usc_section) {
    parts.push(`${act.usc_title} U.S.C. § ${act.usc_section}`);
  } else if (act.usc_title) {
    parts.push(`Title ${act.usc_title} U.S.C.`);
  }
  if (act.statutes_at_large_volume) {
    parts.push(
      act.statutes_at_large_page
        ? `${act.statutes_at_large_volume} Stat. ${act.statutes_at_large_page}`
        : `Stat. Vol. ${act.statutes_at_large_volume}`
    );
  }
  if (act.table3_key) {
    parts.push(`Public Law ${act.table3_key}`);
  }
  return parts.join(' · ') || 'Federal Popular Act Name';
}

function buildFallbackCache(): MultiCatalogDataCache {
  return {
    loadedAt: Date.now(),
    isFallback: true,
    statuses: [
      {
        id: 'spicygov',
        title: 'SpicyGov Core',
        releaseShortId: 'unavailable',
        tableCount: 0,
        totalRows: 0,
        status: 'fallback',
      },
      {
        id: 'spicyentities',
        title: 'SpicyEntities Graph',
        releaseShortId: 'unavailable',
        tableCount: 0,
        totalRows: 0,
        status: 'fallback',
      },
      {
        id: 'refspec',
        title: 'RefSpec Ontology',
        releaseShortId: 'unavailable',
        tableCount: 0,
        totalRows: 0,
        status: 'fallback',
      },
      {
        id: 'congressional-tech',
        title: 'Congressional Tech',
        releaseShortId: 'unavailable',
        tableCount: 0,
        totalRows: 0,
        status: 'fallback',
      },
      {
        id: 'spicyregs',
        title: 'SpicyRegs Rulemaking',
        releaseShortId: 'unavailable',
        tableCount: 0,
        totalRows: 0,
        status: 'fallback',
      },
    ],
    federationGraph: null,
    refspecRelease: 'fallback',
    entitiesRelease: 'fallback',
    refspecUpdatedDate: '',
    entitiesUpdatedDate: '',
    projectedAsOfDate: '',
    witnessAsOfDate: '',
    identifierDefinitions: [
      {
        name: 'bioguide_id',
        concept: 'urn:ref:concept:member-of-congress',
        description: 'Congressional Biographical Directory member identifier',
        pattern: '^[A-Z][0-9]{6}$',
        multiplicity: 'one',
      },
      {
        name: 'rin',
        concept: 'urn:ref:concept:federal-rule',
        description: 'Regulation Identifier Number (OMB Unified Agenda)',
        pattern: '^[0-9]{4}-[A-Z]{2}[0-9]{2}$',
        multiplicity: 'one',
      },
      {
        name: 'fec_committee_id',
        concept: 'urn:ref:concept:fec-committee',
        description: 'Federal Election Commission committee identifier',
        pattern: '^C[0-9]{8}$',
        multiplicity: 'one',
      },
      {
        name: 'ein',
        concept: 'urn:ref:concept:organization',
        description: 'IRS Employer Identification Number',
        pattern: '^[0-9]{2}-?[0-9]{7}$',
        multiplicity: 'one',
      },
    ],
    agencies: [
      {
        resource_iri: 'urn:ref:federal-register-agency:145',
        fr_id: '145',
        slug: 'environmental-protection-agency',
        name: 'Environmental Protection Agency',
        short_name: 'EPA',
        parent: '',
        regulations_gov_codes: ['EPA'],
        current_successors: [],
      },
      {
        resource_iri: 'urn:ref:federal-register-agency:180',
        fr_id: '180',
        slug: 'federal-energy-regulatory-commission',
        name: 'Federal Energy Regulatory Commission',
        short_name: 'FERC',
        parent: 'urn:ref:federal-register-agency:136',
        regulations_gov_codes: ['FERC'],
        current_successors: [],
      },
    ],
    agencyAliases: [],
    agencySuccessors: [],
    agencyEvents: [],
    popularActs: [
      {
        name: 'Clean Water Act',
        name_key: 'clean water act',
        table3_key: '92-500',
        usc_title: '33',
        usc_section: '1251',
        release_point: '119-1',
        statutes_at_large_volume: '86',
        statutes_at_large_page: '816',
      },
      {
        name: 'Clean Air Act',
        name_key: 'clean air act',
        table3_key: '88-206',
        usc_title: '42',
        usc_section: '7401',
        release_point: '119-1',
        statutes_at_large_volume: '77',
        statutes_at_large_page: '392',
      },
    ],
    atlasSchemes: [
      { scheme: 'urn:ref:atlas-resource-scheme:crs-policy-area', name: 'CRS Policy Areas' },
      { scheme: 'urn:ref:atlas-resource-scheme:lda-issue', name: 'Senate LDA Lobbying Issues' },
    ],
    atlasConcepts: [
      {
        resource: 'urn:ref:atlas:energy',
        pref_label: 'Energy',
        definition: 'Electric grid, power generation, and fuel supply policy.',
        scheme: 'urn:ref:atlas-resource-scheme:crs-policy-area',
        notations_json: '',
      },
    ],
    atlasRelations: [],
    edges: [],
    csrIndex: buildCsrGraphIndex([]),
    relationshipCounts: {},
    conflictEdgeCount: 0,
    witnessDecisions: [],
    lifecycleEvents: [],
    entityRedirects: [],
    congressionalCommittees: [],
    congressionalChannels: [],
    congressionalRecordingCount: 0,
    personNameById: new Map(),
    orgMetaById: new Map(),
    orgSearchRows: [],
    orgIdByExternalId: new Map(),
    committeeOrgIdByCode: new Map(),
    edgeCountByEntityId: new Map(),
  };
}

export async function getMultiCatalogData(
  forceRefresh = false
): Promise<MultiCatalogDataCache> {
  const now = Date.now();
  if (!forceRefresh && dataCache && now - dataCache.loadedAt < CACHE_TTL_MS) {
    return dataCache;
  }
  if (dataInFlight) return dataInFlight;

  dataInFlight = (async () => {
    try {
      const [refspecMan, entitiesMan, spicygovMan, ctCatalogRaw, federationGraph] = await Promise.all([
        fetchCatalogManifest(REFSPEC_POINTER_URL),
        fetchCatalogManifest(SPICYENTITIES_POINTER_URL),
        fetchCatalogManifest(SPICYGOV_POINTER_URL).catch(() => null),
        safeFetchJson(CONGRESSIONAL_TECH_URL).catch(() => null),
        fetchLiveFederationGraph(),
      ]);

      const ctCommitteesUrl =
        federationGraph?.nodes.find(
          (n) => n.catalogId === 'congressional-tech' && n.alias === 'committees'
        )?.location ?? '';
      const ctChannelsUrl =
        federationGraph?.nodes.find(
          (n) => n.catalogId === 'congressional-tech' && n.alias === 'channels'
        )?.location ?? '';
      const ctRecordingsUrl =
        federationGraph?.nodes.find(
          (n) => n.catalogId === 'congressional-tech' && n.alias === 'recordings'
        )?.location ?? '';
      const ctWitnessesUrl =
        federationGraph?.nodes.find(
          (n) => n.catalogId === 'congressional-tech' && n.alias === 'witnesses'
        )?.location ?? '';

      const [
        idDefRows,
        agencyRows,
        aliasRows,
        successorRows,
        agencyEventRows,
        popularActRows,
        atlasSchemeRows,
        atlasConceptRows,
        atlasRelRows,
        relRows,
        peopleRows,
        orgCrosswalkRows,
        witnessRows,
        lifecycleRows,
        redirectRows,
        ctCommitteeRows,
        ctChannelRows,
        ctRecordingRows,
        ctWitnessRows,
      ] = await Promise.all([
        readManifestParquet(refspecMan, 'identifier-definitions', [
          'name',
          'concept',
          'description',
          'pattern',
          'multiplicity',
        ]),
        readManifestParquet(refspecMan, 'agency-registry-organizations', [
          'resource_iri',
          'fr_id',
          'slug',
          'name',
          'short_name',
          'parent',
          'regulations_gov_codes',
          'current_successors',
        ]),
        readManifestParquet(refspecMan, 'agency-registry-aliases', [
          'alias_id',
          'name_key',
          'fr_resource',
          'fr_publisher_name',
          'fr_relation',
          'reasoning',
        ]),
        readManifestParquet(refspecMan, 'agency-registry-current-successors', [
          'original',
          'successor',
        ]),
        readManifestParquet(refspecMan, 'agency-registry-events', [
          'event_id',
          'effective_date',
          'date_basis',
          'originals',
          'result',
        ]),
        readManifestParquet(refspecMan, 'usc-popular-names', [
          'name',
          'name_key',
          'content_type',
          'table3_key',
          'usc_title',
          'usc_section',
          'see_also',
          'see_also_key',
          'release_point',
          'statutes_at_large_volume',
          'statutes_at_large_page',
        ]),
        readManifestParquet(refspecMan, 'atlas-schemes', ['scheme', 'name']),
        readManifestParquet(refspecMan, 'atlas-concepts', [
          'resource',
          'pref_label',
          'definition',
          'scheme',
          'notations_json',
        ]),
        readManifestParquet(refspecMan, 'atlas-relations', [
          'statement_id',
          'subject',
          'predicate',
          'object',
        ]),
        readManifestParquet(entitiesMan, 'projected_relationships', [
          'relationship_key',
          'as_of',
          'relationship_type',
          'subject_kind',
          'subject_system',
          'subject_identifier',
          'subject_entity_id',
          'object_kind',
          'object_system',
          'object_identifier',
          'object_entity_id',
          'role_detail',
          'valid_from',
          'valid_through',
          'is_current',
          'conflict',
        ]),
        readManifestParquet(entitiesMan, 'people', [
          'person_id',
          'canonical_name',
        ]),
        readManifestParquet(entitiesMan, 'organization_crosswalk', [
          'org_id',
          'canonical_name',
          'org_kind',
          'parent_org_id',
          'sec_cik',
          'uei',
          'ein',
          'fec_committee_id',
          'lda_registrant_id',
          'lda_client_id',
          'agency_code',
          'state',
        ]),
        readManifestParquet(entitiesMan, 'witness_appearance_decisions', [
          'decision_event_id',
          'as_of',
          'decision',
          'rule',
          'witness_key',
          'witness_key_current',
          'lda_lobbyist_id',
          'occasion',
          'chamber',
        ]),
        readManifestParquet(entitiesMan, 'entity_lifecycle_events', [
          'event_id',
          'entity_id',
          'entity_kind',
          'event_kind',
          'effective_on',
          'related_entity_id',
          'evidence',
        ]),
        readManifestParquet(entitiesMan, 'entity_redirects', [
          'superseded_id',
          'entity_kind',
          'current_id',
          'reason',
          'since',
        ]),
        readParquetFromUrl(
          ctCommitteesUrl,
          ['system_code', 'name', 'chamber', 'committee_type', 'website', 'is_current'],
          'congressional-tech.committees'
        ),
        readParquetFromUrl(
          ctChannelsUrl,
          ['handle', 'channel_id', 'system_code', 'committee_label', 'role', 'title'],
          'congressional-tech.channels'
        ),
        readParquetFromUrl(
          ctRecordingsUrl,
          ['video_key', 'recording_scope'],
          'congressional-tech.recordings'
        ),
        ctWitnessesUrl
          ? readParquetFromUrl(
              ctWitnessesUrl,
              ['witness_key', 'name', 'organization', 'position', 'package_id'],
              'congressional-tech.witnesses'
            ).catch(() => [])
          : Promise.resolve([]),
      ]);

      const agencies: RefspecAgencyRow[] = agencyRows.map((r) => ({
        resource_iri: str(r.resource_iri),
        fr_id: str(r.fr_id),
        slug: str(r.slug),
        name: str(r.name),
        short_name: str(r.short_name),
        parent: str(r.parent),
        regulations_gov_codes: strArray(r.regulations_gov_codes),
        current_successors: strArray(r.current_successors),
      }));

      const congressionalCommittees: CongressionalCommitteeRow[] = ctCommitteeRows.map((r) => ({
        system_code: str(r.system_code),
        name: str(r.name),
        chamber: str(r.chamber),
        committee_type: str(r.committee_type),
        website: str(r.website),
        is_current: bool(r.is_current),
      }));

      const agencyNameByIri = new Map<string, string>();
      for (const ag of agencies) {
        agencyNameByIri.set(ag.resource_iri, ag.name);
        if (ag.slug) agencyNameByIri.set(ag.slug, ag.name);
      }

      const committeeNameByCode = new Map<string, string>();
      for (const cmte of congressionalCommittees) {
        if (!cmte.system_code || !cmte.name) continue;
        const alreadyHasChamber = /^(House|Senate|Joint)\b/i.test(cmte.name);
        const chamberLabel = cmte.chamber
          ? cmte.chamber.charAt(0).toUpperCase() + cmte.chamber.slice(1).toLowerCase()
          : '';
        const pretty =
          !alreadyHasChamber && chamberLabel
            ? `${chamberLabel} ${cmte.name}`
            : cmte.name;
        committeeNameByCode.set(cmte.system_code.toLowerCase(), pretty);
      }

      // First scan projected_relationships to collect exact referenced entity IDs, edge counts, and committee code -> org_id bindings
      const referencedPersonIds = new Set<string>();
      const referencedOrgIds = new Set<string>();
      const edgeCountByEntityId = new Map<string, number>();
      const committeeOrgIdByCode = new Map<string, string>();
      const committeeCodeByOrgId = new Map<string, string>();

      for (const r of relRows) {
        const sId = str(r.subject_entity_id).trim();
        const oId = str(r.object_entity_id).trim();
        const sIdent = str(r.subject_identifier).trim();
        const oIdent = str(r.object_identifier).trim();
        const oSys = str(r.object_system).trim().toLowerCase();
        if (sId) {
          edgeCountByEntityId.set(sId, (edgeCountByEntityId.get(sId) ?? 0) + 1);
          if (sId.startsWith('person:')) referencedPersonIds.add(sId);
          else if (sId.startsWith('org:')) referencedOrgIds.add(sId);
        }
        if (oId) {
          edgeCountByEntityId.set(oId, (edgeCountByEntityId.get(oId) ?? 0) + 1);
          if (oId.startsWith('person:')) referencedPersonIds.add(oId);
          else if (oId.startsWith('org:')) referencedOrgIds.add(oId);
        }
        if (
          oId.startsWith('org:') &&
          oIdent &&
          (oSys.includes('committee') || committeeNameByCode.has(oIdent.toLowerCase())) &&
          /^[a-z]{4}\d{2}$/i.test(oIdent)
        ) {
          const codeLower = oIdent.toLowerCase();
          if (!committeeOrgIdByCode.has(codeLower)) {
            committeeOrgIdByCode.set(codeLower, oId);
          }
          if (!committeeCodeByOrgId.has(oId)) {
            committeeCodeByOrgId.set(oId, codeLower);
          }
        }
        if (
          sId.startsWith('org:') &&
          sIdent &&
          committeeNameByCode.has(sIdent.toLowerCase()) &&
          /^[a-z]{4}\d{2}$/i.test(sIdent)
        ) {
          const codeLower = sIdent.toLowerCase();
          if (!committeeOrgIdByCode.has(codeLower)) {
            committeeOrgIdByCode.set(codeLower, sId);
          }
          if (!committeeCodeByOrgId.has(sId)) {
            committeeCodeByOrgId.set(sId, codeLower);
          }
        }
      }

      // Index canonical names strictly for people referenced in projected_relationships (keeps RAM bounded)
      const personNameById = new Map<string, string>();
      for (const p of peopleRows) {
        const pid = str(p.person_id).trim();
        if (!pid || !referencedPersonIds.has(pid)) continue;
        const cname = str(p.canonical_name).trim();
        if (cname) personNameById.set(pid, cname);
      }

      // Normalize a base company stem for keeping same-name SAM/PAC records searchable alongside linked/SEC entities without holding 850k unrelated local vendors in RAM
      const extractOrgStem = (name: string): string => {
        const words = normalizeEntityMatchText(name)
          .replace(/\b(inc|incorporated|corp|corporation|co|company|llc|lp|llp|ltd|plc|political action committee|pac|committee)\b/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .split(' ')
          .filter(Boolean);
        return words.slice(0, 2).join(' ');
      };

      const linkedOrgStems = new Set<string>();
      for (const o of orgCrosswalkRows) {
        const oid = str(o.org_id).trim();
        const okind = str(o.org_kind).trim().toLowerCase();
        if (referencedOrgIds.has(oid) || okind === 'sec_registrant' || okind === 'congressional_committee') {
          const stem = extractOrgStem(str(o.canonical_name));
          if (stem.length >= 5) linkedOrgStems.add(stem);
        }
      }

      const orgMetaById = new Map<string, OrgEntityMeta>();
      const orgSearchRows: OrgEntityMeta[] = [];
      const orgIdByExternalId = new Map<string, string>();

      for (const o of orgCrosswalkRows) {
        const orgId = str(o.org_id).trim();
        if (!orgId) continue;
        const canonicalName = str(o.canonical_name).trim();
        const orgKind = str(o.org_kind).trim().toLowerCase();
        const isLinked = referencedOrgIds.has(orgId);
        const isCoreKind =
          orgKind === 'sec_registrant' ||
          orgKind === 'congressional_committee' ||
          orgKind === 'federal_agency';
        const stem = canonicalName ? extractOrgStem(canonicalName) : '';
        const isSameNameSibling =
          !isLinked &&
          !isCoreKind &&
          stem.length >= 5 &&
          linkedOrgStems.has(stem);

        if (!isLinked && !isCoreKind && !isSameNameSibling) continue;

        const secCik = str(o.sec_cik).trim();
        const uei = str(o.uei).trim();
        const ein = str(o.ein).trim();
        const fecCommitteeId = str(o.fec_committee_id).trim();
        const meta: OrgEntityMeta = {
          orgId,
          canonicalName: canonicalName || orgId,
          orgKind,
          parentOrgId: str(o.parent_org_id).trim(),
          secCik,
          uei,
          ein,
          fecCommitteeId,
          ldaRegistrantId: str(o.lda_registrant_id).trim(),
          ldaClientId: str(o.lda_client_id).trim(),
          agencyCode: str(o.agency_code).trim(),
          state: str(o.state).trim(),
          edgeCount: edgeCountByEntityId.get(orgId) ?? 0,
          committeeSystemCode: committeeCodeByOrgId.get(orgId),
        };
        orgMetaById.set(orgId, meta);
        orgSearchRows.push(meta);

        if (secCik) {
          orgIdByExternalId.set(`cik:${secCik.toLowerCase()}`, orgId);
          orgIdByExternalId.set(secCik.toLowerCase(), orgId);
        }
        if (fecCommitteeId) {
          orgIdByExternalId.set(fecCommitteeId.toLowerCase(), orgId);
        }
        if (uei) {
          orgIdByExternalId.set(uei.toLowerCase(), orgId);
        }
        if (ein) {
          orgIdByExternalId.set(ein.toLowerCase(), orgId);
        }
      }

      const isOpaqueGraphId = (val: string): boolean => {
        const t = val.trim();
        if (!t) return true;
        return (
          /^(?:org|person):[0-9a-f]{8,}$/i.test(t) ||
          /^(?:house-committee-code|fec-connected-org|org_mention|person_mention):/i.test(t) ||
          /^[0-9a-f]{12,}$/i.test(t)
        );
      };

      const relationshipCounts: Record<string, number> = {};
      let conflictEdgeCount = 0;
      let maxProjectedAsOfIso = '';
      const edges: GraphEdgeRecord[] = [];

      for (const r of relRows) {
        const relType = str(r.relationship_type);
        relationshipCounts[relType] = (relationshipCounts[relType] ?? 0) + 1;
        const isConflict = bool(r.conflict);
        if (isConflict) conflictEdgeCount += 1;
        const rowAsOf = fmtIsoDate(r.as_of);
        if (rowAsOf && rowAsOf > maxProjectedAsOfIso) maxProjectedAsOfIso = rowAsOf;

        const subjectId = str(r.subject_entity_id).trim() || str(r.subject_identifier).trim();
        const objectId = str(r.object_entity_id).trim() || str(r.object_identifier).trim();
        const subjectSystem = str(r.subject_system);
        const objectSystem = str(r.object_system);
        const rawSubjectKind = str(r.subject_kind);
        const rawObjectKind = str(r.object_kind);
        const subjectIdentifier = str(r.subject_identifier).trim();
        const objectIdentifier = str(r.object_identifier).trim();

        const subjectNom =
          formatNominationRecordLabel(subjectIdentifier) ||
          formatNominationRecordLabel(subjectId);
        const objectNom =
          formatNominationRecordLabel(objectIdentifier) ||
          formatNominationRecordLabel(objectId);

        const subjectKind = subjectNom ? 'nomination' : rawSubjectKind;
        const objectKind = objectNom ? 'nomination' : rawObjectKind;

        const subjectCanonical =
          personNameById.get(subjectId) ||
          orgMetaById.get(subjectId)?.canonicalName;
        const objectCanonical =
          personNameById.get(objectId) ||
          orgMetaById.get(objectId)?.canonicalName;

        const subjectLabel =
          subjectNom ||
          subjectCanonical ||
          agencyNameByIri.get(subjectIdentifier) ||
          agencyNameByIri.get(subjectId) ||
          committeeNameByCode.get(subjectIdentifier.toLowerCase()) ||
          (isOpaqueGraphId(subjectIdentifier || subjectId)
            ? subjectId || subjectIdentifier
            : cleanNodeLabel(subjectIdentifier || subjectId, subjectSystem, subjectKind));

        const objectLabel =
          objectNom ||
          objectCanonical ||
          agencyNameByIri.get(objectIdentifier) ||
          agencyNameByIri.get(objectId) ||
          committeeNameByCode.get(objectIdentifier.toLowerCase()) ||
          (isOpaqueGraphId(objectIdentifier || objectId)
            ? objectId || objectIdentifier
            : cleanNodeLabel(objectIdentifier || objectId, objectSystem, objectKind));

        const rawRoleDetail = str(r.role_detail);
        const roleDetail = rawRoleDetail
          ? rawRoleDetail.replace(/&amp;/g, '&').replace(/&quot;/g, '"')
          : undefined;

        edges.push({
          key: str(r.relationship_key),
          relationshipType: relType,
          subjectId,
          subjectLabel,
          subjectKind,
          objectId,
          objectLabel,
          objectKind,
          roleDetail,
          validFrom: fmtIsoDate(r.valid_from) || fmtIsoDate(r.as_of) || undefined,
          validThrough: fmtIsoDate(r.valid_through) || undefined,
          isCurrent: bool(r.is_current),
          conflict: isConflict,
          sourceCatalog: 'spicyentities',
        });
      }

      const ctFedCat = federationGraph?.catalogs.find((c) => c.id === 'congressional-tech');
      const srFedCat = federationGraph?.catalogs.find((c) => c.id === 'spicyregs');
      const ctDatasetsCount =
        ctFedCat?.nodeCount ||
        (Array.isArray((ctCatalogRaw as { datasets?: unknown[] } | null)?.datasets)
          ? (ctCatalogRaw as { datasets: unknown[] }).datasets.length
          : 26);

      const congressionalChannels: CongressionalChannelRow[] = ctChannelRows.map((r) => ({
        handle: str(r.handle),
        channel_id: str(r.channel_id),
        system_code: str(r.system_code),
        committee_label: str(r.committee_label),
        role: str(r.role),
        title: str(r.title),
      }));

      const statuses: CatalogStatusSummary[] = [
        {
          id: 'spicygov',
          title: 'SpicyGov Core',
          releaseShortId: spicygovMan?.releaseShortId || 'live',
          tableCount: spicygovMan?.tableCount ?? 351,
          totalRows: spicygovMan?.totalRows ?? 601_400_000,
          status: spicygovMan ? 'live' : 'fallback',
        },
        {
          id: 'spicyentities',
          title: 'SpicyEntities Graph',
          releaseShortId: entitiesMan.releaseShortId || 'live',
          tableCount: entitiesMan.tableCount,
          totalRows: entitiesMan.totalRows,
          status: 'live',
        },
        {
          id: 'refspec',
          title: 'RefSpec Ontology',
          releaseShortId: refspecMan.releaseShortId || 'live',
          tableCount: refspecMan.tableCount,
          totalRows: refspecMan.totalRows,
          status: 'live',
        },
        {
          id: 'congressional-tech',
          title: 'Congressional Tech',
          releaseShortId: federationGraph?.releaseShortId || 'live',
          tableCount: ctDatasetsCount,
          totalRows:
            ctRecordingRows.length > 0
              ? ctRecordingRows.length + ctCommitteeRows.length + ctChannelRows.length
              : 120_000,
          status: ctCommitteeRows.length > 0 || ctCatalogRaw ? 'live' : 'fallback',
        },
        {
          id: 'spicyregs',
          title: 'SpicyRegs Rulemaking',
          releaseShortId: federationGraph?.releaseShortId || 'live',
          tableCount: srFedCat?.nodeCount ?? 26,
          totalRows: 8_500_000,
          status: srFedCat ? 'live' : 'fallback',
        },
      ];

      // Index congressional-tech.witnesses ONLY for matched witness keys to keep memory bounded
      const matchedWitnessKeys = new Set<string>();
      for (const r of witnessRows) {
        const wkCur = str(r.witness_key_current).trim();
        const wkRaw = str(r.witness_key).trim();
        if (wkCur) matchedWitnessKeys.add(wkCur);
        if (wkRaw) matchedWitnessKeys.add(wkRaw);
      }
      const witnessMetaByKey = new Map<
        string,
        { name: string; org: string; position: string; packageId: string }
      >();
      for (const w of ctWitnessRows) {
        const key = str(w.witness_key).trim();
        if (!key || !matchedWitnessKeys.has(key)) continue;
        if (!witnessMetaByKey.has(key)) {
          witnessMetaByKey.set(key, {
            name: str(w.name).trim(),
            org: str(w.organization).replace(/:\s*$/, '').trim(),
            position: str(w.position).trim(),
            packageId: str(w.package_id).trim(),
          });
        }
      }

      let maxWitnessAsOfIso = '';
      const enrichedWitnessDecisions: WitnessDecisionRow[] = witnessRows.map((r) => {
        const asOfStr =
          r.as_of instanceof Date
            ? r.as_of.toISOString()
            : str(r.as_of).trim();
        if (asOfStr && asOfStr.slice(0, 10) > maxWitnessAsOfIso) {
          maxWitnessAsOfIso = asOfStr.slice(0, 10);
        }
        const wk = str(r.witness_key).trim();
        const wkCur = str(r.witness_key_current).trim() || wk;
        const meta = witnessMetaByKey.get(wkCur) ?? witnessMetaByKey.get(wk);
        return {
          decision_event_id: str(r.decision_event_id),
          as_of: asOfStr,
          decision: str(r.decision),
          rule: str(r.rule),
          witness_key: wk,
          witness_key_current: wkCur,
          lda_lobbyist_id: str(r.lda_lobbyist_id).trim(),
          occasion: str(r.occasion).trim(),
          chamber: str(r.chamber).trim(),
          witness_name: meta?.name || undefined,
          witness_org: meta?.org || undefined,
          witness_position: meta?.position || undefined,
          witness_package_id: meta?.packageId || undefined,
        };
      });

      const projectedAsOfDate =
        formatUtcShortDate(maxProjectedAsOfIso ? `${maxProjectedAsOfIso}T12:00:00Z` : '') ||
        entitiesMan.updatedDate;

      const witnessAsOfDate =
        formatUtcShortDate(maxWitnessAsOfIso ? `${maxWitnessAsOfIso}T12:00:00Z` : '') ||
        entitiesMan.updatedDate;

      const result: MultiCatalogDataCache = {
        loadedAt: Date.now(),
        isFallback: false,
        statuses,
        federationGraph,
        refspecRelease: refspecMan.releaseShortId,
        entitiesRelease: entitiesMan.releaseShortId,
        refspecUpdatedDate: refspecMan.updatedDate,
        entitiesUpdatedDate: entitiesMan.updatedDate || projectedAsOfDate || witnessAsOfDate,
        projectedAsOfDate,
        witnessAsOfDate,
        identifierDefinitions: idDefRows.map((r) => ({
          name: str(r.name),
          concept: str(r.concept),
          description: str(r.description),
          pattern: r.pattern ? str(r.pattern) : null,
          multiplicity: str(r.multiplicity),
        })),
        agencies,
        agencyAliases: aliasRows.map((r) => ({
          alias_id: str(r.alias_id),
          name_key: str(r.name_key),
          fr_resource: str(r.fr_resource),
          fr_publisher_name: str(r.fr_publisher_name),
          fr_relation: str(r.fr_relation),
          reasoning: str(r.reasoning),
        })),
        agencySuccessors: successorRows.map((r) => ({
          original: str(r.original),
          successor: str(r.successor),
        })),
        agencyEvents: agencyEventRows.map((r) => ({
          event_id: str(r.event_id),
          effective_date: str(r.effective_date),
          date_basis: str(r.date_basis),
          originals: strArray(r.originals),
          result: str(r.result),
        })),
        popularActs: popularActRows.map((r) => ({
          name: str(r.name),
          name_key: str(r.name_key),
          content_type: str(r.content_type),
          table3_key: str(r.table3_key),
          usc_title: str(r.usc_title),
          usc_section: str(r.usc_section),
          see_also: str(r.see_also),
          see_also_key: str(r.see_also_key),
          release_point: str(r.release_point),
          statutes_at_large_volume: str(r.statutes_at_large_volume),
          statutes_at_large_page: str(r.statutes_at_large_page),
        })),
        atlasSchemes: atlasSchemeRows.map((r) => ({
          scheme: str(r.scheme),
          name: str(r.name),
        })),
        atlasConcepts: atlasConceptRows.map((r) => ({
          resource: str(r.resource),
          pref_label: str(r.pref_label),
          definition: str(r.definition),
          scheme: str(r.scheme),
          notations_json: str(r.notations_json),
        })),
        atlasRelations: atlasRelRows.map((r) => ({
          statement_id: str(r.statement_id),
          subject: str(r.subject),
          predicate: str(r.predicate),
          object: str(r.object),
        })),
        edges,
        csrIndex: (() => {
          const graphAliases = new Map<string, string>();
          for (const ag of agencies) {
            if (ag.short_name) graphAliases.set(ag.short_name.toLowerCase(), ag.name.toLowerCase());
            if (ag.slug) graphAliases.set(ag.slug.toLowerCase(), ag.name.toLowerCase());
            if (ag.resource_iri) graphAliases.set(ag.resource_iri.toLowerCase(), ag.name.toLowerCase());
            for (const v of getAgencyNameVariants(ag.name)) {
              graphAliases.set(v.toLowerCase(), ag.name.toLowerCase());
            }
            for (const code of ag.regulations_gov_codes) {
              if (code) graphAliases.set(code.toLowerCase(), ag.name.toLowerCase());
            }
          }
          for (const [code, prettyName] of committeeNameByCode.entries()) {
            graphAliases.set(code, prettyName.toLowerCase());
          }
          const idx = buildCsrGraphIndex(edges, { aliases: graphAliases });
          console.log(
            `[multi-catalog] Compiled CSR graph index: ${idx.nodeCount.toLocaleString()} nodes, ${idx.edgeCount.toLocaleString()} edges in ${idx.buildTimeMs}ms`
          );
          return idx;
        })(),
        relationshipCounts,
        conflictEdgeCount,
        witnessDecisions: enrichedWitnessDecisions,
        lifecycleEvents: lifecycleRows.map((r) => ({
          event_id: str(r.event_id),
          entity_id: str(r.entity_id),
          entity_kind: str(r.entity_kind),
          event_kind: str(r.event_kind),
          effective_on: str(r.effective_on),
          related_entity_id: str(r.related_entity_id),
          evidence: str(r.evidence),
        })),
        entityRedirects: redirectRows.map((r) => ({
          superseded_id: str(r.superseded_id),
          entity_kind: str(r.entity_kind),
          current_id: str(r.current_id),
          reason: str(r.reason),
          since: str(r.since),
        })),
        congressionalCommittees,
        congressionalChannels,
        congressionalRecordingCount: ctRecordingRows.length,
        personNameById,
        orgMetaById,
        orgSearchRows,
        orgIdByExternalId,
        committeeOrgIdByCode,
        edgeCountByEntityId,
      };

      dataCache = result;
      return result;
    } catch (err) {
      console.warn('[multi-catalog] Falling back to offline graph spine:', err);
      const fb = buildFallbackCache();
      dataCache = fb;
      return fb;
    }
  })().finally(() => {
    dataInFlight = null;
  });

  return dataInFlight;
}

export async function getCatalogStatuses(): Promise<CatalogStatusSummary[]> {
  const data = await getMultiCatalogData();
  return data.statuses;
}

export async function getWitnessAppearanceDecisions(): Promise<{
  rows: WitnessDecisionRow[];
  asOfDate: string;
  entitiesRelease: string;
}> {
  const data = await getMultiCatalogData();
  return {
    rows: data.witnessDecisions,
    asOfDate: data.witnessAsOfDate || data.entitiesUpdatedDate,
    entitiesRelease: data.entitiesRelease,
  };
}

export async function getFederationGraphPayload(): Promise<FederationGraphPayload | null> {
  const data = await getMultiCatalogData();
  return data.federationGraph;
}

export async function queryFederationRoute(
  from: string,
  to: string,
  maxHops = 6
): Promise<FederationRoutePayload> {
  const data = await getMultiCatalogData();
  if (!data.federationGraph) {
    return {
      found: false,
      fromKey: from,
      toKey: to,
      hopCount: 0,
      catalogsTouched: [],
      hops: [],
      duckdbSql: '',
      pythonPolars: '',
      cliCommand: '',
      note: 'The federated catalog graph is currently unavailable.',
    };
  }
  return findFederationRoute(data.federationGraph, from, to, maxHops);
}

function formatOrgKindLabel(orgKind: string): string {
  switch (orgKind.toLowerCase()) {
    case 'sec_registrant':
      return 'SEC Registrant';
    case 'sam_registrant':
      return 'SAM.gov Registrant';
    case 'political_committee':
      return 'Political Committee (FEC)';
    case 'congressional_committee':
      return 'Congressional Committee';
    case 'federal_agency':
      return 'Federal Agency';
    case 'lda_registrant':
      return 'Lobbying Firm (LDA)';
    case 'lda_client':
      return 'Lobbying Client (LDA)';
    case 'nonprofit':
      return 'Nonprofit Organization';
    default:
      return 'Organization';
  }
}

function archetypeForOrgKind(orgKind: string): EntityArchetypeId {
  switch (orgKind.toLowerCase()) {
    case 'congressional_committee':
      return 'congressional-committee';
    case 'political_committee':
      return 'pac-committee';
    case 'federal_agency':
      return 'federal-agency';
    default:
      return 'corporate-family';
  }
}

function buildOrgSubtitle(org: OrgEntityMeta): string {
  const parts: string[] = [];
  if (org.secCik) parts.push(`SEC CIK ${org.secCik}`);
  else if (org.fecCommitteeId) parts.push(`FEC ${org.fecCommitteeId}`);
  else if (org.committeeSystemCode) parts.push(`Code ${org.committeeSystemCode.toUpperCase()}`);
  else if (org.uei) parts.push(`UEI ${org.uei}`);
  else if (org.ein) parts.push(`EIN ${org.ein}`);
  if (org.state) parts.push(org.state);
  if (org.edgeCount > 0) {
    parts.push(
      `${org.edgeCount.toLocaleString('en-US')} linked ${org.edgeCount === 1 ? 'record' : 'records'}`
    );
  } else {
    parts.push('No linked records in entity graph');
  }
  return parts.join(' · ');
}

function clipOnWordBoundary(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,;:\-–]+$/, '').trimEnd()}...`;
}

export async function searchMultiCatalog(rawQuery: string): Promise<{
  query: string;
  detectedIdentifiers: { name: string; concept: string; description: string }[];
  matches: LiveSearchMatch[];
}> {
  const q = rawQuery.trim().slice(0, 120);
  const data = await getMultiCatalogData();
  if (!q) {
    return { query: '', detectedIdentifiers: [], matches: [] };
  }

  const lower = q.toLowerCase();
  const idLike = isIdentifierLikeQuery(q);
  const normQ = normalizeEntityMatchText(q);
  const detected = detectRefspecIdentifier(q, data.identifierDefinitions).map(
    (d) => ({
      name: d.name,
      concept: d.concept,
      description: d.description,
    })
  );

  const matches: LiveSearchMatch[] = [];
  const seenMatchKeys = new Set<string>();

  // 0. Exact GAO Report Publication Number (e.g. GAO-26-107952, GAO-21-24) — match directly against gao_reports
  const gaoQueryMatch = q.match(/^(GAO-\d{2}-\d{2,7}[A-Z0-9-]*)$/i);
  if (gaoQueryMatch) {
    const gaoNum = gaoQueryMatch[1].toUpperCase();
    const activitySlices = await getAgencyActivitySlices();
    const gaoRep = activitySlices.gaoReportsByNumber.get(gaoNum);
    const gaoUrl =
      gaoRep?.url ||
      `https://www.gao.gov/products/${encodeURIComponent(gaoNum.toLowerCase())}`;
    matches.push({
      key: gaoNum,
      archetype: 'federal-rule',
      archetypeLabel: 'GAO Oversight Report',
      engineGroup: 'legal-policy',
      title: gaoRep?.title ? `${gaoNum}: ${gaoRep.title}` : gaoNum,
      subtitle: gaoRep?.publishedDate
        ? `U.S. Government Accountability Office · Published ${gaoRep.publishedDate}`
        : 'U.S. Government Accountability Office · GAO.gov',
      catalog: 'spicygov',
      externalUrl: gaoUrl,
      externalLabel: 'Read on GAO.gov',
    });
    return {
      query: q,
      detectedIdentifiers: [
        {
          name: 'gao_report_number',
          concept: 'urn:ref:concept:gao-report',
          description: 'U.S. Government Accountability Office report publication number',
        },
      ],
      matches,
    };
  }

  // 1. Canonical RefSpec Federal Agencies + Aliases (exact short_name / code ranked first so FCC always precedes OFCCP)
  const agencyScored = data.agencies
    .map((ag) => {
      const sn = ag.short_name.toLowerCase();
      const nameLower = ag.name.toLowerCase();
      const slugLower = ag.slug.toLowerCase();
      const exactCode = ag.regulations_gov_codes.some((c) => c.toLowerCase() === lower);
      if (idLike) {
        const hit =
          sn === lower ||
          slugLower === lower ||
          (ag.fr_id ? ag.fr_id.toLowerCase() === lower : false) ||
          exactCode ||
          ag.resource_iri.toLowerCase() === lower;
        return hit ? { ag, score: 100 } : null;
      }
      if (sn === lower || exactCode || nameLower === lower || slugLower === lower) {
        return { ag, score: 100 };
      }
      if (nameLower.startsWith(lower) || sn === lower) {
        return { ag, score: 60 };
      }
      if (
        matchesBoundaryAwareQuery(q, { title: ag.name }) ||
        matchesBoundaryAwareQuery(q, { title: ag.slug.replace(/-/g, ' ') })
      ) {
        return { ag, score: 30 };
      }
      return null;
    })
    .filter((x): x is { ag: RefspecAgencyRow; score: number } => Boolean(x))
    .sort((a, b) => b.score - a.score || a.ag.name.length - b.ag.name.length)
    .slice(0, 6);

  for (const { ag } of agencyScored) {
    seenMatchKeys.add(`federal-agency:${ag.resource_iri.toLowerCase()}`);
    matches.push({
      key: ag.resource_iri,
      archetype: 'federal-agency',
      archetypeLabel: 'Federal Agency',
      engineGroup: 'organizations',
      title: ag.name,
      subtitle: `${ag.short_name || 'Federal Agency'}${ag.fr_id ? ` · FR ID ${ag.fr_id}` : ''}`,
      catalog: 'refspec',
    });
  }

  // 2. Canonical SpicyEntities Organizations (exact IDs & distinct SEC / SAM / Political Committee / Congressional Committee rows — NEVER merged)
  const matchedOrgIds = new Set<string>();
  const directOrgId =
    (data.orgMetaById.has(q) ? q : undefined) ??
    data.orgIdByExternalId.get(lower) ??
    data.orgIdByExternalId.get(`cik:${lower.padStart(10, '0')}`) ??
    data.committeeOrgIdByCode.get(lower);

  const scoredOrgs: { org: OrgEntityMeta; score: number }[] = [];
  if (directOrgId) {
    const directOrg = data.orgMetaById.get(directOrgId);
    if (directOrg) {
      scoredOrgs.push({ org: directOrg, score: 500 + directOrg.edgeCount });
      matchedOrgIds.add(directOrg.orgId);
    }
  }

  if (!idLike && normQ.length >= 3) {
    for (const org of data.orgSearchRows) {
      if (matchedOrgIds.has(org.orgId)) continue;
      if (org.orgKind === 'federal_agency') continue; // RefSpec agency registry handles federal agencies above
      const orgNorm = normalizeEntityMatchText(org.canonicalName);
      if (!orgNorm) continue;
      const exactName = orgNorm === normQ;
      const boundaryHit =
        !exactName && matchesBoundaryAwareQuery(q, { title: org.canonicalName });
      if (!exactName && !boundaryHit) continue;

      let score = exactName ? 140 : orgNorm.includes(normQ) ? 95 : 70;
      if (org.edgeCount > 0) score += 80 + Math.min(org.edgeCount, 100);
      if (org.orgKind === 'sec_registrant') score += 35;
      else if (org.orgKind === 'congressional_committee') score += 30;
      else if (org.orgKind === 'political_committee') score += 10;
      scoredOrgs.push({ org, score });
      matchedOrgIds.add(org.orgId);
    }
  }

  scoredOrgs.sort(
    (a, b) =>
      b.score - a.score ||
      b.org.edgeCount - a.org.edgeCount ||
      a.org.canonicalName.length - b.org.canonicalName.length
  );

  for (const { org } of scoredOrgs.slice(0, 8)) {
    const arch = archetypeForOrgKind(org.orgKind);
    seenMatchKeys.add(`${arch}:${org.orgId.toLowerCase()}`);
    if (org.committeeSystemCode) {
      seenMatchKeys.add(`committee-code:${org.committeeSystemCode.toLowerCase()}`);
    }
    matches.push({
      key: org.orgId,
      archetype: arch,
      archetypeLabel: formatOrgKindLabel(org.orgKind),
      engineGroup: 'organizations',
      title: org.canonicalName,
      subtitle: buildOrgSubtitle(org),
      catalog: 'spicyentities',
    });
  }

  // 3. RefSpec Popular Acts: match name, U.S.C., Statutes at Large, or Public Law table3_key
  const normalizedQuery = lower.replace(/§\s*/g, '').replace(/\s+/g, ' ').trim();
  const bestActByName = new Map<string, RefspecPopularActRow>();
  for (const act of data.popularActs) {
    const uscStr = act.usc_title
      ? `${act.usc_title} u.s.c. ${act.usc_section}`.toLowerCase()
      : '';
    const statStr = act.statutes_at_large_volume
      ? `${act.statutes_at_large_volume} stat. ${act.statutes_at_large_page}`.toLowerCase()
      : '';
    const statNoDot = act.statutes_at_large_volume
      ? `${act.statutes_at_large_volume} stat ${act.statutes_at_large_page}`.toLowerCase()
      : '';
    const isHit = idLike
      ? Boolean(
          (act.table3_key && act.table3_key.toLowerCase() === normalizedQuery) ||
            (uscStr && uscStr === normalizedQuery) ||
            (statStr && (statStr === normalizedQuery || statNoDot === normalizedQuery))
        )
      : Boolean(
          matchesBoundaryAwareQuery(q, { title: act.name }) ||
            (uscStr && (uscStr.includes(normalizedQuery) || normalizedQuery.includes(uscStr))) ||
            (statStr && (statStr.includes(normalizedQuery) || statNoDot.includes(normalizedQuery))) ||
            (act.table3_key && act.table3_key.toLowerCase() === normalizedQuery)
        );
    if (isHit) {
      const existing = bestActByName.get(act.name);
      if (!existing) {
        bestActByName.set(act.name, act);
      } else if (
        (!existing.usc_title && act.usc_title) ||
        (!existing.usc_section && act.usc_section)
      ) {
        bestActByName.set(act.name, act);
      }
    }
  }
  for (const act of Array.from(bestActByName.values()).slice(0, 6)) {
    matches.push({
      key: act.name,
      archetype: 'popular-act',
      archetypeLabel: 'Major Federal Law',
      engineGroup: 'legal-policy',
      title: act.name,
      subtitle: formatPopularActSubtitle(act),
      catalog: 'refspec',
    });
  }

  // 4. Congressional Committees (from federated committees.parquet, bound to canonical org_id when present)
  if (data.congressionalCommittees.length > 0) {
    const matchedCommittees = data.congressionalCommittees
      .filter((c) => {
        if (idLike) return c.system_code.toLowerCase() === lower;
        if (c.system_code.toLowerCase() === lower) {
          return true;
        }
        return matchesBoundaryAwareQuery(q, { title: `${c.chamber} ${c.name}` });
      })
      .sort((a, b) => Number(b.is_current) - Number(a.is_current))
      .slice(0, 5);

    for (const c of matchedCommittees) {
      const codeLower = c.system_code.toLowerCase();
      if (seenMatchKeys.has(`committee-code:${codeLower}`)) continue;
      const canonicalOrgId = data.committeeOrgIdByCode.get(codeLower);
      if (
        canonicalOrgId &&
        seenMatchKeys.has(`congressional-committee:${canonicalOrgId.toLowerCase()}`)
      ) {
        continue;
      }
      const linkedCount = canonicalOrgId
        ? data.edgeCountByEntityId.get(canonicalOrgId) ?? 0
        : 0;
      const chamberLabel = c.chamber
        ? c.chamber.charAt(0).toUpperCase() + c.chamber.slice(1)
        : 'Congressional';
      matches.push({
        key: canonicalOrgId ?? c.system_code,
        archetype: 'congressional-committee',
        archetypeLabel: 'Congressional Committee',
        engineGroup: 'organizations',
        title: c.name,
        subtitle: [
          chamberLabel,
          c.is_current ? 'Active Committee' : 'Historical Committee',
          `Code ${c.system_code.toUpperCase()}`,
          linkedCount > 0 ? `${linkedCount.toLocaleString('en-US')} linked records` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        catalog: canonicalOrgId ? 'spicyentities' : 'congressional-tech',
      });
      if (canonicalOrgId) {
        seenMatchKeys.add(`congressional-committee:${canonicalOrgId.toLowerCase()}`);
      }
      seenMatchKeys.add(`committee-code:${codeLower}`);
    }
  }

  // 5. RefSpec 30-Scheme Policy Vocabulary Atlas
  const atlasHits = queryAtlasVocabularyBridge(
    q,
    'all',
    data.atlasConcepts,
    data.atlasRelations,
    5
  );
  for (const hit of atlasHits) {
    matches.push({
      key: hit.label,
      archetype: 'atlas-concept',
      archetypeLabel: 'Cross-Branch Policy Topic',
      engineGroup: 'legal-policy',
      title: hit.label,
      subtitle: `${hit.schemeShortName} · ${hit.related.length} linked topics`,
      catalog: 'refspec',
    });
  }

  // 6. SpicyEntities Standing Graph Nodes (People & remaining linked nodes not already matched above)
  const seenEdgeNodes = new Set<string>(matchedOrgIds);
  const suffixToken = !lower.includes(':') && lower.length >= 4 ? `:${lower}` : '';
  let edgeHitsAdded = 0;
  for (const e of data.edges) {
    if (edgeHitsAdded >= 6) break;
    const subjMatch = idLike
      ? e.subjectId.toLowerCase() === lower ||
        (Boolean(suffixToken) && e.subjectId.toLowerCase().endsWith(suffixToken)) ||
        (normQ.length >= 3 && normalizeEntityMatchText(e.subjectLabel) === normQ)
      : e.subjectId.toLowerCase() === lower ||
        matchesBoundaryAwareQuery(q, { title: e.subjectLabel });
    const objMatch = idLike
      ? e.objectId.toLowerCase() === lower ||
        (Boolean(suffixToken) && e.objectId.toLowerCase().endsWith(suffixToken)) ||
        (normQ.length >= 3 && normalizeEntityMatchText(e.objectLabel) === normQ)
      : e.objectId.toLowerCase() === lower ||
        matchesBoundaryAwareQuery(q, { title: e.objectLabel });

    if (subjMatch && !seenEdgeNodes.has(e.subjectId)) {
      seenEdgeNodes.add(e.subjectId);
      const isNom =
        e.subjectKind.toLowerCase() === 'nomination' ||
        Boolean(formatNominationRecordLabel(e.subjectId) || formatNominationRecordLabel(e.subjectLabel));
      const isOrg = e.subjectKind.toLowerCase().includes('org');
      const relCount = data.edgeCountByEntityId.get(e.subjectId) ?? 1;
      matches.push({
        key: e.subjectId,
        archetype: isNom
          ? 'executive-official'
          : isOrg
            ? 'corporate-family'
            : 'lobbyist-witness',
        archetypeLabel: isNom
          ? 'Presidential Nomination'
          : isOrg
            ? 'Organization'
            : 'Public Figure / Official',
        engineGroup: isOrg ? 'organizations' : 'people',
        title: formatNominationRecordLabel(e.subjectLabel) ?? e.subjectLabel,
        subtitle: `${formatRelationshipLabel(e.relationshipType)} · ${e.objectLabel} (${relCount.toLocaleString('en-US')} ${relCount === 1 ? 'record' : 'records'})`,
        catalog: 'spicyentities',
        conflictFlag: e.conflict,
      });
      edgeHitsAdded++;
    } else if (objMatch && !seenEdgeNodes.has(e.objectId)) {
      seenEdgeNodes.add(e.objectId);
      const isNom =
        e.objectKind.toLowerCase() === 'nomination' ||
        Boolean(formatNominationRecordLabel(e.objectId) || formatNominationRecordLabel(e.objectLabel));
      const isOrg = e.objectKind.toLowerCase().includes('org');
      const relCount = data.edgeCountByEntityId.get(e.objectId) ?? 1;
      matches.push({
        key: e.objectId,
        archetype: isNom
          ? 'executive-official'
          : isOrg
            ? 'corporate-family'
            : 'member-of-congress',
        archetypeLabel: isNom
          ? 'Presidential Nomination'
          : isOrg
            ? 'Organization'
            : 'Public Figure / Official',
        engineGroup: isOrg ? 'organizations' : 'people',
        title: formatNominationRecordLabel(e.objectLabel) ?? e.objectLabel,
        subtitle: `${e.subjectLabel} (${formatRelationshipLabel(e.relationshipType)}, ${relCount.toLocaleString('en-US')} ${relCount === 1 ? 'record' : 'records'})`,
        catalog: 'spicyentities',
        conflictFlag: e.conflict,
      });
      edgeHitsAdded++;
    }
  }

  // 7. Direct Executive Order Number or Federal Register Document Number lookup
  let matchedExactEo = false;
  const eoQueryMatch = q.match(
    /^(?:Executive\s+Order|E\.?O\.?)\s*(?:No\.?\s*)?(\d{4,5})$/i
  );
  const frDocQueryMatch = q.match(/^(?:FR\s+)?(\d{2,4}-\d{4,6})$/i);

  if (eoQueryMatch) {
    const eoNum = eoQueryMatch[1];
    const { rows: orders } = await getExecutiveOrderArchive();
    const hit = orders.find((o) => o.eoNumber === eoNum);
    matchedExactEo = true;
    matches.unshift({
      key: eoNum,
      archetype: 'executive-order',
      archetypeLabel: 'Executive Order & White House Action',
      engineGroup: 'legal-policy',
      title: hit?.title
        ? `Executive Order ${eoNum}: ${hit.title}`
        : `Executive Order ${eoNum}`,
      subtitle: hit
        ? `${hit.president}${hit.signingDate ? ` · Signed ${hit.signingDate}` : ''}${hit.documentNumber ? ` · FR Doc ${hit.documentNumber}` : ''}`
        : 'Presidential Directive · Federal Register Archive',
      catalog: 'spicygov',
    });
  } else if (frDocQueryMatch) {
    const docNum = frDocQueryMatch[1];
    const { rows: orders } = await getExecutiveOrderArchive();
    const hit = orders.find(
      (o) => o.documentNumber.toLowerCase() === docNum.toLowerCase()
    );
    if (hit) {
      matchedExactEo = true;
      matches.unshift({
        key: hit.eoNumber || hit.documentNumber,
        archetype: 'executive-order',
        archetypeLabel: 'Executive Order & White House Action',
        engineGroup: 'legal-policy',
        title: hit.eoNumber
          ? `Executive Order ${hit.eoNumber}: ${hit.title}`
          : hit.title,
        subtitle: `${hit.president}${hit.signingDate ? ` · Signed ${hit.signingDate}` : ''} · FR Doc ${hit.documentNumber}`,
        catalog: 'spicygov',
      });
    }
  }

  // 8. Identifier Grammar Direct Route Match (never emit bogus Regulations.gov agency code hits for non-registry strings)
  const validDetected = detected.filter((d) => {
    const nm = d.name.toLowerCase();
    if (nm.includes('regulations-gov-agency') || nm.includes('agency_code') || nm.includes('agency-code')) {
      return data.agencies.some(
        (ag) =>
          ag.short_name.toLowerCase() === lower ||
          ag.regulations_gov_codes.some((c) => c.toLowerCase() === lower)
      );
    }
    return true;
  });

  if (validDetected.length > 0 && !matchedExactEo && !directOrgId && agencyScored.length === 0) {
    const first = validDetected[0];
    const isRuleOrFr =
      first.name.includes('rin') || first.name.includes('federal-register');
    matches.unshift({
      key: q,
      archetype: isRuleOrFr
        ? 'federal-rule'
        : first.name.includes('bioguide')
          ? 'member-of-congress'
          : first.name.includes('committee')
            ? 'pac-committee'
            : 'corporate-family',
      archetypeLabel: `Official Federal ID (${formatIdentifierName(first.name)})`,
      engineGroup: isRuleOrFr ? 'legal-policy' : 'organizations',
      title: q,
      subtitle: first.description,
      catalog: 'refspec',
      identifierMatched: first.name,
    });
  }

  return {
    query: q,
    detectedIdentifiers: validDetected,
    matches: matches.slice(0, 24),
  };
}

function buildNotFoundDossier(
  spec: (typeof ALL_22_ARCHETYPES)[number],
  key: string,
  rollupMode: RollupMode
): LiveArchetypeDossier {
  const displayKey = key || 'Unspecified record';
  return {
    key: displayKey,
    archetype: spec.id,
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: displayKey,
    subtitle: `No matching ${spec.label.toLowerCase()} record found`,
    notFound: true,
    suggestedSearchQuery: key || undefined,
    catalogSources: spec.catalogs,
    servingTable: spec.servingTable,
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    conflictCount: 0,
    plainSummary: `No ${spec.label.toLowerCase()} record matched "${displayKey}" in the currently loaded federal catalog snapshot.`,
    whyItMatters: '',
    identifiersHeading: 'Requested Record',
    identifiers: [{ label: 'Lookup Key', value: displayKey, system: 'plain' }],
    stats: [],
    relationships: [],
    tables: [],
    ddkTables: [
      {
        tableName: spec.servingTable,
        plainRole: `${spec.label} serving table`,
        filterHint: `Search for '${displayKey.replace(/'/g, '')}'`,
      },
    ],
  };
}

export async function getArchetypeDossier(
  archetype: EntityArchetypeId,
  rawKey: string,
  rollupMode: RollupMode = 'parent'
): Promise<LiveArchetypeDossier> {
  const spec = ARCHETYPE_BY_ID.get(archetype);
  if (!spec) {
    throw new Error(`Unsupported archetype: ${archetype}`);
  }
  const key = decodeURIComponent(rawKey).trim().slice(0, 160);
  if (!key) {
    return buildNotFoundDossier(spec, '', rollupMode);
  }
  const data = await getMultiCatalogData();

  // Specialized live RefSpec + SpicyGov Federal Agency dossier
  if (archetype === 'federal-agency') {
    const agency = findAgencyRecord(data.agencies, key);
    if (!agency) {
      return buildNotFoundDossier(spec, key, rollupMode);
    }
    const agencyName = agency.name;
    const agencyVariants = getAgencyNameVariants(agencyName, agency.short_name);
    const lowerVariants = agencyVariants.map((v) => v.toLowerCase());
    const parentAgency = agency.parent
      ? data.agencies.find((a) => a.resource_iri === agency.parent)
      : undefined;

    const agencyNameMap = new Map(
      data.agencies.map((a) => [a.resource_iri, a.name])
    );
    const schemeNameMap = new Map(
      data.atlasSchemes.map((s) => [s.scheme, s.name])
    );

    const lineageStages = agency
      ? buildAgencyLineageStages(
          agency.resource_iri,
          agencyNameMap,
          data.agencySuccessors,
          data.agencyEvents
        )
      : [];

    const aliases = agency
      ? data.agencyAliases.filter((al) => al.fr_resource === agency.resource_iri)
      : [];

    const subAgencies = agency
      ? data.agencies.filter((a) => a.parent === agency.resource_iri)
      : [];

    // Fetch operational slices & cached Executive Orders in parallel
    const [activitySlices, eoArchive] = await Promise.all([
      getAgencyActivitySlices(),
      getExecutiveOrderArchive(),
    ]);
    const eoOrders = eoArchive.rows;

    // Match uncapped graph edges + CSR node degree
    const allMatchedEdges = agency
      ? data.edges.filter((e) => {
          const obj = e.objectLabel.toLowerCase();
          const subj = e.subjectLabel.toLowerCase();
          return lowerVariants.some(
            (v) =>
              obj === v ||
              subj === v ||
              (v.length >= 10 && (obj.includes(v) || subj.includes(v)))
          );
        })
      : [];
    const isRawOpaqueId = (val: string) =>
      /^[0-9a-f]{10,}$/i.test(val.trim()) || /^\d{3,}$/.test(val.trim());

    const humanizeEdgeEndpoint = (
      label: string,
      relType: string,
      roleDetail?: string
    ): string => {
      const trimmed = label.trim();
      const nomLabel = formatNominationRecordLabel(trimmed);
      if (nomLabel) return nomLabel;
      if (!isRawOpaqueId(trimmed)) return trimmed;
      if (relType === 'former_official_of') {
        return /^\d+$/.test(trimmed)
          ? `Former Official (LDA #${trimmed})`
          : 'Former Agency Official';
      }
      if (relType === 'testified_representing') {
        const cleanRole = (roleDetail || '').replace(/\s+/g, ' ').trim();
        if (cleanRole && cleanRole.length <= 42 && !isRawOpaqueId(cleanRole)) {
          return `Witness: ${cleanRole}`;
        }
        return `Congressional Witness (#${trimmed.slice(0, 6)})`;
      }
      return `Connected Record (#${trimmed.slice(0, 6)})`;
    };

    const sortedEdges = [...allMatchedEdges].sort((a, b) => {
      const aRaw =
        (isRawOpaqueId(a.subjectLabel) ? 1 : 0) +
        (isRawOpaqueId(a.objectLabel) ? 1 : 0);
      const bRaw =
        (isRawOpaqueId(b.subjectLabel) ? 1 : 0) +
        (isRawOpaqueId(b.objectLabel) ? 1 : 0);
      if (aRaw !== bRaw) return aRaw - bRaw;
      const aDetail = a.roleDetail ? 0 : 1;
      const bDetail = b.roleDetail ? 0 : 1;
      return aDetail - bDetail;
    });

    const relatedEdges = sortedEdges.slice(0, 40).map((e) => ({
      ...e,
      subjectKind:
        formatNominationRecordLabel(e.subjectId) ||
        formatNominationRecordLabel(e.subjectLabel)
          ? 'nomination'
          : e.subjectKind,
      objectKind:
        formatNominationRecordLabel(e.objectId) ||
        formatNominationRecordLabel(e.objectLabel)
          ? 'nomination'
          : e.objectKind,
      subjectLabel: humanizeEdgeEndpoint(
        e.subjectLabel,
        e.relationshipType,
        e.roleDetail
      ),
      objectLabel: humanizeEdgeEndpoint(
        e.objectLabel,
        e.relationshipType,
        e.roleDetail
      ),
    }));

    let resolvedAgencyNode = agency
      ? data.csrIndex.resolveNode(agency.resource_iri) ??
        data.csrIndex.resolveNode(agency.name) ??
        (agency.short_name ? data.csrIndex.resolveNode(agency.short_name) : null)
      : null;
    if (!resolvedAgencyNode) {
      for (const v of agencyVariants) {
        const hit = data.csrIndex.resolveNode(v);
        if (hit) {
          resolvedAgencyNode = hit;
          break;
        }
      }
    }
    const agencyNotablePaths = resolvedAgencyNode
      ? data.csrIndex.getNotableTwoHopConnections(resolvedAgencyNode.id, 6)
      : [];

    const connectedRecordCount = Math.max(
      resolvedAgencyNode?.degree ?? 0,
      allMatchedEdges.length
    );

    // Match RefSpec Atlas Concepts (CFR parts, CourtListener jurisdictions, CRS terms)
    const matchedConcepts = agency
      ? data.atlasConcepts.filter((c) => {
          const lbl = c.pref_label.toLowerCase();
          return lowerVariants.some((v) => v.length >= 8 && lbl.includes(v));
        })
      : [];

    // Match OIRA Rulemakings (bounded recent 1,500-row display slice + exact 3-column count)
    const matchedOira = agency
      ? activitySlices.oiraRules.filter((r) =>
          matchesOiraAgency(
            r.agencyName,
            r.agencyCode,
            r.rin,
            agency.name,
            agency.short_name,
            agency.regulations_gov_codes,
            subAgencies
          )
        )
      : [];
    const seenOiraRin = new Set<string>();
    const uniqueOira = matchedOira.filter((r) => {
      const k = r.rin || r.title.toLowerCase();
      if (seenOiraRin.has(k)) return false;
      seenOiraRin.add(k);
      return true;
    });

    const oiraExactCount =
      agency && activitySlices.oiraAgencyPairs
        ? activitySlices.oiraAgencyPairs.filter((p) =>
            matchesOiraAgency(
              p.agencyName,
              p.agencyCode,
              p.rin,
              agency.name,
              agency.short_name,
              agency.regulations_gov_codes,
              subAgencies
            )
          ).length
        : null;

    // Match GAO Recommendations (full table columnar read -> exact individual recommendation count & rows)
    const matchedGao = agency
      ? activitySlices.gaoRecs.filter((r) =>
          matchesExternalAgencyName(
            r.agency,
            '',
            agency.name,
            agency.short_name,
            agency.regulations_gov_codes
          )
        )
      : [];

    const isFcc =
      agency?.short_name?.toUpperCase() === 'FCC' ||
      agency?.slug === 'federal-communications-commission';
    const matchedFccFilings = isFcc ? activitySlices.fccFilings : [];

    // Match ALL Executive Orders naming this agency (no display cap on count!)
    const longVariants = agencyVariants.filter((v) => v.length >= 12);
    const eoRegexes = longVariants.map(
      (v) => new RegExp(`\\b${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
    );
    const allMatchedOrders =
      eoRegexes.length > 0
        ? eoOrders.filter(
            (o) =>
              o.bodyText &&
              eoRegexes.some(
                (re) => re.test(o.title) || re.test(o.bodyText)
              )
          )
        : [];

    // Build canonical official external links
    const externalLinks: { label: string; url: string }[] = [];
    const frAgencyUrl = agency?.slug
      ? `https://www.federalregister.gov/agencies/${encodeURIComponent(agency.slug)}`
      : undefined;
    if (frAgencyUrl) {
      externalLinks.push({
        label: 'FederalRegister.gov Agency',
        url: frAgencyUrl,
      });
    }
    const primaryRegCode = agency?.regulations_gov_codes[0];
    const regGovUrl = primaryRegCode
      ? `https://www.regulations.gov/search?filter=${encodeURIComponent(primaryRegCode)}`
      : undefined;
    if (regGovUrl) {
      externalLinks.push({
        label: 'Regulations.gov Dockets',
        url: regGovUrl,
      });
    }
    if (isFcc) {
      externalLinks.push({
        label: 'FCC ECFS Filing Search',
        url: 'https://www.fcc.gov/ecfs/search/search-filings',
      });
    }

    // Build non-redundant Agency Record metadata panel (zero broken numeric links)
    const identifiers: {
      label: string;
      value: string;
      system?: string;
      href?: string;
    }[] = [];
    if (agency?.slug && frAgencyUrl) {
      identifiers.push({
        label: 'Federal Register',
        value: agency.slug,
        system: 'federal_register',
        href: frAgencyUrl,
      });
    }
    if (agency?.fr_id) {
      identifiers.push({
        label: 'Federal Register ID',
        value: agency.fr_id,
        system: 'plain',
      });
    }
    if (agency?.regulations_gov_codes.length) {
      identifiers.push({
        label: 'Regulations.gov Code',
        value: agency.regulations_gov_codes.join(', '),
        system: 'regulations_gov',
        href: regGovUrl,
      });
    }
    if (parentAgency) {
      identifiers.push({
        label: 'Parent Department',
        value: parentAgency.name,
      });
    }

    const metricsInput = {
      agencyName,
      shortName: agency?.short_name,
      parentName: parentAgency?.name,
      isFcc,
      subAgencyCount: subAgencies.length,
      aliasCount: aliases.length,
      reorgCount: lineageStages.length,
      connectedRecordCount,
      atlasConceptCount: matchedConcepts.length,
      oiraRuleCount: uniqueOira.length,
      oiraExactCount,
      oiraSampleSize: activitySlices.oiraSampleSize,
      oiraTableTotalRows: activitySlices.oiraTableTotalRows,
      oiraFailed: activitySlices.oiraFailed,
      gaoRecommendationCount: matchedGao.length,
      gaoSampleSize: activitySlices.gaoSampleSize,
      gaoTableTotalRows: activitySlices.gaoTableTotalRows,
      gaoIsExact: activitySlices.gaoIsExact,
      gaoFailed: activitySlices.gaoFailed,
      recentOrdersCount: allMatchedOrders.length,
      eoArchiveTotal: eoOrders.length,
      eoFailed: eoArchive.failed,
      fccFilingCount: matchedFccFilings.length,
      fccReleaseTotalRows: isFcc ? activitySlices.fccReleaseTotalRows : 0,
      fccSampleSize: isFcc ? activitySlices.fccSampleSize : 0,
      fccFailed: isFcc ? activitySlices.fccFailed : false,
    };

    const stats = buildFederalAgencyStats(metricsInput);
    const plainSummary = buildFederalAgencySummary(metricsInput);

    // Build ONLY non-empty data tables backed by real records
    const tables: LiveArchetypeDossier['tables'] = [];

    if (uniqueOira.length > 0) {
      const oiraScopeNote =
        oiraExactCount != null && activitySlices.oiraTableTotalRows > 0
          ? `${oiraExactCount.toLocaleString('en-US')} total agency reviews across ${activitySlices.oiraTableTotalRows.toLocaleString('en-US')} archived OIRA rows; table lists ${uniqueOira.length.toLocaleString('en-US')} distinct RINs from the ${activitySlices.oiraSampleSize.toLocaleString('en-US')}-row recent display sample.`
          : `Matched ${uniqueOira.length.toLocaleString('en-US')} distinct RINs within a ${activitySlices.oiraSampleSize.toLocaleString('en-US')}-row sample of ${activitySlices.oiraTableTotalRows.toLocaleString('en-US')} OIRA rows.`;
      tables.push({
        id: 'agency-oira-rules',
        title: 'OIRA Rulemaking Reviews',
        subtitle:
          'Federal regulations reviewed by the White House Office of Information and Regulatory Affairs. Select any RIN or rule title to inspect the Federal Register docket.',
        sourceTable: 'oira_reviews',
        totalMatches: oiraExactCount ?? uniqueOira.length,
        sampleSize: activitySlices.oiraSampleSize,
        sourceTotalRows: activitySlices.oiraTableTotalRows,
        isSampled: true,
        scopeNote: oiraScopeNote,
        columns: [
          { key: 'rin', label: 'RIN', mono: true },
          { key: 'title', label: 'Rule Title' },
          { key: 'stage', label: 'Stage' },
          { key: 'status', label: 'Status' },
          { key: 'date', label: 'Received', mono: true },
        ],
        rows: uniqueOira.slice(0, 100).map((r, i) => {
          const rinLink = r.rin ? composeOfficialSourceLink(r.rin, 'rin') : null;
          return {
            id: `oira-${r.rin || i}-${i}`,
            cells: {
              rin: r.rin || '-',
              title: r.title,
              stage: r.econSignificant ? `${r.stage} (Major)` : r.stage,
              status: r.status,
              date: r.receivedDate || '-',
            },
            cellHrefs: rinLink
              ? {
                  rin: { url: rinLink.url, label: rinLink.label, external: true },
                  title: { url: rinLink.url, label: `Federal Register docket for ${r.rin}`, external: true },
                }
              : undefined,
          };
        }),
      });
    }

    if (matchedGao.length > 0) {
      // Preserve individual recommendation rows joined to gao_reports so report numbers, URLs, and open status counts are exact.
      const distinctReports = new Set(
        matchedGao.map((r) => (r.reportId || r.pubNum || r.title).toLowerCase()).filter(Boolean)
      ).size;
      const openGaoCount = matchedGao.filter((r) => r.listedOpen).length;
      const gaoScopeNote = activitySlices.gaoIsExact
        ? `${matchedGao.length.toLocaleString('en-US')} individual GAO recommendations across ${distinctReports.toLocaleString('en-US')} ${distinctReports === 1 ? 'report' : 'reports'} (${openGaoCount.toLocaleString('en-US')} listed open; all ${activitySlices.gaoTableTotalRows.toLocaleString('en-US')} indexed GAO recommendations checked).`
        : `${matchedGao.length.toLocaleString('en-US')} matching recommendations in a ${activitySlices.gaoSampleSize.toLocaleString('en-US')}-row sample of ${activitySlices.gaoTableTotalRows.toLocaleString('en-US')} GAO rows.`;
      tables.push({
        id: 'agency-gao-recommendations',
        title: 'GAO Audit Recommendations',
        subtitle:
          'Individual oversight recommendations joined to published GAO reports. Select a report number or short report title to read the full report on GAO.gov.',
        sourceTable: 'gao_recommendations',
        totalMatches: matchedGao.length,
        sampleSize: activitySlices.gaoSampleSize,
        sourceTotalRows: activitySlices.gaoTableTotalRows,
        isSampled: !activitySlices.gaoIsExact,
        scopeNote: gaoScopeNote,
        columns: [
          { key: 'gaoReport', label: 'GAO Report', mono: true },
          { key: 'title', label: 'Report & Recommendation' },
          { key: 'status', label: 'Status' },
          { key: 'date', label: 'Published', mono: true },
        ],
        rows: matchedGao.slice(0, 150).map((r, i) => {
          const gaoUrl =
            r.url ||
            (r.pubNum ? composeOfficialSourceLink(r.pubNum, 'gaoReport')?.url : '') ||
            '';
          const recPrefix = r.recNumber ? `Rec. ${r.recNumber}: ` : '';
          const recText =
            r.recommendation && r.recommendation.toLowerCase() !== r.title.toLowerCase()
              ? `${recPrefix}${clipOnWordBoundary(r.recommendation, 180)}`
              : recPrefix
                ? `Recommendation ${r.recNumber}`
                : '';
          return {
            id: `gao-${r.recId || r.pubNum || i}-${i}`,
            cells: {
              gaoReport: r.pubNum || '-',
              title: r.title,
              status: r.status,
              date: r.date || '-',
            },
            cellSubtext: recText ? { title: recText } : undefined,
            cellHrefs: gaoUrl
              ? {
                  gaoReport: {
                    url: gaoUrl,
                    label: `Read ${r.pubNum || 'GAO report'} on GAO.gov`,
                    external: true,
                  },
                  title: {
                    url: gaoUrl,
                    label: `Read ${r.pubNum || r.title} on GAO.gov`,
                    external: true,
                  },
                }
              : undefined,
          };
        }),
      });
    }

    if (matchedFccFilings.length > 0) {
      // Preserve distinct submissions ordered by date_received DESC across the full release.
      const seenSubId = new Set<string>();
      const distinctFcc = matchedFccFilings.filter((r) => {
        if (!r.submissionId) return true;
        if (seenSubId.has(r.submissionId)) return false;
        seenSubId.add(r.submissionId);
        return true;
      });
      const latestFccDate = distinctFcc[0]?.date;
      const fccScopeNote =
        activitySlices.fccReleaseTotalRows > 0
          ? `Showing ${distinctFcc.length.toLocaleString('en-US')} most recent distinct submissions${latestFccDate ? ` (through ${latestFccDate})` : ''} from ${activitySlices.fccReleaseTotalRows.toLocaleString('en-US')} total ECFS filings in the current catalog release.`
          : `Showing ${distinctFcc.length.toLocaleString('en-US')} distinct recent submissions from a ${activitySlices.fccSampleSize.toLocaleString('en-US')}-row ECFS sample.`;
      tables.push({
        id: 'agency-fcc-filings',
        title: 'Recent FCC ECFS Public Filings',
        subtitle:
          'Most recent distinct docket submissions ordered by receipt date from the FCC Electronic Comment Filing System (ECFS). Proceeding counts reflect the full current catalog release.',
        sourceTable: 'fcc_filings',
        totalMatches: distinctFcc.length,
        sampleSize: activitySlices.fccSampleSize,
        sourceTotalRows: activitySlices.fccReleaseTotalRows,
        isSampled: true,
        scopeNote: fccScopeNote,
        columns: [
          { key: 'docket', label: 'Proceeding', mono: true },
          { key: 'filer', label: 'Filer / Organization' },
          { key: 'bureau', label: 'Bureau' },
          { key: 'type', label: 'Submission' },
          { key: 'date', label: 'Received', mono: true },
        ],
        rows: distinctFcc.slice(0, 300).map((r, i) => {
          const procUrl = r.docket ? composeFccProceedingUrl(r.docket) : null;
          const filingUrl = r.submissionId
            ? composeFccFilingUrl(r.submissionId)
            : null;
          const procTotalInRelease = r.docket
            ? activitySlices.fccProceedingCounts.get(r.docket)
            : undefined;
          const cellHrefs: Record<string, { url: string; label: string; external?: boolean }> = {};
          if (procUrl) {
            cellHrefs.docket = {
              url: procUrl,
              label: `Open FCC ECFS proceeding ${r.docket}`,
              external: true,
            };
          }
          if (filingUrl) {
            cellHrefs.type = {
              url: filingUrl,
              label: `Open FCC ECFS filing ${r.submissionId}`,
              external: true,
            };
          }
          return {
            id: `fcc-row-${r.submissionId || i}-${i}`,
            cells: {
              docket: r.docket || '-',
              filer: r.filer || 'Unnamed filer',
              bureau: r.bureau,
              type: r.submissionId
                ? `${r.submissionType} (#${r.submissionId})`
                : r.submissionType,
              date: r.date || 'Undated',
            },
            cellSubtext:
              procTotalInRelease && procTotalInRelease > 0
                ? {
                    docket: `${procTotalInRelease.toLocaleString('en-US')} in release`,
                  }
                : undefined,
            cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
          };
        }),
      });
    }

    if (matchedConcepts.length > 0) {
      tables.push({
        id: 'agency-cfr-concepts',
        title: 'CFR Parts & Legal Concepts (RefSpec Atlas)',
        subtitle:
          'Code of Federal Regulations parts, court jurisdiction terms, and CRS subject headings mapped to this agency in RefSpec. Select any CFR citation to read it on eCFR.gov.',
        sourceTable: 'atlas-concepts',
        totalMatches: matchedConcepts.length,
        isSampled: false,
        scopeNote: `All ${matchedConcepts.length.toLocaleString('en-US')} matching entries in the RefSpec Atlas index.`,
        columns: [
          { key: 'citation', label: 'Citation / Code', mono: true },
          { key: 'concept', label: 'Regulatory or Legal Concept' },
          { key: 'scheme', label: 'Source Taxonomy' },
        ],
        rows: matchedConcepts.slice(0, 100).map((c, i) => {
          const notation = extractCfrNotation(c.notations_json, c.resource);
          const cfrLink = notation
            ? composeOfficialSourceLink(notation, 'cfr')
            : null;
          const schemeLabel =
            schemeNameMap.get(c.scheme) ||
            c.scheme.split(':').pop()?.replace(/-/g, ' ') ||
            'RefSpec Atlas';
          return {
            id: `concept-${i}`,
            cells: {
              citation: notation || '-',
              concept: c.pref_label,
              scheme: schemeLabel,
            },
            cellHrefs: cfrLink
              ? {
                  citation: {
                    url: cfrLink.url,
                    label: cfrLink.label,
                    external: true,
                  },
                }
              : undefined,
          };
        }),
      });
    }

    if (allMatchedOrders.length > 0) {
      tables.push({
        id: 'agency-executive-orders',
        title: 'Executive Orders Naming This Agency',
        subtitle:
          'Presidential directives from the Federal Register archive that name or assign responsibilities to this agency.',
        sourceTable: 'executive_order_observations',
        totalMatches: allMatchedOrders.length,
        sourceTotalRows: eoOrders.length,
        isSampled: false,
        scopeNote: `Exact count: ${allMatchedOrders.length.toLocaleString('en-US')} matching orders across ${eoOrders.length.toLocaleString('en-US')} archived Federal Register executive orders.`,
        columns: [
          { key: 'eo', label: 'Order No.', mono: true },
          { key: 'title', label: 'Executive Order Title' },
          { key: 'president', label: 'President' },
          { key: 'signed', label: 'Signed', mono: true },
          { key: 'docNum', label: 'FR Document', mono: true },
        ],
        rows: allMatchedOrders.slice(0, 100).map((o, i) => ({
          id: `ag-eo-${o.eoNumber || o.documentNumber || i}-${i}`,
          cells: {
            eo: o.eoNumber ? `EO ${o.eoNumber}` : 'Unnumbered',
            title: o.title,
            president: o.president,
            signed: o.signingDate || '-',
            docNum: o.documentNumber || '-',
          },
          cellHrefs: o.htmlUrl
            ? {
                docNum: {
                  url: o.htmlUrl,
                  label: `Open Federal Register ${o.documentNumber || 'document'}`,
                  external: true,
                },
              }
            : undefined,
        })),
      });
    }

    if (subAgencies.length > 0 || aliases.length > 0) {
      tables.push({
        id: 'agency-subagencies',
        title:
          subAgencies.length > 0 && aliases.length > 0
            ? 'Sub-Agencies & Historical Name Variations'
            : subAgencies.length > 0
              ? 'Sub-Agencies & Bureaus'
              : 'Historical Name Variations',
        subtitle:
          subAgencies.length > 0
            ? 'Child bureaus and sub-units reporting under this department in the RefSpec federal agency registry.'
            : 'Recorded former or alternate publisher names mapped to this agency in RefSpec.',
        sourceTable: 'agency-registry-organizations',
        totalMatches: subAgencies.length + aliases.length,
        isSampled: false,
        scopeNote: `All ${(subAgencies.length + aliases.length).toLocaleString('en-US')} recorded sub-agencies and historical name variations.`,
        columns: [
          { key: 'name', label: 'Sub-Agency or Historical Name' },
          { key: 'kind', label: 'Relationship' },
          { key: 'code', label: 'Code / FR ID', mono: true },
          { key: 'note', label: 'Notes' },
        ],
        rows: [
          ...subAgencies.slice(0, 60).map((sub, i) => ({
            id: `sub-${i}`,
            cells: {
              name: sub.name,
              kind: 'Sub-Agency',
              code: sub.short_name || sub.fr_id || '-',
              note: 'Active child bureau',
            },
          })),
          ...aliases.slice(0, 40).map((al, i) => ({
            id: `al-${i}`,
            cells: {
              name: al.fr_publisher_name || al.name_key,
              kind: 'Historical Name',
              code: al.alias_id,
              note: al.reasoning || 'Recorded historical agency name',
            },
          })),
        ],
      });
    }

    const ddkTables: LiveArchetypeDossier['ddkTables'] = [
      {
        tableName: 'agency-registry-organizations',
        plainRole: 'Federal agencies, sub-agencies, and official codes',
        filterHint: `resource_iri = '${agency?.resource_iri ?? key}'`,
      },
    ];
    if (matchedConcepts.length > 0) {
      ddkTables.push({
        tableName: 'atlas-concepts',
        plainRole: 'CFR parts and cross-source legal concepts mapped in RefSpec',
        filterHint: `pref_label ILIKE '%${agencyName.replace(/'/g, '')}%'`,
      });
    }
    if (matchedOira.length > 0) {
      ddkTables.push({
        tableName: 'oira_reviews',
        plainRole: 'White House OIRA rulemaking reviews and RIN dockets',
        filterHint: `agency_name ILIKE '%${agencyName.replace(/'/g, '')}%'`,
      });
    }
    if (matchedGao.length > 0) {
      ddkTables.push({
        tableName: 'gao_recommendations',
        plainRole: 'GAO audit recommendations by federal agency',
        filterHint: `agency ILIKE '%${agencyName.replace(/'/g, '')}%'`,
      });
    }
    if (matchedFccFilings.length > 0) {
      ddkTables.push({
        tableName: 'fcc_filings',
        plainRole: 'FCC Electronic Comment Filing System (ECFS) public submissions',
        filterHint: `ORDER BY date_received DESC`,
      });
    }

    const subtitleParts = [
      agency?.short_name || '',
      parentAgency ? `Component of ${parentAgency.name}` : 'Federal Agency Profile',
    ].filter(Boolean);

    return {
      key: agency?.resource_iri ?? key,
      archetype,
      archetypeLabel: spec.label,
      engineGroup: spec.engineGroup,
      title: agencyName,
      subtitle: subtitleParts.join(' · '),
      catalogSources: ['refspec', 'spicyentities', 'spicygov'],
      servingTable: spec.servingTable,
      rollupMode,
      supportsParentRollup: false,
      inConnectionGraph: Boolean(resolvedAgencyNode),
      graphNodeId: resolvedAgencyNode?.id,
      notableTwoHopPaths: agencyNotablePaths,
      conflictCount: allMatchedEdges.filter((e) => e.conflict).length,
      plainSummary,
      whyItMatters: '',
      externalLinks,
      identifiersHeading: 'Agency Record',
      identifiers,
      stats,
      lineageStages: lineageStages.length > 0 ? lineageStages : undefined,
      relationships: relatedEdges,
      tables,
      ddkTables,
    };
  }

  // Specialized RefSpec Popular Act / U.S. Code dossier
  if (archetype === 'popular-act' || archetype === 'usc-section') {
    const lowerKey = key.toLowerCase().replace(/§\s*/g, '').replace(/\s+/g, ' ').trim();
    const rawMatchingActs = data.popularActs.filter((a) => {
      const uscStr = a.usc_title
        ? `${a.usc_title} u.s.c. ${a.usc_section}`.toLowerCase()
        : '';
      const statStr = a.statutes_at_large_volume
        ? `${a.statutes_at_large_volume} stat. ${a.statutes_at_large_page}`.toLowerCase()
        : '';
      return (
        a.name.toLowerCase() === lowerKey ||
        a.name_key === lowerKey ||
        a.name.toLowerCase().includes(lowerKey) ||
        a.name_key.includes(lowerKey) ||
        (uscStr && (uscStr === lowerKey || uscStr.includes(lowerKey) || lowerKey.includes(uscStr))) ||
        (statStr && statStr.includes(lowerKey)) ||
        (a.table3_key && a.table3_key.toLowerCase() === lowerKey) ||
        a.usc_title === lowerKey
      );
    });

    // Prefer exact act-name matches if any exist so e.g. "Clean Water Act" stays focused on that act
    const exactNameActs = rawMatchingActs.filter(
      (a) => a.name.toLowerCase() === lowerKey || a.name_key === lowerKey
    );
    const initialScoped = exactNameActs.length > 0 ? exactNameActs : rawMatchingActs;

    // Follow official OLRC "see_also_key" cross-references (e.g. Clean Water Act -> Federal Water Pollution Control Act)
    const crossRefTargets = Array.from(
      new Set(
        initialScoped
          .filter((a) => !a.usc_title && a.see_also_key)
          .map((a) => a.see_also_key!.toLowerCase())
      )
    );
    const crossRefNames = Array.from(
      new Set(
        initialScoped
          .filter((a) => !a.usc_title && a.see_also)
          .map((a) => a.see_also!)
      )
    );
    const crossReferencedRows =
      crossRefTargets.length > 0
        ? data.popularActs.filter((a) =>
            crossRefTargets.includes(a.name_key.toLowerCase())
          )
        : [];
    const displayName =
      exactNameActs[0]?.name ?? initialScoped[0]?.name ?? key;
    const scopedActs =
      crossReferencedRows.length > 0
        ? [
            ...crossReferencedRows,
            ...initialScoped.filter((a) => Boolean(a.usc_title || a.statutes_at_large_volume || a.table3_key)),
          ]
        : initialScoped;

    // Combine compatible same-name split rows (e.g. Clean Water Act of 1977 short-title-ref + cite)
    // and subsume partial duplicates without guessing across ambiguous citations.
    const matchingActs = mergeCompatiblePopularActRows(scopedActs).sort((a, b) => {
      const exactA = a.name.toLowerCase() === lowerKey ? 4 : 0;
      const exactB = b.name.toLowerCase() === lowerKey ? 4 : 0;
      const scoreA =
        exactA +
        (a.usc_title ? 2 : 0) +
        (a.usc_section ? 1 : 0) +
        (a.statutes_at_large_volume ? 1 : 0) +
        (a.table3_key ? 1 : 0);
      const scoreB =
        exactB +
        (b.usc_title ? 2 : 0) +
        (b.usc_section ? 1 : 0) +
        (b.statutes_at_large_volume ? 1 : 0) +
        (b.table3_key ? 1 : 0);
      return scoreB - scoreA;
    });

    const primary = matchingActs[0];
    const uniqueTitles = Array.from(
      new Set(
        matchingActs
          .filter((a) => Boolean(a.usc_title))
          .map((a) => `Title ${a.usc_title}`)
      )
    );
    const primaryCitation =
      primary && (primary.usc_title || primary.usc_section)
        ? formatUscCitation(primary)
        : '';
    const primaryUscLink = primaryCitation
      ? composeOfficialSourceLink(primaryCitation, 'usc')
      : null;
    const primaryPubLawLink = primary?.table3_key
      ? composeOfficialSourceLink(primary.table3_key, 'table3')
      : null;
    const primaryStatStr = primary?.statutes_at_large_volume
      ? `${primary.statutes_at_large_volume} Stat. ${primary.statutes_at_large_page}`
      : '';
    const primaryStatLink = primaryStatStr
      ? composeOfficialSourceLink(primaryStatStr, 'stat')
      : null;

    const externalLinks: { label: string; url: string }[] = [];
    if (primaryUscLink) {
      externalLinks.push({
        label: `Read ${primaryCitation} (U.S. Code)`,
        url: primaryUscLink.url,
      });
    }
    if (primaryPubLawLink && primaryPubLawLink.url !== primaryUscLink?.url) {
      externalLinks.push({
        label: primaryPubLawLink.label,
        url: primaryPubLawLink.url,
      });
    } else if (primaryStatLink && primaryStatLink.url !== primaryUscLink?.url) {
      externalLinks.push({
        label: primaryStatLink.label,
        url: primaryStatLink.url,
      });
    }

    const identifiers: {
      label: string;
      value: string;
      system?: string;
      href?: string;
    }[] = [];
    if (primaryCitation) {
      identifiers.push({
        label: 'Primary U.S. Code',
        value: primaryCitation,
        system: 'usc',
        href: primaryUscLink?.url,
      });
    }
    if (crossRefNames.length > 0) {
      identifiers.push({
        label: 'Indexed Under',
        value: crossRefNames[0],
        system: 'plain',
      });
    }
    if (primary?.table3_key) {
      identifiers.push({
        label: 'Public Law Ref',
        value: primary.table3_key,
        system: primaryPubLawLink ? 'public_law' : 'plain',
        href: primaryPubLawLink?.url,
      });
    }
    if (primaryStatStr) {
      identifiers.push({
        label: 'Statutes at Large',
        value: primaryStatStr,
        system: 'statutes_at_large',
        href: primaryStatLink?.url,
      });
    }
    if (primary?.release_point) {
      identifiers.push({
        label: 'Code Edition',
        value: primary.release_point,
        system: 'plain',
      });
    }

    const stats: LiveArchetypeDossier['stats'] =
      matchingActs.length > 0
        ? [
            {
              label: 'Distinct Statutory Placements',
              value: String(matchingActs.length),
              unit: matchingActs.length === 1 ? 'placement' : 'placements',
              scopeNote: 'Exact count in U.S. Code Popular Name index',
              targetSectionId: 'popular-act-sections',
              plainNote:
                'Distinct U.S. Code and Statutes at Large placements recorded for this act.',
              stafferNote: 'Deduplicated rows in usc-popular-names.',
            },
            ...(uniqueTitles.length > 0
              ? [
                  {
                    label: 'U.S. Code Titles',
                    value: String(uniqueTitles.length),
                    unit: uniqueTitles.length === 1 ? 'title' : 'titles',
                    scopeNote: uniqueTitles.slice(0, 4).join(', '),
                    targetSectionId: 'popular-act-sections',
                    plainNote: 'Distinct U.S. Code titles cited by these placements.',
                    stafferNote: 'Distinct usc_title values.',
                  },
                ]
              : []),
            ...(primary?.usc_title
              ? [
                  {
                    label: 'Primary Title',
                    value: `Title ${primary.usc_title}`,
                    scopeNote: primaryCitation,
                    targetSectionId: 'popular-act-sections',
                    plainNote: 'Primary codified U.S. Code title for this act.',
                    stafferNote: 'Primary usc_title.',
                  },
                ]
              : []),
          ]
        : [];

    const tables: LiveArchetypeDossier['tables'] =
      matchingActs.length > 0
        ? [
            {
              id: 'popular-act-sections',
              title: 'U.S. Code Sections & Statutory Citations',
              subtitle:
                'Distinct codified U.S. Code placements and Statutes at Large references recorded in the Office of the Law Revision Counsel Popular Name index.',
              sourceTable: 'usc-popular-names',
              totalMatches: matchingActs.length,
              isSampled: false,
              scopeNote: `Exact count: ${matchingActs.length.toLocaleString('en-US')} distinct statutory placements.`,
              columns: [
                { key: 'act', label: 'Popular Act Name' },
                { key: 'usc', label: 'U.S. Code Section', mono: true },
                { key: 'stat', label: 'Statutes at Large', mono: true },
                { key: 'table3', label: 'Public Law Ref', mono: true },
                { key: 'release', label: 'Code Edition', mono: true },
              ],
              rows: matchingActs.slice(0, 100).map((a, idx) => {
                const uscText =
                  a.usc_title || a.usc_section
                    ? formatUscCitation(a)
                    : a.see_also
                      ? `See: ${a.see_also}`
                      : '—';
                const statText = a.statutes_at_large_volume
                  ? `${a.statutes_at_large_volume} Stat. ${a.statutes_at_large_page}`
                  : '—';
                const table3Text = a.table3_key || '—';
                const uscHref =
                  a.usc_title || a.usc_section
                    ? composeOfficialSourceLink(uscText, 'usc')
                    : null;
                const statHref =
                  statText !== '—'
                    ? composeOfficialSourceLink(statText, 'stat')
                    : null;
                const table3Href =
                  table3Text !== '—'
                    ? composeOfficialSourceLink(table3Text, 'table3')
                    : null;
                const cellHrefs: Record<
                  string,
                  { url: string; label: string; external?: boolean }
                > = {};
                if (uscHref) {
                  cellHrefs.usc = {
                    url: uscHref.url,
                    label: uscHref.label,
                    external: true,
                  };
                }
                if (statHref) {
                  cellHrefs.stat = {
                    url: statHref.url,
                    label: statHref.label,
                    external: true,
                  };
                }
                if (table3Href) {
                  cellHrefs.table3 = {
                    url: table3Href.url,
                    label: table3Href.label,
                    external: true,
                  };
                }
                return {
                  id: `act-${idx}`,
                  cells: {
                    act: a.name,
                    usc: uscText,
                    stat: statText,
                    table3: table3Text,
                    release: a.release_point || '—',
                  },
                  cellHrefs:
                    Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
                };
              }),
            },
          ]
        : [];

    return {
      key: displayName,
      archetype,
      archetypeLabel: spec.label,
      engineGroup: spec.engineGroup,
      title: archetype === 'usc-section' ? key : displayName,
      subtitle: primaryCitation
        ? `${primaryCitation} · U.S. Code Popular Name Index`
        : 'U.S. Code Popular Name Index',
      notFound: matchingActs.length === 0 ? true : undefined,
      suggestedSearchQuery: key,
      catalogSources: ['refspec'],
      servingTable: spec.servingTable,
      rollupMode,
      supportsParentRollup: false,
      inConnectionGraph: false,
      notableTwoHopPaths: [],
      conflictCount: 0,
      plainSummary:
        matchingActs.length > 0
          ? crossRefNames.length > 0
            ? `${displayName} is indexed in the U.S. Code Popular Name Table under ${crossRefNames[0]}, with ${matchingActs.length} distinct statutory ${matchingActs.length === 1 ? 'placement' : 'placements'}${uniqueTitles.length > 0 ? ` across ${uniqueTitles.join(', ')}` : ''}.`
            : `${displayName} has ${matchingActs.length} distinct statutory ${matchingActs.length === 1 ? 'placement' : 'placements'} recorded in the U.S. Code Popular Name index${uniqueTitles.length > 0 ? ` across ${uniqueTitles.join(', ')}` : ''}.`
          : `No statutory placements matching "${key}" were found in the U.S. Code Popular Name index.`,
      whyItMatters: '',
      externalLinks,
      identifiersHeading: 'Statutory Record',
      identifiers,
      stats,
      lineageStages: undefined,
      relationships: [],
      tables,
      ddkTables: [
        {
          tableName: 'usc-popular-names',
          plainRole: 'Official U.S. Code Popular Name table mapped to statutory citations',
          filterHint: `name ILIKE '%${key.replace(/'/g, '')}%'`,
        },
        ...(primary?.usc_title
          ? [
              {
                tableName: 'us_code_sections',
                plainRole: 'Annual U.S. Code editions and statutory text',
                filterHint: `title = '${primary.usc_title}'`,
              },
            ]
          : []),
      ],
    };
  }

  // Specialized RefSpec Atlas Policy Topic dossier
  if (archetype === 'atlas-concept') {
    const hits = queryAtlasVocabularyBridge(
      key,
      'all',
      data.atlasConcepts,
      data.atlasRelations,
      20
    );
    const primary = hits[0];
    const totalCrossLinks = hits.reduce((s, h) => s + h.related.length, 0);
    return {
      key,
      archetype,
      archetypeLabel: spec.label,
      engineGroup: spec.engineGroup,
      title: primary?.label ?? key,
      subtitle: `${primary?.schemeShortName ?? 'Federal Policy Index'} · Cross-Branch Policy Topic`,
      notFound: hits.length === 0 ? true : undefined,
      suggestedSearchQuery: key,
      catalogSources: ['refspec'],
      servingTable: spec.servingTable,
      rollupMode,
      supportsParentRollup: false,
      inConnectionGraph: false,
      notableTwoHopPaths: [],
      conflictCount: 0,
      plainSummary:
        hits.length > 0
          ? `Found ${hits.length} matching policy ${hits.length === 1 ? 'entry' : 'entries'} for "${key}" across government classification vocabularies, with ${totalCrossLinks} recorded cross-scheme ${totalCrossLinks === 1 ? 'link' : 'links'}.`
          : `No matching policy vocabulary entries were found for "${key}" in the RefSpec Atlas.`,
      whyItMatters: '',
      identifiers: primary
        ? [
            { label: 'Topic Reference', value: primary.resource, system: 'plain' },
            { label: 'Primary Directory', value: primary.schemeShortName, system: 'plain' },
          ]
        : [{ label: 'Query Term', value: key, system: 'plain' }],
      stats:
        hits.length > 0
          ? [
              {
                label: 'Matched Topics',
                value: String(hits.length),
                unit: 'topics',
                targetSectionId: 'atlas-translations',
                scopeNote: 'Up to 20 top matches in RefSpec Atlas',
                plainNote: 'Matching official policy entries across federal directories.',
                stafferNote: 'atlas-concepts matches.',
              },
              {
                label: 'Cross-Scheme Links',
                value: String(totalCrossLinks),
                unit: 'links',
                targetSectionId: 'atlas-translations',
                scopeNote: 'Outgoing relations from matched topics',
                plainNote: 'Recorded matches across other government topic lists.',
                stafferNote: 'atlas-relations outgoing edges.',
              },
            ]
          : [],
      relationships: [],
      tables:
        hits.length > 0
          ? [
              {
                id: 'atlas-translations',
                title: 'How This Policy Topic Appears Across Government Directories',
                subtitle: 'Official labels and cross-scheme topic mappings in RefSpec Atlas.',
                sourceTable: 'atlas-concepts',
                totalMatches: hits.length,
                isSampled: false,
                columns: [
                  { key: 'label', label: 'Official Topic Label' },
                  { key: 'scheme', label: 'Government Directory' },
                  { key: 'links', label: 'Related Topics' },
                  { key: 'resource', label: 'Reference ID', mono: true },
                ],
                rows: hits.map((h, i) => ({
                  id: `atlas-${i}`,
                  cells: {
                    label: h.label,
                    scheme: h.schemeShortName,
                    links:
                      h.related
                        .slice(0, 3)
                        .map((r) => `${r.predicate}: ${r.targetLabel}`)
                        .join('; ') || 'Direct term match',
                    resource: h.resource,
                  },
                })),
              },
            ]
          : [],
      ddkTables: [
        {
          tableName: 'atlas-concepts',
          plainRole: 'Policy topics across government classification vocabularies',
          filterHint: `pref_label ILIKE '%${key.replace(/'/g, '')}%'`,
        },
        {
          tableName: 'atlas-relations',
          plainRole: 'Recorded mappings connecting topics across classification systems',
          filterHint: `subject = '${primary?.resource ?? ''}'`,
        },
      ],
    };
  }

  // Specialized Executive Order dossier backed by executive_order_observations
  if (archetype === 'executive-order') {
    const { rows: orders } = await getExecutiveOrderArchive();
    const cleanedNum = key
      .replace(/^(?:Executive\s+Order|E\.?O\.?)\s*(?:No\.?\s*)?/i, '')
      .trim();
    const lowerKey = key.toLowerCase();

    const matched =
      orders.find((o) => o.eoNumber && o.eoNumber === cleanedNum) ??
      orders.find(
        (o) =>
          o.documentNumber &&
          o.documentNumber.toLowerCase() === lowerKey
      ) ??
      orders.find((o) => o.title.toLowerCase() === lowerKey);

    if (!matched) {
      return buildNotFoundDossier(spec, key, rollupMode);
    }

    const eoNum =
      matched.eoNumber || (/^\d{4,5}$/.test(cleanedNum) ? cleanedNum : '');
    const docNum = matched?.documentNumber || '';
    const eoTitle = matched?.title || key;
    const president = matched?.president || 'White House';
    const signingDate = matched?.signingDate || '';
    const pubDate = matched?.publicationDate || '';
    const links = matched
      ? { htmlUrl: matched.htmlUrl, pdfUrl: matched.pdfUrl }
      : parseExecutiveOrderRenditions(null, docNum, eoNum);

    const parsedMeta = parseExecutiveOrderMetadata(matched?.rawMetadataJson);
    const parsedSections = parseExecutiveOrderSections(matched?.bodyText || '');
    const extractedRefs = extractExecutiveOrderReferences(
      matched?.bodyText || '',
      eoNum,
      parsedMeta.dispositionNotes,
      data.agencies.map((a) => ({
        name: a.name,
        shortName: a.short_name,
        resourceIri: a.resource_iri,
      }))
    );

    const externalLinks: { label: string; url: string }[] = [
      { label: 'Read on FederalRegister.gov', url: links.htmlUrl },
    ];
    if (links.pdfUrl) {
      externalLinks.push({
        label: 'Official PDF (GovInfo)',
        url: links.pdfUrl,
      });
    }

    const identifiers: {
      label: string;
      value: string;
      system?: string;
      href?: string;
    }[] = [
      {
        label: 'Executive Order',
        value: eoNum ? `EO ${eoNum}` : 'Unnumbered',
        system: 'federal_register',
        href: links.htmlUrl,
      },
    ];
    if (docNum) {
      identifiers.push({
        label: 'FR Document No.',
        value: docNum,
        system: 'federal_register',
        href: links.htmlUrl,
      });
    }
    if (parsedMeta.frCitation) {
      identifiers.push({
        label: 'FR Citation',
        value: parsedMeta.frCitation,
        system: 'federal_register',
      });
    }
    if (signingDate) {
      identifiers.push({
        label: 'Signed',
        value: signingDate,
        system: 'plain',
      });
    }
    if (pubDate) {
      identifiers.push({
        label: 'Published',
        value: pubDate,
        system: 'plain',
      });
    }
    if (parsedMeta.effectiveOn && parsedMeta.effectiveOn !== signingDate) {
      identifiers.push({
        label: 'Effective Date',
        value: parsedMeta.effectiveOn,
        system: 'plain',
      });
    }
    if (parsedSections.wordCount > 0) {
      const secCount = parsedSections.sections.length;
      const lengthLabel =
        secCount > 0
          ? `${secCount} ${secCount === 1 ? 'section' : 'sections'} · ${parsedSections.wordCount.toLocaleString('en-US')} words`
          : `${parsedSections.wordCount.toLocaleString('en-US')} words`;
      identifiers.push({
        label: 'Length',
        value: lengthLabel,
        system: 'plain',
      });
    }
    identifiers.push({
      label: 'Issuing President',
      value: president,
      system: 'plain',
    });

    const subtitleParts = [
      signingDate ? `Signed ${signingDate} by President ${president}` : `President ${president}`,
      pubDate ? `Published ${pubDate}` : '',
    ].filter(Boolean);

    return {
      key: eoNum || docNum || key,
      archetype,
      archetypeLabel: spec.label,
      engineGroup: spec.engineGroup,
      title: eoNum ? `Executive Order ${eoNum}: ${eoTitle}` : eoTitle,
      subtitle: subtitleParts.join(' · '),
      catalogSources: ['spicygov'],
      servingTable: spec.servingTable,
      rollupMode,
      supportsParentRollup: false,
      inConnectionGraph: false,
      notableTwoHopPaths: [],
      precomputedTrails: [],
      conflictCount: 0,
      plainSummary:
        parsedSections.leadSummary ||
        `President ${president} signed ${eoNum ? `Executive Order ${eoNum}` : 'this executive order'}${signingDate ? ` on ${signingDate}` : ''}${pubDate ? ` (published in the Federal Register on ${pubDate})` : ''}.`,
      whyItMatters: '',
      externalLinks,
      identifiersHeading: 'Document Record',
      identifiers,
      documentContent: {
        preamble: parsedSections.preamble,
        sections: parsedSections.sections,
        wordCount: parsedSections.wordCount,
        frCitation: parsedMeta.frCitation,
        pageCount: parsedMeta.pageCount,
        dispositionNotes: parsedMeta.dispositionNotes,
        eoNotes: parsedMeta.eoNotes,
        effectiveOn: parsedMeta.effectiveOn,
        mentionedAgencies: extractedRefs.mentionedAgencies,
        referencedOrders: extractedRefs.referencedOrders,
        citedStatutes: extractedRefs.citedStatutes,
      },
      stats: [],
      lineageStages: undefined,
      relationships: [],
      tables: [],
      ddkTables: [
        {
          tableName: 'executive_order_observations',
          plainRole:
            'Presidential executive orders with full text, signing dates, legal disposition notes, and Federal Register document renditions',
          filterHint: eoNum
            ? `executive_order_number = '${eoNum.replace(/'/g, '')}'`
            : `document_number = '${docNum.replace(/'/g, '')}'`,
        },
      ],
    };
  }

  // General People / Organizations / Congressional Committees / Legal-Policy entity graph dossier.
  // Resolve strictly by exact canonical entity ID, authoritative external ID (committee code, SEC CIK, FEC ID, UEI),
  // or exact unambiguous registry name. Never join by loose substring and never fall back to representative edges.
  const lowerKey = key.toLowerCase();
  const normKey = normalizeEntityMatchText(key);
  const isRelTypeKey = Boolean(data.relationshipCounts[key]);

  // 1. Resolve canonical org / committee / person metadata when key matches an exact ID or unambiguous registry entry
  let resolvedOrg: OrgEntityMeta | undefined =
    data.orgMetaById.get(key) ??
    (() => {
      const extId =
        data.orgIdByExternalId.get(lowerKey) ??
        data.orgIdByExternalId.get(`cik:${lowerKey.padStart(10, '0')}`) ??
        data.committeeOrgIdByCode.get(lowerKey);
      return extId ? data.orgMetaById.get(extId) : undefined;
    })();

  let exactCommittee: CongressionalCommitteeRow | undefined =
    archetype === 'congressional-committee' ||
    resolvedOrg?.orgKind === 'congressional_committee'
      ? data.congressionalCommittees.find((c) => {
          const codeLower = c.system_code.toLowerCase();
          if (codeLower === lowerKey) return true;
          if (
            resolvedOrg?.committeeSystemCode &&
            codeLower === resolvedOrg.committeeSystemCode.toLowerCase()
          ) {
            return true;
          }
          if (resolvedOrg && data.committeeOrgIdByCode.get(codeLower) === resolvedOrg.orgId) {
            return true;
          }
          const cNorm = normalizeEntityMatchText(c.name);
          const cWithChamber = normalizeEntityMatchText(`${c.chamber} ${c.name}`);
          if (cNorm === normKey || cWithChamber === normKey) return true;
          // Exact stripped "Committee on X" <-> "X Committee" equivalence (e.g. Senate Commerce, Science, and Transportation)
          const stripCmte = (s: string) =>
            s
              .replace(/\b(senate|house|joint|u s|united states)\b/g, ' ')
              .replace(/\b(committee on|committee)\b/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
          const keyCore = stripCmte(normKey);
          const cmteCore = stripCmte(cNorm);
          if (keyCore.length >= 12 && cmteCore === keyCore) {
            const wantsSenate = /\bsenate\b/.test(normKey);
            const wantsHouse = /\bhouse\b/.test(normKey);
            if (wantsSenate && c.chamber.toLowerCase() !== 'senate') return false;
            if (wantsHouse && c.chamber.toLowerCase() !== 'house') return false;
            return c.is_current;
          }
          return false;
        })
      : undefined;

  if (!exactCommittee && resolvedOrg?.committeeSystemCode) {
    exactCommittee = data.congressionalCommittees.find(
      (c) => c.system_code.toLowerCase() === resolvedOrg!.committeeSystemCode!.toLowerCase()
    );
  }
  if (!resolvedOrg && exactCommittee) {
    const cmteOrgId = data.committeeOrgIdByCode.get(exactCommittee.system_code.toLowerCase());
    if (cmteOrgId) {
      resolvedOrg = data.orgMetaById.get(cmteOrgId);
    }
  }

  const resolvedPersonName = data.personNameById.get(key);
  const canonicalEntityId =
    resolvedOrg?.orgId ?? (resolvedPersonName ? key : undefined);

  const rawAllMatchedEdges = canonicalEntityId
    ? data.edges.filter(
        (e) =>
          e.subjectId === canonicalEntityId || e.objectId === canonicalEntityId
      )
    : matchEntityGraphEdges(data.edges, key, {
        isRelTypeKey,
        maxRows: 500,
      });

  // Sort current relationships first, then most recent validFrom descending
  const sortedMatchedEdges = [...rawAllMatchedEdges].sort((a, b) => {
    const curDiff = Number(Boolean(b.isCurrent)) - Number(Boolean(a.isCurrent));
    if (curDiff !== 0) return curDiff;
    const dateCmp = (b.validFrom || '').localeCompare(a.validFrom || '');
    if (dateCmp !== 0) return dateCmp;
    return a.subjectLabel.localeCompare(b.subjectLabel);
  });

  const totalEdgeCount = sortedMatchedEdges.length;
  const matchedEdges = sortedMatchedEdges.slice(0, 250).map((e) => ({
    ...e,
    subjectKind:
      formatNominationRecordLabel(e.subjectId) ||
      formatNominationRecordLabel(e.subjectLabel)
        ? 'nomination'
        : e.subjectKind,
    objectKind:
      formatNominationRecordLabel(e.objectId) ||
      formatNominationRecordLabel(e.objectLabel)
        ? 'nomination'
        : e.objectKind,
    subjectLabel: formatNominationRecordLabel(e.subjectLabel) ?? e.subjectLabel,
    objectLabel: formatNominationRecordLabel(e.objectLabel) ?? e.objectLabel,
  }));

  const matchedDirectly = totalEdgeCount > 0;

  // Count breakdown across ALL exact edges (uncapped)
  const relTypeBreakdown = new Map<string, number>();
  let currentCommitteeMembers = 0;
  let formerCommitteeMembers = 0;
  for (const e of sortedMatchedEdges) {
    relTypeBreakdown.set(
      e.relationshipType,
      (relTypeBreakdown.get(e.relationshipType) ?? 0) + 1
    );
    if (e.relationshipType === 'committee_member') {
      if (e.isCurrent) currentCommitteeMembers += 1;
      else formerCommitteeMembers += 1;
    }
  }

  // Only populate parentOrg when this specific entity actually has recorded ultimate_parent hierarchy links
  let parentOrg: { id: string; name: string; subsidiaryCount: number } | undefined;
  if (spec.supportsParentRollup && matchedDirectly) {
    const directSubject =
      canonicalEntityId ||
      matchedEdges.find(
        (e) =>
          e.subjectId.toLowerCase() === lowerKey ||
          normalizeEntityMatchText(e.subjectLabel) === normKey
      )?.subjectId ||
      key;
    const parentInfo = resolveUltimateParent(directSubject, data.edges);
    const hasHierarchy =
      parentInfo.subsidiaryIds.length > 0 || parentInfo.parentId !== directSubject;
    if (hasHierarchy) {
      parentOrg = {
        id: parentInfo.parentId,
        name: parentInfo.parentName,
        subsidiaryCount: parentInfo.subsidiaryIds.length,
      };
    }
  }

  const conflictCount = sortedMatchedEdges.filter((e) => e.conflict).length;

  // Resolve human-readable label for a matched graph node
  const matchedNodeLabel = (() => {
    const targetId = (canonicalEntityId || key).toLowerCase();
    for (const e of matchedEdges) {
      if (e.subjectId.toLowerCase() === targetId && e.subjectLabel) return e.subjectLabel;
      if (e.objectId.toLowerCase() === targetId && e.objectLabel) return e.objectLabel;
    }
    return undefined;
  })();

  const nominationTitle = formatNominationRecordLabel(key);
  const isRinKey = /^\d{4}-[A-Z]{2}\d{2}$/i.test(key);
  const isSamUeiKey =
    /^[A-Z0-9]{12}$/.test(key) &&
    /[A-Z]/.test(key) &&
    /\d/.test(key) &&
    (Boolean(resolvedOrg?.uei) ||
      matchedEdges.some((e) => e.key.toLowerCase().includes(`sam:${lowerKey}`)));

  const displayTitle = isRelTypeKey
    ? spec.sampleLabel
    : nominationTitle
      ? nominationTitle
      : isRinKey
        ? `Federal Rulemaking RIN ${key.toUpperCase()}`
        : exactCommittee
          ? exactCommittee.name
          : resolvedOrg?.canonicalName
            ? resolvedOrg.canonicalName
            : resolvedPersonName
              ? resolvedPersonName
              : matchedNodeLabel ?? key;

  const resolvedGraphNode = matchedDirectly
    ? data.csrIndex.resolveNode(canonicalEntityId || key) ??
      data.csrIndex.resolveNode(displayTitle)
    : null;
  const notableTwoHopPaths = resolvedGraphNode
    ? data.csrIndex.getNotableTwoHopConnections(resolvedGraphNode.id, 6)
    : [];

  // Build real official external links when proven official IDs exist
  const externalLinks: { label: string; url: string }[] = [];
  const directOfficial = composeOfficialSourceLink(
    key,
    isRinKey ? 'rin' : nominationTitle ? 'nomination' : undefined
  );
  if (directOfficial) {
    externalLinks.push({ label: directOfficial.label, url: directOfficial.url });
  }
  if (resolvedOrg?.secCik) {
    const secLink = composeOfficialSourceLink(resolvedOrg.secCik, 'cik');
    if (secLink && !externalLinks.some((l) => l.url === secLink.url)) {
      externalLinks.push({ label: secLink.label, url: secLink.url });
    }
  }
  if (resolvedOrg?.fecCommitteeId) {
    const fecLink = composeOfficialSourceLink(resolvedOrg.fecCommitteeId, 'fec');
    if (fecLink && !externalLinks.some((l) => l.url === fecLink.url)) {
      externalLinks.push({ label: fecLink.label, url: fecLink.url });
    }
  }
  if (resolvedOrg?.uei) {
    const samLink = composeOfficialSourceLink(resolvedOrg.uei, 'sam uei');
    if (samLink && !externalLinks.some((l) => l.url === samLink.url)) {
      externalLinks.push({ label: samLink.label, url: samLink.url });
    }
  }
  if (exactCommittee?.website && /^https?:\/\//i.test(exactCommittee.website)) {
    externalLinks.push({
      label: 'Official Committee Website',
      url: exactCommittee.website,
    });
  }

  const identifiers: {
    label: string;
    value: string;
    system?: string;
    href?: string;
  }[] = [];
  if (isRinKey) {
    identifiers.push({
      label: 'Rule RIN',
      value: key.toUpperCase(),
      system: 'federal_register',
      href: directOfficial?.url,
    });
  } else if (nominationTitle) {
    identifiers.push({
      label: 'Nomination ID',
      value: key.toUpperCase(),
      system: 'congress_gov',
      href: directOfficial?.url,
    });
  } else if (exactCommittee) {
    identifiers.push({
      label: 'Committee Code',
      value: exactCommittee.system_code.toUpperCase(),
      system: 'plain',
    });
    if (exactCommittee.chamber) {
      identifiers.push({
        label: 'Chamber',
        value:
          exactCommittee.chamber.charAt(0).toUpperCase() +
          exactCommittee.chamber.slice(1),
        system: 'plain',
      });
    }
    identifiers.push({
      label: 'Status',
      value: exactCommittee.is_current ? 'Active Committee' : 'Historical Committee',
      system: 'plain',
    });
  } else if (resolvedOrg) {
    if (resolvedOrg.secCik) {
      const secLink = composeOfficialSourceLink(resolvedOrg.secCik, 'cik');
      identifiers.push({
        label: 'SEC CIK',
        value: resolvedOrg.secCik,
        system: 'sec_cik',
        href: secLink?.url,
      });
    }
    if (resolvedOrg.fecCommitteeId) {
      const fecLink = composeOfficialSourceLink(resolvedOrg.fecCommitteeId, 'fec');
      identifiers.push({
        label: 'FEC Committee ID',
        value: resolvedOrg.fecCommitteeId,
        system: 'fec_committee',
        href: fecLink?.url,
      });
    }
    if (resolvedOrg.uei) {
      const samLink = composeOfficialSourceLink(resolvedOrg.uei, 'sam uei');
      identifiers.push({
        label: 'SAM.gov UEI',
        value: resolvedOrg.uei,
        system: 'sam_uei',
        href: samLink?.url,
      });
    }
    if (resolvedOrg.ein) {
      const einLink = composeOfficialSourceLink(resolvedOrg.ein, 'ein');
      identifiers.push({
        label: 'IRS EIN',
        value: resolvedOrg.ein,
        system: 'ein',
        href: einLink?.url,
      });
    }
    if (resolvedOrg.state) {
      identifiers.push({
        label: 'State',
        value: resolvedOrg.state,
        system: 'plain',
      });
    }
  } else if (isSamUeiKey) {
    identifiers.push({
      label: 'SAM.gov UEI',
      value: key.toUpperCase(),
      system: 'sam_uei',
      href: directOfficial?.url,
    });
  } else if (!resolvedPersonName) {
    identifiers.push({ label: 'Subject Query', value: key, system: 'plain' });
  }

  const formatEdgeDates = (e: GraphEdgeRecord): string => {
    if (e.validFrom && e.validThrough && e.validFrom !== e.validThrough) {
      return `${e.validFrom} to ${e.validThrough}`;
    }
    if (e.validFrom && e.isCurrent) {
      return `${e.validFrom} to present`;
    }
    if (e.validFrom) return e.validFrom;
    if (e.validThrough) return `Through ${e.validThrough}`;
    return e.isCurrent ? 'Current' : '—';
  };

  const committeeMemberTotal = relTypeBreakdown.get('committee_member') ?? 0;
  const formerOfficialTotal = relTypeBreakdown.get('former_official_of') ?? 0;
  const testifiedTotal = relTypeBreakdown.get('testified_representing') ?? 0;
  const ownerTotal = relTypeBreakdown.get('ten_percent_owner_of') ?? 0;
  const connectedOrgTotal = relTypeBreakdown.get('connected_organization') ?? 0;
  const projectedAsOfPhrase = data.projectedAsOfDate
    ? `as of ${data.projectedAsOfDate}`
    : '';
  const projectedAsOfScope = data.projectedAsOfDate
    ? `As of ${data.projectedAsOfDate}`
    : 'Exact entity-graph match';

  const plainSummary = isRinKey
    ? `Federal rulemaking proceeding tracked under Regulation Identifier Number (RIN) ${key.toUpperCase()}.`
    : totalEdgeCount > 0 && exactCommittee
      ? `${displayTitle} (${exactCommittee.system_code.toUpperCase()}) has ${totalEdgeCount.toLocaleString('en-US')} linked ${totalEdgeCount === 1 ? 'record' : 'records'}${projectedAsOfPhrase ? ` (${projectedAsOfPhrase})` : ''}: ${committeeMemberTotal.toLocaleString('en-US')} committee ${committeeMemberTotal === 1 ? 'membership' : 'memberships'} (${currentCommitteeMembers} current, ${formerCommitteeMembers} former) and ${formerOfficialTotal.toLocaleString('en-US')} former official ${formerOfficialTotal === 1 ? 'record' : 'records'}.`
      : totalEdgeCount > 0 && resolvedOrg
        ? `${displayTitle} (${formatOrgKindLabel(resolvedOrg.orgKind)}${resolvedOrg.secCik ? `, SEC CIK ${resolvedOrg.secCik}` : resolvedOrg.fecCommitteeId ? `, FEC ${resolvedOrg.fecCommitteeId}` : ''}) has ${totalEdgeCount.toLocaleString('en-US')} linked ${totalEdgeCount === 1 ? 'record' : 'records'}${projectedAsOfPhrase ? ` (${projectedAsOfPhrase})` : ''}${conflictCount > 0 ? `, including ${conflictCount} source data conflict ${conflictCount === 1 ? 'flag' : 'flags'}` : ', with 0 conflict flags'}.`
        : totalEdgeCount > 0
          ? `${displayTitle} matches ${totalEdgeCount.toLocaleString('en-US')} direct relationship ${totalEdgeCount === 1 ? 'record' : 'records'}${projectedAsOfPhrase ? ` (${projectedAsOfPhrase})` : ''}.${conflictCount > 0 ? ` ${conflictCount} ${conflictCount === 1 ? 'record carries' : 'records carry'} a source data conflict flag.` : ''}`
          : resolvedOrg
            ? `${displayTitle} is listed as a ${formatOrgKindLabel(resolvedOrg.orgKind)} with no supporting relationship records in this release. Same-name registrations in other federal systems (such as SEC, SAM.gov, or FEC) remain separate records.`
            : exactCommittee
              ? `${exactCommittee.name} (${exactCommittee.system_code.toUpperCase()}) is listed in the congressional committee directory with no direct relationship records matched.`
              : `No supporting relationship records matched "${displayTitle}" in the indexed entity directory.`;

  const stats: LiveArchetypeDossier['stats'] = [];
  if (totalEdgeCount > 0) {
    stats.push({
      label: 'Linked records',
      value: totalEdgeCount.toLocaleString('en-US'),
      unit: totalEdgeCount === 1 ? 'record' : 'records',
      scopeNote: projectedAsOfScope,
      targetSectionId: 'profile-relationships',
      filterRole: 'all',
      plainNote: 'Direct relationship records tied to this entity.',
      stafferNote: canonicalEntityId
        ? `projected_relationships exact ID ${canonicalEntityId}`
        : 'projected_relationships exact canonical ID matches.',
    });
    if (committeeMemberTotal > 0) {
      stats.push({
        label: 'Current members',
        value: currentCommitteeMembers.toLocaleString('en-US'),
        unit: currentCommitteeMembers === 1 ? 'member' : 'members',
        scopeNote: `${committeeMemberTotal.toLocaleString('en-US')} total (${formerCommitteeMembers.toLocaleString('en-US')} former)${projectedAsOfPhrase ? ` · ${projectedAsOfPhrase}` : ''}`,
        targetSectionId: 'profile-relationships',
        filterRole: 'committee_member:current',
        plainNote: 'Members currently serving on this committee.',
        stafferNote: 'committee_member where is_current = true.',
      });
    }
    if (formerOfficialTotal > 0) {
      stats.push({
        label: 'Former officials',
        value: formerOfficialTotal.toLocaleString('en-US'),
        unit: formerOfficialTotal === 1 ? 'record' : 'records',
        scopeNote: projectedAsOfPhrase
          ? `LDA and revolving-door disclosures · ${projectedAsOfPhrase}`
          : 'LDA and revolving-door disclosures',
        targetSectionId: 'profile-relationships',
        filterRole: 'former_official_of',
        plainNote: 'Former staff or officials listing prior service here.',
        stafferNote: 'former_official_of edges.',
      });
    }
    if (testifiedTotal > 0) {
      stats.push({
        label: 'Congressional testimony',
        value: testifiedTotal.toLocaleString('en-US'),
        unit: testifiedTotal === 1 ? 'record' : 'records',
        scopeNote: projectedAsOfPhrase
          ? `Hearing witness appearances · ${projectedAsOfPhrase}`
          : 'Hearing witness appearances',
        targetSectionId: 'profile-relationships',
        filterRole: 'testified_representing',
        plainNote: 'Witness appearances representing this organization.',
        stafferNote: 'testified_representing edges.',
      });
    }
    if (ownerTotal > 0) {
      stats.push({
        label: '10% ownership filings',
        value: ownerTotal.toLocaleString('en-US'),
        unit: ownerTotal === 1 ? 'filing' : 'filings',
        scopeNote: projectedAsOfPhrase
          ? `SEC Form 4 / 13D links · ${projectedAsOfPhrase}`
          : 'SEC Form 4 / 13D ownership links',
        targetSectionId: 'profile-relationships',
        filterRole: 'ten_percent_owner_of',
        plainNote: 'Recorded 10% ownership links in SEC disclosures.',
        stafferNote: 'ten_percent_owner_of edges.',
      });
    }
    if (connectedOrgTotal > 0) {
      stats.push({
        label: 'Connected PACs',
        value: connectedOrgTotal.toLocaleString('en-US'),
        unit: connectedOrgTotal === 1 ? 'committee' : 'committees',
        scopeNote: projectedAsOfPhrase
          ? `FEC connected organizations · ${projectedAsOfPhrase}`
          : 'FEC connected organization links',
        targetSectionId: 'profile-relationships',
        filterRole: 'connected_organization',
        plainNote: 'Political action committees linked in FEC filings.',
        stafferNote: 'connected_organization edges.',
      });
    }
    if (conflictCount > 0) {
      stats.push({
        label: 'Data conflict flags',
        value: conflictCount.toLocaleString('en-US'),
        unit: conflictCount === 1 ? 'flagged row' : 'flagged rows',
        scopeNote: 'Source data flag (not a finding of misconduct)',
        targetSectionId: 'profile-relationships',
        filterRole: 'conflict',
        plainNote: 'Rows marked with a source data conflict flag.',
        stafferNote: 'projected_relationships where conflict = true.',
      });
    }
    if (parentOrg) {
      stats.push({
        label: 'Corporate hierarchy',
        value: `${parentOrg.subsidiaryCount.toLocaleString('en-US')} linked`,
        unit: 'entities',
        scopeNote: `Ultimate parent: ${parentOrg.name}`,
        targetSectionId: 'profile-relationships',
        filterRole: 'ultimate_parent',
        plainNote: 'Recorded parent and subsidiary links in federal disclosures.',
        stafferNote: 'ultimate_parent hierarchy edges.',
      });
    }
  }

  const edgeColumns: LiveArchetypeDossier['tables'][number]['columns'] = [
    { key: 'subject', label: 'Person or Organization' },
    { key: 'relation', label: 'Relationship' },
    { key: 'object', label: 'Connected Entity' },
    { key: 'dates', label: 'Dates / Status', mono: true },
    { key: 'detail', label: 'Role / Source Detail' },
    ...(conflictCount > 0 ? [{ key: 'flag', label: 'Data Flag' }] : []),
  ];

  const tables: LiveArchetypeDossier['tables'] =
    matchedEdges.length > 0
      ? [
          {
            id: 'archetype-edges',
            title: 'Public-Record Relationships',
            subtitle:
              'Direct relationship rows matched strictly by canonical entity ID in SpicyEntities.',
            sourceTable: 'spicyentities.projected_relationships',
            totalMatches: totalEdgeCount,
            isSampled: totalEdgeCount > matchedEdges.length,
            scopeNote:
              totalEdgeCount > matchedEdges.length
                ? `Showing ${matchedEdges.length.toLocaleString('en-US')} of ${totalEdgeCount.toLocaleString('en-US')} exact relationship records (current and most recent first).`
                : `${totalEdgeCount.toLocaleString('en-US')} exact relationship ${totalEdgeCount === 1 ? 'record' : 'records'} in SpicyEntities${conflictCount === 0 ? ' · 0 conflict flags' : ''}.`,
            columns: edgeColumns,
            rows: matchedEdges.map((e) => {
              const relLabel =
                e.relationshipType === 'committee_member'
                  ? e.isCurrent
                    ? 'Current Committee Member'
                    : 'Former Committee Member'
                  : formatRelationshipLabel(e.relationshipType);
              return {
                id: e.key,
                cells: {
                  subject: e.subjectLabel,
                  relation: relLabel,
                  object: e.objectLabel,
                  dates: formatEdgeDates(e),
                  detail: e.roleDetail ? clipOnWordBoundary(e.roleDetail, 140) : '-',
                  ...(conflictCount > 0
                    ? { flag: e.conflict ? 'Data conflict flag' : '-' }
                    : {}),
                },
              };
            }),
          },
        ]
      : [];

  const resolvedSubtitle = exactCommittee
    ? [
        exactCommittee.chamber
          ? `${exactCommittee.chamber.charAt(0).toUpperCase() + exactCommittee.chamber.slice(1)} Committee`
          : 'Congressional Committee',
        exactCommittee.system_code.toUpperCase(),
        exactCommittee.is_current ? 'Active' : 'Historical',
      ].join(' · ')
    : resolvedOrg
      ? [
          formatOrgKindLabel(resolvedOrg.orgKind),
          resolvedOrg.secCik
            ? `SEC CIK ${resolvedOrg.secCik}`
            : resolvedOrg.fecCommitteeId
              ? `FEC ${resolvedOrg.fecCommitteeId}`
              : resolvedOrg.uei
                ? `UEI ${resolvedOrg.uei}`
                : '',
          resolvedOrg.state,
        ]
          .filter(Boolean)
          .join(' · ')
      : nominationTitle
        ? 'Presidential Nomination Record'
        : spec.label;

  const filterIdValue = (canonicalEntityId || key).replace(/'/g, '');

  const isUnresolvedEntity =
    !resolvedOrg &&
    !exactCommittee &&
    !resolvedPersonName &&
    !matchedDirectly &&
    !isRelTypeKey &&
    !isRinKey &&
    !nominationTitle &&
    !isSamUeiKey;

  return {
    key: canonicalEntityId || key,
    archetype: resolvedOrg ? archetypeForOrgKind(resolvedOrg.orgKind) : archetype,
    archetypeLabel: nominationTitle
      ? 'Presidential Nomination'
      : resolvedOrg
        ? formatOrgKindLabel(resolvedOrg.orgKind)
        : spec.label,
    engineGroup: spec.engineGroup,
    title: displayTitle,
    subtitle: isUnresolvedEntity
      ? `No matching ${spec.label.toLowerCase()} record found`
      : resolvedSubtitle,
    notFound: isUnresolvedEntity ? true : undefined,
    suggestedSearchQuery: displayTitle,
    catalogSources: spec.catalogs,
    servingTable: spec.servingTable,
    rollupMode,
    supportsParentRollup: Boolean(parentOrg),
    parentOrg,
    inConnectionGraph: Boolean(resolvedGraphNode),
    graphNodeId: resolvedGraphNode?.id,
    notableTwoHopPaths,
    conflictCount,
    plainSummary,
    whyItMatters: '',
    externalLinks,
    identifiersHeading: exactCommittee ? 'Committee Record' : 'Record Metadata',
    identifiers,
    stats: stats.slice(0, 6),
    relationships: matchedEdges,
    tables,
    ddkTables: [
      {
        tableName: 'spicyentities.projected_relationships',
        plainRole: 'Indexed relationship records across people, committees, and organizations',
        filterHint: `subject_entity_id = '${filterIdValue}' OR object_entity_id = '${filterIdValue}'`,
      },
      {
        tableName: 'spicyentities.organization_crosswalk',
        plainRole: 'Canonical organization IDs linked to SEC CIK, FEC, SAM.gov UEI, and LDA identifiers',
        filterHint: `org_id = '${filterIdValue}'`,
      },
    ],
  };
}

export async function getGraphSummary() {
  const data = await getMultiCatalogData();
  const relEntries = Object.entries(data.relationshipCounts).sort(
    (a, b) => b[1] - a[1]
  );

  // Pick a guaranteed human-readable 2-hop connected pair from the pre-compiled CSR index
  let demoFrom = {
    id: 'urn:ref:federal-register-agency:145',
    label: 'Environmental Protection Agency',
  };
  let demoTo = {
    id: 'urn:ref:federal-register-agency:180',
    label: 'Federal Energy Regulatory Commission',
  };
  const topNodes = data.csrIndex.searchNodes('', 12);
  for (const candidate of topNodes) {
    const twoHops = data.csrIndex.getNotableTwoHopConnections(candidate.id, 3);
    const readableHit = twoHops.find((p) => p.target.label && p.via.label);
    if (readableHit) {
      demoFrom = { id: candidate.id, label: candidate.label };
      demoTo = { id: readableHit.target.id, label: readableHit.target.label };
      break;
    }
  }

  return {
    catalogs: data.statuses,
    totalEdges: data.edges.length,
    nodeCount: data.csrIndex.nodeCount,
    indexBuildTimeMs: data.csrIndex.buildTimeMs,
    conflictEdgeCount: data.conflictEdgeCount,
    relationshipTypes: relEntries.map(([type, count]) => ({
      type,
      label: formatRelationshipLabel(type),
      count,
    })),
    identifierGrammarCount: data.identifierDefinitions.length,
    agencyCount: data.agencies.length,
    agencyAliasCount: data.agencyAliases.length,
    popularActCount: data.popularActs.length,
    atlasSchemeCount: data.atlasSchemes.length,
    atlasConceptCount: data.atlasConcepts.length,
    atlasRelationCount: data.atlasRelations.length,
    witnessDecisionCount: data.witnessDecisions.length,
    lifecycleEventCount: data.lifecycleEvents.length,
    redirectCount: data.entityRedirects.length,
    demoPathPair: { from: demoFrom, to: demoTo },
  };
}

export async function searchGraphNodes(
  rawQuery: string,
  limit = 10
): Promise<GraphNodeSummary[]> {
  const data = await getMultiCatalogData();
  return data.csrIndex.searchNodes(rawQuery.trim().slice(0, 120), limit);
}

export async function queryGraphPath(
  rawFrom: string,
  rawTo: string,
  maxHops = 4
): Promise<GraphPathResult> {
  const data = await getMultiCatalogData();
  const fromQuery = rawFrom.trim().slice(0, 120);
  const toQuery = rawTo.trim().slice(0, 120);

  if (!fromQuery || !toQuery) {
    return {
      fromId: fromQuery,
      fromLabel: fromQuery,
      toId: toQuery,
      toLabel: toQuery,
      found: false,
      hopCount: 0,
      edges: [],
      note: 'Enter two people or organizations to check how they connect.',
    };
  }

  return data.csrIndex.findBidirectionalShortestPath(fromQuery, toQuery, maxHops);
}

export async function queryConflictTriangles(
  kindFilter = 'all',
  limit = 40
): Promise<{ totalConflicts: number; items: ConflictTriangleItem[] }> {
  const data = await getMultiCatalogData();
  const safeLimit = Math.max(1, Math.min(80, limit));
  const all = extractConflictTriangles(data.edges, 120);
  const filtered =
    kindFilter === 'all'
      ? all
      : all.filter((item) => item.conflictKind === kindFilter);
  return {
    totalConflicts: data.conflictEdgeCount,
    items: filtered.slice(0, safeLimit),
  };
}

export async function queryLivingLawLineage(
  rawQuery: string,
  limit = 30
): Promise<{ totalPopularActs: number; items: PopularActLineageItem[] }> {
  const data = await getMultiCatalogData();
  const q = rawQuery.trim().toLowerCase().slice(0, 100);
  const safeLimit = Math.max(1, Math.min(60, limit));

  const matchedRaw = q
    ? data.popularActs.filter(
        (a) =>
          a.name_key.includes(q) ||
          a.name.toLowerCase().includes(q) ||
          a.usc_title === q ||
          (a.usc_title && `${a.usc_title} u.s.c. ${a.usc_section}`.includes(q))
      )
    : data.popularActs;

  const mergedMatched = mergeCompatiblePopularActRows(matchedRaw).sort((a, b) => {
    const exactA = q && (a.name_key === q || a.name.toLowerCase() === q) ? 8 : 0;
    const exactB = q && (b.name_key === q || b.name.toLowerCase() === q) ? 8 : 0;
    const prefixA = q && a.name_key.startsWith(q) ? 3 : 0;
    const prefixB = q && b.name_key.startsWith(q) ? 3 : 0;
    const scoreA =
      exactA +
      prefixA +
      (a.usc_title ? 2 : 0) +
      (a.usc_section ? 1 : 0) +
      (a.statutes_at_large_volume ? 1 : 0) +
      (a.table3_key ? 1 : 0);
    const scoreB =
      exactB +
      prefixB +
      (b.usc_title ? 2 : 0) +
      (b.usc_section ? 1 : 0) +
      (b.statutes_at_large_volume ? 1 : 0) +
      (b.table3_key ? 1 : 0);
    return scoreB - scoreA;
  });

  return {
    totalPopularActs: data.popularActs.length,
    items: mergedMatched.slice(0, safeLimit).map((a) => ({
      name: a.name,
      table3Key: a.table3_key || '',
      uscTitle: a.usc_title || '',
      uscSection: a.usc_section || '',
      statutesAtLarge: a.statutes_at_large_volume
        ? `${a.statutes_at_large_volume} Stat. ${a.statutes_at_large_page}`
        : '',
      releasePoint: a.release_point || '',
      cfrHint: a.usc_title
        ? `CFR Authority Index (Title ${a.usc_title})`
        : a.see_also
          ? `See: ${a.see_also}`
          : 'Federal Statutory Cross-Reference',
      seeAlso: a.see_also || undefined,
      relatedInsightId: 'insight-popular-act-churn',
    })),
  };
}

export async function queryAtlasBridge(
  rawQuery: string,
  scheme = 'all',
  limit = 24
): Promise<{
  schemes: { scheme: string; name: string }[];
  totalConcepts: number;
  hits: AtlasConceptHit[];
}> {
  const data = await getMultiCatalogData();
  const safeLimit = Math.max(1, Math.min(50, limit));
  const hits = queryAtlasVocabularyBridge(
    rawQuery.slice(0, 100),
    scheme,
    data.atlasConcepts,
    data.atlasRelations,
    safeLimit
  );
  return {
    schemes: data.atlasSchemes,
    totalConcepts: data.atlasConcepts.length,
    hits,
  };
}

export async function queryLifecycleTimeline(
  rawQuery = '',
  limit = 35
): Promise<{
  totalLifecycleEvents: number;
  totalRedirects: number;
  totalAgencyEvents: number;
  items: LifecycleTimelineItem[];
}> {
  const data = await getMultiCatalogData();
  const q = rawQuery.trim().toLowerCase().slice(0, 100);
  const safeLimit = Math.max(1, Math.min(80, limit));

  const agencyNameMap = new Map(data.agencies.map((a) => [a.resource_iri, a.name]));

  const items: LifecycleTimelineItem[] = [];

  data.agencyEvents.forEach((ev, idx) => {
    const resName = agencyNameMap.get(ev.result) ?? ev.result;
    const origLabel = ev.originals
      .map((o) => agencyNameMap.get(o) ?? o)
      .join(', ');
    if (
      q &&
      !resName.toLowerCase().includes(q) &&
      !origLabel.toLowerCase().includes(q)
    ) {
      return;
    }
    items.push({
      id: `agency-${ev.event_id || 'ev'}-${idx}`,
      date: ev.effective_date || 'Recorded',
      entityId: ev.result,
      entityName: resName,
      entityKind: 'Federal Agency',
      eventKind: 'agency_succession',
      relatedId: ev.originals[0],
      relatedName: origLabel,
      evidence: ev.date_basis || 'Federal agency reorganization record',
      sourceCatalog: 'refspec',
    });
  });

  for (let idx = 0; idx < data.lifecycleEvents.length; idx++) {
    const ev = data.lifecycleEvents[idx];
    if (items.length >= safeLimit) break;
    if (
      q &&
      !ev.entity_id.toLowerCase().includes(q) &&
      !ev.event_kind.toLowerCase().includes(q) &&
      !ev.evidence.toLowerCase().includes(q)
    ) {
      continue;
    }
    items.push({
      id: `lifecycle-${ev.event_id || 'ev'}-${idx}`,
      date: ev.effective_on || 'Recorded',
      entityId: ev.entity_id,
      entityName: cleanNodeLabel(ev.entity_id, 'spicyentities', ev.entity_kind),
      entityKind: ev.entity_kind || 'entity',
      eventKind: ev.event_kind || 'lifecycle_event',
      relatedId: ev.related_entity_id || undefined,
      relatedName: ev.related_entity_id
        ? cleanNodeLabel(ev.related_entity_id, 'spicyentities', ev.entity_kind)
        : undefined,
      evidence: ev.evidence || 'Public filing status change',
      sourceCatalog: 'spicyentities',
    });
  }

  items.sort((a, b) => b.date.localeCompare(a.date));

  return {
    totalLifecycleEvents: data.lifecycleEvents.length,
    totalRedirects: data.entityRedirects.length,
    totalAgencyEvents: data.agencyEvents.length,
    items: items.slice(0, safeLimit),
  };
}

/**
 * Live-hydrates the 9 refspec / spicyentities backed dashboards inside EXPANDED_24_INSIGHTS
 * with real counts, charts, and rows computed from the live Parquet catalogs.
 */
export async function getHydratedExpandedInsights(): Promise<InsightDashboard[]> {
  const data = await getMultiCatalogData();
  if (data.isFallback) {
    return [];
  }
  const relCounts = data.relationshipCounts;
  const refspecDate = data.refspecUpdatedDate || '';
  const entitiesDate = data.entitiesUpdatedDate || data.witnessAsOfDate || '';
  const witnessAsOfDate = data.witnessAsOfDate || entitiesDate;

  const agencyNameMap = new Map(data.agencies.map((a) => [a.resource_iri, a.name]));

  // Pre-compute USC Popular Names grouped by Title
  const titleCounts = new Map<string, number>();
  for (const act of data.popularActs) {
    if (!act.usc_title) continue;
    titleCounts.set(act.usc_title, (titleCounts.get(act.usc_title) ?? 0) + 1);
  }
  const topTitles = Array.from(titleCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  // Pre-compute Atlas concepts grouped by Scheme
  const schemeNameMap = new Map(data.atlasSchemes.map((s) => [s.scheme, s.name]));
  const schemeCounts = new Map<string, number>();
  for (const c of data.atlasConcepts) {
    schemeCounts.set(c.scheme, (schemeCounts.get(c.scheme) ?? 0) + 1);
  }
  const topSchemes = Array.from(schemeCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12);

  // Pre-compute top hub maps for corporate parents, ownership, JFC, and hearings
  const parentHubs = new Map<
    string,
    { label: string; type: string; count: number; conflicts: number }
  >();
  const ownerHubs = new Map<
    string,
    { label: string; relType: string; count: number; sample: string }
  >();
  const jfcHubs = new Map<
    string,
    { label: string; role: string; count: number; active: number }
  >();
  const hearingHubs = new Map<
    string,
    { label: string; count: number; current: number; role: string }
  >();

  for (const e of data.edges) {
    if (
      e.relationshipType === 'ultimate_parent' ||
      e.relationshipType === 'connected_organization'
    ) {
      const k = `${e.objectId}|${e.relationshipType}`;
      const prev = parentHubs.get(k) ?? {
        label: e.objectLabel,
        type: formatRelationshipLabel(e.relationshipType),
        count: 0,
        conflicts: 0,
      };
      prev.count += 1;
      if (e.conflict) prev.conflicts += 1;
      parentHubs.set(k, prev);
    }

    if (
      e.relationshipType === 'ten_percent_owner_of' ||
      e.relationshipType === 'director_of' ||
      e.relationshipType === 'officer_of'
    ) {
      const k = `${e.subjectId}|${e.relationshipType}`;
      const prev = ownerHubs.get(k) ?? {
        label: e.subjectLabel,
        relType: formatRelationshipLabel(e.relationshipType),
        count: 0,
        sample: e.objectLabel,
      };
      prev.count += 1;
      ownerHubs.set(k, prev);
    }

    if (
      e.relationshipType === 'joint_fundraising_participant' ||
      e.relationshipType === 'leadership_pac_sponsor'
    ) {
      const k = `${e.objectId}|${e.relationshipType}`;
      const prev = jfcHubs.get(k) ?? {
        label: e.objectLabel,
        role: formatRelationshipLabel(e.relationshipType),
        count: 0,
        active: 0,
      };
      prev.count += 1;
      if (e.isCurrent) prev.active += 1;
      jfcHubs.set(k, prev);
    }

    if (e.relationshipType === 'testified_representing') {
      const prev = hearingHubs.get(e.objectId) ?? {
        label: e.objectLabel,
        count: 0,
        current: 0,
        role: e.roleDetail || 'Congressional committee testimony',
      };
      prev.count += 1;
      if (e.isCurrent) prev.current += 1;
      hearingHubs.set(e.objectId, prev);
    }
  }

  const acceptedWitnessRows = data.witnessDecisions.filter(
    (w) =>
      w.decision.toLowerCase() === 'accepted' ||
      w.decision.toLowerCase() === 'accept'
  );
  const witnessAcceptedCount = acceptedWitnessRows.length;
  const distinctWitnessCurrentSet = new Set<string>();
  const distinctLobbyistIdSet = new Set<string>();
  for (const w of acceptedWitnessRows) {
    const wk = (w.witness_key_current || w.witness_key).trim();
    if (wk) distinctWitnessCurrentSet.add(wk);
    const lid = w.lda_lobbyist_id.trim();
    if (lid) distinctLobbyistIdSet.add(lid);
  }
  const distinctWitnessCount = distinctWitnessCurrentSet.size;
  const distinctLobbyistCount = distinctLobbyistIdSet.size;

  return EXPANDED_24_INSIGHTS.map((base) => {
    switch (base.id) {
      case 'insight-agency-lineage': {
        const agencyCount = data.agencies.length;
        const aliasCount = data.agencyAliases.length;
        const eventCount = data.agencyEvents.length;
        const succCount = data.agencySuccessors.length;
        return {
          ...base,
          title: 'Federal agency history and reorganizations',
          dataSource: 'live',
          releaseId: data.refspecRelease,
          updatedDate: refspecDate,
          cardHeadline: `${agencyCount.toLocaleString('en-US')} federal agencies and ${eventCount.toLocaleString('en-US')} reorganizations`,
          cardSummary: `Tracks ${agencyCount.toLocaleString('en-US')} federal agencies, ${aliasCount.toLocaleString('en-US')} former or alternate names, and ${succCount.toLocaleString('en-US')} active successor lineages.`,
          cardStats: [
            { label: 'Agencies', value: String(agencyCount) },
            { label: 'Former Names', value: String(aliasCount) },
            { label: 'Transitions', value: String(succCount) },
          ],
          comparisonChart: {
            ...base.comparisonChart,
            points: [
              { label: 'Federal Agencies', primaryValue: agencyCount, primaryLabel: `${agencyCount} agencies` },
              { label: 'Former & Alternate Names', primaryValue: aliasCount, primaryLabel: `${aliasCount} names` },
              { label: 'Reorganizations', primaryValue: eventCount, primaryLabel: `${eventCount} events` },
              { label: 'Active Successors', primaryValue: succCount, primaryLabel: `${succCount} successors` },
            ],
          },
          tables: [
            {
              ...base.tables[0],
              rows: data.agencyEvents.slice(0, 15).map((ev, idx) => ({
                id: `${ev.event_id || 'agency-ev'}-${idx}`,
                cells: {
                  date: ev.effective_date || 'Recorded',
                  from: ev.originals
                    .map((o) => agencyNameMap.get(o) ?? o)
                    .join(', '),
                  to: agencyNameMap.get(ev.result) ?? ev.result,
                  basis: ev.date_basis || 'Recorded agency reorganization',
                },
              })),
            },
          ],
        };
      }

      case 'insight-corporate-shadow-footprint': {
        const upCount = relCounts.ultimate_parent ?? 0;
        const connCount = relCounts.connected_organization ?? 0;
        const topParents = Array.from(parentHubs.entries())
          .sort((a, b) => b[1].count - a[1].count)
          .slice(0, 15);
        return {
          ...base,
          title: 'Corporate parent and committee links',
          dataSource: 'live',
          releaseId: data.entitiesRelease,
          updatedDate: entitiesDate,
          cardHeadline: `${upCount.toLocaleString('en-US')} corporate parent links and ${connCount.toLocaleString('en-US')} connected PACs`,
          cardSummary: `Links ${upCount.toLocaleString('en-US')} corporate parent relationships and ${connCount.toLocaleString('en-US')} connected FEC committees across ${data.edges.length.toLocaleString('en-US')} indexed entity links${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
          plainSummary: `Connects parent corporations, subsidiaries, and FEC-affiliated political action committees across ${data.edges.length.toLocaleString('en-US')} indexed relationship records${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
          cardStats: [
            ...(upCount > 0 ? [{ label: 'Parent Groups', value: upCount.toLocaleString('en-US') }] : []),
            ...(connCount > 0 ? [{ label: 'Connected PACs', value: connCount.toLocaleString('en-US') }] : []),
            { label: 'Total Links', value: formatShortNumber(data.edges.length) },
          ],
          tables: [
            {
              ...base.tables[0],
              rows: topParents.map(([id, h]) => ({
                id,
                cells: {
                  entity: h.label,
                  type: h.type,
                  edges: h.count.toLocaleString('en-US'),
                  conflicts: String(h.conflicts),
                },
              })),
            },
          ],
        };
      }

      case 'insight-ownership-interlocks': {
        const tenPct = relCounts.ten_percent_owner_of ?? 0;
        const dir = relCounts.director_of ?? 0;
        const off = relCounts.officer_of ?? 0;
        const topOwners = Array.from(ownerHubs.entries())
          .sort((a, b) => b[1].count - a[1].count)
          .slice(0, 15);
        return {
          ...base,
          title: 'SEC 10% ownership and corporate boards',
          dataSource: 'live',
          releaseId: data.entitiesRelease,
          updatedDate: entitiesDate,
          cardHeadline: `${tenPct.toLocaleString('en-US')} 10% ownership stakes and ${dir.toLocaleString('en-US')} board director roles`,
          cardSummary: `Tracks ${tenPct.toLocaleString('en-US')} SEC 10% beneficial ownership stakes, ${dir.toLocaleString('en-US')} board director roles, and ${off.toLocaleString('en-US')} officer records${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
          cardStats: [
            { label: '10% Owners', value: tenPct.toLocaleString('en-US') },
            { label: 'Directors', value: dir.toLocaleString('en-US') },
            { label: 'Officers', value: off.toLocaleString('en-US') },
          ],
          comparisonChart: {
            ...base.comparisonChart,
            points: [
              { label: '10% Major Owners', primaryValue: tenPct, primaryLabel: `${tenPct.toLocaleString('en-US')} stakes` },
              { label: 'Board Directors', primaryValue: dir, primaryLabel: `${dir.toLocaleString('en-US')} seats` },
              { label: 'Corporate Officers', primaryValue: off, primaryLabel: `${off.toLocaleString('en-US')} officers` },
            ],
          },
          tables: [
            {
              ...base.tables[0],
              rows: topOwners.map(([id, h]) => ({
                id,
                cells: {
                  subject: h.label,
                  relType: h.relType,
                  targets: h.count.toLocaleString('en-US'),
                  sample: h.sample,
                },
              })),
            },
          ],
        };
      }

      case 'insight-jfc-coalitions': {
        const jfc = relCounts.joint_fundraising_participant ?? 0;
        const lpac = relCounts.leadership_pac_sponsor ?? 0;
        const pcc = relCounts.principal_campaign_committee ?? 0;
        const auth = relCounts.authorized_committee ?? 0;
        const topJfc = Array.from(jfcHubs.entries())
          .sort((a, b) => b[1].count - a[1].count)
          .slice(0, 15);
        return {
          ...base,
          title: 'Joint fundraising and leadership PACs',
          dataSource: 'live',
          releaseId: data.entitiesRelease,
          updatedDate: entitiesDate,
          cardHeadline: `${jfc.toLocaleString('en-US')} joint fundraising links and ${lpac.toLocaleString('en-US')} leadership PACs`,
          cardSummary: `Maps ${jfc.toLocaleString('en-US')} joint fundraising participants, ${lpac.toLocaleString('en-US')} leadership PAC sponsors, and ${pcc.toLocaleString('en-US')} principal campaign committees${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
          cardStats: [
            { label: 'JFC Links', value: jfc.toLocaleString('en-US') },
            { label: 'Leadership PACs', value: lpac.toLocaleString('en-US') },
            { label: 'Campaign Cmtes', value: formatShortNumber(pcc) },
          ],
          comparisonChart: {
            ...base.comparisonChart,
            points: [
              { label: 'Principal Campaign Comm.', primaryValue: pcc, primaryLabel: `${pcc.toLocaleString('en-US')} links` },
              { label: 'Authorized Committees', primaryValue: auth, primaryLabel: `${auth.toLocaleString('en-US')} links` },
              { label: 'Joint Fundraising (JFC)', primaryValue: jfc, primaryLabel: `${jfc.toLocaleString('en-US')} links` },
              { label: 'Leadership PAC Sponsors', primaryValue: lpac, primaryLabel: `${lpac.toLocaleString('en-US')} links` },
            ],
          },
          tables: [
            {
              ...base.tables[0],
              rows: topJfc.map(([id, h]) => ({
                id,
                cells: {
                  committee: h.label,
                  role: h.role,
                  members: h.count.toLocaleString('en-US'),
                  status: h.active.toLocaleString('en-US'),
                },
              })),
            },
          ],
        };
      }

      case 'insight-pre-flagged-conflicts': {
        const conflicts = data.conflictEdgeCount;
        const currentConflicts = data.edges.filter((e) => e.conflict && e.isCurrent).length;
        const former = relCounts.former_official_of ?? 0;
        const conflictSample = extractConflictTriangles(data.edges, 18);
        return {
          ...base,
          title: 'Relationship data flags and former officials',
          dataSource: 'live',
          releaseId: data.entitiesRelease,
          updatedDate: entitiesDate,
          cardHeadline: `${conflicts.toLocaleString('en-US')} relationship data conflict flags (${currentConflicts.toLocaleString('en-US')} current)`,
          cardSummary: `Source-record disagreement flags (not ethics conflicts or misconduct findings) alongside ${former.toLocaleString('en-US')} former-official links${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
          plainSummary:
            'Tracks entity relationship records carrying a data conflict flag (where source records disagree or require review, not a finding of misconduct) alongside recorded former-official role transitions.',
          whyItMatters: '',
          cardStats: [
            { label: 'Data Conflict Flags', value: conflicts.toLocaleString('en-US'), tone: 'alert' },
            { label: 'Current Flags', value: currentConflicts.toLocaleString('en-US') },
            { label: 'Former Officials', value: former.toLocaleString('en-US') },
          ],
          stats: [
            {
              label: 'Data conflict flags',
              value: conflicts.toLocaleString('en-US'),
              scopeNote: `${currentConflicts.toLocaleString('en-US')} marked current · not ethics conflicts`,
              plainNote: 'Relationship records where source filings disagree or require review',
              stafferNote: 'spicyentities.projected_relationships · conflict = true',
            },
            {
              label: 'Current conflict flags',
              value: currentConflicts.toLocaleString('en-US'),
              scopeNote: `Out of ${conflicts.toLocaleString('en-US')} total flagged records`,
              plainNote: 'Flagged relationship records marked as currently active',
              stafferNote: 'conflict = true AND is_current = true',
            },
            {
              label: 'Former official links',
              value: former.toLocaleString('en-US'),
              plainNote: 'Recorded former-official organizational relationships',
              stafferNote: 'spicyentities.projected_relationships · former_official_of',
            },
            {
              label: 'Indexed relationships',
              value: data.edges.length.toLocaleString('en-US'),
              plainNote: data.projectedAsOfDate
                ? `Total indexed entity relationships as of ${data.projectedAsOfDate}`
                : 'Total indexed entity relationships in this release',
              stafferNote: 'spicyentities.projected_relationships',
            },
          ],
          tables: [
            {
              ...base.tables[0],
              title: 'Flagged relationship records and former-official links',
              subtitle:
                'Data conflict flags indicate source-record disagreement or overlapping dates for manual verification, not a finding of wrongdoing.',
              scopeNote: `${currentConflicts.toLocaleString('en-US')} of ${conflicts.toLocaleString('en-US')} flagged relationship records are marked current.`,
              rows: conflictSample.map((c) => ({
                id: c.id,
                cells: {
                  subject: c.officialName,
                  relType: c.relationshipType,
                  object: c.organizationName,
                  status:
                    c.conflictKind === 'relationship-conflict'
                      ? 'Data conflict flag'
                      : 'Former official',
                },
              })),
            },
          ],
        };
      }

      case 'insight-hearing-intelligence': {
        const testified = relCounts.testified_representing ?? 0;
        const committeeMemberCount = relCounts.committee_member ?? 0;
        const formerCount = relCounts.former_official_of ?? 0;
        const topHearingOrgs = Array.from(hearingHubs.entries())
          .sort((a, b) => b[1].count - a[1].count)
          .slice(0, 15);
        const activeCommittees = data.congressionalCommittees.filter((c) => c.is_current);
        const committeeNameByCode = new Map(
          data.congressionalCommittees.map((c) => [c.system_code.toLowerCase(), c])
        );
        const joinedWitnessRows = acceptedWitnessRows
          .filter((w) => w.witness_name || w.witness_org)
          .slice(0, 18)
          .map((w, idx) => ({
            id: `wad-hear-${idx}`,
            cells: {
              witness: w.witness_name || w.witness_key_current,
              org: w.witness_org || 'Not listed in witness roster',
              chamber: w.chamber
                ? w.chamber.charAt(0).toUpperCase() + w.chamber.slice(1).toLowerCase()
                : 'Congress',
              lobbyistId: w.lda_lobbyist_id || 'Recorded',
            },
            cellHrefs: w.witness_package_id
              ? {
                  witness: {
                    url: `https://www.govinfo.gov/app/details/${encodeURIComponent(w.witness_package_id)}`,
                    label: `Open hearing ${w.witness_package_id} on GovInfo`,
                    external: true,
                  },
                }
              : undefined,
            stafferNote: `witness_key_current ${w.witness_key_current} · lda_lobbyist_id ${w.lda_lobbyist_id}${w.occasion ? ` · ${w.occasion}` : ''}`,
          }));

        const liveChannelRows = data.congressionalChannels
          .filter((ch) => ch.title || ch.committee_label)
          .slice(0, 18)
          .map((ch, idx) => {
            const committee = committeeNameByCode.get(ch.system_code.toLowerCase());
            const chamberLabel = committee?.chamber
              ? committee.chamber.charAt(0).toUpperCase() + committee.chamber.slice(1)
              : 'Congress';
            return {
              id: `ct-ch-${idx}`,
              cells: {
                committee: committee?.name || ch.title || ch.committee_label,
                chamber: chamberLabel,
                channel: ch.handle || ch.title,
                role:
                  ch.role === 'primary'
                    ? 'Primary Committee Feed'
                    : ch.role
                      ? ch.role.charAt(0).toUpperCase() + ch.role.slice(1)
                      : 'Official Channel',
              },
            };
          });

        const tables = [
          ...(joinedWitnessRows.length > 0
            ? [
                {
                  id: 'hearing-witness-lobbyist-decisions',
                  title: 'Accepted hearing witness-to-lobbyist matches',
                  subtitle: `Confirmed matches linking congressional hearing witnesses to registered Senate LDA lobbyists${witnessAsOfDate ? ` (as of ${witnessAsOfDate})` : ''}.`,
                  scopeNote: `${witnessAcceptedCount.toLocaleString('en-US')} accepted decisions · ${distinctWitnessCount.toLocaleString('en-US')} witness appearances (one person can appear multiple times) · ${distinctLobbyistCount.toLocaleString('en-US')} distinct Senate LDA lobbyists`,
                  sourceTable: 'spicyentities.witness-appearance-decisions',
                  columns: [
                    { key: 'witness', label: 'Hearing Witness' },
                    { key: 'org', label: 'Stated Organization' },
                    { key: 'chamber', label: 'Chamber' },
                    { key: 'lobbyistId', label: 'LDA Lobbyist ID', align: 'right' as const, mono: true },
                  ],
                  rows: joinedWitnessRows,
                },
              ]
            : []),
          ...(topHearingOrgs.length > 0
            ? [
                {
                  ...base.tables[0],
                  sourceTable: 'spicyentities.projected-relationships',
                  rows: topHearingOrgs.map(([id, h]) => ({
                    id,
                    cells: {
                      org: h.label,
                      appearances: h.count.toLocaleString('en-US'),
                      current: h.current.toLocaleString('en-US'),
                      role: h.role,
                    },
                  })),
                },
              ]
            : []),
          ...(liveChannelRows.length > 0
            ? [
                {
                  id: 'ct-committee-channels',
                  title: 'Official House and Senate committee video channels',
                  subtitle:
                    'Committee hearing channels indexed in Congressional Tech.',
                  sourceTable: 'congressional-tech.channels',
                  columns: [
                    { key: 'committee', label: 'Congressional Committee' },
                    { key: 'chamber', label: 'Chamber' },
                    { key: 'channel', label: 'Video Channel' },
                    { key: 'role', label: 'Channel Role' },
                  ],
                  rows: liveChannelRows,
                },
              ]
            : []),
        ];

        const asOfSuffix = witnessAsOfDate ? ` (as of ${witnessAsOfDate})` : '';
        return {
          ...base,
          title: 'Congressional hearings and witness appearances',
          dataSource: 'live',
          releaseId: data.entitiesRelease,
          updatedDate: witnessAsOfDate,
          cardHeadline: `Congressional hearings and witness appearances`,
          cardSummary: `${witnessAcceptedCount.toLocaleString('en-US')} accepted witness-lobbyist decisions covering ${distinctWitnessCount.toLocaleString('en-US')} witness appearances and ${distinctLobbyistCount.toLocaleString('en-US')} LDA lobbyists${asOfSuffix}.`,
          cardStats: [
            { label: 'Accepted Decisions', value: witnessAcceptedCount.toLocaleString('en-US') },
            { label: 'Witness Appearances', value: distinctWitnessCount.toLocaleString('en-US') },
            { label: 'Distinct Lobbyists', value: distinctLobbyistCount.toLocaleString('en-US') },
          ],
          takeaways: [
            `Entity matching records ${witnessAcceptedCount.toLocaleString('en-US')} accepted witness-to-lobbyist decisions${asOfSuffix}, spanning ${distinctWitnessCount.toLocaleString('en-US')} distinct witness appearances (one person can appear multiple times) and ${distinctLobbyistCount.toLocaleString('en-US')} distinct registered Senate LDA lobbyists.`,
            ...(testified > 0
              ? [
                  `Relationship records link ${testified.toLocaleString('en-US')} witness appearances to organizations across committee hearings.`,
                ]
              : []),
            ...(data.congressionalRecordingCount > 0
              ? [
                  `Congressional Tech indexes ${data.congressionalRecordingCount.toLocaleString('en-US')} hearing video recordings across ${activeCommittees.length} active committees.`,
                ]
              : []),
          ],
          stats: [
            {
              label: 'Accepted match decisions',
              value: witnessAcceptedCount.toLocaleString('en-US'),
              scopeNote: witnessAsOfDate ? `As of ${witnessAsOfDate}` : 'Confirmed match decisions',
              plainNote: 'Confirmed witness-to-lobbyist match decisions (reported separately from unique people)',
              stafferNote: "spicyentities.witness_appearance_decisions · decision='accepted'",
              targetSectionId: joinedWitnessRows.length > 0 ? 'hearing-witness-lobbyist-decisions' : undefined,
            },
            {
              label: 'Witness appearances',
              value: distinctWitnessCount.toLocaleString('en-US'),
              scopeNote: 'Distinct hearing appearances (one person can appear multiple times)',
              plainNote: 'Distinct congressional hearing witness appearances matched to lobbyists',
              stafferNote: 'COUNT(DISTINCT witness_key_current)',
              targetSectionId: joinedWitnessRows.length > 0 ? 'hearing-witness-lobbyist-decisions' : undefined,
            },
            {
              label: 'Distinct LDA lobbyists',
              value: distinctLobbyistCount.toLocaleString('en-US'),
              scopeNote: 'Unique registered Senate LDA lobbyists',
              plainNote: 'Unique registered Senate LDA lobbyists matched to hearing appearances',
              stafferNote: 'COUNT(DISTINCT lda_lobbyist_id)',
            },
            ...(testified > 0
              ? [
                  {
                    label: 'Witness-org links',
                    value: testified.toLocaleString('en-US'),
                    plainNote: 'Witness-to-organization testimony links across hearings',
                    stafferNote: 'spicyentities.projected_relationships · testified_representing',
                    targetSectionId: topHearingOrgs.length > 0 ? 'hearing-witness-top-table' : undefined,
                  },
                ]
              : []),
          ],
          comparisonChart: {
            id: 'hearing-intelligence-chart',
            title: 'Hearing testimony and witness-lobbyist counts',
            subtitle: `Separate counts for match decisions, witness appearances, distinct lobbyists, and testimony links${asOfSuffix}.`,
            variant: 'horizontal',
            primarySeriesName: 'Recorded Count',
            unit: 'count',
            sourceTable: 'spicyentities.witness-appearance-decisions',
            points: [
              ...(testified > 0
                ? [{ label: 'Witness-to-organization links', primaryValue: testified, primaryLabel: `${testified.toLocaleString('en-US')} links` }]
                : []),
              ...(formerCount > 0
                ? [{ label: 'Former official links', primaryValue: formerCount, primaryLabel: `${formerCount.toLocaleString('en-US')} links` }]
                : []),
              ...(committeeMemberCount > 0
                ? [{ label: 'Committee member seats', primaryValue: committeeMemberCount, primaryLabel: `${committeeMemberCount.toLocaleString('en-US')} seats` }]
                : []),
              { label: 'Accepted witness-lobbyist decisions', primaryValue: witnessAcceptedCount, primaryLabel: `${witnessAcceptedCount.toLocaleString('en-US')} decisions` },
              { label: 'Distinct witness appearances', primaryValue: distinctWitnessCount, primaryLabel: `${distinctWitnessCount.toLocaleString('en-US')} appearances` },
              { label: 'Distinct registered lobbyists', primaryValue: distinctLobbyistCount, primaryLabel: `${distinctLobbyistCount.toLocaleString('en-US')} lobbyists` },
            ],
          },
          tables,
        };
      }

      case 'insight-popular-act-churn': {
        const crossRefCount = data.popularActs.filter((a) => Boolean(a.see_also && !a.usc_title)).length;
        const withCitations = data.popularActs.filter((a) => Boolean(a.usc_title && a.usc_section));
        return {
          ...base,
          title: 'Popular Acts index and U.S. Code references',
          dataSource: 'live',
          releaseId: data.refspecRelease,
          updatedDate: refspecDate,
          cardHeadline: `${data.popularActs.length.toLocaleString('en-US')} Popular Name Table index entries across ${titleCounts.size} U.S.C. titles`,
          cardSummary: `Indexes U.S. House Popular Name Table entries (including multiple citations per statute and ${crossRefCount.toLocaleString('en-US')} see-also cross-references).`,
          cardStats: [
            { label: 'Index Entries', value: data.popularActs.length.toLocaleString('en-US') },
            { label: 'U.S.C. Titles', value: String(titleCounts.size) },
            ...(topTitles[0]
              ? [{ label: 'Top Title', value: `Title ${topTitles[0][0]}` }]
              : []),
          ],
          stats: [
            {
              label: 'Index entries',
              value: data.popularActs.length.toLocaleString('en-US'),
              scopeNote: 'Includes cross-references and multiple citations per act',
              plainNote: 'Popular Name Table index entries (not unique statutes)',
              stafferNote: 'refspec.usc-popular-names',
            },
            {
              label: 'See-also cross-references',
              value: crossRefCount.toLocaleString('en-US'),
              plainNote: 'Alias entries pointing to canonical act names',
              stafferNote: 'see_also populated without direct U.S.C. citation',
            },
            {
              label: 'U.S.C. titles covered',
              value: String(titleCounts.size),
              plainNote: 'Distinct United States Code titles referenced',
              stafferNote: 'COUNT(DISTINCT usc_title)',
            },
            ...(topTitles[0]
              ? [
                  {
                    label: 'Most referenced title',
                    value: `Title ${topTitles[0][0]}`,
                    plainNote: `${topTitles[0][1].toLocaleString('en-US')} index entries`,
                    stafferNote: 'Top usc_title by index entry count',
                  },
                ]
              : []),
          ],
          comparisonChart: {
            ...base.comparisonChart,
            title: 'Popular Name Table index entries by U.S.C. title',
            subtitle: 'Counts reflect index entries (multiple citations per act included), not unique statutes.',
            points: topTitles.map(([title, count]) => ({
              label: `U.S.C. Title ${title}`,
              primaryValue: count,
              primaryLabel: `${count.toLocaleString('en-US')} entries`,
            })),
          },
          tables: [
            {
              ...base.tables[0],
              title: 'Popular Name Table index entries and cross-references',
              subtitle: 'Includes direct U.S. Code citations and see-also alias entries from the U.S. House Popular Name Table.',
              scopeNote: `${data.popularActs.length.toLocaleString('en-US')} total index entries (${withCitations.length.toLocaleString('en-US')} with direct U.S.C. citations, ${crossRefCount.toLocaleString('en-US')} see-also cross-references).`,
              sourceTable: 'refspec.usc-popular-names',
              columns: [
                { key: 'name', label: 'Popular Name Entry' },
                { key: 'usc', label: 'U.S. Code / See Also', mono: true },
                { key: 'pubLaw', label: 'Public Law', mono: true },
                { key: 'stat', label: 'Statutes at Large', mono: true },
              ],
              rows: (() => {
                const mergedPreview = mergeCompatiblePopularActRows(data.popularActs);
                const citedPreview = mergedPreview
                  .filter((a) => Boolean(a.usc_title && a.usc_section))
                  .slice(0, 14)
                  .map((a, i) => {
                    const uscText = formatUscCitation(a);
                    const statText = a.statutes_at_large_volume
                      ? `${a.statutes_at_large_volume} Stat. ${a.statutes_at_large_page}`
                      : '—';
                    const pubLawText = a.table3_key || '—';
                    const uscHref = composeOfficialSourceLink(uscText, 'usc');
                    const statHref =
                      statText !== '—' ? composeOfficialSourceLink(statText, 'stat') : null;
                    const pubLawHref =
                      pubLawText !== '—' ? composeOfficialSourceLink(pubLawText, 'table3') : null;
                    const cellHrefs: Record<
                      string,
                      { url: string; label: string; external?: boolean }
                    > = {};
                    if (uscHref) cellHrefs.usc = { url: uscHref.url, label: uscHref.label, external: true };
                    if (statHref) cellHrefs.stat = { url: statHref.url, label: statHref.label, external: true };
                    if (pubLawHref) cellHrefs.pubLaw = { url: pubLawHref.url, label: pubLawHref.label, external: true };
                    return {
                      id: `pa-${i}`,
                      cells: {
                        name: a.name,
                        usc: uscText,
                        pubLaw: pubLawText,
                        stat: statText,
                      },
                      cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
                    };
                  });
                const seeAlsoPreview = mergedPreview
                  .filter((a) => Boolean(a.see_also && !a.usc_title))
                  .slice(0, 4)
                  .map((a, i) => ({
                    id: `pa-see-${i}`,
                    cells: {
                      name: a.name,
                      usc: `See: ${a.see_also}`,
                      pubLaw: a.table3_key || '—',
                      stat: '—',
                    },
                  }));
                return [...citedPreview, ...seeAlsoPreview];
              })(),
            },
          ],
        };
      }

      case 'insight-topic-atlas': {
        return {
          ...base,
          title: 'Federal policy topic vocabularies',
          dataSource: 'live',
          releaseId: data.refspecRelease,
          updatedDate: refspecDate,
          cardHeadline: `${data.atlasConcepts.length.toLocaleString('en-US')} federal policy topics across ${data.atlasSchemes.length} vocabularies`,
          cardSummary: `Crosswalks ${data.atlasConcepts.length.toLocaleString('en-US')} official CRS, lobbying, rulemaking, and court subject terms across ${data.atlasSchemes.length} vocabularies.`,
          cardStats: [
            { label: 'Topic Lists', value: String(data.atlasSchemes.length) },
            { label: 'Topics', value: data.atlasConcepts.length.toLocaleString('en-US') },
            { label: 'Cross-Links', value: data.atlasRelations.length.toLocaleString('en-US') },
          ],
          comparisonChart: {
            ...base.comparisonChart,
            points: topSchemes.slice(0, 6).map(([scheme, count]) => ({
              label:
                schemeNameMap.get(scheme) ||
                scheme.replace(/^urn:ref:atlas-resource-scheme:/, ''),
              primaryValue: count,
              primaryLabel: `${count.toLocaleString('en-US')} topics`,
            })),
          },
          tables: [
            {
              ...base.tables[0],
              rows: topSchemes.map(([scheme, count]) => ({
                id: scheme,
                cells: {
                  scheme:
                    schemeNameMap.get(scheme) ||
                    scheme.replace(/^urn:ref:atlas-resource-scheme:/, ''),
                  branch: scheme.includes('crs') || scheme.includes('bill')
                    ? 'Legislative'
                    : scheme.includes('court') || scheme.includes('suit')
                      ? 'Judicial'
                      : scheme.includes('lda')
                        ? 'Lobbying & Money'
                        : 'Executive / Multi-Branch',
                  concepts: count.toLocaleString('en-US'),
                },
              })),
            },
          ],
        };
      }

      case 'insight-catalog-integrity': {
        const fed = data.federationGraph;
        const plainCollectionLabel = (id: string): { name: string; focus: string } => {
          switch (id) {
            case 'spicygov':
              return {
                name: 'Core Federal Spending, Bills & Disclosures',
                focus: 'Congressional bills, spending, FEC filings, Medicare, and court dockets',
              };
            case 'spicyentities':
              return {
                name: 'Connected People & Organizations Registry',
                focus: 'Corporate parents, lobbying ties, official roles, and conflict flags',
              };
            case 'refspec':
              return {
                name: 'Federal Agencies, Laws & Policy Topics',
                focus: 'Official agency names, reorganization history, popular laws, and ID formats',
              };
            case 'congressional-tech':
              return {
                name: 'Congressional Hearings, Witnesses & Video',
                focus: 'Committee schedules, witness rosters, hearing recordings, and transcripts',
              };
            case 'spicyregs':
              return {
                name: 'Federal Rulemaking & Public Comments',
                focus: 'Agency dockets, White House OIRA reviews, and public comment activity',
              };
            default:
              return {
                name: id,
                focus: 'Public federal dataset collection',
              };
          }
        };

        const federationRows = (fed?.catalogs ?? []).map((cat) => {
          const info = plainCollectionLabel(cat.id);
          return {
            id: `fed-cat-${cat.id}`,
            cells: {
              collection: info.name,
              datasets: cat.nodeCount.toLocaleString('en-US'),
              bridges: cat.crossCatalogBridgeCount.toLocaleString('en-US'),
              coverage: info.focus,
            },
          };
        });

        return {
          ...base,
          title: 'Entity matching and identifier verification',
          dataSource: 'live',
          releaseId: fed?.releaseShortId || data.entitiesRelease,
          updatedDate: entitiesDate || refspecDate,
          cardHeadline: fed
            ? `${fed.catalogs.length} linked federal archives and ${fed.nodeCount.toLocaleString('en-US')} indexed datasets`
            : `${data.identifierDefinitions.length} federal identifier formats and ${data.lifecycleEvents.length.toLocaleString('en-US')} status events`,
          cardSummary: fed
            ? `Connects ${fed.nodeCount.toLocaleString('en-US')} datasets across ${fed.catalogs.length} public archives with ${data.lifecycleEvents.length.toLocaleString('en-US')} entity status events and ${data.entityRedirects.length.toLocaleString('en-US')} merged IDs.`
            : `Documents ${data.identifierDefinitions.length} federal identifier formats, ${data.lifecycleEvents.length.toLocaleString('en-US')} entity status events, and ${data.entityRedirects.length.toLocaleString('en-US')} merged IDs.`,
          cardStats: fed
            ? [
                { label: 'Connected Archives', value: String(fed.catalogs.length) },
                { label: 'Indexed Datasets', value: fed.nodeCount.toLocaleString('en-US') },
                { label: 'Graph Links', value: fed.edgeCount.toLocaleString('en-US') },
              ]
            : [
                { label: 'ID Formats', value: String(data.identifierDefinitions.length) },
                { label: 'History Events', value: data.lifecycleEvents.length.toLocaleString('en-US') },
                { label: 'Merged IDs', value: data.entityRedirects.length.toLocaleString('en-US') },
              ],
          stats: fed
            ? [
                {
                  label: 'Connected Public Archives',
                  value: String(fed.catalogs.length),
                  plainNote:
                    'Federal spending, entities, agencies, hearings, and rulemaking linked together',
                  stafferNote: `ddk-federation-v1 (${fed.catalogs.map((c) => c.id).join(', ')})`,
                },
                {
                  label: 'Indexed Public Datasets',
                  value: fed.nodeCount.toLocaleString('en-US'),
                  plainNote: `${fed.edgeCount.toLocaleString('en-US')} recorded graph links including ${fed.crossCatalogBridgeCount} cross-archive bridges`,
                  stafferNote: `ddk-record-graph-v1 (${fed.nodeCount} nodes, ${fed.edgeCount} edges)`,
                },
                {
                  label: 'Recorded Status Changes',
                  value: data.lifecycleEvents.length.toLocaleString('en-US'),
                  plainNote: 'Dated mergers, name changes, and filing status updates',
                  stafferNote: 'spicyentities.entity_lifecycle_events',
                },
                {
                  label: 'Official Federal ID Formats',
                  value: String(data.identifierDefinitions.length),
                  plainNote: `${data.entityRedirects.length.toLocaleString('en-US')} merged or retired IDs tracked`,
                  stafferNote: 'refspec.identifier-definitions + spicyentities.entity_redirects',
                },
              ]
            : base.stats,
          comparisonChart: {
            ...base.comparisonChart,
            points: [
              {
                label: 'Witness-to-Lobbyist Match Audits',
                primaryValue: data.witnessDecisions.length,
                primaryLabel: `${data.witnessDecisions.length.toLocaleString('en-US')} audits`,
              },
              {
                label: 'Recorded Status Changes',
                primaryValue: data.lifecycleEvents.length,
                primaryLabel: `${data.lifecycleEvents.length.toLocaleString('en-US')} events`,
              },
              {
                label: 'Merged & Updated IDs',
                primaryValue: data.entityRedirects.length,
                primaryLabel: `${data.entityRedirects.length.toLocaleString('en-US')} merged IDs`,
              },
              ...(fed
                ? [
                    {
                      label: 'Recorded Links Across Archives',
                      primaryValue: fed.edgeCount,
                      primaryLabel: `${fed.edgeCount.toLocaleString('en-US')} links (${fed.crossCatalogBridgeCount} cross-archive)`,
                    },
                  ]
                : [
                    {
                      label: 'Official Federal ID Formats',
                      primaryValue: data.identifierDefinitions.length,
                      primaryLabel: `${data.identifierDefinitions.length} formats`,
                    },
                  ]),
            ],
          },
          tables: [
            ...(federationRows.length > 0
              ? [
                  {
                    id: 'federated-archives-overview',
                    title: 'Connected Public Record Archives',
                    subtitle:
                      'How five open federal archives connect bills, agencies, people, hearings, and rulemaking without manual guesswork.',
                    sourceTable: 'organization_crosswalk',
                    columns: [
                      { key: 'collection', label: 'Public Record Archive' },
                      { key: 'datasets', label: 'Datasets', align: 'right' as const },
                      { key: 'bridges', label: 'Cross-Archive Links', align: 'right' as const },
                      { key: 'coverage', label: 'What It Covers' },
                    ],
                    rows: federationRows,
                  },
                ]
              : []),
            {
              ...base.tables[0],
              rows: data.lifecycleEvents.slice(0, 16).map((ev, idx) => ({
                id: `${ev.event_id || 'lifecycle-ev'}-${idx}`,
                cells: {
                  date: ev.effective_on || 'Recorded',
                  entity: cleanNodeLabel(ev.entity_id, 'spicyentities', ev.entity_kind),
                  event: formatLifecycleEventKind(ev.event_kind),
                  evidence: ev.evidence || 'Federal registry record',
                },
              })),
            },
          ],
        };
      }

      default:
        return base;
    }
  });
}
