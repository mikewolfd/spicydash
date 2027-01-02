import { TEXT_ONLY_MATCH } from './searchMatching.ts';
import { creditsOf, isPublicRecord, safeRecordTree } from './entities/publicRecords.ts';
/**
 * Live `ddk-search-graph-v2` search engine adapter backed by `https://ddk.spicygov.ai/api/search`.
 *
 * Wired in `src/main.tsx` via `provideSearchEngine()` so Node scripts (`check:search`)
 * stay deterministic offline by default. Normalizes both DDK Viewer envelopes (`results[]`
 * with `locator.primaryKey` and `publication_date`) and raw v2 worker envelopes (`rows[]`),
 * guards multi-catalog merges against single-catalog crowding, pins official-ID/alias/exact
 * static matches ahead of full-text hits, and publishes the local answer while DDK searches.
 */
import { DDK_CATALOG_WEB_URL } from '../config/catalogUrls.ts';
import { RECORD_DEFINITIONS } from '../data/recordDefinitions.ts';
import { ALL_ARCHETYPES } from '../data/archetypeRegistry.ts';
import type {
  LiveSearchMatch,
  MultiCatalogSearchResponse,
  SearchEngine,
} from '../types/entities.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import { isAllowedDdkEndpointUrl } from './api.ts';
import { isPlaceholderEntityKey } from './civicPrimitives.ts';
import { createSearchFanout, type DdkSearchEngineOptions, type LiveBatch, type SearchProgress } from './ddkSearchFanout.ts';
import { isSafeHttpsHref } from './entities/format.ts';
import { isFiniteNumber, isNonNegSafeInt, isPlainRecord, isPosSafeInt } from './entities/transport.ts';
import { fccFilingText, liveCardSubtitle } from './liveCardText.ts';
import {
  cleanCardSnippet,
  humanizeSourceSlug,
  normalizeQuotedQuery,
  stripInternalIndexArtifacts,
} from './searchDisplayHygiene.ts';
import {
  buildOrFallbackPlan,
  buildUnsupportedQueryMessage,
  extractEmbeddedCitations,
  parseStructuredQuery,
  VERIFIED_SEARCH_EXAMPLES,
} from './searchQuery.ts';
import {
  calibratedRank, crossCatalogMirrorKey, mergeSearchMatchesSafely, searchPublicationDay, type DdkSearchRowCandidate,
} from './ddkSearchMerge.ts';
import { normalizeLiveScore } from './searchRanking.ts';
import { SEARCH_COVERAGE_NOTE, siteSearch } from './siteSearch.ts';
export { type DdkSearchEngineOptions, DEFAULT_FAILURE_COOLDOWN_MS, DEFAULT_LIVE_TIMEOUT_MS, DEFAULT_RETRY_DELAY_MS } from './ddkSearchFanout.ts';

export { mergeSearchMatchesSafely, type DdkSearchRowCandidate };

const MIN_QUERY_CHARS = 2;
const DEFAULT_LIVE_LIMIT = 48;
/**
 * Notes that the service adds to every answer about a table it did search: the table has changed since
 * it was indexed, or some of its rows are too long to index whole. Asking again changes neither.
 */
const STANDING_NOTE_RE = /(?:^|:)(?:older_index|long_rows)$/;
/** The service ran out of time in one table. It searched the others in full. */
const CUT_SHORT_RE = /^(.+):not_fully_searched$/;
const DEFAULT_MAX_PER_CATALOG = 18;
const MAX_UNSCORED_FALLBACK_SCORE = 0.05;
const LEGACY_BM25_THRESHOLD = 4;
const MAX_KNOWN_WITHHELD = 4096;

function withheldMatch(ids: Set<string>, match: LiveSearchMatch) {
  if (!ids.size) return false;
  const mirror = crossCatalogMirrorKey(match);
  return ids.has(match.key.toLowerCase()) || (mirror !== null && ids.has(mirror));
}

type SearchCatalog = LiveSearchMatch['catalog'];

interface DatasetRouteSpec {
  archetype: EntityArchetypeId;
  catalog: SearchCatalog;
  coverageLabel: string;
  keyField?: string;
  tableLabel?: string;
  otherCatalog?: SearchCatalog;
}

// These rows do not have dossier keys. Use the record type for its icon only,
// and the catalog's verified table and field filter for navigation.
function tableRoute(
  catalog: SearchCatalog, archetype: EntityArchetypeId, tableLabel: string,
  coverageLabel: string, otherCatalog?: SearchCatalog
): DatasetRouteSpec {
  return { catalog, archetype, tableLabel, coverageLabel, otherCatalog };
}

const ARCHETYPE_BY_ID = new Map(ALL_ARCHETYPES.map((spec) => [spec.id, spec]));

