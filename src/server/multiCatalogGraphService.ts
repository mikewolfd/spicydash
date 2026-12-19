import {
  CONGRESSIONAL_TECH_CATALOG_URL as CONGRESSIONAL_TECH_URL,
  REFSPEC_POINTER_URL,
  SPICYENTITIES_POINTER_URL,
  SPICYGOV_POINTER_URL,
} from '../config/catalogUrls.ts';
import { distinctKeys, measuredCounts, sourceTables, withCardFigures, witnessMeasures } from './dashboardSources.ts';
import { logDegradedRead, warnNull } from './logger.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import {
  asRawString as str,
  formatIsoDate,
  formatUtcShortDate,
  truncateText,
} from '../utils/civicPrimitives.ts';
import { topicProfile, type Bill } from './topics.ts';
import { committeeIndex, committeeNameHistory, type CommitteeEntry } from './directory.ts';
import { DirectoryNames, type Name, indexPeople, isoDate, personMatch, personSummary, personType, termTable, namesTable } from './directory.ts';
import { asyncBufferFromUrl, parquetReadObjects, parquetMetadataAsync } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { ALL_22_ARCHETYPES } from '../data/archetypeRegistry.ts';
import { EXPANDED_24_INSIGHTS } from '../data/expandedInsightsRegistry.ts';
import type {
  AtlasConceptHit,
  CatalogStatusSummary,
  ConflictTriangleItem,
  CivicDestination,
  EntityArchetypeId,
  EntityRelationshipsPageResponse,
  FederationGraphPayload,
  FederationRoutePayload,
  GraphEdgeRecord,
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  GraphPathResult,
  InsightDashboard,
  LifecycleTimelineItem,
  LiveArchetypeDossier,
  LiveSearchMatch,
  PopularActLineageItem,
  RollupMode,
  StaleDataNotice,
} from '../types/civic.ts';
import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../utils/displayNormalization.ts';
import {
  buildPacCommitteeDossier,
  buildSpecializedArchetypeDossier,
  enrichCorporateFamilyDossier,
  enrichPacCommitteeDossier,
} from './entityDossierBuilders.ts';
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
import { DIRECTORY_RESULT_LIMIT, matchesBoundaryAwareQuery } from '../utils/searchMatching.ts';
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
  createAtlas, schemeLabel, topicKey,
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
  cleanTreasuryAccountLabel,
  extractCfrNotation,
  extractTreasuryAccountSymbol,
  findAgencyRecord,
  formatNominationRecordLabel,
  getAgencyNameVariants,
  matchesAgencyPrimaryCfr,
  matchesExternalAgencyName,
  matchesOiraAgency,
  resolveRelationshipEndpointDisplay,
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
import {
  getCatalogManifest,
  getLiveManifest,
  type CatalogManifestCache,
  type ManifestTableEntry,
} from './manifestService.ts';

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

type CatalogManifest = CatalogManifestCache;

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

  statuses: CatalogStatusSummary[];
  federationGraph: FederationGraphPayload | null;
  refspecRelease: string;
  entitiesRelease: string;
  refspecUpdatedDate: string;
  entitiesUpdatedDate: string;
  projectedAsOfDate: string;
  witnessAsOfDate: string;
  identifierDefinitions: RefspecIdentifierRow[];
  identifierDefinitionsUrl: string;
  agencies: RefspecAgencyRow[];
  agencyAliases: RefspecAliasRow[];
  agencySuccessors: RefspecSuccessorRow[];
  agencyEvents: RefspecAgencyEventRow[];
  popularActs: RefspecPopularActRow[];
  atlasSchemes: RefspecAtlasSchemeRow[];
  atlas: ReturnType<typeof createAtlas>;
  atlasConcepts: RefspecAtlasConceptRow[];
  atlasRelations: RefspecAtlasRelationRow[];
  edges: GraphEdgeRecord[];
  csrIndex: CsrGraphIndex;
  relationshipCounts: Record<string, number>;
  conflictEdgeCount: number;
  witnessDecisions: WitnessDecisionRow[];
  lifecycleEvents: LifecycleEventRow[];
  entityRedirects: EntityRedirectRow[];
  congressionalCommittees: CommitteeEntry[];
  committees: ReturnType<typeof committeeIndex>;
  congressionalChannels: CongressionalChannelRow[];
  congressionalRecordingCount: number;
  people: ReturnType<typeof indexPeople>;
  names: DirectoryNames;
  agencyOrg: Map<string, string>;
  agencyByOrg: Map<string, RefspecAgencyRow>;
  billSubjects?: ManifestTableEntry;
  bills?: Promise<Bill[]>;
  orgMetaById: Map<string, OrgEntityMeta>;
  inactiveNames: Map<string, string>;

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
  stale: boolean;
  staleAsOf: string | null;
}

export interface StaleFallbackSlot<T> {
  value: T;
  loadedAt: string;
}

export interface StaleLoadOutcome<T> {
  data: T;
  failed: boolean;
  stale: boolean;
  asOf: string | null;
}

/**
 * Executes a live catalog load and, if refresh fails when a prior successful
 * snapshot exists, returns that snapshot explicitly marked `stale: true` with
 * its `asOf` ISO timestamp instead of presenting stale data as live (Axiom I).
 */
export async function loadWithStaleFallback<T>(options: {
  load: () => Promise<T>;
  getLastGood: () => StaleFallbackSlot<T> | null;
  setLastGood: (slot: StaleFallbackSlot<T>) => void;
  emptyValue: T;
  onError: (err: unknown) => void;
  nowIso?: () => string;
}): Promise<StaleLoadOutcome<T>> {
  const nowIso = options.nowIso ?? (() => new Date().toISOString());
  try {
    const value = await options.load();
    const loadedAt = nowIso();
    options.setLastGood({ value, loadedAt });
    return { data: value, failed: false, stale: false, asOf: loadedAt };
  } catch (err) {
    options.onError(err);
    const prior = options.getLastGood();
    if (prior) {
      return {
        data: prior.value,
        failed: false,
        stale: true,
        asOf: prior.loadedAt,
      };
    }
    return {
      data: options.emptyValue,
      failed: true,
      stale: false,
      asOf: null,
    };
  }
}

export function buildStaleDataNotice(
  checks: { label: string; stale?: boolean; asOf?: string | null }[]
): StaleDataNotice | undefined {
  const staleEntries = checks.filter((c) => c.stale && c.asOf);
  if (staleEntries.length === 0) return undefined;
  const oldestAsOf = staleEntries
    .map((c) => c.asOf as string)
    .sort((a, b) => a.localeCompare(b))[0];
  return {
    stale: true,
    asOf: oldestAsOf,
    sources: Array.from(new Set(staleEntries.map((c) => c.label))),
  };
}

const DATA_STORE = new TtlCache<MultiCatalogDataCache>({
  ttlMs: CACHE_TTL_MS,
  maxEntries: 1,
});

const EO_ARCHIVE_STORE = new TtlCache<{
  rows: ExecutiveOrderArchiveRow[];
  failed: boolean;
  stale: boolean;
  asOf: string | null;
}>({
  ttlMs: CACHE_TTL_MS,
  maxEntries: 1,
});
let lastGoodEoArchive: StaleFallbackSlot<ExecutiveOrderArchiveRow[]> | null = null;

const AGENCY_ACTIVITY_STORE = new TtlCache<AgencyActivitySlices>({
  ttlMs: CACHE_TTL_MS,
  maxEntries: 1,
});
let lastGoodAgencyActivity: StaleFallbackSlot<AgencyActivitySlices> | null = null;

const ARCHETYPE_BY_ID = new Map(ALL_22_ARCHETYPES.map((a) => [a.id, a]));

function strArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((item) => str(item)).filter(Boolean);
  if (typeof v === 'string' && v.trim()) return [v.trim()];
  return [];
}

function bool(v: unknown): boolean {
  return v === true || v === 'true' || v === 1;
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

async function readParquetFromUrl(
  url: string,
  columns: string[],
  label: string
): Promise<Record<string, unknown>[]> {
  if (!url) throw new Error('Missing table location for ' + label);
  assertAllowedParquetUrl(url);

  return withParquetSlot(async () => {
    const file = await ddkFetchArrayBuffer(url, {
      timeoutMs: PARQUET_FETCH_TIMEOUT_MS,
      retries: 2,
    });
    return parquetReadObjects({ file, compressors, columns });
  });
}

async function readManifestParquet(
  manifest: CatalogManifest,
  tableName: string,
  columns: string[]
): Promise<Record<string, unknown>[]> {
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) throw new Error('Missing release table ' + tableName);
  const rows = await readParquetFromUrl(entry.url, columns, tableName);
  if (rows.length !== entry.rowCount) throw new Error('Incomplete release table ' + tableName);
  return rows;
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
              signingDate: formatIsoDate(r.signing_date),
              publicationDate: formatIsoDate(r.publication_date),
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

async function getAgencyActivitySlices(): Promise<AgencyActivitySlices> {
  const cachedFresh = AGENCY_ACTIVITY_STORE.get('agency-activity');
  if (cachedFresh) return cachedFresh;

  const emptySlices: AgencyActivitySlices = {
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
            receivedDate: formatIsoDate(r.received_date),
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
          date: formatIsoDate(r.date_received || p0.created_date),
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
        stale: false,
        staleAsOf: new Date().toISOString(),
      };
      return slices;
    }),
    getLastGood: () => lastGoodAgencyActivity,
    setLastGood: (slot) => {
      lastGoodAgencyActivity = slot;
    },
    emptyValue: emptySlices,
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

