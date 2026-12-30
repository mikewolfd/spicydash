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
import { DDK_CATALOG_WEB_URL, DDK_SEARCH_API_URL } from '../config/catalogUrls.ts';
import { RECORD_DEFINITIONS } from '../data/recordDefinitions.ts';
import { ALL_ARCHETYPES } from '../data/archetypeRegistry.ts';
import type {
  LiveSearchMatch,
  MultiCatalogSearchResponse,
  SearchEngine,
} from '../types/entities.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import { isAllowedDdkEndpointUrl, readBoundedJson, strictBrowserFetch } from './api.ts';
import { isPlaceholderEntityKey } from './civicPrimitives.ts';
import { discardBody } from './ddkFetch.ts';
import { isPlainRecord } from './entities/transport.ts';
import { fccFilingText, liveCardSubtitle } from './liveCardText.ts';
import {
  buildUnsupportedQueryMessage,
  normalizeAliasKey,
  parseStructuredQuery,
  VERIFIED_SEARCH_EXAMPLES,
} from './searchQuery.ts';
import {
  normalizeLiveScore,
  searchRecordKey,
  toPublicSearchMatch,
  type RankableSearchMatch,
} from './searchRanking.ts';
import { SEARCH_COVERAGE_NOTE, siteSearch } from './siteSearch.ts';
import { TtlCache } from './ttlCache.ts';

const MIN_QUERY_CHARS = 2;
const DEFAULT_LIVE_LIMIT = 48;
/** The six-catalog request can take over 12 seconds. Local suggestions never wait for this deadline. */
export const DEFAULT_LIVE_TIMEOUT_MS = 15_000;
export const DEFAULT_FAILURE_COOLDOWN_MS = 10_000;
/** The service answers 503 for a moment under load, so ask once more before giving up on it. */
export const DEFAULT_RETRY_DELAY_MS = 1_000;
const BRIEF_OUTAGE = new Set([500, 502, 503]);
/**
 * Notes that the service adds to every answer about a table it did search: the table has changed since
 * it was indexed, or some of its rows are too long to index whole. Asking again changes neither.
 */
const STANDING_NOTE_RE = /(?:^|:)(?:older_index|long_rows)$/;
/** The service ran out of time in one table. It searched the others in full. */
const CUT_SHORT_RE = /^(.+):not_fully_searched$/;
const DEFAULT_MAX_PER_CATALOG = 18;
const REPEAT_TITLE_DAMPING = [1, 0.58, 0.38, 0.25] as const;
const OVERLAPPING_CATALOG_PAIR: ReadonlySet<string> = new Set(['spicygov', 'spicyregs']);
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const LIVE_CACHE_TTL_MS = 60 * 1000;
const LIVE_CACHE_MAX_ENTRIES = 64;
const MAX_KNOWN_WITHHELD = 4096;
const CORPORATE_SUFFIX_RE = /\s+(?:inc|incorporated|corp|corporation|llc|llp|co|company|ltd)$/;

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
  bills: { archetype: 'bill-diff', catalog: 'spicygov', coverageLabel: 'bill titles' },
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
  federal_register_documents: tableRoute('spicygov', 'federal-rule', 'Federal Register document', 'Federal Register documents'),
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

export interface DdkSearchRowCandidate {
  match: RankableSearchMatch;
  score: number;
  coverageLabel: string;
}

export interface DdkSearchEngineOptions {
  endpointUrl?: string;
  catalogIds?: string;
  timeoutMs?: number;
  cooldownMs?: number;
  retryDelayMs?: number;
  limit?: number;
  maxPerCatalog?: number;
  fetchImpl?: typeof fetch;
  fallback?: SearchEngine;
  useCache?: boolean;
  allowLocalHttp?: boolean;
  now?: () => number;
}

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

function extractKeyText(row: Record<string, unknown>, locator: Record<string, unknown> | null): string {
  if (locator && isPlainRecord(locator.primaryKey)) return joinKeyParts(Object.values(locator.primaryKey));
  if (Array.isArray(row.key)) return joinKeyParts(row.key);
  if (typeof row.key === 'string') return row.key.trim();
  if (typeof row.record_id === 'string' && row.record_id.trim()) return row.record_id.trim();
  if (typeof row.id === 'string' && row.id.trim()) return row.id.trim();
  return '';
}