const DATASET_ROUTES: Readonly<Record<string, DatasetRouteSpec>> = {
  congress_bills: { keyField: 'bill_id', archetype: 'bill-diff', catalog: 'spicygov', coverageLabel: 'bill titles' },
  bills: { keyField: 'bill_id', archetype: 'bill-diff', catalog: 'spicygov', otherCatalog: 'congressional-tech', coverageLabel: 'bill titles' },
  scdb_cases: { archetype: 'court-case', catalog: 'spicygov', coverageLabel: 'court cases' },
  court_cases: { archetype: 'court-case', catalog: 'spicygov', coverageLabel: 'court cases' },
  hearing_transcripts: { keyField: 'package_id', archetype: 'hearing-video', catalog: 'spicygov', coverageLabel: 'hearings' },
  hearings: { archetype: 'hearing-video', catalog: 'congressional-tech', coverageLabel: 'hearings' },
  meetings: { archetype: 'hearing-video', catalog: 'congressional-tech', coverageLabel: 'hearings' },
  oira_reviews: { archetype: 'federal-rule', catalog: 'spicygov', coverageLabel: 'federal rules' },
  federal_register: { keyField: 'document_number', archetype: 'federal-rule', catalog: 'spicyregs', coverageLabel: 'federal rules' },
  executive_order_observations: { archetype: 'executive-order', catalog: 'spicygov', coverageLabel: 'executive orders' },
  executive_orders: { archetype: 'executive-order', catalog: 'spicygov', coverageLabel: 'executive orders' },
  members: { archetype: 'member-of-congress', catalog: 'congressional-tech', coverageLabel: 'entities' },
  committees: { archetype: 'congressional-committee', catalog: 'congressional-tech', coverageLabel: 'entities' },
  fjc_judges: { keyField: 'nid', archetype: 'federal-judge', catalog: 'spicygov', coverageLabel: 'entities' },
  entities: { archetype: 'corporate-family', catalog: 'spicyentities', coverageLabel: 'entities' },
  organizations: tableRoute('spicyentities', 'corporate-family', 'Organization', 'organizations', 'congressional-tech'),
  people: tableRoute('spicyentities', 'lobbyist-witness', 'Person', 'people', 'congressional-tech'),
  witnesses: tableRoute('congressional-tech', 'lobbyist-witness', 'Hearing witness', 'hearing witnesses'),
  agency_registry_organizations: { archetype: 'federal-agency', catalog: 'refspec', coverageLabel: 'entities' },
  agency_projection: { archetype: 'federal-agency', catalog: 'refspec', coverageLabel: 'entities' },
  usc_popular_names: { archetype: 'popular-act', catalog: 'refspec', coverageLabel: 'named laws' },
  popular_acts: { archetype: 'popular-act', catalog: 'refspec', coverageLabel: 'named laws' },
  atlas_concepts: { archetype: 'atlas-concept', catalog: 'refspec', coverageLabel: 'policy topics' },
  gao_reports: { keyField: 'report_id', archetype: 'gao-report', catalog: 'spicygov', coverageLabel: 'GAO reports' },
  crs_reports: { keyField: 'report_id', archetype: 'crs-report', catalog: 'spicygov', coverageLabel: 'CRS reports' },
  cbo_cost_estimates: tableRoute('spicygov', 'bill-diff', 'CBO cost estimate', 'CBO cost estimates'),
  cbo_estimate_cards: tableRoute('spicygov', 'bill-diff', 'CBO estimate card', 'CBO estimate cards'),
  cbo_ten_year_budget: tableRoute('spicygov', 'gao-report', 'CBO ten-year budget outlook', 'CBO budget outlooks'),
  dockets: { archetype: 'docket', catalog: 'spicyregs', coverageLabel: 'rulemaking dockets' },
  fara_foreign_principals: tableRoute('spicygov', 'foreign-principal', 'Foreign client', 'foreign clients'),
  fec_committees: { archetype: 'pac-committee', catalog: 'spicygov', coverageLabel: 'political committees' },
  irs527_form8871: tableRoute('spicygov', 'nonprofit-527', 'Political organization notice', 'nonprofits'),
  nonprofits: { archetype: 'nonprofit', catalog: 'spicygov', coverageLabel: 'nonprofits' },
  roll_call_votes: { keyField: 'vote_id', archetype: 'roll-call-vote', catalog: 'spicygov', coverageLabel: 'votes' },
  nominations: { keyField: 'nomination_id', archetype: 'nomination', catalog: 'spicygov', otherCatalog: 'congressional-tech', coverageLabel: 'nominations' },
  amendments: { keyField: 'amendment_id', archetype: 'amendment', catalog: 'spicygov', coverageLabel: 'amendments' },
  fcc_proceedings: { archetype: 'fcc-proceeding', catalog: 'spicygov', coverageLabel: 'FCC proceedings' },
  gao_decisions: { keyField: 'decision_number', archetype: 'gao-decision', catalog: 'spicygov', coverageLabel: 'GAO decisions' },
  grant_opportunities: { archetype: 'grant-opportunity', catalog: 'spicygov', coverageLabel: 'grants' },
  cfr_parts: tableRoute('refspec', 'cfr-part', 'Part of the federal rule book', 'CFR parts'),
  sanctions: { archetype: 'sanction', catalog: 'spicygov', coverageLabel: 'sanctions' },
  agency_lawsuits: { archetype: 'agency-lawsuit', catalog: 'spicygov', coverageLabel: 'lawsuits' },

  documents: tableRoute('spicygov', 'docket', 'Rulemaking document', 'rulemaking documents', 'spicyregs'),
  federal_register_documents: tableRoute('spicygov', 'federal-rule', 'Federal Register document', 'Federal Register documents', 'spicyregs'),
  federal_register_document_bodies: tableRoute('spicygov', 'federal-rule', 'Federal Register text', 'Federal Register documents'),
  proceedings: tableRoute('spicygov', 'docket', 'Rulemaking', 'rulemaking documents'),
  cfr_sections: tableRoute('spicygov', 'cfr-part', 'Code of Federal Regulations section', 'regulations', 'spicyregs'),
  state_comments: tableRoute('spicyregs', 'docket', 'State rule comment', 'public comments'),
  fcc_filings: tableRoute('spicyregs', 'fcc-proceeding', 'FCC filing', 'FCC filings', 'spicygov'),
  unified_agenda: tableRoute('spicyregs', 'federal-rule', 'Planned rule', 'federal rules', 'spicygov'),
  oira_meetings: tableRoute('spicyregs', 'federal-rule', 'Rule review meeting', 'federal rules', 'spicygov'),
  court_opinions: tableRoute('spicygov', 'court-case', 'Court opinion', 'court opinions'),
  court_parentheticals: tableRoute('spicygov', 'court-case', 'Court citation', 'court opinions'),
  courtlistener_bankruptcy_dockets: tableRoute('spicygov', 'agency-lawsuit', 'Bankruptcy docket', 'bankruptcy dockets'),
  sam_entities: tableRoute('spicygov', 'corporate-family', 'Federal contractor registration', 'contractor registrations', 'spicyregs'),
  usaspending_recipients: tableRoute('spicygov', 'corporate-family', 'Federal award recipient', 'federal awards', 'spicyregs'),
  lobbying_activities: tableRoute('spicygov', 'lobbyist-witness', 'Lobbying activity', 'lobbying'),
  lobbying_activity_lobbyists: tableRoute('spicygov', 'lobbyist-witness', 'Lobbyist on a filing', 'lobbying'),
  lobbying_clients: tableRoute('spicygov', 'corporate-family', 'Lobbying client', 'lobbying'),
  lobbying_filings: tableRoute('spicygov', 'lobbyist-witness', 'Lobbying filing', 'lobbying', 'spicyregs'),
  house_disbursements: tableRoute('spicygov', 'member-of-congress', 'House payment', 'House spending'),
  bill_publisher_summaries: tableRoute('spicygov', 'bill-diff', 'Bill summary', 'bill text'),
  bill_sections: tableRoute('spicygov', 'bill-diff', 'Bill section', 'bill text'),
  law_sections: tableRoute('spicygov', 'usc-section', 'Law section', 'laws'),
  statute_compilation_sections: tableRoute('spicygov', 'usc-section', 'Statute section', 'laws'),
  scorecard_metrics: tableRoute('spicygov', 'roll-call-vote', 'Congressional scorecard', 'voting records'),
  fec_receipts: tableRoute('spicygov', 'pac-committee', 'Campaign receipt', 'campaign finance'),
  fec_disbursements: tableRoute('spicygov', 'pac-committee', 'Campaign payment', 'campaign finance'),
  irs527_related_entities: tableRoute('spicygov', 'nonprofit-527', 'Related political organization', 'campaign finance'),
  irs990_grants: tableRoute('spicygov', 'nonprofit', 'Nonprofit grant', 'grants'),
  identifier_definitions: tableRoute('refspec', 'atlas-concept', 'Identifier definition', 'official numbers'),

  timeseries: tableRoute('eavs-clc', 'place-district', 'Election administration survey', 'election surveys'),
  eavs_geo_bridge: tableRoute('eavs-clc', 'place-district', 'Local election office', 'election offices'),
  dim_state: tableRoute('eavs-clc', 'place-district', 'State or territory', 'election districts'),
  dim_county_2020: tableRoute('eavs-clc', 'place-district', 'County in 2020', 'election districts'),
  dim_county_2022: tableRoute('eavs-clc', 'place-district', 'County in 2022', 'election districts'),
  dim_cd_119: tableRoute('eavs-clc', 'place-district', 'Congressional district', 'election districts'),
  verified_voting_2024: tableRoute('eavs-clc', 'place-district', 'Voting equipment', 'voting equipment'),
  verified_voting_audit_recount_laws: tableRoute('eavs-clc', 'popular-act', 'Audit and recount law', 'election laws'),
  law_in_force_events: tableRoute('eavs-clc', 'popular-act', 'Voting law change', 'election laws'),
  law_in_force_elections: tableRoute('eavs-clc', 'popular-act', 'Election Day law', 'election laws'),
  purcell_litigation_cases: tableRoute('eavs-clc', 'court-case', 'Election lawsuit', 'election lawsuits'),
  courtlistener_purcell_citations: tableRoute('eavs-clc', 'court-case', 'Voting rights citation', 'election lawsuits'),
  scotus_shadow_docket_elections: tableRoute('eavs-clc', 'court-case', 'Emergency election case', 'election lawsuits'),
  irs_990_funder_filings_summary: tableRoute('eavs-clc', 'nonprofit', 'Election funder filing', 'election grants'),
  irs_990_election_grants_2021_2025: tableRoute('eavs-clc', 'grant-opportunity', 'Election grant', 'election grants'),
  usps_fast_facility_routing_2026: tableRoute('eavs-clc', 'place-district', 'Mail processing plant', 'mail routing'),
};