function uniqueCommitteeByName(committees: CommitteeEntry[], normalized: string) {
  const exact = committees.filter(c =>
    [c.name, `${c.chamber} ${c.name}`, ...c.names.map(n => n.name)]
      .some(label => normalizeEntityMatchText(label) === normalized));
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  const core = (s: string) => s.replace(/\b(senate|house|joint|u s|united states|committee on|committee)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const key = core(normalized);
  if (key.length < 12) return undefined;
  const chamber = normalized.match(/\b(senate|house|joint)\b/)?.[1];
  const matches = committees.filter(c => c.is_current && (!chamber || chamber === c.chamber.toLowerCase())
    && core(normalizeEntityMatchText(c.name)) === key);
  return matches.length === 1 ? matches[0] : undefined;
}

function formatUscCitation(act: RefspecPopularActRow | undefined): string {
  if (!act) return 'U.S. Code';
  if (act.usc_title && act.usc_section) {
    return `${act.usc_title} U.S.C. § ${act.usc_section}`;
  }
  if (act.usc_title) return `Title ${act.usc_title} U.S.C.`;
  if (act.table3_key) return `Table III key ${act.table3_key}`;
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
  if (/^\d{2,3}-\d+$/.test(act.table3_key)) {
    parts.push(`Public Law ${act.table3_key}`);
  }
  return parts.join(' · ') || 'Federal Popular Act Name';
}

// Process large identity tables a row group at a time. Do not keep the decoded
// row objects for the entire label and identifier tables alongside the index.
async function scanTable(manifest: CatalogManifest, table: string, columns: string[],
  visit: (rows: Record<string, unknown>[]) => void) {
  const entry = manifest.byTableName[table];
  if (!entry?.url) throw new Error('Missing identity table ' + table);
  await withParquetSlot(async () => {
    const file = await ddkFetchArrayBuffer(entry.url, { timeoutMs: PARQUET_FETCH_TIMEOUT_MS, retries: 2 });
    const metadata = await parquetMetadataAsync(file);
    if (Number(metadata.num_rows) !== entry.rowCount) throw new Error('Incomplete ' + table);
    let rowStart = 0;
    for (const group of metadata.row_groups) {
      const rowEnd = rowStart + Number(group.num_rows);
      visit(await parquetReadObjects({ file, metadata, compressors, columns, rowStart, rowEnd }));
      rowStart = rowEnd;
    }
  });
}

export async function getMultiCatalogData(
  forceRefresh = false
): Promise<MultiCatalogDataCache> {
  return DATA_STORE.getOrLoad(
    'multi-catalog-data',
    async () => {
      try {
      const [refspecMan, entitiesMan, spicygovMan, ctCatalogRaw, federationGraph] = await Promise.all([
        getCatalogManifest(REFSPEC_POINTER_URL, forceRefresh),
        getCatalogManifest(SPICYENTITIES_POINTER_URL, forceRefresh),
        getCatalogManifest(SPICYGOV_POINTER_URL, forceRefresh).catch(warnNull('multiCatalogGraphService', 'spicygovManifest')),
        safeFetchJson(CONGRESSIONAL_TECH_URL).catch(warnNull('multiCatalogGraphService', 'congressionalTechCatalog')),
        fetchLiveFederationGraph(),
      ]);

      const congressionalTable = (alias: string) =>
        federationGraph?.nodes.find(n => n.catalogId === 'congressional-tech' && n.alias === alias)?.location ?? '';
      const ctWitnessesUrl = congressionalTable('witnesses');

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
        memberRows,
        memberNames,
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
        readManifestParquet(entitiesMan, 'person_crosswalk', [
          'person_id', 'canonical_name', 'primary_role', 'bioguide_id', 'fec_candidate_id',
          'as_of', 'status', 'audience',
        ]),
        readParquetFromUrl(congressionalTable('members'), ['bioguide_id', 'name', 'terms'], 'members'),
        spicygovMan ? readManifestParquet(spicygovMan, 'members',
          ['bioguide_id', 'name_first', 'name_last', 'name_nickname', 'name_official_full', 'other_names']) : [],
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
          congressionalTable('committees'),
          ['system_code', 'name', 'chamber', 'committee_type', 'website', 'is_current', 'names', 'parent_system_code'],
          'congressional-tech.committees'
        ),
        readParquetFromUrl(
          congressionalTable('channels'),
          ['handle', 'channel_id', 'system_code', 'committee_label', 'role', 'title'],
          'congressional-tech.channels'
        ),
        readParquetFromUrl(
          congressionalTable('recordings'),
          ['video_key', 'recording_scope'],
          'congressional-tech.recordings'
        ),
        readParquetFromUrl(ctWitnessesUrl,
          ['witness_key', 'name', 'organization', 'position', 'package_id'],
          'congressional-tech.witnesses'),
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

      const congressionalCommittees: CommitteeEntry[] = ctCommitteeRows.map((r) => ({
        system_code: str(r.system_code),
        name: str(r.name),
        chamber: str(r.chamber),
        committee_type: str(r.committee_type),
        parentCode: str(r.parent_system_code),
        names: Array.isArray(r.names) ? r.names.filter(n => n?.name).map(n => ({
          name: str(n.name), start: isoDate(n.start), end: isoDate(n.end),
        })) : [],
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

      if (!agencyRows.length || !peopleRows.length || !atlasConceptRows.length || !relRows.length) {
        throw new Error('An essential catalog table could not be read. Please retry.');
      }
      const edgeCountByEntityId = new Map<string, number>();
      for (const row of relRows) {
        for (const id of [row.subject_entity_id, row.object_entity_id]) {
          if (id) edgeCountByEntityId.set(String(id), (edgeCountByEntityId.get(String(id)) ?? 0) + 1);
        }
      }

      const names = new DirectoryNames();
      const people = indexPeople(peopleRows, memberRows, names, memberNames);
      const asOf = isoDate(peopleRows[0].as_of);
      const committeeOrgIdByCode = new Map<string, string>();
      const committeeCodeByOrgId = new Map<string, string>();
      const inactiveNames = new Map<string, string>();
      const orgMetaById = new Map<string, OrgEntityMeta>();
      const orgIdByExternalId = new Map<string, string>();
      const agencyOrg = new Map<string, string>();
      const agencyByOrg = new Map<string, RefspecAgencyRow>();
      const bySlug = new Map(agencies.map(agency => [agency.slug, agency]));

      await scanTable(entitiesMan, 'entity_identifiers',
        ['entity_kind', 'source_system', 'source_identifier', 'org_id', 'valid_from', 'valid_through'],
        rows => {
          for (const row of rows) {
            if (row.entity_kind !== 'organization' || row.source_system !== 'house_committee') continue;
            if (isoDate(row.valid_from) > asOf || (row.valid_through && isoDate(row.valid_through) < asOf)) continue;
            const code = str(row.source_identifier).toLowerCase();
            const id = str(row.org_id);
            if (!code || !id) continue;
            committeeOrgIdByCode.set(code, id);
            committeeCodeByOrgId.set(id, code);
          }
        });
      await scanTable(entitiesMan, 'organization_crosswalk', [
        'org_id', 'canonical_name', 'org_kind', 'parent_org_id', 'sec_cik', 'uei', 'ein',
        'fec_committee_id', 'lda_registrant_id', 'lda_client_id', 'agency_code', 'agency_id',
        'state', 'status', 'audience',
      ], rows => {
        for (const o of rows) {
        if (o.audience !== 'publishable') continue;
        const orgId = str(o.org_id);
        const canonicalName = str(o.canonical_name);
        const orgKind = str(o.org_kind);
        if (!orgId || !canonicalName) continue;
        if (o.status !== 'active') {
          inactiveNames.set(orgId, canonicalName);
          continue;
        }
        // RefSpec's declared bridge uses the Federal Register slug.
        const agency = bySlug.get(str(o.agency_id));
        if (agency) {
          agencyOrg.set(agency.resource_iri, orgId);
          agencyByOrg.set(orgId, agency);
        }
        names.add(orgId, canonicalName);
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
        }
      });
      await scanTable(entitiesMan, 'entity_labels',
        ['entity_id', 'label', 'label_kind', 'valid_from', 'valid_through'],
        rows => names.addLabels(rows, asOf, id => orgMetaById.has(id) || people.byId.has(id)));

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
        const rowAsOf = formatIsoDate(r.as_of);
        if (rowAsOf && rowAsOf > maxProjectedAsOfIso) maxProjectedAsOfIso = rowAsOf;

        const subjectId = str(r.subject_entity_id).trim() || str(r.subject_identifier).trim();
        const objectId = str(r.object_entity_id).trim() || str(r.object_identifier).trim();
        const subjectSystem = str(r.subject_system);
        const objectSystem = str(r.object_system);
        const rawSubjectKind = str(r.subject_kind);
        const rawObjectKind = str(r.object_kind);
        const subjectIdentifier = str(r.subject_identifier).trim();
        const objectIdentifier = str(r.object_identifier).trim();

        const subjectCanonical =
          people.byId.get(subjectId)?.name ||
          orgMetaById.get(subjectId)?.canonicalName ||
          agencyNameByIri.get(subjectIdentifier) ||
          agencyNameByIri.get(subjectId) ||
          committeeNameByCode.get(subjectIdentifier.toLowerCase());
        const objectCanonical =
          people.byId.get(objectId)?.name ||
          orgMetaById.get(objectId)?.canonicalName ||
          agencyNameByIri.get(objectIdentifier) ||
          agencyNameByIri.get(objectId) ||
          committeeNameByCode.get(objectIdentifier.toLowerCase());

        const subjectResolved = resolveRelationshipEndpointDisplay({
          canonicalName: subjectCanonical,
          identifier: subjectIdentifier,
          entityId: subjectId,
          rawKind: rawSubjectKind,
          fallbackLabel: isOpaqueGraphId(subjectIdentifier || subjectId)
            ? subjectId || subjectIdentifier
            : cleanNodeLabel(subjectIdentifier || subjectId, subjectSystem, rawSubjectKind),
        });
        const objectResolved = resolveRelationshipEndpointDisplay({
          canonicalName: objectCanonical,
          identifier: objectIdentifier,
          entityId: objectId,
          rawKind: rawObjectKind,
          fallbackLabel: isOpaqueGraphId(objectIdentifier || objectId)
            ? objectId || objectIdentifier
            : cleanNodeLabel(objectIdentifier || objectId, objectSystem, rawObjectKind),
        });

        const subjectLabel = subjectResolved.label;
        const subjectKind = subjectResolved.kind;
        const objectLabel = objectResolved.label;
        const objectKind = objectResolved.kind;

        const rawRoleDetail = str(r.role_detail);
        let roleDetail = rawRoleDetail
          ? rawRoleDetail.replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim()
          : undefined;

        const preservedCitation =
          (subjectCanonical ? subjectResolved.nominationCitation : undefined) ||
          (objectCanonical ? objectResolved.nominationCitation : undefined);
        if (preservedCitation) {
          const baseClean = roleDetail ? roleDetail.replace(/[.;,\s]+$/, '').trim() : '';
          if (!baseClean) {
            roleDetail = preservedCitation;
          } else if (!baseClean.toLowerCase().includes(preservedCitation.toLowerCase())) {
            roleDetail = `${baseClean} · ${preservedCitation}`;
          }
        }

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
          validFrom: formatIsoDate(r.valid_from) || undefined,
          validThrough: formatIsoDate(r.valid_through) || undefined,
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
          : 0);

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
          tableCount: spicygovMan?.tableCount ?? 0,
          totalRows: spicygovMan?.totalRows ?? 0,
          status: spicygovMan ? 'live' : 'fallback',
        },
        {
          id: 'spicyentities',
          title: 'Public Entity Directory',
          releaseShortId: entitiesMan.releaseShortId || 'live',
          tableCount: entitiesMan.tableCount,
          totalRows: entitiesMan.totalRows,
          status: 'live',
        },
        {
          id: 'refspec',
          title: 'Federal Reference Registry',
          releaseShortId: refspecMan.releaseShortId || 'live',
          tableCount: refspecMan.tableCount,
          totalRows: refspecMan.totalRows,
          status: 'live',
        },
        {
          id: 'congressional-tech',
          title: 'Congressional Records Archive',
          releaseShortId: federationGraph?.releaseShortId || 'live',
          tableCount: ctDatasetsCount,
          status: ctCommitteeRows.length > 0 || ctCatalogRaw ? 'live' : 'fallback',
        },
        {
          id: 'spicyregs',
          title: 'SpicyRegs Rulemaking',
          releaseShortId: federationGraph?.releaseShortId || 'live',
          tableCount: srFedCat?.nodeCount ?? 0,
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

      const atlasSchemes = atlasSchemeRows.map(r => ({
        scheme: str(r.scheme),
        name: str(r.name).trim() || schemeLabel(str(r.scheme)),
      }));
      const atlasConcepts = atlasConceptRows.map((r) => ({
          resource: str(r.resource),
          pref_label: str(r.pref_label),
          definition: str(r.definition),
          scheme: str(r.scheme),
          notations_json: str(r.notations_json),
        }));
      const atlasRelations = atlasRelRows.map((r) => ({
          statement_id: str(r.statement_id),
          subject: str(r.subject),
          predicate: str(r.predicate),
          object: str(r.object),
        }));
      const result: MultiCatalogDataCache = {
        loadedAt: Date.now(),

        statuses,
        federationGraph,
        refspecRelease: refspecMan.releaseShortId,
        entitiesRelease: entitiesMan.releaseShortId,
        refspecUpdatedDate: refspecMan.updatedDate,
        entitiesUpdatedDate: entitiesMan.updatedDate || projectedAsOfDate || witnessAsOfDate,
        projectedAsOfDate,
        witnessAsOfDate,
        identifierDefinitionsUrl: refspecMan.byTableName['identifier-definitions'].url,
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
          effective_date: isoDate(r.effective_date),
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
        atlasSchemes,
        atlas: createAtlas(atlasConcepts, atlasRelations, new Map(atlasSchemes.map(s => [s.scheme, s.name]))),
        atlasConcepts, atlasRelations,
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
          const idx = buildCsrGraphIndex(edges, {
            aliases: graphAliases,
            identity: id => {
              const person = people.byId.get(id);
              if (person) return { label: person.name, kind: 'person' };
              const org = orgMetaById.get(id);
              if (org) return { label: org.canonicalName, kind: 'organization' };
            },
          });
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
          effective_on: isoDate(r.effective_on),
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
        committees: committeeIndex(congressionalCommittees, committeeOrgIdByCode),
        congressionalChannels,
        congressionalRecordingCount: ctRecordingRows.length,
        people, names, agencyOrg, agencyByOrg, inactiveNames,
        billSubjects: spicygovMan?.byTableName.bill_subjects,
        orgMetaById,

        orgIdByExternalId,
        committeeOrgIdByCode,
        edgeCountByEntityId,
      };

      return result;
      } catch (err) {
        console.error('[multi-catalog] Could not load the selected release', err);
        throw err;
      }
    },
    forceRefresh
  );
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
      return orgKind.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) || 'Organization';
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

function profileDestinations(data: MultiCatalogDataCache, edges: GraphEdgeRecord[],
  paths: LiveArchetypeDossier['notableTwoHopPaths']) {
  const result: NonNullable<LiveArchetypeDossier['destinations']> = {};
  const ids = new Set(edges.flatMap(edge => [edge.subjectId, edge.objectId]));
  for (const path of paths ?? []) { ids.add(path.via.id); ids.add(path.target.id); }
  for (const key of ids) result[key] = directoryDestination(data, key);
  return result;
}

function directoryDestination(data: MultiCatalogDataCache, key: string): CivicDestination {
  const person = data.people.byId.get(key);
  const org = data.orgMetaById.get(key);
  const agency = data.agencyByOrg.get(key);
  if (agency) return { kind: 'archetype', archetype: 'federal-agency', key: agency.resource_iri };
  if (person) return { kind: 'archetype', archetype: personType(person).archetype, key };
  if (org && org.orgKind !== 'federal_agency') return { kind: 'archetype', archetype: archetypeForOrgKind(org.orgKind), key };
  return { kind: 'none' };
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

export async function searchMultiCatalog(rawQuery: string): Promise<{
  query: string;
  detectedIdentifiers: { name: string; concept: string; description: string }[];
  totalMatches: number;
  matches: LiveSearchMatch[];
}> {
  const q = rawQuery.trim().slice(0, 120);
  const data = await getMultiCatalogData();
  if (!q) {
    return { query: '', detectedIdentifiers: [], totalMatches: 0, matches: [] };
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
    const gaoUrl = gaoRep?.url;
    if (!gaoUrl) return { query: q, detectedIdentifiers: detected, totalMatches: 0, matches: [] };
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
      totalMatches: matches.length,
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
  const nameHits = idLike ? new Map<string, { score: number; alternative?: Name }>() : data.names.search(q);
  const directPerson = data.people.byId.get(lower) ?? data.people.byExternal.get(lower);
  const directOrgId = data.orgMetaById.has(lower) ? lower : data.orgIdByExternalId.get(lower)
    ?? (/^(?:cik\s+)?\d{1,10}$/.test(lower)
      ? data.orgIdByExternalId.get('cik:' + lower.replace(/^cik\s+/, '').padStart(10, '0')) : undefined)
    ?? data.committeeOrgIdByCode.get(lower);
  if (directPerson) nameHits.set(directPerson.id, { score: 200 });
  if (directOrgId) nameHits.set(directOrgId, { score: 200 });

  const alias = new Map(data.agencyAliases
    .filter(a => a.fr_resource && normalizeEntityMatchText(a.name_key) === normQ)
    .map(a => [a.fr_resource, a]));
  const agencyScored = data.agencies.flatMap(ag => {
    const label = alias.get(ag.resource_iri);
    const orgId = data.agencyOrg.get(ag.resource_iri);
    const nameHit = orgId ? nameHits.get(orgId) : undefined;
    const exact = [ag.name, ag.short_name, ag.slug, ag.resource_iri, ...ag.regulations_gov_codes,
      ...getAgencyNameVariants(ag.name)].some(v => v.toLowerCase() === lower);
    const score = exact ? 120 : label ? 105 : nameHit?.score ??
      (!idLike && matchesBoundaryAwareQuery(q, { title: ag.name }) ? 30 : 0);
    if (!score) return [];
    const context = label?.fr_relation === 'partOf' ? 'Contains “' + q + '”'
      : label?.fr_relation === 'same' ? 'Alternate name “' + q + '”'
      : !exact && nameHit?.alternative ? nameHit.alternative.kind + ' “' + nameHit.alternative.label + '”' : '';
    return [{ ag, score, context }];
  }).sort((a,b) => b.score - a.score || a.ag.name.length - b.ag.name.length);

  for (const { ag, context } of agencyScored.slice(0, 6)) {
    matches.push({
      key: ag.resource_iri, archetype: 'federal-agency', archetypeLabel: 'Federal agency',
      engineGroup: 'organizations', title: ag.name, catalog: 'refspec',
      subtitle: [ag.short_name, context, ag.current_successors.length && 'Historical record',
        'Federal Register ' + ag.fr_id].filter(Boolean).join(' · '),
    });
  }

  const rankedNames = Array.from(nameHits, ([id, hit]) => ({
    id, ...hit, degree: data.edgeCountByEntityId.get(id) ?? 0,
  })).sort((a, b) => b.score - a.score || b.degree - a.degree);
  let peopleCount = 0, orgCount = 0;
  for (const { id, alternative } of rankedNames) {
    const person = data.people.byId.get(id);
    const org = data.orgMetaById.get(id);
    if (data.agencyByOrg.has(id)) continue;
    if (person && peopleCount >= 6 || org && orgCount >= 8) continue;
    const match: LiveSearchMatch | undefined = person ? personMatch(person) : org ? {
      key: org.orgId,
      archetype: org.orgKind === 'federal_agency' ? 'corporate-family' : archetypeForOrgKind(org.orgKind),
      archetypeLabel: formatOrgKindLabel(org.orgKind), engineGroup: 'organizations',
      title: org.canonicalName, subtitle: buildOrgSubtitle(org), catalog: 'spicyentities',
    } : undefined;
    if (!match) continue;
    if (alternative) match.subtitle = alternative.kind + ' “' + alternative.label + '” · ' + match.subtitle;
    if (person) peopleCount++; else orgCount++;
    matches.push(match);
    if (org?.committeeSystemCode) seenMatchKeys.add('committee-code:' + org.committeeSystemCode);
    if (peopleCount === 6 && orgCount === 8) break;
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
    const exact = data.committees.lookup(lower);
    const matchedCommittees = data.congressionalCommittees
      .filter((c) => {
        if (exact) return exact === c;
        if (idLike) return false;
        return matchesBoundaryAwareQuery(q, { title: `${c.chamber} ${c.name}` })
          || c.names.some(n => matchesBoundaryAwareQuery(q, { title: n.name }));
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
        key: data.committees.keyFor(c),
        archetype: 'congressional-committee',
        archetypeLabel: 'Congressional Committee',
        engineGroup: 'organizations',
        title: c.name,
        subtitle: [
          chamberLabel,
          !matchesBoundaryAwareQuery(q, { title: `${c.chamber} ${c.name}` })
            ? c.names.find(n => matchesBoundaryAwareQuery(q, { title: n.name }))?.name : '',
          c.is_current ? 'Active Committee' : 'Historical Committee',
          `Code ${c.system_code.toUpperCase()}`,
          linkedCount > 0 ? `${linkedCount.toLocaleString('en-US')} linked records` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        catalog: 'congressional-tech',
      });
      if (canonicalOrgId && data.committees.lookup(canonicalOrgId) === c) {
        seenMatchKeys.add(`congressional-committee:${canonicalOrgId.toLowerCase()}`);
      }
      seenMatchKeys.add(`committee-code:${codeLower}`);
    }
  }

  for (const hit of data.atlas.search(q, 'all', 5, true)) {
    const entries = data.atlas.exact(hit.label);
    const schemes = new Set(entries.map(e => e.scheme)).size;
    const exact = topicKey(q) === topicKey(hit.label) || hit.codes.some(c => c.toLowerCase() === lower);
    const match: LiveSearchMatch = {
      key: hit.label, archetype: 'atlas-concept', archetypeLabel: 'Policy topic',
      engineGroup: 'legal-policy', title: hit.label,
      subtitle: schemes === 1 ? hit.schemeShortName : entries.length + ' entries across ' + schemes + ' vocabularies',
      catalog: 'refspec',
    };
    if (exact && !agencyScored.some(a => a.score >= 100) && !directPerson && !directOrgId) matches.unshift(match);
    else matches.push(match);
  }

  // 7. Direct Executive Order Number or Federal Register Document Number lookup
  const eoQueryMatch = q.match(
    /^(?:Executive\s+Order|E\.?O\.?)\s*(?:No\.?\s*)?(\d{4,5})$/i
  );
  const frDocQueryMatch = q.match(/^(?:FR\s+)?(\d{2,4}-\d{4,6})$/i);

  if (eoQueryMatch) {
    const eoNum = eoQueryMatch[1];
    const { rows: orders } = await getExecutiveOrderArchive();
    const hit = orders.find((o) => o.eoNumber === eoNum);
    if (hit) matches.unshift({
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

  // 8. Extended live records across Bills, Members, Judges, SCOTUS, OIRA Rules, EOs, FARA, IRS 527, Hearings, Drugs, and GAO
  if (!idLike && q.length >= 2) {
    try {
      const { searchExtendedCivicRecords } = await import('./extendedSearchService.ts');
      const extendedHits = await searchExtendedCivicRecords(q);
      for (const hit of extendedHits) {
        const dedupeKey = `${hit.archetype}:${hit.key.toLowerCase()}`;
        const titleKey = `${hit.archetype}:title:${hit.title.toLowerCase().slice(0, 48)}`;
        if (seenMatchKeys.has(dedupeKey) || seenMatchKeys.has(titleKey)) continue;
        seenMatchKeys.add(dedupeKey);
        seenMatchKeys.add(titleKey);
        matches.push(hit);
      }
    } catch (err) {
      logDegradedRead('multiCatalog', 'extendedSearch', err);
    }
  }

  // 9. Identifier Grammar Direct Route Match (never emit bogus Regulations.gov agency code hits for non-registry strings)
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

  // An identifier pattern may explain a query, but is never proof that a record exists.
  const totalMatches = matches.length;
  return {
    query: q,
    detectedIdentifiers: validDetected,
    totalMatches,
    matches: matches.slice(0, Math.max(DIRECTORY_RESULT_LIMIT, 48)),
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
  const key = rawKey.trim().slice(0, 1024);
  if (!key) {
    return buildNotFoundDossier(spec, '', rollupMode);
  }
  const data = await getMultiCatalogData();

  // Route specialized live Parquet archetypes (all 10 newly built dossiers + real federal-rule docket)
  const SPECIALIZED_ARCHETYPES = new Set<EntityArchetypeId>([
    'member-of-congress',
    'federal-judge',
    'healthcare-provider',
    'nonprofit-527',
    'hospital-research',
    'foreign-principal',
    'bill-diff',
    'court-case',
    'hearing-video',
    'place-district',
    'federal-rule',
  ]);
  if (SPECIALIZED_ARCHETYPES.has(archetype)) {
    const specialized = await buildSpecializedArchetypeDossier(spec, key, rollupMode);
    if (specialized) {
      // Attach entity-graph relationships & network links when the entity also exists in the graph
      const graphNode =
        data.csrIndex.resolveNode(specialized.key) ??
        data.csrIndex.resolveNode(specialized.title);
      if (graphNode) {
        const directEdges = data.edges
          .filter((e) => e.subjectId === graphNode.id || e.objectId === graphNode.id)
          .sort((a, b) => (b.validFrom || '').localeCompare(a.validFrom || ''))
          .slice(0, 40)
          .map((e) => ({
            ...e,
            subjectLabel: normalizeDisplayName(e.subjectLabel),
            objectLabel: normalizeDisplayName(e.objectLabel),
            roleDetail: cleanRoleDetail(e.roleDetail),
          }));
        const notablePaths = data.csrIndex.getNotableTwoHopConnections(graphNode.id, 6);
        specialized.inConnectionGraph = true;
        specialized.graphNodeId = graphNode.id;
        specialized.notableTwoHopPaths = notablePaths;
        specialized.relationships = directEdges;
        specialized.destinations = profileDestinations(data, directEdges, notablePaths);
      }
      return specialized;
    }
  }

  // Specialized live RefSpec + SpicyGov Federal Agency dossier
  if (archetype === 'federal-agency' || data.agencyByOrg.has(key)) {
    const agency = data.agencyByOrg.get(key) ?? findAgencyRecord(data.agencies, key);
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

    const registryNames = data.agencyAliases.filter(a => a.fr_resource === agency.resource_iri);
    const aliases = registryNames.filter(a => a.fr_relation === 'same');
    const agencyNames = data.names.byId.get(data.agencyOrg.get(agency.resource_iri) ?? '') ?? [];

    const subAgencies = agency
      ? data.agencies.filter((a) => a.parent === agency.resource_iri)
      : [];

    // Fetch operational slices & cached Executive Orders in parallel
    const [activitySlices, eoArchive] = await Promise.all([
      getAgencyActivitySlices(),
      getExecutiveOrderArchive(),
    ]);
    const eoOrders = eoArchive.rows;

    const orgId = data.agencyOrg.get(agency.resource_iri);
    const allMatchedEdges = orgId ? data.edges.filter(e => e.subjectId === orgId || e.objectId === orgId) : [];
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
      subjectLabel: normalizeDisplayName(
        humanizeEdgeEndpoint(e.subjectLabel, e.relationshipType, e.roleDetail)
      ),
      objectLabel: normalizeDisplayName(
        humanizeEdgeEndpoint(e.objectLabel, e.relationshipType, e.roleDetail)
      ),
      roleDetail: cleanRoleDetail(e.roleDetail),
    }));

    const resolvedAgencyNode = orgId ? data.csrIndex.resolveNode(orgId) : null;
    const agencyNotablePaths = resolvedAgencyNode
      ? data.csrIndex.getNotableTwoHopConnections(resolvedAgencyNode.id, 6)
      : [];

    const connectedRecordCount = Math.max(
      resolvedAgencyNode?.degree ?? 0,
      allMatchedEdges.length
    );

    // Match Atlas Concepts: split Treasury Account Symbols (budget accounts) from CFR / Legal / Jurisdiction subjects
    const rawMatchedConcepts = agency
      ? data.atlasConcepts.filter((c) => {
          const lbl = c.pref_label.toLowerCase();
          const nameHit = lowerVariants.some((v) => v.length >= 8 && lbl.includes(v));
          const cfrHit =
            c.scheme.includes('cfr-subject-index') &&
            matchesAgencyPrimaryCfr(c.resource, agency.short_name, agency.regulations_gov_codes);
          return nameHit || cfrHit;
        })
      : [];

    const isTasScheme = (scheme: string) => scheme.includes('treasury-account-symbol');
    const isSelfAgencyConcept = (scheme: string) => scheme.includes('us-civic-agencies');

    const seenLegalKey = new Set<string>();
    const matchedLegalConcepts = rawMatchedConcepts
      .filter((c) => !isTasScheme(c.scheme) && !isSelfAgencyConcept(c.scheme))
      .sort((a, b) => {
        const rank = (s: string) =>
          s.includes('cfr-subject-index') ? 0 : s.includes('courtlistener') ? 1 : s.includes('crs-legislative') ? 2 : 3;
        const rDiff = rank(a.scheme) - rank(b.scheme);
        if (rDiff !== 0) return rDiff;
        const aPrimary = matchesAgencyPrimaryCfr(a.resource, agency?.short_name, agency?.regulations_gov_codes) ? 0 : 1;
        const bPrimary = matchesAgencyPrimaryCfr(b.resource, agency?.short_name, agency?.regulations_gov_codes) ? 0 : 1;
        if (aPrimary !== bPrimary) return aPrimary - bPrimary;
        return a.resource.localeCompare(b.resource, undefined, { numeric: true });
      })
      .filter((c) => {
        const k = `${c.scheme}::${c.pref_label.trim().toLowerCase()}`;
        if (seenLegalKey.has(k)) return false;
        seenLegalKey.add(k);
        return true;
      });

    const seenTasKey = new Set<string>();
    const matchedBudgetAccounts = rawMatchedConcepts
      .filter((c) => isTasScheme(c.scheme))
      .map((c) => {
        const parsed = extractTreasuryAccountSymbol(c.resource);
        const cleanName = cleanTreasuryAccountLabel(c.pref_label, agencyName);
        return {
          resource: c.resource,
          symbol: parsed?.symbol || '-',
          availability: parsed?.availability || 'Treasury account',
          name: cleanName,
        };
      })
      .filter((a) => {
        const k = `${a.symbol}::${a.name.toLowerCase()}`;
        if (seenTasKey.has(k)) return false;
        seenTasKey.add(k);
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name) || a.symbol.localeCompare(b.symbol));

    const matchedConcepts = matchedLegalConcepts;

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
        label: `Search Regulations.gov for ${primaryRegCode}`,
        url: regGovUrl,
      });
    }
    if (isFcc) {
      externalLinks.push({
        label: 'Search FCC filings',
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
              ? `${recPrefix}${truncateText(r.recommendation, 180, '...')}`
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
              label: `Search FCC filings for proceeding ${r.docket}`,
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

    if (matchedLegalConcepts.length > 0) {
      const friendlyLegalScheme = (scheme: string): string => {
        if (scheme.includes('cfr-subject-index')) return 'Federal regulation (CFR)';
        if (scheme.includes('courtlistener-jurisdictions')) return 'Court jurisdiction';
        if (scheme.includes('crs-legislative-subject-terms')) return 'Congressional subject';
        if (scheme.includes('usc-popular-names')) return 'Federal statute';
        return (
          schemeNameMap.get(scheme) ||
          scheme.split(':').pop()?.replace(/-/g, ' ') ||
          'Federal legal subject'
        );
      };
      tables.push({
        id: 'agency-cfr-concepts',
        title: 'Federal Regulations & Legal Subjects',
        subtitle:
          'Code of Federal Regulations parts, court jurisdiction records, and congressional subject headings mapped to this agency. Select any CFR citation to read it on eCFR.gov.',
        sourceTable: 'atlas-concepts',
        totalMatches: matchedLegalConcepts.length,
        isSampled: false,
        scopeNote: `All ${matchedLegalConcepts.length.toLocaleString('en-US')} regulatory and legal entries.`,
        columns: [
          { key: 'citation', label: 'Citation / Code', mono: true },
          { key: 'concept', label: 'Regulation or Legal Subject' },
          { key: 'scheme', label: 'Category' },
        ],
        rows: matchedLegalConcepts.slice(0, 120).map((c, i) => {
          const notation = extractCfrNotation(c.notations_json, c.resource);
          const cfrLink = notation && /CFR/i.test(notation)
            ? composeOfficialSourceLink(notation, 'cfr')
            : null;
          const isCourtJuris = c.scheme.includes('courtlistener-jurisdictions');
          const courtCode = isCourtJuris
            ? c.resource.split(':').pop()?.trim() || notation?.toLowerCase() || ''
            : '';
          const courtUrl = courtCode
            ? `https://www.courtlistener.com/?court=${encodeURIComponent(courtCode)}`
            : '';
          return {
            id: `concept-${i}`,
            cells: {
              citation: notation || '—',
              concept: c.pref_label,
              scheme: friendlyLegalScheme(c.scheme),
            },
            cellHrefs: cfrLink
              ? {
                  citation: {
                    url: cfrLink.url,
                    label: cfrLink.label,
                    external: true,
                  },
                }
              : courtUrl
                ? {
                    citation: {
                      url: courtUrl,
                      label: `View ${courtCode.toUpperCase()} decisions on CourtListener`,
                      external: true,
                    },
                  }
                : undefined,
            cellDestinations: !cfrLink
              ? {
                  concept: {
                    kind: 'archetype' as const,
                    archetype: 'atlas-concept' as const,
                    key: c.resource,
                  },
                }
              : undefined,
          };
        }),
      });
    }

    if (matchedBudgetAccounts.length > 0) {
      tables.push({
        id: 'agency-budget-accounts',
        title: 'Federal Budget Accounts',
        subtitle:
          'Official U.S. Treasury Account Symbols (TAS) authorizing appropriations and spending accounts for this agency.',
        sourceTable: 'atlas-concepts',
        totalMatches: matchedBudgetAccounts.length,
        isSampled: false,
        scopeNote: `${matchedBudgetAccounts.length.toLocaleString('en-US')} distinct Treasury budget accounts.`,
        columns: [
          { key: 'symbol', label: 'Account Symbol', mono: true },
          { key: 'account', label: 'Budget Account' },
          { key: 'availability', label: 'Fund Availability' },
        ],
        rows: matchedBudgetAccounts.slice(0, 100).map((acc, i) => ({
          id: `tas-${i}`,
          cells: {
            symbol: acc.symbol,
            account: acc.name,
            availability: acc.availability,
          },
          cellDestinations: {
            account: {
              kind: 'archetype' as const,
              archetype: 'atlas-concept' as const,
              key: acc.resource,
            },
          },
        })),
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

    const links = data.agencies.flatMap(other => {
      const id = other.resource_iri;
      const kind = id === agency.parent ? 'Parent agency'
        : other.parent === agency.resource_iri ? 'Component'
        : agency.current_successors.includes(id) ? 'Successor'
        : other.current_successors.includes(agency.resource_iri) ? 'Predecessor' : '';
      if (!kind) return [];
      return [{
        id, cells: { name: other.name, kind, code: other.short_name || '—' },
        cellDestinations: { name: { kind: 'archetype' as const, archetype: 'federal-agency' as const, key: id } },
      }];
    });
    const labels = registryNames.map(al => ({
      id: al.alias_id, cells: {
        name: al.name_key, kind: al.fr_relation === 'same' ? 'Alternate name' : 'Part of this agency', code: '—',
      },
    }));
    if (links.length || labels.length) {
      tables.unshift({
        id: 'agency-subagencies', title: 'Agency history and organization',
        subtitle: 'Official federal agency records distinguishing alternate names, organizational units, and transfers of responsibility.',
        sourceTable: 'refspec.agency-registry-organizations',
        columns: [{ key: 'name', label: 'Agency or name' }, { key: 'kind', label: 'Relationship' },
          { key: 'code', label: 'Short name' }],
        rows: [...links, ...labels],
      });
    }
    const otherNames = agencyNames.filter(n => n.label !== agency.short_name);
    if (otherNames.length) tables.push(namesTable(otherNames));

    const ddkTables: LiveArchetypeDossier['ddkTables'] = [
      {
        tableName: 'refspec.agency-registry-organizations',
        plainRole: 'Federal agencies, sub-agencies, and official codes',
        filterHint: `resource_iri = '${agency?.resource_iri ?? key}'`,
      },
    ];
    if (registryNames.length) ddkTables.push({
      tableName: 'refspec.agency-registry-aliases', plainRole: 'Alternate names and component mappings',
      filterHint: "fr_resource = '" + agency.resource_iri + "'",
    });
    if (otherNames.length) ddkTables.push({
      tableName: 'spicyentities.entity_labels', plainRole: 'Names attached to the agency identifier',
      filterHint: "entity_id = '" + orgId + "'",
    });
    if (matchedConcepts.length > 0) {
      ddkTables.push({
        tableName: 'atlas-concepts',
        plainRole: 'CFR parts and legal subject terms mapped to federal agencies',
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

    const agencyStaleData = buildStaleDataNotice([
      {
        label: 'agency regulatory, audit, and filing tables',
        stale: activitySlices.stale,
        asOf: activitySlices.staleAsOf,
      },
      {
        label: 'Executive Orders archive',
        stale: eoArchive.stale,
        asOf: eoArchive.asOf,
      },
    ]);

    return {
      key: agency.resource_iri,
      archetype: 'federal-agency',
      archetypeLabel: agency.current_successors.length ? 'Historical agency' : 'Federal agency',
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
      lineageStages:
        lineageStages.length > 0
          ? lineageStages
          : [
              {
                label: `Active Federal Agency — ${agencyName}`,
                detail: parentAgency
                  ? `Component agency within ${parentAgency.name}. No predecessor mergers or formal renames are recorded in the Federal Register agency lineage table.`
                  : 'Independent or cabinet-level federal agency listed in the Federal Register directory with no recorded predecessor mergers or renames.',
                status: 'current' as const,
              },
            ],
      relationships: relatedEdges,
      destinations: profileDestinations(data, relatedEdges, agencyNotablePaths),
      tables,
      ddkTables,
      ...(agencyStaleData ? { staleData: agencyStaleData } : {}),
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
        label: primaryPubLawLink ? 'Public law' : 'Table III key',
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
                { key: 'table3', label: 'Table III key', mono: true },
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
    const entries = data.atlas.exact(key);
    if (!entries.length) return buildNotFoundDossier(spec, key, rollupMode);
    return topicProfile(
      entries,
      rollupMode,
      async () => {
        const source = data.billSubjects;
        if (!source) return [];
        data.bills ??= readParquetFromUrl(source.url, ['bill_id', 'subjects'], 'bill_subjects')
          .then(rows => rows.length === source.rowCount ? rows as Bill[] : []);
        const bills = await data.bills;
        if (!bills.length) data.bills = undefined;
        return bills;
      },
      async (billIds) => {
        const metaMap = new Map<string, { title?: string; sponsor?: string; latestActionDate?: string; latestActionText?: string }>();
        if (!billIds.length) return metaMap;
        try {
          const manifest = await getLiveManifest();
          const { rows } = await readBoundedParquetSlice(
            manifest,
            'congress_bills',
            ['bill_id', 'title', 'sponsor_full_name', 'latest_action_date', 'latest_action_text'],
            12000,
            15000,
            { fromHead: true }
          );
          const wanted = new Set(billIds.map((id) => id.toLowerCase()));
          for (const r of rows) {
            const bid = str(r.bill_id);
            if (!bid || !wanted.has(bid.toLowerCase())) continue;
            metaMap.set(bid, {
              title: str(r.title) || undefined,
              sponsor: str(r.sponsor_full_name) ? normalizeDisplayName(str(r.sponsor_full_name)) : undefined,
              latestActionDate: str(r.latest_action_date).slice(0, 10) || undefined,
              latestActionText: str(r.latest_action_text) || undefined,
            });
          }
        } catch (err) {
          logDegradedRead('multiCatalog', 'congress_bills_topic_meta', err);
        }
        return metaMap;
      }
    );
  }

  // Specialized Executive Order dossier backed by executive_order_observations
  if (archetype === 'executive-order') {
    const eoArchive = await getExecutiveOrderArchive();
    const orders = eoArchive.rows;
    const cleanedNum = key
      .replace(/^(?:Executive\s+Order|E\.?O\.?)[\s-]*(?:No\.?\s*)?/i, '')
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

    const eoStaleData = buildStaleDataNotice([
      {
        label: 'Executive Orders archive',
        stale: eoArchive.stale,
        asOf: eoArchive.asOf,
      },
    ]);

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
      ...(eoStaleData ? { staleData: eoStaleData } : {}),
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

  const exactCommittee = archetype === 'congressional-committee' || resolvedOrg?.committeeSystemCode
    ? data.committees.lookup(key) ?? data.committees.lookup(resolvedOrg?.committeeSystemCode ?? '') ??
      uniqueCommitteeByName(data.congressionalCommittees, normKey)
    : undefined;
  const committeeOrg = exactCommittee && data.committeeOrgIdByCode.get(exactCommittee.system_code.toLowerCase());
  if (committeeOrg) resolvedOrg = data.orgMetaById.get(committeeOrg);

  const person = data.people.byId.get(lowerKey) ?? data.people.byExternal.get(lowerKey);
  const resolvedPersonName = person?.name;
  const canonicalEntityId = resolvedOrg?.orgId ?? committeeOrg ?? person?.id;

  const rawAllMatchedEdges = canonicalEntityId
    ? data.edges.filter(
        (e) =>
          e.subjectId === canonicalEntityId || e.objectId === canonicalEntityId
      )
    : exactCommittee ? [] : matchEntityGraphEdges(data.edges, key, {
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
    subjectLabel: normalizeDisplayName(
      formatNominationRecordLabel(e.subjectLabel) ?? e.subjectLabel
    ),
    objectLabel: normalizeDisplayName(
      formatNominationRecordLabel(e.objectLabel) ?? e.objectLabel
    ),
    roleDetail: cleanRoleDetail(e.roleDetail),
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
  if (exactCommittee?.is_current && exactCommittee.website && /^https?:\/\//i.test(exactCommittee.website)) {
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
    const parent = data.committees.lookup(exactCommittee.parentCode);
    if (parent) identifiers.push({
      label: 'Parent committee', value: `${parent.name} (${parent.system_code.toUpperCase()})`, system: 'plain',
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
        label: person ? 'Current committee assignments' : 'Current members',
        value: currentCommitteeMembers.toLocaleString('en-US'),
        unit: person ? undefined : currentCommitteeMembers === 1 ? 'member' : 'members',
        scopeNote: `${committeeMemberTotal.toLocaleString('en-US')} total (${formerCommitteeMembers.toLocaleString('en-US')} former)${projectedAsOfPhrase ? ` · ${projectedAsOfPhrase}` : ''}`,
        targetSectionId: 'profile-relationships',
        filterRole: 'committee_member:current',
        plainNote: person ? 'Committee seats held on the record date.' : 'Members serving on the record date.',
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
              'Direct roles, memberships, testimony, and institutional ties matched to this public record.',
            sourceTable: 'spicyentities.projected_relationships',
            totalMatches: totalEdgeCount,
            isSampled: totalEdgeCount > matchedEdges.length,
            scopeNote:
              totalEdgeCount > matchedEdges.length
                ? `Showing ${matchedEdges.length.toLocaleString('en-US')} of ${totalEdgeCount.toLocaleString('en-US')} exact relationship records (current and most recent first).`
                : `${totalEdgeCount.toLocaleString('en-US')} direct relationship ${totalEdgeCount === 1 ? 'record' : 'records'}${conflictCount === 0 ? ' · 0 data discrepancy flags' : ''}.`,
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
                  detail: e.roleDetail ? truncateText(e.roleDetail, 140, '...') : '-',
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

  if (person?.bioguide) {
    identifiers.push({ label: 'Bioguide ID', value: person.bioguide, system: 'bioguide' });
  }
  if (person?.candidate) {
    identifiers.push({ label: 'FEC candidate ID', value: person.candidate, system: 'fec_candidate' });
  }
  if (person) {
    identifiers.push({ label: 'As of', value: person.asOf, system: 'plain' });
    if (person.terms.length) tables.unshift(termTable(person));
    if (person.names.length) tables.push(namesTable(person.names, true));
  }
  if (exactCommittee?.names.length) tables.push(committeeNameHistory(exactCommittee));
  const otherNames = data.names.byId.get(canonicalEntityId ?? '');
  if (otherNames?.length) tables.push(namesTable(otherNames));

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

  if (isUnresolvedEntity && archetype === 'pac-committee') {
    try {
      const pacFallback = await buildPacCommitteeDossier(spec, key, rollupMode);
      if (pacFallback) return pacFallback;
    } catch (err) {
      logDegradedRead('multiCatalog', 'pacFallbackDossier', err);
    }
  }

  const extraEnrichmentTables: LiveArchetypeDossier['tables'] = [];
  const extraEnrichmentStats: LiveArchetypeDossier['stats'] = [];
  const extraEnrichmentDdk: LiveArchetypeDossier['ddkTables'] = [];

  const resolvedArchetype = person
    ? personType(person).archetype
    : resolvedOrg
      ? archetypeForOrgKind(resolvedOrg.orgKind)
      : archetype;

  if (
    !isUnresolvedEntity &&
    (resolvedArchetype === 'corporate-family' ||
      resolvedOrg?.orgKind === 'sec_registrant' ||
      resolvedOrg?.orgKind === 'sam_registrant' ||
      resolvedOrg?.orgKind === 'lda_client')
  ) {
    try {
      const corp = await enrichCorporateFamilyDossier({
        name: displayTitle,
        secCik: resolvedOrg?.secCik,
      });
      extraEnrichmentTables.push(...corp.tables);
      extraEnrichmentStats.push(...corp.stats);
      extraEnrichmentDdk.push(...corp.ddkTables);
    } catch (err) {
      logDegradedRead('multiCatalog', 'enrichCorporateFamily', err);
    }
  } else if (
    !isUnresolvedEntity &&
    (resolvedArchetype === 'pac-committee' ||
      resolvedOrg?.orgKind === 'political_committee')
  ) {
    try {
      const pac = await enrichPacCommitteeDossier({
        name: displayTitle,
        fecCommitteeId: resolvedOrg?.fecCommitteeId || (/^C\d{8}$/i.test(key) ? key.toUpperCase() : undefined),
      });
      extraEnrichmentTables.push(...pac.tables);
      extraEnrichmentStats.push(...pac.stats);
      extraEnrichmentDdk.push(...pac.ddkTables);
    } catch (err) {
      logDegradedRead('multiCatalog', 'enrichPacCommittee', err);
    }
  } else if (
    !isUnresolvedEntity &&
    person &&
    (resolvedArchetype === 'member-of-congress' || Boolean(person.bioguide))
  ) {
    try {
      const lookupKey = person.bioguide || displayTitle;
      const memberSpec = ALL_22_ARCHETYPES.find((a) => a.id === 'member-of-congress') ?? spec;
      const memberDossier = await buildSpecializedArchetypeDossier(
        memberSpec,
        lookupKey,
        rollupMode
      );
      if (memberDossier) {
        extraEnrichmentTables.push(...memberDossier.tables);
        extraEnrichmentStats.push(...memberDossier.stats);
        extraEnrichmentDdk.push(...memberDossier.ddkTables);
        for (const ext of memberDossier.externalLinks ?? []) {
          if (!externalLinks.some((l) => l.url === ext.url)) {
            externalLinks.push(ext);
          }
        }
      }
    } catch (err) {
      logDegradedRead('multiCatalog', 'enrichMemberOfCongress', err);
    }
  }

  const hasMemberTermsTable = extraEnrichmentTables.some((t) => t.id === 'member-terms');
  const dedupedBaseTables = hasMemberTermsTable
    ? tables.filter((t) => t.id !== 'congressional-service')
    : tables;
  const finalTables = [...dedupedBaseTables, ...extraEnrichmentTables];
  const finalStats = [...stats, ...extraEnrichmentStats].slice(0, 6);

  return {
    key: canonicalEntityId || key,
    archetype: resolvedArchetype,
    archetypeLabel: nominationTitle
      ? 'Presidential Nomination'
      : resolvedOrg
        ? formatOrgKindLabel(resolvedOrg.orgKind)
        : person ? personType(person).archetypeLabel : spec.label,
    engineGroup: spec.engineGroup,
    title: normalizeDisplayName(displayTitle),
    subtitle: isUnresolvedEntity
      ? `No matching ${spec.label.toLowerCase()} record found`
      : person ? personSummary(person) : resolvedSubtitle,
    notFound: isUnresolvedEntity ? true : undefined,
    suggestedSearchQuery: displayTitle,
    catalogSources: exactCommittee ? ['congressional-tech', ...(committeeOrg ? ['spicyentities'] : [])] : person ? ['spicyentities', ...(person.terms.length ? ['congressional-tech'] : [])] : spec.catalogs,
    servingTable: exactCommittee ? 'congressional-tech.committees' : person ? 'person_crosswalk' : spec.servingTable,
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
    identifiersHeading: exactCommittee ? 'Committee record' : person ? 'Person record' : 'Organization record',
    identifiers,
    stats: finalStats,
    relationships: matchedEdges,
    destinations: profileDestinations(data, matchedEdges, notableTwoHopPaths),
    tables: finalTables,
    ddkTables: [
      ...(exactCommittee ? [{
        tableName: 'congressional-tech.committees',
        plainRole: 'Committee name, history, chamber, parent and current status',
        filterHint: '', whereSql: `system_code = '${exactCommittee.system_code.replaceAll("'", "''")}'`,
      }] : []),
      ...(person ? [{
        tableName: 'spicyentities.person_crosswalk',
        plainRole: 'Person, role and public identifiers',
        filterHint: "person_id = '" + filterIdValue + "'",
      }] : []),
      ...(person?.bioguide ? [{
        tableName: 'spicygov.members', plainRole: 'Published member names and nicknames',
        filterHint: "bioguide_id = '" + person.bioguide + "'",
      }] : []),
      ...(person?.terms.length ? [{
        tableName: 'congressional-tech.members',
        plainRole: 'Published service terms by Bioguide ID',
        filterHint: "bioguide_id = '" + person.bioguide + "'",
      }] : []),
      ...(otherNames?.length ? [{
        tableName: 'spicyentities.entity_labels',
        plainRole: 'Other names for this identifier',
        filterHint: "entity_id = '" + filterIdValue + "'",
      }] : []),
      ...(!exactCommittee || committeeOrg ? [{
        tableName: 'spicyentities.projected_relationships',
        plainRole: 'Indexed relationship records across people, committees, and organizations',
        filterHint: `subject_entity_id = '${filterIdValue}' OR object_entity_id = '${filterIdValue}'`,
        whereSql: canonicalEntityId ? `subject_entity_id = '${filterIdValue}' OR object_entity_id = '${filterIdValue}'` : undefined,
      }] : []),
      ...(resolvedOrg ? [{
        tableName: 'spicyentities.organization_crosswalk',
        plainRole: 'Canonical organization IDs linked to SEC CIK, FEC, SAM.gov UEI, and LDA identifiers',
        filterHint: `org_id = '${filterIdValue}'`,
      }] : []),
      ...extraEnrichmentDdk,
    ],
  };
}

export async function getEntityRelationshipsPage(params: {
  archetype: EntityArchetypeId;
  key: string;
  q?: string;
  role?: string;
  page?: number;
  pageSize?: number;
}): Promise<EntityRelationshipsPageResponse> {
  const data = await getMultiCatalogData();
  const key = params.key.trim().slice(0, 1024);
  const lowerKey = key.toLowerCase();
  const normKey = normalizeEntityMatchText(key);
  const pageSize = Math.max(5, Math.min(100, params.pageSize ?? 25));

  // Resolve exact canonical entity ID across agencies, orgs, committees, and people
  let canonicalId: string | undefined;
  let entityTitle = key;

  if (params.archetype === 'federal-agency' || data.agencyByOrg.has(key)) {
    const agency = data.agencyByOrg.get(key) ?? findAgencyRecord(data.agencies, key);
    if (agency) {
      canonicalId = data.agencyOrg.get(agency.resource_iri);
      entityTitle = agency.name;
    }
  }

  if (!canonicalId) {
    const org =
      data.orgMetaById.get(key) ??
      (() => {
        const extId =
          data.orgIdByExternalId.get(lowerKey) ??
          data.orgIdByExternalId.get(`cik:${lowerKey.padStart(10, '0')}`) ??
          data.committeeOrgIdByCode.get(lowerKey);
        return extId ? data.orgMetaById.get(extId) : undefined;
      })();
    if (org) {
      canonicalId = org.orgId;
      entityTitle = org.canonicalName;
    }
  }

  if (!canonicalId) {
    const comm =
      data.committees.lookup(key) ??
      uniqueCommitteeByName(data.congressionalCommittees, normKey);
    if (comm) {
      canonicalId = data.committeeOrgIdByCode.get(comm.system_code.toLowerCase());
      entityTitle = comm.name;
    }
  }

  if (!canonicalId) {
    const person = data.people.byId.get(lowerKey) ?? data.people.byExternal.get(lowerKey);
    if (person) {
      canonicalId = person.id;
      entityTitle = person.name;
    }
  }

  if (!canonicalId) {
    const node = data.csrIndex.resolveNode(key);
    if (node) {
      canonicalId = node.id;
      entityTitle = node.label;
    }
  }

  const rawAllEdges = canonicalId
    ? data.edges.filter((e) => e.subjectId === canonicalId || e.objectId === canonicalId)
    : matchEntityGraphEdges(data.edges, key, { maxRows: 5000 });

  const isRawOpaqueId = (val: string) =>
    /^[0-9a-f]{10,}$/i.test(val.trim()) || /^\d{3,}$/.test(val.trim());

  const humanizeLabel = (label: string, relType: string, roleDetail?: string): string => {
    const trimmed = label.trim();
    const nomLabel = formatNominationRecordLabel(trimmed);
    if (nomLabel) return nomLabel;
    if (!isRawOpaqueId(trimmed)) return normalizeDisplayName(trimmed);
    if (relType === 'former_official_of') {
      return /^\d+$/.test(trimmed) ? `Former Official (LDA #${trimmed})` : 'Former Agency Official';
    }
    if (relType === 'testified_representing') {
      const cleanRole = cleanRoleDetail(roleDetail);
      if (cleanRole && cleanRole.length <= 48) return `Witness: ${cleanRole}`;
      return `Congressional Witness (#${trimmed.slice(0, 6)})`;
    }
    return `Connected Record (#${trimmed.slice(0, 6)})`;
  };

  // Sort ALL exact edges by: clean named records first -> current first -> most recent date desc -> prominence (degree) desc
  const degreeOf = (id: string) => data.csrIndex.resolveNode(id)?.degree ?? 0;
  const sortedAll = [...rawAllEdges].sort((a, b) => {
    const aOpaque = (isRawOpaqueId(a.subjectLabel) ? 1 : 0) + (isRawOpaqueId(a.objectLabel) ? 1 : 0);
    const bOpaque = (isRawOpaqueId(b.subjectLabel) ? 1 : 0) + (isRawOpaqueId(b.objectLabel) ? 1 : 0);
    if (aOpaque !== bOpaque) return aOpaque - bOpaque;

    const curDiff = Number(Boolean(b.isCurrent)) - Number(Boolean(a.isCurrent));
    if (curDiff !== 0) return curDiff;

    const dateDiff = (b.validFrom || b.validThrough || '').localeCompare(
      a.validFrom || a.validThrough || ''
    );
    if (dateDiff !== 0) return dateDiff;

    const aOther = a.subjectId === canonicalId ? a.objectId : a.subjectId;
    const bOther = b.subjectId === canonicalId ? b.objectId : b.subjectId;
    const degDiff = degreeOf(bOther) - degreeOf(aOther);
    if (degDiff !== 0) return degDiff;

    return a.subjectLabel.localeCompare(b.subjectLabel);
  });

  // Compute accurate role counts across ALL relationships (never truncated!)
  const roleCountMap = new Map<string, { role: string; label: string; count: number }>();
  const bumpRole = (role: string, label: string) => {
    const prev = roleCountMap.get(role);
    if (prev) prev.count += 1;
    else roleCountMap.set(role, { role, label, count: 1 });
  };
  let conflictTotal = 0;
  for (const e of sortedAll) {
    if (e.conflict) conflictTotal += 1;
    if (e.relationshipType === 'committee_member') {
      if (e.isCurrent) bumpRole('committee_member:current', 'Current membership');
      else bumpRole('committee_member:former', 'Former membership');
    } else {
      bumpRole(e.relationshipType, formatRelationshipLabel(e.relationshipType));
    }
  }
  const roleCounts = Array.from(roleCountMap.values()).sort((a, b) => b.count - a.count);
  if (conflictTotal > 0) {
    roleCounts.push({ role: 'conflict', label: 'Data conflict flag', count: conflictTotal });
  }

  const roleFilter = (params.role ?? 'all').trim() || 'all';
  const query = (params.q ?? '').trim();
  const qLower = query.toLowerCase();

  let filtered = sortedAll;
  if (roleFilter !== 'all') {
    if (roleFilter === 'conflict') {
      filtered = filtered.filter((e) => e.conflict);
    } else if (roleFilter === 'committee_member:current') {
      filtered = filtered.filter((e) => e.relationshipType === 'committee_member' && e.isCurrent);
    } else if (roleFilter === 'committee_member:former') {
      filtered = filtered.filter((e) => e.relationshipType === 'committee_member' && !e.isCurrent);
    } else {
      filtered = filtered.filter((e) => e.relationshipType === roleFilter);
    }
  }

  if (qLower) {
    filtered = filtered.filter((e) => {
      const hay = `${e.subjectLabel} ${e.objectLabel} ${e.roleDetail ?? ''} ${formatRelationshipLabel(e.relationshipType)} ${e.validFrom ?? ''} ${e.validThrough ?? ''}`.toLowerCase();
      return hay.includes(qLower);
    });
  }

  const totalRelationships = sortedAll.length;
  const filteredTotal = filtered.length;
  const totalPages = Math.max(1, Math.ceil(filteredTotal / pageSize));
  const page = Math.max(1, Math.min(totalPages, params.page ?? 1));
  const start = (page - 1) * pageSize;

  const pageEdges = filtered.slice(start, start + pageSize).map((e) => ({
    ...e,
    subjectKind:
      formatNominationRecordLabel(e.subjectId) || formatNominationRecordLabel(e.subjectLabel)
        ? 'nomination'
        : e.subjectKind,
    objectKind:
      formatNominationRecordLabel(e.objectId) || formatNominationRecordLabel(e.objectLabel)
        ? 'nomination'
        : e.objectKind,
    subjectLabel: humanizeLabel(e.subjectLabel, e.relationshipType, e.roleDetail),
    objectLabel: humanizeLabel(e.objectLabel, e.relationshipType, e.roleDetail),
    roleDetail: cleanRoleDetail(e.roleDetail),
  }));

  return {
    key: canonicalId || key,
    title: normalizeDisplayName(entityTitle),
    totalRelationships,
    filteredTotal,
    page,
    pageSize,
    totalPages,
    query,
    roleFilter,
    roleCounts,
    relationships: pageEdges,
    destinations: profileDestinations(data, pageEdges, []),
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

export async function queryGraphNeighborhood(
  rawKey: string,
  maxLinks = 12,
  maxKeystones = 6
): Promise<GraphNeighborhoodAnalysis> {
  const data = await getMultiCatalogData();
  const key = rawKey.trim().slice(0, 160);
  if (!key) {
    return data.csrIndex.analyzeNeighborhood('', { maxLinks, maxKeystones });
  }
  return data.csrIndex.analyzeNeighborhood(key, { maxLinks, maxKeystones });
}

export async function queryConflictTriangles(
  kindFilter = 'all',
  limit = 40
): Promise<{ totalConflicts: number; items: ConflictTriangleItem[] }> {
  const data = await getMultiCatalogData();
  const safeLimit = Math.max(1, Math.min(80, limit));
  const items = extractConflictTriangles(data.edges, safeLimit, kindFilter);
  return {
    totalConflicts: data.conflictEdgeCount,
    items: items.map(item => ({
      ...item,
      subjectDestination: directoryDestination(data, item.officialId),
      objectDestination: directoryDestination(data, item.organizationId),
    })),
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
  const hits = data.atlas.search(rawQuery.slice(0, 100), scheme, safeLimit);
  return {
    schemes: data.atlasSchemes,
    totalConcepts: data.atlasConcepts.length,
    hits,
  };
}

export async function queryLifecycleTimeline(
  rawQuery = '',
  limit = 35,
  scope: 'agencies' | 'entities' | 'all' = 'all'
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

  const agencyDestination = (key: string): CivicDestination =>
    agencyNameMap.has(key) ? { kind: 'archetype', archetype: 'federal-agency', key } : { kind: 'none' };
  const nameOf = (id: string) => data.orgMetaById.get(id)?.canonicalName ?? data.inactiveNames.get(id) ??
    data.people.byId.get(id)?.name ?? id;

  if (scope !== 'entities') data.agencyEvents.forEach((ev, idx) => {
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
      date: ev.effective_date,
      entityId: ev.result,
      entityDestination: agencyDestination(ev.result),
      relatedDestination: ev.originals.length === 1 ? agencyDestination(ev.originals[0]) : undefined,
      entityName: resName,
      entityKind: 'Federal Agency',
      eventKind: 'agency_succession',
      relatedId: ev.originals[0],
      relatedName: origLabel,
      evidence: ev.date_basis || 'Federal agency reorganization record',
      sourceCatalog: 'refspec',
    });
  });

  // Order the complete filtered set before limiting. File order is not chronological.
  for (const [idx, ev] of (scope === 'agencies' ? [] : data.lifecycleEvents).entries()) {
    const entityName = nameOf(ev.entity_id);
    const relatedName = ev.related_entity_id ? nameOf(ev.related_entity_id) : undefined;
    if (
      q &&
      !entityName.toLowerCase().includes(q) &&
      !relatedName?.toLowerCase().includes(q) &&
      !ev.related_entity_id.toLowerCase().includes(q) &&
      !ev.entity_id.toLowerCase().includes(q) &&
      !ev.event_kind.toLowerCase().includes(q) &&
      !ev.evidence.toLowerCase().includes(q)
    ) {
      continue;
    }
    items.push({
      id: `lifecycle-${ev.event_id || 'ev'}-${idx}`,
      date: ev.effective_on,
      entityId: ev.entity_id,
      entityName, relatedName,
      entityDestination: directoryDestination(data, ev.entity_id),
      relatedDestination: directoryDestination(data, ev.related_entity_id),
      entityKind: ev.entity_kind || 'entity',
      eventKind: ev.event_kind || 'lifecycle_event',
      relatedId: ev.related_entity_id || undefined,
      evidence: ev.evidence || 'Public filing status change',
      sourceCatalog: 'spicyentities',
    });
  }

  items.sort((a, b) => b.date.localeCompare(a.date));

  return {
    totalLifecycleEvents: data.lifecycleEvents.length,
    totalRedirects: data.entityRedirects.length,
    totalAgencyEvents: distinctKeys(data.agencyEvents, event => event.event_id),
    items: items.slice(0, safeLimit),
  };
}

/**
 * Live-hydrates the 9 refspec / spicyentities backed dashboards inside EXPANDED_24_INSIGHTS
 * with real counts, charts, and rows computed from the live Parquet catalogs.
 */
export async function getHydratedExpandedInsights(): Promise<InsightDashboard[]> {
  const data = await getMultiCatalogData();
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

  const { accepted: acceptedWitnessRows, distinctWitnessCount, distinctLobbyistCount } = witnessMeasures(data.witnessDecisions);
  const witnessAcceptedCount = acceptedWitnessRows.length;

  const relationships = 'spicyentities.projected-relationships';
  const relationshipSources = sourceTables({
    [relationships]: 'Recorded relationships, dates and data flags',
    'spicyentities.organization-crosswalk': 'Public organization names and identifiers',
    'spicyentities.person-crosswalk': 'Public names and roles of people',
  });
  const now = data.projectedAsOfDate ? ' as of ' + data.projectedAsOfDate : '';
  const graphViews = EXPANDED_24_INSIGHTS.map((base): InsightDashboard | null => {
    switch (base.id) {
      case 'insight-agency-lineage': {
        const agencyCount = data.agencies.length;
        const aliasCount = data.agencyAliases.filter(a => a.fr_relation === 'same').length;
        const eventCount = distinctKeys(data.agencyEvents, event => event.event_id);
        const succCount = data.agencySuccessors.length;
        return {
          ...base,
          title: 'Federal agency history and reorganizations',
          ddkTables: sourceTables({
            'refspec.agency-registry-events': 'Dated agency changes and evidence',
            'refspec.agency-registry-organizations': 'Agency names and codes',
            'refspec.agency-registry-aliases': 'Only rows marked same count as alternate names',
            'refspec.agency-registry-current-successors': 'Predecessor and current successor pairs',
          }),
          dataSource: 'live',
          releaseId: data.refspecRelease,
          updatedDate: refspecDate,
          cardHeadline: `${agencyCount.toLocaleString('en-US')} federal agencies and ${eventCount.toLocaleString('en-US')} reorganizations`,
          cardSummary: `Tracks ${agencyCount.toLocaleString('en-US')} federal agencies, ${aliasCount.toLocaleString('en-US')} alternate names, and ${succCount.toLocaleString('en-US')} successor links.`,
          ...measuredCounts('Federal agency registry', 'An agency can have several names or successors. The categories overlap.',
            'refspec.agency-registry-events', [
              ['Agency records', agencyCount, 'Includes former agencies', 'refspec.agency-registry-organizations'],
              ['Alternate names', aliasCount, 'Names mapped to the same agency', 'refspec.agency-registry-aliases'],
              ['Reorganizations', eventCount, 'Distinct events. A split can have multiple successors.'],
              ['Successor links', succCount, 'Predecessor and successor pairs', 'refspec.agency-registry-current-successors'],
            ]),
          tables: [
            {
              ...base.tables[0],
              subtitle: 'One row per outcome. A single reorganization can transfer responsibilities to several agencies.',
              rows: [...data.agencyEvents].sort((a,b) => b.effective_date.localeCompare(a.effective_date)).map((ev, idx) => ({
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
          ddkTables: relationshipSources,
          ...measuredCounts('Parent and committee relationships', 'Counts of relationship records' + now + ', including historical links.', relationships, [
            ['Ultimate parent', upCount, 'Subsidiary to parent links'],
            ['Connected organization', connCount, 'Political committee to organization links'],
          ]),
          dataSource: 'live',
          releaseId: data.entitiesRelease,
          updatedDate: entitiesDate,
          cardHeadline: `${upCount.toLocaleString('en-US')} corporate parent links and ${connCount.toLocaleString('en-US')} committee-to-organization links`,
          cardSummary: `Links ${upCount.toLocaleString('en-US')} corporate parent relationships and ${connCount.toLocaleString('en-US')} FEC committee relationships across ${data.edges.length.toLocaleString('en-US')} indexed entity links${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
          plainSummary: `Connects parent corporations, subsidiaries, and FEC-affiliated political action committees across ${data.edges.length.toLocaleString('en-US')} indexed relationship records${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
          tables: [
            {
              ...base.tables[0],
              sourceTable: relationships,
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
          cardHeadline: `${tenPct.toLocaleString('en-US')} reported 10% owner links and ${dir.toLocaleString('en-US')} board director roles`,
          cardSummary: `Tracks ${tenPct.toLocaleString('en-US')} reported 10% owner links, ${dir.toLocaleString('en-US')} board director roles, and ${off.toLocaleString('en-US')} officer records${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
          ddkTables: relationshipSources,
          ...measuredCounts('Ownership and board relationships', 'Relationship records' + now + '. One person may appear in several filings.', relationships, [
            ['10% owner links', tenPct, 'Reported ownership relationships'],
            ['Director links', dir, 'Board relationships'],
            ['Officer links', off, 'Officer relationships'],
          ]),
          tables: [
            {
              ...base.tables[0],
              sourceTable: relationships,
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
          cardHeadline: `${jfc.toLocaleString('en-US')} joint fundraising links and ${lpac.toLocaleString('en-US')} leadership PAC sponsor links`,
          cardSummary: `Maps ${jfc.toLocaleString('en-US')} joint fundraising links, ${lpac.toLocaleString('en-US')} leadership PAC sponsor links, and ${pcc.toLocaleString('en-US')} principal campaign committee links${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
          ddkTables: relationshipSources,
          ...measuredCounts('Campaign committee relationships', 'Records by relationship type' + now + ', including historical links.', relationships, [
            ['Principal committee', pcc, 'Principal campaign committee links'],
            ['Authorized committee', auth, 'Authorized committee links'],
            ['Joint fundraising', jfc, 'Participant links'],
            ['Leadership PAC', lpac, 'Sponsor links'],
          ]),
          tables: [
            {
              ...base.tables[0],
              sourceTable: relationships,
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
          ddkTables: relationshipSources,
          comparisonChart: measuredCounts('Flagged relationships by status',
            'A data flag indicates a disagreement in source records. It does not establish misconduct.', relationships, [
              ['Current', currentConflicts, 'Flagged and marked current'],
              ['Other', conflicts - currentConflicts, 'Flagged without current status'],
            ]).comparisonChart,
          dataSource: 'live',
          releaseId: data.entitiesRelease,
          updatedDate: entitiesDate,
          cardHeadline: `${conflicts.toLocaleString('en-US')} relationship data conflict flags (${currentConflicts.toLocaleString('en-US')} current)`,
          cardSummary: `Source-record disagreement flags (not ethics conflicts or misconduct findings) alongside ${former.toLocaleString('en-US')} former-official links${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
          plainSummary:
            'Tracks entity relationship records carrying a data conflict flag (where source records disagree or require review, not a finding of misconduct) alongside recorded former-official role transitions.',
          whyItMatters: '',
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
              sourceTable: relationships,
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
                  subtitle: `Accepted matches between hearing appearances and registered lobbyist records${witnessAsOfDate ? ` (as of ${witnessAsOfDate})` : ''}.`,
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
                    'Official House and Senate committee hearing video channels indexed in the congressional video directory.',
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
          ddkTables: sourceTables({
            'spicyentities.witness-appearance-decisions': 'Matching decisions between hearing witnesses and lobbyists',
            'congressional-tech.witnesses': 'Hearing appearance and organization records',
            [relationships]: 'Witness, organization and committee links',
            'congressional-tech.channels': 'Video channels for committees',
            'congressional-tech.recordings': 'Indexed videos, including excerpts and recordings of unknown scope',
            'congressional-tech.committees': 'Committee names and chamber codes',
            'spicyentities.organization-crosswalk': 'Organization names for testimony links',
          }),
          dataSource: 'live',
          releaseId: data.entitiesRelease,
          updatedDate: witnessAsOfDate,
          cardHeadline: `Congressional hearings and witness appearances`,
          cardSummary: `${witnessAcceptedCount.toLocaleString('en-US')} accepted witness-lobbyist decisions covering ${distinctWitnessCount.toLocaleString('en-US')} witness appearances and ${distinctLobbyistCount.toLocaleString('en-US')} LDA lobbyists${asOfSuffix}.`,
          takeaways: [
            `Entity matching records ${witnessAcceptedCount.toLocaleString('en-US')} accepted witness-to-lobbyist decisions${asOfSuffix}, spanning ${distinctWitnessCount.toLocaleString('en-US')} distinct witness appearances (one person can appear multiple times) and ${distinctLobbyistCount.toLocaleString('en-US')} distinct registered Senate LDA lobbyists.`,
            ...(testified > 0
              ? [
                  `The catalog records ${testified.toLocaleString('en-US')} testimony links to organizations. One appearance can have several links.`,
                ]
              : []),
            ...(data.congressionalRecordingCount > 0
              ? [
                  `The congressional video archive indexes ${data.congressionalRecordingCount.toLocaleString('en-US')} committee hearing videos, including excerpts, across ${activeCommittees.length} active committees.`,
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
                ? [{ label: 'Committee membership links', primaryValue: committeeMemberCount, primaryLabel: `${committeeMemberCount.toLocaleString('en-US')} seats` }]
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
          ddkTables: sourceTables({ 'refspec.usc-popular-names': 'Popular names, citations and cross-references in the U.S. Code' }),
          dataSource: 'live',
          releaseId: data.refspecRelease,
          updatedDate: refspecDate,
          cardHeadline: `${data.popularActs.length.toLocaleString('en-US')} Popular Name Table index entries across ${titleCounts.size} U.S.C. titles`,
          cardSummary: `Indexes U.S. House Popular Name Table entries (including multiple citations per statute and ${crossRefCount.toLocaleString('en-US')} name references and renamings).`,
          stats: [
            {
              label: 'Index entries',
              value: data.popularActs.length.toLocaleString('en-US'),
              scopeNote: 'Includes cross-references and multiple citations per act',
              plainNote: 'Popular Name Table index entries (not unique statutes)',
              stafferNote: 'refspec.usc-popular-names',
            },
            {
              label: 'Name references and renamings',
              value: crossRefCount.toLocaleString('en-US'),
              plainNote: 'Entries pointing to another name, including renamed laws',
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
            primarySeriesName: 'Index entries',
            sourceTable: 'refspec.usc-popular-names',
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
              subtitle: 'Includes direct U.S. Code citations and name references from the U.S. House Popular Name Table.',
              scopeNote: `${data.popularActs.length.toLocaleString('en-US')} total index entries (${withCitations.length.toLocaleString('en-US')} with direct U.S.C. citations, ${crossRefCount.toLocaleString('en-US')} name references and renamings).`,
              sourceTable: 'refspec.usc-popular-names',
              columns: [
                { key: 'name', label: 'Popular Name Entry' },
                { key: 'usc', label: 'U.S. Code / See Also', mono: true },
                { key: 'pubLaw', label: 'Table III key', mono: true },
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
          ddkTables: sourceTables({
            'refspec.atlas-concepts': 'Terms, codes and definitions',
            'refspec.atlas-schemes': 'Vocabulary names and identifiers',
            'refspec.atlas-relations': 'Published links between terms',
          }),
          stats: measuredCounts('Vocabulary coverage', '', 'refspec.atlas-concepts', [
            ['Vocabularies', data.atlasSchemes.length, 'Source lists', 'refspec.atlas-schemes'],
            ['Source entries', data.atlasConcepts.length, 'A term may be used in multiple vocabularies'],
            ['Relationships', data.atlasRelations.length, 'Includes links within each vocabulary', 'refspec.atlas-relations'],
          ]).stats,
          dataSource: 'live',
          releaseId: data.refspecRelease,
          updatedDate: refspecDate,
          cardHeadline: `${data.atlasConcepts.length.toLocaleString('en-US')} vocabulary entries across ${data.atlasSchemes.length} vocabularies`,
          cardSummary: `Compare how Congress, agencies and courts classify the same subject. A term can have several meanings across the ${data.atlasSchemes.length} vocabularies.`,
          comparisonChart: {
            ...base.comparisonChart,
            primarySeriesName: 'Vocabulary entries',
            sourceTable: 'refspec.atlas-concepts',
            title: 'Largest reference lists',
            subtitle: 'Counts include subject terms, codes and other classifications. The same name can appear in more than one list.',
            points: topSchemes.slice(0, 6).map(([scheme, count]) => ({
              label:
                schemeNameMap.get(scheme) ||
                scheme.replace(/^urn:ref:atlas-resource-scheme:/, ''),
              primaryValue: count,
              primaryLabel: `${count.toLocaleString('en-US')} entries`,
            })),
          },
          tables: [
            {
              ...base.tables[0],
              columns: [{ key: 'scheme', label: 'Vocabulary' }, { key: 'branch', label: 'Identifier' }, { key: 'concepts', label: 'Entries' }],
              rows: topSchemes.map(([scheme, count]) => ({
                id: scheme,
                cells: {
                  scheme:
                    schemeNameMap.get(scheme) ||
                    scheme.replace(/^urn:ref:atlas-resource-scheme:/, ''),
                  branch: scheme,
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
          ddkTables: [...sourceTables({
            'spicyentities.entity-lifecycle-events': 'Organization name and status changes',
            'spicyentities.entity-redirects': 'Superseded and current identifiers',
            'spicyentities.organization-crosswalk': 'Organization names and status',
            'spicyentities.witness-appearance-decisions': 'Witness matching decisions',
          }), {
            tableName: 'refspec.identifier-definitions', plainRole: 'Official formats for federal and third-party IDs',
            filterHint: '', parquetUrl: data.identifierDefinitionsUrl,
          }],
          dataSource: 'live',
          releaseId: fed?.releaseShortId || data.entitiesRelease,
          updatedDate: entitiesDate || refspecDate,
          cardHeadline: fed
            ? `${fed.catalogs.length} linked federal archives and ${fed.nodeCount.toLocaleString('en-US')} indexed datasets`
            : `${data.identifierDefinitions.length} identifier formats and ${data.lifecycleEvents.length.toLocaleString('en-US')} status events`,
          cardSummary: fed
            ? `Connects ${fed.nodeCount.toLocaleString('en-US')} datasets across ${fed.catalogs.length} public archives with ${data.lifecycleEvents.length.toLocaleString('en-US')} entity status events and ${data.entityRedirects.length.toLocaleString('en-US')} merged IDs.`
            : `Documents ${data.identifierDefinitions.length} identifier formats, ${data.lifecycleEvents.length.toLocaleString('en-US')} entity status events, and ${data.entityRedirects.length.toLocaleString('en-US')} merged IDs.`,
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
                  label: 'Identifier formats',
                  value: String(data.identifierDefinitions.length),
                  plainNote: `Official formats for federal and third-party identifiers`,
                  stafferNote: 'refspec.identifier-definitions',
                },
              ]
            : base.stats,
          comparisonChart: {
            ...base.comparisonChart,
            primarySeriesName: 'Records',
            title: 'Identity records and archive links',
            subtitle: 'These measures describe different kinds of records and cannot be added together.',
            points: [
              {
                label: 'Witness matching decisions',
                primaryValue: data.witnessDecisions.length,
                primaryLabel: `${data.witnessDecisions.length.toLocaleString('en-US')} decisions`,
              },
              {
                label: 'Recorded Status Changes',
                primaryValue: data.lifecycleEvents.length,
                primaryLabel: `${data.lifecycleEvents.length.toLocaleString('en-US')} events`,
              },
              {
                label: 'Redirected identifiers',
                primaryValue: data.entityRedirects.length,
                primaryLabel: `${data.entityRedirects.length.toLocaleString('en-US')} merged IDs`,
              },
              ...(fed
                ? [
                    {
                      label: 'All dataset relationships',
                      primaryValue: fed.edgeCount,
                      primaryLabel: `${fed.edgeCount.toLocaleString('en-US')} links (${fed.crossCatalogBridgeCount} cross-archive)`,
                    },
                  ]
                : [
                    {
                      label: 'Identifier formats',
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
                    title: 'Datasets in the DDK record graph',
                    subtitle:
                      'Datasets with a published relationship. Some tables have no links and are outside this graph.',
                    scopeNote: 'Each cross-archive link appears in the counts for both archives it connects.',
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
              rows: [...data.lifecycleEvents].sort((a, b) => b.effective_on.localeCompare(a.effective_on)).slice(0, 20).map((ev, idx) => ({
                id: `${ev.event_id || 'lifecycle-ev'}-${idx}`,
                cells: {
                  date: ev.effective_on || 'Recorded',
                  entity: data.orgMetaById.get(ev.entity_id)?.canonicalName ?? data.inactiveNames.get(ev.entity_id) ?? ev.entity_id,
                  event: formatLifecycleEventKind(ev.event_kind),
                  evidence: ev.evidence || 'Federal registry record',
                },
              })),
            },
          ],
        };
      }

      default:
        return null;
    }
  });
  return graphViews.filter((view): view is InsightDashboard => view !== null).map(withCardFigures);
}