function needsTable(route: DatasetRouteSpec, key: string): boolean {
  if (route.tableLabel || (route.keyField && key.includes('::'))) return true;
  const { archetype } = route;
  return (archetype === 'nomination' || archetype === 'gao-decision' || archetype === 'amendment') &&
    !RECORD_DEFINITIONS[archetype].keyShape.test(key);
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

function extractSnippetText(row: Record<string, unknown>): string {
  if (typeof row.subtitle === 'string' && row.subtitle.trim()) return row.subtitle.trim();
  if (isPlainRecord(row.snippet) && typeof row.snippet.text === 'string') return row.snippet.text.trim();
  if (typeof row.snippet === 'string') return row.snippet.trim();
  return '';
}

/**
 * Turns a DDK `/api/search` response (Viewer `results[]` with `locator.primaryKey` and
 * `publication_date`, or raw worker `rows[]`) into deduplicated, route-verified match candidates.
 */
export function normalizeDdkSearchResponse(
  payload: unknown,
  fallbackCatalog?: SearchCatalog
): { candidates: DdkSearchRowCandidate[]; coverageLabels: string[]; degraded: boolean; unfinishedTables?: string[]; withheld?: Set<string> } {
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

  for (let i = 0; i < rawList.length; i++) {
    const row = rawList[i];
    if (!isPlainRecord(row)) continue;
    const locator = isPlainRecord(row.locator) ? row.locator : null;
    const dataset =
      typeof locator?.dataset === 'string'
        ? locator.dataset
        : typeof row.dataset === 'string'
          ? row.dataset
          : typeof row.collection === 'string'
            ? row.collection
            : '';
    const rawKey = extractKeyText(row, locator);
    if (!dataset || !rawKey || isPlaceholderEntityKey(rawKey)) continue;
    const route = resolveEntityArchetype(dataset, rawKey);
    // Versioned tables can have several key fields while the dossier takes just the stable ID.
    const key = route?.keyField && isPlainRecord(locator?.primaryKey) && Object.hasOwn(locator.primaryKey, route.keyField)
      ? joinKeyParts([locator.primaryKey[route.keyField]]) : rawKey;
    if (!key) continue;
    if (!publicResponse || !safeRecordTree(row)) {
      withheld.add(key.toLowerCase());
      continue;
    }
    if (!route) continue;
    const spec = ARCHETYPE_BY_ID.get(route.archetype);
    if (!spec) continue;

    const storedTitle =
      typeof row.title === 'string' && row.title.trim()
        ? row.title.trim()
        : typeof row.name === 'string' && row.name.trim()
          ? row.name.trim()
          : '';
    if (!storedTitle) continue;

    const dateText =
      typeof row.publication_date === 'string'
        ? row.publication_date.trim()
        : typeof row.date === 'string'
          ? row.date.trim()
          : '';
    const source = locator?.catalogId ?? row.catalog ?? row.catalogId;
    const catalog = source === undefined ? topCatalog ?? fallbackCatalog ?? route.catalog : normalizeDdkCatalogName(source);
    if (!catalog) continue;
    const useTable = needsTable(route, key);
    if (useTable && catalog !== route.catalog && catalog !== route.otherCatalog) continue;
    const label = route.tableLabel ?? spec.label;
    const score = typeof row.score === 'string' && row.score.trim() ? Number(row.score) : row.score;
    const hasExplicitScore = typeof score === 'number' && Number.isFinite(score);
    const rawScore = hasExplicitScore
      ? score
      : Math.max(0, 1 - i / Math.max(rawList.length, 1));
    const storedText = extractSnippetText(row);
    const isFccNumber = /^fcc[-_]filings$/i.test(dataset) && /^\d+$/.test(storedTitle);
    const { title, text } = isFccNumber ? fccFilingText(storedText, storedTitle) : { title: storedTitle, text: storedText };
    const subtitle = liveCardSubtitle(text, title, label, dateText);
    const matchReason =
      isPlainRecord(row.snippet) && typeof row.snippet.text === 'string'
        ? TEXT_ONLY_MATCH
        : 'Matched live public records';

    const credits = creditsOf(row, payload.attr_groups);
    candidates.push({
      score: rawScore,
      coverageLabel: route.coverageLabel,
      match: {
        key,
        archetype: spec.id,
        archetypeLabel: label,
        ...(useTable && {
          externalUrl: tableUrl(catalog, dataset, locator?.primaryKey),
          externalLabel: 'Open source table',
        }),
        engineGroup: spec.engineGroup,
        title,
        subtitle,
        catalog,
        dataset: dataset.trim().toLowerCase().replaceAll('_', '-'),
        matchReason,
        ...(credits.length && { credits }),
        rank: {
          listPlace: i,
          ...(hasExplicitScore && { liveScore: normalizeLiveScore(score) }),
        },
      },
    });
  }

  const visible = candidates.filter(({ match }) => !withheld.has(match.key.toLowerCase()));
  return { candidates: visible, coverageLabels: [...new Set(visible.map((item) => item.coverageLabel))], degraded,
    ...(unfinishedTables && { unfinishedTables }),
    ...(withheld.size && { withheld }) };
}

function isPinnedFallbackMatch(match: LiveSearchMatch, normQ: string): boolean {
  if (match.identifierMatched || match.aliasNote) return true;
  if (!normQ) return false;
  const titleNorm = normalizeAliasKey(match.title);
  if (titleNorm === normQ) return true;
  const base = titleNorm.replace(/^the\s+/, '').replace(CORPORATE_SUFFIX_RE, '').trim();
  return base === normQ;
}

function normalizeDatasetKey(dataset: string | undefined): string {
  return dataset ? dataset.trim().toLowerCase().replaceAll('_', '-') : '';
}

function crossCatalogOverlapKeys(match: LiveSearchMatch): string[] {
  if (!OVERLAPPING_CATALOG_PAIR.has(match.catalog)) return [];
  const keys: string[] = [];
  const dataset = normalizeDatasetKey(match.dataset);
  const key = match.key.trim().toLowerCase();
  if (dataset && key) keys.push(`ds:${dataset}:${key}`);
  const normTitle = normalizeAliasKey(match.title);
  const normSub = normalizeAliasKey(match.subtitle);
  const normLabel = normalizeAliasKey(match.archetypeLabel);
  if (normTitle && normSub && normSub !== normLabel) {
    keys.push(`card:${match.archetype}:${normTitle}:${normSub}`);
  }
  return keys;
}

function titleDampKey(match: LiveSearchMatch): string {
  const normTitle = normalizeAliasKey(match.title);
  if (!normTitle) return '';
  return `${match.archetype}:${match.archetypeLabel.trim().toLowerCase()}:${normTitle}`;
}

function mergeCreditsList(
  target: LiveSearchMatch['credits'],
  incoming: LiveSearchMatch['credits']
): NonNullable<LiveSearchMatch['credits']> {
  const merged = target ? [...target] : [];
  for (const credit of incoming ?? []) {
    if (!merged.some((item) => item.license === credit.license && item.group === credit.group)) {
      merged.push(credit);
    }
  }
  return merged;
}

/**
 * Merges the site's own name matches with live hits. Official IDs, other names and exact names
 * come first. Live hits are deduplicated across overlapping spicygov/spicyregs tables, damped
 * for repeated identical titles so quarterly filings cannot flood the top 10, and sorted by
 * normalized backend relevance score with a soft per-catalog cap. Remaining local matches take
 * turns ahead of live slots so name-ranked local profiles (such as "Schumer") stay visible.
 */
export function mergeSearchMatchesSafely(
  fallbackMatches: readonly LiveSearchMatch[],
  liveCandidates: readonly DdkSearchRowCandidate[],
  options: { limit?: number; maxPerCatalog?: number; query?: string } = {}
): LiveSearchMatch[] {
  const limit = Math.max(1, options.limit ?? DEFAULT_LIVE_LIMIT);
  const maxPerCatalog = Math.max(4, options.maxPerCatalog ?? DEFAULT_MAX_PER_CATALOG);
  const normQ = options.query ? normalizeAliasKey(options.query) : '';
  const seen = new Set<string>();
  const merged: LiveSearchMatch[] = [];
  const catalogCounts = new Map<string, number>();

  // Only SpicyEntities people and organizations share their identity with
  // local profiles. Other tables can reuse the same key for different records.
  const profiles = new Map(fallbackMatches.filter((m) =>
    !m.externalUrl && /^(org|person):/i.test(m.key) && safeRecordTree(m)
  ).map((m) => [m.key.toLowerCase(), m]));
  const resultKey = (m: LiveSearchMatch) => {
    const id = m.key.toLowerCase();
    if ((!m.externalUrl || m.catalog === 'spicyentities') && profiles.has(id)) return id;
    return m.externalUrl ? `${m.externalUrl}#${m.key}` : searchRecordKey(m);
  };
  const activeCredits = new Map<string, NonNullable<LiveSearchMatch['credits']>>();
  const recordCredits = (id: string, credits: LiveSearchMatch['credits']) => {
    if (!credits?.length) return;
    activeCredits.set(id, mergeCreditsList(activeCredits.get(id), credits));
  };

  const pushIfNew = (candidate: LiveSearchMatch, enforceCap: boolean): boolean => {
    if (!safeRecordTree(candidate)) return false;
    const recKey = resultKey(candidate);
    const match = profiles.get(recKey) ?? candidate;
    if (seen.has(recKey)) return false;
    if (enforceCap) {
      const count = catalogCounts.get(match.catalog) ?? 0;
      if (count >= maxPerCatalog) return false;
      catalogCounts.set(match.catalog, count + 1);
    } else {
      catalogCounts.set(match.catalog, (catalogCounts.get(match.catalog) ?? 0) + 1);
    }
    seen.add(recKey);
    const credits = activeCredits.get(recKey);
    if (credits) {
      const existing = match.credits?.filter((item) => !credits.some((c) => c.license === item.license && c.group === item.group));
      merged.push({ ...match, credits: [...(existing ?? []), ...credits] });
    } else {
      merged.push(match);
    }
    return true;
  };

  const pinnedFallback = fallbackMatches.filter((m) => isPinnedFallbackMatch(m, normQ));
  const restFallback = fallbackMatches.filter((m) => !isPinnedFallbackMatch(m, normQ));

  // Pre-sort public live candidates by normalized backend score, deduplicating exact records
  // and spicygov <-> spicyregs overlaps while preserving attribution credits on the survivor.
  const baseSortedLive = liveCandidates
    .filter(({ match }) => safeRecordTree(match))
    .map((item) => ({
      item,
      baseScore: normalizeLiveScore(item.match.rank?.liveScore ?? item.score),
      listPlace: item.match.rank?.listPlace ?? 0,
    }))
    .sort((a, b) => b.baseScore - a.baseScore || a.listPlace - b.listPlace);

  const dedupedLive: typeof baseSortedLive = [];
  const seenLiveById = new Map<string, (typeof baseSortedLive)[number]>();
  const seenCrossCatalog = new Map<string, (typeof baseSortedLive)[number]>();

  for (const entry of baseSortedLive) {
    const recKey = resultKey(entry.item.match);
    const existingById = seenLiveById.get(recKey);
    if (existingById) {
      recordCredits(recKey, entry.item.match.credits);
      continue;
    }
    const overlapKeys = crossCatalogOverlapKeys(entry.item.match);
    const existingOverlap = overlapKeys
      .map((key) => seenCrossCatalog.get(key))
      .find((hit) => hit && hit.item.match.catalog !== entry.item.match.catalog);
    if (existingOverlap) {
      recordCredits(resultKey(existingOverlap.item.match), entry.item.match.credits);
      continue;
    }
    recordCredits(recKey, entry.item.match.credits);
    seenLiveById.set(recKey, entry);
    for (const key of overlapKeys) {
      if (!seenCrossCatalog.has(key)) seenCrossCatalog.set(key, entry);
    }
    dedupedLive.push(entry);
  }

  for (const m of pinnedFallback) {
    if (merged.length >= limit) break;
    pushIfNew(m, false);
  }

  const titleCounts = new Map<string, number>();
  const rankedLive = dedupedLive
    .map((entry) => {
      const dampKey = titleDampKey(entry.item.match);
      const occ = dampKey ? (titleCounts.get(dampKey) ?? 0) : 0;
      if (dampKey) titleCounts.set(dampKey, occ + 1);
      const factor = REPEAT_TITLE_DAMPING[Math.min(occ, REPEAT_TITLE_DAMPING.length - 1)];
      return { ...entry, dampedScore: entry.baseScore * factor };
    })
    .sort((a, b) => b.dampedScore - a.dampedScore || b.baseScore - a.baseScore || a.listPlace - b.listPlace);

  let liveIdx = 0;
  for (let round = 0; merged.length < limit; round++) {
    let progressed = false;
    const known = restFallback[round];
    if (known) {
      progressed = true;
      pushIfNew(known, false);
    }
    while (merged.length < limit && liveIdx < rankedLive.length) {
      const entry = rankedLive[liveIdx++];
      if (pushIfNew(toPublicSearchMatch(entry.item.match), true)) {
        progressed = true;
        break;
      }
    }
    if (!progressed && liveIdx >= rankedLive.length) break;
  }

  for (const entry of rankedLive) {
    if (merged.length >= limit) break;
    pushIfNew(toPublicSearchMatch(entry.item.match), false);
  }
  return merged;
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

function waitForRetry(delayMs: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (delayMs <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function createDdkSearchEngine(options: DdkSearchEngineOptions = {}): SearchEngine {
  const endpointUrl = options.endpointUrl ?? DDK_SEARCH_API_URL;
  const allowLocalHttp = options.allowLocalHttp ?? false;
  const catalogIds = options.catalogIds ?? 'all';
  const timeoutMs = options.timeoutMs ?? DEFAULT_LIVE_TIMEOUT_MS;
  const cooldownMs = options.cooldownMs ?? DEFAULT_FAILURE_COOLDOWN_MS;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const limit = options.limit ?? DEFAULT_LIVE_LIMIT;
  const maxPerCatalog = options.maxPerCatalog ?? DEFAULT_MAX_PER_CATALOG;
  const fetchImpl = options.fetchImpl;
  const fallback = options.fallback ?? siteSearch;
  const now = options.now ?? (() => Date.now());
  const cache =
    options.useCache === false
      ? null
      : new TtlCache<ReturnType<typeof normalizeDdkSearchResponse>>({
          ttlMs: LIVE_CACHE_TTL_MS,
          maxEntries: LIVE_CACHE_MAX_ENTRIES,
        });
  let cooldownUntil = 0;
  const knownWithheld = new Set<string>();
  const isMatchVisible = (match: LiveSearchMatch) => !knownWithheld.has(match.key.toLowerCase()) &&
    !match.groupedSamRegistrations?.some((item) => knownWithheld.has(item.key.toLowerCase()));

  function rememberWithheld(ids?: Set<string>) {
    if (!ids) return;
    for (const id of ids) {
      knownWithheld.delete(id);
      knownWithheld.add(id);
      if (knownWithheld.size > MAX_KNOWN_WITHHELD) knownWithheld.delete(knownWithheld.values().next().value!);
    }
  }

  const fetchLive = async (query: string, exact: boolean, signal?: AbortSignal) => {
    if (!isAllowedSearchEndpointUrl(endpointUrl, allowLocalHttp)) {
      throw new Error('Disallowed live search endpoint URL.');
    }
    const target = new URL(endpointUrl);
    target.searchParams.set('catalogIds', catalogIds);
    target.searchParams.set('q', query);
    target.searchParams.set('limit', String(limit));
    target.searchParams.set('page', '1');
    if (exact) target.searchParams.set('searchMode', 'literal');
    const timeout = AbortSignal.timeout(timeoutMs);
    const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const ask = () => strictBrowserFetch(
      target.href,
      { method: 'GET', headers: { Accept: 'application/json' }, redirect: 'error', signal: deadline },
      fetchImpl
    );
    let res = await ask();
    if (!res.redirected && BRIEF_OUTAGE.has(res.status)) {
      await discardBody(res);
      await waitForRetry(retryDelayMs, deadline);
      res = await ask();
    }
    if (res.redirected || (res.status >= 300 && res.status < 400)) {
      await discardBody(res);
      throw Object.assign(new Error('Live search redirected unexpectedly.'), { redirected: true, status: res.status });
    }
    if (!res.ok) {
      await discardBody(res);
      throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
    }
    const payload = await readBoundedJson(res, MAX_RESPONSE_BYTES, 'Live search response');
    signal?.throwIfAborted();
    return normalizeDdkSearchResponse(payload);
  };

  async function loadLive(query: string, exact: boolean, cacheKey: string, signal?: AbortSignal) {
    const startedAt = now();
    try {
      // The UI shares one signal across subscribers. Unrelated callers must not
      // join a fetch that another controller can cancel.
      const live = cache && !signal
        ? await cache.getOrLoad(cacheKey, () => fetchLive(query, exact))
        : await fetchLive(query, exact, signal);
      signal?.throwIfAborted();
      cooldownUntil = 0;
      if (live.degraded) cache?.delete(cacheKey);
      else if (signal) cache?.set(cacheKey, live);
      rememberWithheld(live.withheld);
      return live;
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return null;
      // Client errors and gateway timeouts can be specific to one query.
      if (err instanceof TypeError || (isPlainRecord(err) && (err.redirected === true ||
          Number(err.status) === 429 || BRIEF_OUTAGE.has(Number(err.status))))) cooldownUntil = now() + cooldownMs;
      console.warn('[ddkSearchEngine] live search unavailable, using built-in index', {
        source: 'ddk-search-graph-v2',
        op: 'search',
        durationMs: now() - startedAt,
        errorClass: err instanceof Error ? err.name : 'UnknownError',
      });
      return null;
    }
  }

  return {
    isMatchVisible,
    async search(rawQuery, { exact, onLocal, signal, forceRetry }): Promise<MultiCatalogSearchResponse> {
      signal?.throwIfAborted();
      const query = rawQuery.trim();
      const cacheKey = `${catalogIds}:${exact ? 'exact' : 'std'}:${query.toLowerCase()}`;
      const cached = forceRetry ? undefined : cache?.get(cacheKey);
      const eligible = query.length >= MIN_QUERY_CHARS && !buildUnsupportedQueryMessage(parseStructuredQuery(query));
      let pending = !cached && eligible && (Boolean(forceRetry) || now() >= cooldownUntil);
      const remote = pending ? loadLive(query, exact, cacheKey, signal).finally(() => { pending = false; }) : cached;
      const fallbackResult = await fallback.search(rawQuery, { exact, signal });
      signal?.throwIfAborted();
      const local = { ...fallbackResult, matches: fallbackResult.matches.filter((m) => safeRecordTree(m) && isMatchVisible(m)) };
      if (pending && onLocal && (local.matches.length || local.topics.length || local.dashboards.length || local.nameAnswers?.length)) {
        onLocal({ ...local, livePending: true });
      }

      const live = await remote;
      signal?.throwIfAborted();
      if (cached) rememberWithheld(cached.withheld);
      // Another query may have learned a withdrawal during either lookup.
      local.matches = local.matches.filter(isMatchVisible);
      if (eligible && (!live || live.degraded)) local.degraded = true;
      if (live?.unfinishedTables) local.unfinishedTables = live.unfinishedTables;
      const candidates = live?.candidates.filter(({ match }) => isMatchVisible(match));
      if (!live || !candidates?.length) return local;

      const matches = mergeSearchMatchesSafely(local.matches, candidates, {
        limit,
        maxPerCatalog,
        query,
      });
      const keepLocalNote = Boolean(local.correction || local.nameAnswers?.length);
      const aliasNote = keepLocalNote
        ? local.aliasNote
        : buildLiveCoverageNote([...new Set(candidates.map((item) => item.coverageLabel))], live.degraded);
      const { aliasNote: _dropped, ...localWithoutNote } = local;
      return {
        ...localWithoutNote,
        query,
        matches,
        ...(aliasNote ? { aliasNote } : {}),
        suggestedExamples: local.suggestedExamples ?? [...VERIFIED_SEARCH_EXAMPLES],
      };
    },
  };
}

export const ddkSearchEngine: SearchEngine = createDdkSearchEngine();