const VALID_CATALOGS: ReadonlySet<string> = new Set([
  'spicygov',
  'spicyentities',
  'refspec',
  'congressional-tech',
  'spicyregs',
  'eavs-clc',
  'curated',
]);

export const isAllowedSearchEndpointUrl = isAllowedDdkEndpointUrl;

export function normalizeDdkCatalogName(raw: unknown): SearchCatalog | undefined {
  if (typeof raw !== 'string') return undefined;
  if (raw === 'urn:spicy-regs:catalog:public') return 'spicygov';
  if (raw === 'urn:ddk:catalog:civictechdc-spicy-regs') return 'spicyregs';
  const low = raw.trim().toLowerCase().replace(/^urn:([^:]+):.*$/, '$1');
  if (low === 'spicy-regs') return 'spicyregs';
  return VALID_CATALOGS.has(low) ? (low as SearchCatalog) : undefined;
}

function resolveEntityArchetype(dataset: string, key: string): DatasetRouteSpec | null {
  const norm = dataset.trim().toLowerCase().replaceAll('-', '_');
  if (!Object.hasOwn(DATASET_ROUTES, norm)) return null;
  const route = DATASET_ROUTES[norm];
  if (norm === 'entities') {
    if (key.startsWith('person:') || key.startsWith('ref_person:')) {
      return { archetype: 'executive-official', catalog: 'spicyentities', coverageLabel: 'entities' };
    }
    if (key.startsWith('gov_unit:')) {
      return { archetype: 'federal-agency', catalog: 'spicyentities', coverageLabel: 'entities' };
    }
  }
  return route;
}

function joinKeyParts(parts: readonly unknown[]): string {
  // A missing secondary value (for example, a SAM EFT indicator) is legitimate.
  // Never turn a placeholder identity into an apparently valid key by appending a date.
  if (isPlaceholderEntityKey(parts[0]) || parts.some((part) =>
    typeof part === 'string' && part.trim() && !/^0+$/.test(part) && isPlaceholderEntityKey(part))) return '';
  return parts
    .filter((part): part is string | number => typeof part === 'string' || typeof part === 'number')
    .map((part) => String(part).trim())
    .filter(Boolean)
    .join('::');
}

function extractKeyText(row: Record<string, unknown>, locator: Record<string, unknown> | null, dataset: string): string {
  if (locator && isPlainRecord(locator.primaryKey)) {
    const pk = locator.primaryKey;
    if (/^cfr[-_]parts$/i.test(dataset) && 'cfr_title' in pk && 'cfr_part' in pk) {
      return joinKeyParts([pk.cfr_title, pk.cfr_part]);
    }
    return joinKeyParts(Object.values(pk));
  }
  if (/^crs[-_]reports$/i.test(dataset)) {
    const report = row.report_id ?? (isPlainRecord(row.metadata) ? row.metadata.report_id : undefined);
    if (report !== undefined) return joinKeyParts([report]);
  }
  if (Array.isArray(row.key)) return joinKeyParts(row.key);
  if (typeof row.key === 'string') return row.key.trim();
  if (typeof row.record_id === 'string' && row.record_id.trim()) return row.record_id.trim();
  if (typeof row.id === 'string' && row.id.trim()) return row.id.trim();
  return '';
}

/** Keep the typed key for graph lookups even when the profile uses only its first column. */
function graphKeyOf(row: Record<string, unknown>, locator: Record<string, unknown> | null) {
  const parts = isPlainRecord(locator?.primaryKey) ? Object.values(locator.primaryKey) : row.key;
  if (!Array.isArray(parts) || !parts.length) return undefined;
  return parts.every((value): value is string | number => typeof value === 'string' || Number.isSafeInteger(value))
    ? parts : undefined;
}

const LOCAL_RULE_PAGE_START_DAY = '2021-01-01';
const FR_DOC_NUMBER_RE = /^(?:[A-Z]\d-)?\d{4}-\d{1,5}$/i;

function needsTable(route: DatasetRouteSpec, key: string): boolean {
  if (route.tableLabel || (route.keyField && key.includes('::'))) return true;
  const { archetype } = route;
  return (archetype === 'nomination' || archetype === 'gao-decision' || archetype === 'amendment') &&
    !RECORD_DEFINITIONS[archetype].keyShape.test(key);
}

/** Pre-2021 Federal Register rules have no local dossier page — route directly to FederalRegister.gov. */
function pre2021FederalRegisterUrl(dataset: string, key: string, pubDate: string | undefined): string | null {
  if (!/^federal[-_]register$/i.test(dataset) || !FR_DOC_NUMBER_RE.test(key)) return null;
  if (!pubDate || !/^\d{4}-\d{2}-\d{2}/.test(pubDate)) {
    // Document numbers start with the publication year (e.g. "2016-01448").
    const docYear = Number(/^(\d{4})-/.exec(key)?.[1] ?? 0);
    if (docYear > 0 && docYear < 2021) return `https://www.federalregister.gov/d/${encodeURIComponent(key)}`;
    return null;
  }
  return pubDate.slice(0, 10) < LOCAL_RULE_PAGE_START_DAY
    ? `https://www.federalregister.gov/d/${encodeURIComponent(key)}`
    : null;
}

/** Match the DDK viewer's /table links. A filter on one field can return several related rows. */
function tableUrl(catalog: SearchCatalog, dataset: string, primaryKey: unknown): string {
  const url = new URL('table', DDK_CATALOG_WEB_URL);
  url.searchParams.set('catalog', catalog);
  url.searchParams.set('dataset', dataset.trim().toLowerCase().replaceAll('_', '-'));
  if (isPlainRecord(primaryKey)) {
    const field = Object.hasOwn(primaryKey, 'comment_id') ? 'comment_id'
      : Object.hasOwn(primaryKey, 'citation') ? 'citation' : Object.keys(primaryKey)[0];
    if (typeof field === 'string' && /^[a-z][a-z0-9_]*$/i.test(field)) {
      const value = primaryKey[field];
      const filter = typeof value === 'string' ? value.trim() : Number.isSafeInteger(value) ? String(value) : '';
      if (filter) {
        url.searchParams.set('find', field);
        url.searchParams.set('is', filter);
      }
    }
  }
  return url.href;
}

function trimmedSearchText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function extractSnippetText(row: Record<string, unknown>): string {
  return trimmedSearchText(row.subtitle) || trimmedSearchText(row.excerpt) ||
    trimmedSearchText(isPlainRecord(row.snippet) ? row.snippet.text : row.snippet);
}

function cardDates(row: Record<string, unknown>, crsUpdate: unknown) {
  // Older workers supplied only date. A typed update or currency date must never
  // become the publication day used by the recency ranking.
  const dateKind = trimmedSearchText(row.dateKind);
  const kind = dateKind.toLowerCase().replace(/[-_ ]/g, '');
  const legacy = trimmedSearchText(row.date);
  const update = trimmedSearchText(row.updatedAt) || trimmedSearchText(crsUpdate) ||
    (/^(?:updated|updatedat|update|updatedate)$/.test(kind) ? legacy : '');
  const asOf = trimmedSearchText(row.asOfDate) || (/^(?:asof|asofdate|currency)$/.test(kind) ? legacy : '');
  const updatedAt = searchPublicationDay(update);
  const asOfDate = searchPublicationDay(asOf);
  const legacyDay = searchPublicationDay(legacy);
  const publicationKind = /^(?:published|publication|publicationdate)$/.test(kind);
  const untypedPublication = !kind && legacyDay !== updatedAt && legacyDay !== asOfDate;
  const date = searchPublicationDay(trimmedSearchText(row.publication_date)) ??
    (publicationKind || untypedPublication ? legacyDay : undefined);
  return {
    ...(date && { date }),
    ...(updatedAt && { updatedAt }),
    ...(asOfDate && { asOfDate }),
    ...(dateKind && { dateKind }),
  };
}

function extractDatasetName(row: Record<string, unknown>, locator: Record<string, unknown> | null): string {
  if (typeof locator?.dataset === 'string') return locator.dataset;
  if (typeof row.dataset === 'string') return row.dataset;
  if (typeof row.collection === 'string') return row.collection;
  return '';
}

function parseFiniteScore(raw: unknown): number | undefined {
  const num = typeof raw === 'string' && raw.trim() ? Number(raw) : raw;
  return isFiniteNumber(num) ? num : undefined;
}

function parseCalibratedRank(raw: unknown) {
  return isPlainRecord(raw) && raw.scoreScale === 'calibrated_v1' ? calibratedRank(raw) : undefined;
}

function parseGroupCollapseMeta(row: Record<string, unknown>) {
  const groupId = typeof row.groupId === 'string' ? row.groupId.trim()
    : isNonNegSafeInt(row.groupId) ? String(row.groupId) : undefined;
  const groupSize = isPosSafeInt(row.groupSize) ? row.groupSize : undefined;
  const collapsedCount = isNonNegSafeInt(row.collapsedCount) ? row.collapsedCount : undefined;
  const duplicateCount = collapsedCount ?? (isNonNegSafeInt(row.duplicateCount) ? row.duplicateCount
    : groupSize ? groupSize - 1 : undefined);
  return {
    ...(groupId && { groupId }),
    ...(groupSize && { groupSize }),
    ...(collapsedCount !== undefined && { collapsedCount }),
    ...(duplicateCount !== undefined && { duplicateCount }),
    ...(typeof row.collapsedCountIsLowerBound === 'boolean' && {
      collapsedCountIsLowerBound: row.collapsedCountIsLowerBound,
    }),
  };
}

function findMaxExplicitScoreByCatalog(
  rawList: readonly unknown[],
  publicResponse: boolean,
  topCatalog: SearchCatalog | undefined,
  fallbackCatalog: SearchCatalog | undefined
): Map<SearchCatalog, number> {
  const maxByCatalog = new Map<SearchCatalog, number>();
  if (!publicResponse) return maxByCatalog;
  for (const row of rawList) {
    if (!isPlainRecord(row) || parseCalibratedRank(row.rank) || !safeRecordTree(row)) continue;
    const locator = isPlainRecord(row.locator) ? row.locator : null;
    const dataset = extractDatasetName(row, locator);
    const rawKey = extractKeyText(row, locator, dataset);
    if (!dataset || !rawKey || isPlaceholderEntityKey(rawKey)) continue;
    const route = resolveEntityArchetype(dataset, rawKey);
    if (!route) continue;
    const source = locator?.catalogId ?? row.catalog ?? row.catalogId;
    const catalog = source === undefined ? topCatalog ?? fallbackCatalog ?? route.catalog : normalizeDdkCatalogName(source);
    const score = parseFiniteScore(row.score);
    if (catalog && score !== undefined) {
      maxByCatalog.set(catalog, Math.max(maxByCatalog.get(catalog) ?? 0, score));
    }
  }
  return maxByCatalog;
}

function normalizeCandidateScore(
  explicitScore: number | undefined,
  index: number,
  total: number,
  isLegacyBm25: boolean
): { rawScore: number; liveScore?: number } {
  if (explicitScore === undefined) {
    // Unscored rows sit strictly below scored BM25 hits in [0, 0.05].
    return { rawScore: MAX_UNSCORED_FALLBACK_SCORE * Math.max(0, 1 - index / Math.max(total, 1)) };
  }
  const liveScore = isLegacyBm25
    ? explicitScore <= 0
      ? 0
      : (3 * explicitScore) / (explicitScore + 12)
    : normalizeLiveScore(explicitScore);
  return { rawScore: explicitScore, liveScore };
}

function resolveCardLinkMeta(
  catalog: SearchCatalog,
  dataset: string,
  primaryKey: unknown,
  useTable: boolean,
  pre2021Url: string | null,
  sourceUrl: string
): { externalUrl?: string; externalLabel?: string } {
  if (pre2021Url) {
    return {
      externalUrl: isSafeHttpsHref(sourceUrl) ? sourceUrl : pre2021Url,
      externalLabel: 'Read on FederalRegister.gov',
    };
  }
  if (useTable) {
    return {
      externalUrl: tableUrl(catalog, dataset, primaryKey),
      externalLabel: 'Open source table',
    };
  }
  return {};
}

/**
 * Turns a DDK `/api/search` response (Viewer `results[]` with `locator.primaryKey` and
 * `publication_date`, or raw worker `rows[]`) into deduplicated, route-verified match candidates.
 */
export function normalizeDdkSearchResponse(
  payload: unknown,
  fallbackCatalog?: SearchCatalog
): LiveBatch {
  if (!isPlainRecord(payload) || (!Array.isArray(payload.results) && !Array.isArray(payload.rows))) {
    return { candidates: [], coverageLabels: [], degraded: true };
  }
  const rawList = Array.isArray(payload.results)
    ? payload.results
    : Array.isArray(payload.rows)
      ? payload.rows
      : [];
  const { filteredWithheld: _omitted, ...response } = payload;
  const publicResponse = isPublicRecord(response);
  const topCatalog = normalizeDdkCatalogName(payload.catalog ?? payload.catalogId);
  const reasons = (Array.isArray(payload.skippedCatalogs) ? payload.skippedCatalogs : [])
    .map((entry) => (isPlainRecord(entry) && typeof entry.reason === 'string' ? entry.reason : ''))
    .filter((reason) => !STANDING_NOTE_RE.test(reason));
  const degraded = Boolean(payload.degraded || payload.unread || reasons.length);
  const cutShort = reasons.map((reason) => CUT_SHORT_RE.exec(reason)?.[1]);
  const unfinishedTables = !payload.unread && cutShort.length > 0 && cutShort.every((name) => name !== undefined)
    ? [...new Set(cutShort)] : undefined;
  const candidates: DdkSearchRowCandidate[] = [];
  const withheld = new Set<string>();
  const maxExplicitScoreByCatalog = findMaxExplicitScoreByCatalog(rawList, publicResponse, topCatalog, fallbackCatalog);

  for (let i = 0; i < rawList.length; i++) {
    const row = rawList[i];
    if (!isPlainRecord(row)) continue;
    const locator = isPlainRecord(row.locator) ? row.locator : null;
    const dataset = extractDatasetName(row, locator);
    const rawKey = extractKeyText(row, locator, dataset);
    if (!dataset || !rawKey || isPlaceholderEntityKey(rawKey)) continue;
    const route = resolveEntityArchetype(dataset, rawKey);
    // Versioned tables can have several key fields while the dossier takes just the stable ID.
    const key = route?.keyField && isPlainRecord(locator?.primaryKey) && Object.hasOwn(locator.primaryKey, route.keyField)
      ? joinKeyParts([locator.primaryKey[route.keyField]]) : rawKey;
    if (!key) continue;
    const source = locator?.catalogId ?? row.catalog ?? row.catalogId;
    const catalog = source === undefined ? topCatalog ?? fallbackCatalog ?? route?.catalog : normalizeDdkCatalogName(source);
    if (!publicResponse || !safeRecordTree(row)) {
      withheld.add(key.toLowerCase());
      const mirror = catalog && crossCatalogMirrorKey({ catalog, dataset, key });
      if (mirror) withheld.add(mirror);
      continue;
    }
    if (!route || !catalog) continue;
    const spec = ARCHETYPE_BY_ID.get(route.archetype);
    if (!spec) continue;

    const storedTitle = stripInternalIndexArtifacts(trimmedSearchText(row.title) || trimmedSearchText(row.name));
    if (!storedTitle) continue;

    const crsUpdate = route.archetype === 'crs-report' && isPlainRecord(locator?.primaryKey)
      ? locator.primaryKey.update_date : undefined;
    const dates = cardDates(row, crsUpdate);
    const stage = humanizeSourceSlug(stripInternalIndexArtifacts(trimmedSearchText(row.stage)));
    const agency = stripInternalIndexArtifacts(trimmedSearchText(row.agency));
    const excerpt = cleanCardSnippet(trimmedSearchText(row.excerpt));
    const sourceUrl = trimmedSearchText(row.source_url);
    const useTable = needsTable(route, key);
    if (useTable && catalog !== route.catalog && catalog !== route.otherCatalog) continue;
    const pre2021Url = pre2021FederalRegisterUrl(dataset, key, dates.date);
    const label = route.tableLabel ?? spec.label;
    const isLegacyBm25 = (maxExplicitScoreByCatalog.get(catalog) ?? 0) > LEGACY_BM25_THRESHOLD;
    const calibrated = parseCalibratedRank(row.rank);
    const { rawScore, liveScore } = calibrated
      ? { rawScore: calibrated.score, liveScore: calibrated.effectiveScore }
      : normalizeCandidateScore(parseFiniteScore(row.score), i, rawList.length, isLegacyBm25);
    const storedText = extractSnippetText(row);
    const isFccNumber = /^fcc[-_]filings$/i.test(dataset) && /^\d+$/.test(storedTitle);
    const { title, text } = isFccNumber ? fccFilingText(storedText, storedTitle) : { title: storedTitle, text: storedText };
    const detail = text === excerpt ? '' : liveCardSubtitle(text, title, '', '');
    const subtitle = [dates.date && `Published ${dates.date}`, detail].filter(Boolean).join(' · ') || excerpt || label;
    const matchReason =
      isPlainRecord(row.snippet) && typeof row.snippet.text === 'string'
        ? TEXT_ONLY_MATCH
        : undefined;

    const credits = creditsOf(row, payload.attr_groups);
    const graphKey = graphKeyOf(row, locator);
    const { externalUrl, externalLabel } = resolveCardLinkMeta(
      catalog,
      dataset,
      locator?.primaryKey,
      useTable,
      pre2021Url,
      sourceUrl
    );
    candidates.push({
      score: rawScore,
      coverageLabel: route.coverageLabel,
      ...(row.recencyPolicy === 'none' || payload.recencyPolicy === 'none' ? { recencyPolicy: 'none' } : {}),
      match: {
        key,
        archetype: spec.id,
        archetypeLabel: label,
        ...(externalUrl && { externalUrl, externalLabel }),
        engineGroup: spec.engineGroup,
        title,
        subtitle,
        ...dates,
        ...(stage && { stage }),
        ...(agency && { agency }),
        ...(excerpt && { excerpt }),
        ...(isSafeHttpsHref(sourceUrl) && { sourceUrl }),
        ...(graphKey && { graphKey }),
        catalog,
        dataset: dataset.trim().toLowerCase().replaceAll('_', '-'),
        ...(matchReason && { matchReason }),
        ...parseGroupCollapseMeta(row),
        ...(credits.length && { credits }),
        rank: {
          listPlace: i,
          ...(calibrated && { calibrated }),
          ...(liveScore !== undefined && { liveScore }),
        },
      },
    });
  }

  const visible = candidates.filter(({ match }) => !withheldMatch(withheld, match));
  return { candidates: visible, coverageLabels: [...new Set(visible.map((item) => item.coverageLabel))], degraded,
    ...(unfinishedTables && { unfinishedTables }),
    ...(withheld.size && { withheld }) };
}

/** Builds a plain-English coverage line describing which live record kinds answered. */
export function buildLiveCoverageNote(coverageLabels: readonly string[], degraded: boolean): string {
  const ordered = ['bill titles', 'court cases', 'hearings', 'entities', 'federal rules', 'named laws'];
  const extra = coverageLabels.filter((label) => !ordered.includes(label)).sort();
  const included = [...ordered.filter((label) => coverageLabels.includes(label)), ...extra];
  if (included.length === 0) return SEARCH_COVERAGE_NOTE;
  const types = included.length > 5
    ? [...included.slice(0, 4), `${included.length - 4} other record types`] : included;
  const list = types.length === 1 ? types[0] : `${types.slice(0, -1).join(', ')} and ${types.at(-1)}`;
  const partial = degraded ? ' Some sources answered only in part.' : '';
  return `Live search included ${list}.${partial}`;
}

export function createDdkSearchEngine(options: DdkSearchEngineOptions = {}): SearchEngine {
  const limit = options.limit ?? DEFAULT_LIVE_LIMIT;
  const maxPerCatalog = Math.max(1, Math.min(20, options.maxPerCatalog ?? DEFAULT_MAX_PER_CATALOG));
  const fallback = options.fallback ?? siteSearch;
  const knownWithheld = new Set<string>();
  const isMatchVisible = (match: LiveSearchMatch) => !withheldMatch(knownWithheld, match) &&
    !match.groupedSamRegistrations?.some((item) => withheldMatch(knownWithheld, item));

  function rememberWithheld(ids?: Set<string>) {
    if (!ids) return;
    for (const id of ids) {
      knownWithheld.delete(id);
      knownWithheld.add(id);
      if (knownWithheld.size > MAX_KNOWN_WITHHELD) knownWithheld.delete(knownWithheld.values().next().value!);
    }
  }

  const fanout = createSearchFanout(options, normalizeDdkSearchResponse, rememberWithheld);

  function combine(query: string, fallbackResult: MultiCatalogSearchResponse, progress?: SearchProgress) {
    const matches = fallbackResult.matches.filter((match) => safeRecordTree(match) && isMatchVisible(match));
    const local = { ...fallbackResult, matches };
    if (!progress) return local;
    const { batches, pendingCatalogs, catalogStatus } = progress;
    const pending = pendingCatalogs.length > 0;
    // The optional title index adds hits. Only a missing primary source limits coverage.
    const incomplete = Object.entries(catalogStatus).filter(([id, state]) =>
      id !== 'all-titles' && state !== 'complete' && state !== 'pending');
    const degraded = incomplete.length > 0;
    const partialTables = batches.filter((batch) => batch.degraded);
    if (degraded && incomplete.every(([, state]) => state === 'partial') &&
        partialTables.every((batch) => batch.unfinishedTables)) {
      local.unfinishedTables = [...new Set(partialTables.flatMap((batch) => batch.unfinishedTables ?? []))];
    }
    if (degraded) local.degraded = true;
    local.pendingCatalogs = pendingCatalogs;
    local.catalogStatus = catalogStatus;
    local.livePending = pending;
    const candidates = batches.flatMap((batch) => batch.candidates).filter(({ match }) => isMatchVisible(match));
    if (!candidates.length) return local;
    local.matches = mergeSearchMatchesSafely(matches, candidates, { limit, maxPerCatalog, query });
    if (local.matches.length >= limit) local.windowFull = true;
    local.query = query;
    if (!local.correction && !local.nameAnswers?.length) {
      local.aliasNote = buildLiveCoverageNote([...new Set(candidates.map((item) => item.coverageLabel))], degraded && !pending);
    }
    local.suggestedExamples ??= [...VERIFIED_SEARCH_EXAMPLES];
    return local;
  }

  return {
    isMatchVisible,
    async search(rawQuery, options): Promise<MultiCatalogSearchResponse> {
      const { exact, onLocal, signal } = options;
      signal?.throwIfAborted();
      const query = normalizeQuotedQuery(rawQuery.trim());
      const eligible = query.length >= MIN_QUERY_CHARS && !buildUnsupportedQueryMessage(parseStructuredQuery(query));
      const embedded = extractEmbeddedCitations(query);
      const isCompoundQuery = embedded.allIds.length > 0 && query.split(/\s+/).length >= 2;
      let local: MultiCatalogSearchResponse | undefined;
      let progress: SearchProgress | undefined;
      function preview() {
        if (!onLocal || !progress || signal?.aborted) return;
        if (local && progress.pendingCatalogs.length) onLocal(combine(query, local, progress));
        // A cold local name file must not hold back the shared title index.
        if (!local && progress.batches.some((batch) => batch.candidates.length)) {
          const live = combine(query, { query, matches: [], topics: [], dashboards: [] }, progress);
          if (live.matches.length) onLocal({ ...live, livePending: true });
        }
      }
      const [answer] = await Promise.all([
        fallback.search(query, { exact, signal }).then((result) => {
          local = result;
          preview();
          return result;
        }),
        eligible && fanout(query, maxPerCatalog, options, (update) => {
          progress = update;
          preview();
        }),
      ]);
      signal?.throwIfAborted();
      const combined = combine(query, answer, progress);
      const queryWordCount = query.split(/\s+/).filter(Boolean).length;
      if (combined.matches.length > 0 || !eligible || exact || queryWordCount < 3) return combined;

      // Single bounded OR-fallback when a multi-term or compound citation query collapses to zero hits.
      const fallbackPlan = buildOrFallbackPlan(query);
      if (!fallbackPlan) return combined;
      const fallbackQuery = fallbackPlan.fallbackQuery;
      void isCompoundQuery;
      let fbProgress: SearchProgress | undefined;
      const [fbLocal] = await Promise.all([
        fallback.search(fallbackQuery, { exact: false, signal }),
        fanout(fallbackQuery, maxPerCatalog, { ...options, exact: false }, (update) => {
          fbProgress = update;
        }),
      ]);
      signal?.throwIfAborted();
      const fbCombined = combine(fallbackQuery, fbLocal, fbProgress);
      if (fbCombined.matches.length === 0) return combined;
      return {
        ...fbCombined,
        query,
        fallbackNotice: {
          keptTerms: fallbackPlan.keptTerms,
          droppedTerms: fallbackPlan.droppedTerms,
          fallbackQuery,
        },
      };
    },
  };
}

export const ddkSearchEngine: SearchEngine = createDdkSearchEngine();
