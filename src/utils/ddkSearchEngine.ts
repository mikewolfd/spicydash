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
import {
  buildUnsupportedQueryMessage,
  normalizeAliasKey,
  parseStructuredQuery,
  VERIFIED_SEARCH_EXAMPLES,
} from './searchQuery.ts';
import { searchRecordKey, toPublicSearchMatch, type RankableSearchMatch } from './searchRanking.ts';
import { SEARCH_COVERAGE_NOTE, siteSearch } from './siteSearch.ts';
import { TtlCache } from './ttlCache.ts';

const MIN_QUERY_CHARS = 2;
const DEFAULT_LIVE_LIMIT = 48;
/** The six-catalog request can take over 12 seconds. Local suggestions never wait for this deadline. */
export const DEFAULT_LIVE_TIMEOUT_MS = 15_000;
export const DEFAULT_FAILURE_COOLDOWN_MS = 30_000;
const DEFAULT_MAX_PER_CATALOG = 18;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const LIVE_CACHE_TTL_MS = 60 * 1000;
const LIVE_CACHE_MAX_ENTRIES = 64;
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
  hearing_transcripts: { archetype: 'hearing-video', catalog: 'congressional-tech', coverageLabel: 'hearings' },
  hearings: { archetype: 'hearing-video', catalog: 'congressional-tech', coverageLabel: 'hearings' },
  meetings: { archetype: 'hearing-video', catalog: 'congressional-tech', coverageLabel: 'hearings' },
  oira_reviews: { archetype: 'federal-rule', catalog: 'spicygov', coverageLabel: 'federal rules' },
  federal_register: { keyField: 'document_number', archetype: 'federal-rule', catalog: 'spicyregs', coverageLabel: 'federal rules' },
  executive_order_observations: { archetype: 'executive-order', catalog: 'spicygov', coverageLabel: 'executive orders' },
  executive_orders: { archetype: 'executive-order', catalog: 'spicygov', coverageLabel: 'executive orders' },
  members: { archetype: 'member-of-congress', catalog: 'congressional-tech', coverageLabel: 'entities' },
  committees: { archetype: 'congressional-committee', catalog: 'congressional-tech', coverageLabel: 'entities' },
  fjc_judges: { archetype: 'federal-judge', catalog: 'spicyentities', coverageLabel: 'entities' },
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
  fara_foreign_principals: { archetype: 'foreign-principal', catalog: 'spicygov', coverageLabel: 'foreign clients' },
  fec_committees: { archetype: 'pac-committee', catalog: 'spicygov', coverageLabel: 'political committees' },
  irs527_form8871: { archetype: 'nonprofit-527', catalog: 'spicygov', coverageLabel: 'nonprofits' },
  nonprofits: { archetype: 'nonprofit', catalog: 'spicygov', coverageLabel: 'nonprofits' },
  roll_call_votes: { keyField: 'vote_id', archetype: 'roll-call-vote', catalog: 'spicygov', coverageLabel: 'votes' },
  nominations: { archetype: 'nomination', catalog: 'spicygov', coverageLabel: 'nominations' },
  amendments: { archetype: 'amendment', catalog: 'spicygov', coverageLabel: 'amendments' },
  fcc_proceedings: { archetype: 'fcc-proceeding', catalog: 'spicygov', coverageLabel: 'FCC proceedings' },
  gao_decisions: { archetype: 'gao-decision', catalog: 'spicygov', coverageLabel: 'GAO decisions' },
  grant_opportunities: { archetype: 'grant-opportunity', catalog: 'spicygov', coverageLabel: 'grants' },
  cfr_parts: { archetype: 'cfr-part', catalog: 'refspec', coverageLabel: 'CFR parts' },
  sanctions: { archetype: 'sanction', catalog: 'spicygov', coverageLabel: 'sanctions' },
  agency_lawsuits: { archetype: 'agency-lawsuit', catalog: 'spicygov', coverageLabel: 'lawsuits' },

  documents: tableRoute('spicygov', 'docket', 'Rulemaking document', 'rulemaking documents', 'spicyregs'),
  federal_register_documents: tableRoute('spicygov', 'federal-rule', 'Federal Register document', 'Federal Register documents'),
  federal_register_document_bodies: tableRoute('spicygov', 'federal-rule', 'Federal Register text', 'Federal Register documents'),
  proceedings: tableRoute('spicygov', 'docket', 'Rulemaking', 'rulemaking documents'),
  cfr_sections: tableRoute('spicygov', 'cfr-part', 'Code of Federal Regulations section', 'regulations', 'spicyregs'),
  state_comments: tableRoute('spicyregs', 'docket', 'State rule comment', 'public comments'),
  fcc_filings: tableRoute('spicyregs', 'fcc-proceeding', 'FCC filing', 'FCC filings', 'spicygov'),
  unified_agenda: tableRoute('spicyregs', 'federal-rule', 'Planned rule', 'federal rules'),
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
  limit?: number;
  maxPerCatalog?: number;
  fetchImpl?: typeof fetch;
  fallback?: SearchEngine;
  useCache?: boolean;
  allowLocalHttp?: boolean;
  now?: () => number;
}

export const isAllowedSearchEndpointUrl = isAllowedDdkEndpointUrl;

function normalizeCatalogName(raw: unknown): SearchCatalog | undefined {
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

/** Match the DDK viewer's /table links. A filter on one field can return several related rows. */
function tableUrl(catalog: SearchCatalog, dataset: string, primaryKey: unknown): string {
  const url = new URL('table', DDK_CATALOG_WEB_URL);
  url.searchParams.set('catalog', catalog);
  url.searchParams.set('dataset', dataset.trim().toLowerCase().replaceAll('_', '-'));
  if (isPlainRecord(primaryKey)) {
    const field = 'comment_id' in primaryKey ? 'comment_id' : Object.keys(primaryKey)[0];
    const value = primaryKey[field];
    if (/^[a-z][a-z0-9_]*$/i.test(field) && (typeof value === 'string' || Number.isSafeInteger(value))) {
      url.searchParams.set('find', field);
      url.searchParams.set('is', String(value));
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

function formatSnippetSubtitle(raw: string, archetypeLabel: string, dateText: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  const capped = clean.length > 160 ? `${clean.slice(0, 157).trimEnd()}…` : clean;
  if (capped && dateText && !capped.includes(dateText)) return `${dateText} · ${capped}`;
  return capped || dateText || archetypeLabel;
}

/**
 * Turns a DDK `/api/search` response (Viewer `results[]` with `locator.primaryKey` and
 * `publication_date`, or raw worker `rows[]`) into deduplicated, route-verified match candidates.
 */
export function normalizeDdkSearchResponse(
  payload: unknown,
  fallbackCatalog?: SearchCatalog
): { candidates: DdkSearchRowCandidate[]; coverageLabels: string[]; degraded: boolean; withheld?: Set<string> } {
  if (!isPlainRecord(payload)) return { candidates: [], coverageLabels: [], degraded: false };
  const rawList = Array.isArray(payload.results)
    ? payload.results
    : Array.isArray(payload.rows)
      ? payload.rows
      : [];
  const publicResponse = isPublicRecord(payload);
  const topCatalog = normalizeCatalogName(payload.catalog ?? payload.catalogId);
  const skipped = Array.isArray(payload.skippedCatalogs) && payload.skippedCatalogs.length > 0;
  const degraded = Boolean(payload.degraded || payload.unread || skipped);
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
      withheld.add(key);
      continue;
    }
    if (!route) continue;
    const spec = ARCHETYPE_BY_ID.get(route.archetype);
    if (!spec) continue;

    const title =
      typeof row.title === 'string' && row.title.trim()
        ? row.title.trim()
        : typeof row.name === 'string' && row.name.trim()
          ? row.name.trim()
          : '';
    if (!title) continue;

    const dateText =
      typeof row.publication_date === 'string'
        ? row.publication_date.trim()
        : typeof row.date === 'string'
          ? row.date.trim()
          : '';
    const source = locator?.catalogId ?? row.catalog ?? row.catalogId;
    const catalog = source === undefined ? topCatalog ?? fallbackCatalog ?? route.catalog : normalizeCatalogName(source);
    if (!catalog) continue;
    if (route.tableLabel && catalog !== route.catalog && catalog !== route.otherCatalog) continue;
    const label = route.tableLabel ?? spec.label;
    const score = typeof row.score === 'string' && row.score.trim() ? Number(row.score) : row.score;
    const rawScore = typeof score === 'number' && Number.isFinite(score)
      ? score : Math.max(0, 1 - i / Math.max(rawList.length, 1));
    const subtitle = formatSnippetSubtitle(extractSnippetText(row), label, dateText);
    const matchReason =
      isPlainRecord(row.snippet) && typeof row.snippet.text === 'string'
        ? 'Matched text in public records'
        : 'Matched live public records';

    const credits = creditsOf(row, payload.attr_groups);
    candidates.push({
      score: rawScore,
      coverageLabel: route.coverageLabel,
      match: {
        key,
        archetype: spec.id,
        archetypeLabel: label,
        ...(route.tableLabel && {
          externalUrl: tableUrl(catalog, dataset, locator?.primaryKey),
          externalLabel: 'Open source table',
        }),
        engineGroup: spec.engineGroup,
        title,
        subtitle,
        catalog,
        matchReason,
        ...(credits.length && { credits }),
        rank: { listPlace: i },
      },
    });
  }

  const visible = candidates.filter(({ match }) => !withheld.has(match.key));
  return { candidates: visible, coverageLabels: [...new Set(visible.map((item) => item.coverageLabel))], degraded,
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

/**
 * Merges static fallback matches with live DDK hits without letting one high-volume
 * catalog drown out smaller catalogs or displacing official-ID, alias, or exact-name hits.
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

  // Different tables can share a display type and a local ID, such as a rule and its full text.
  const resultKey = (match: LiveSearchMatch) => match.externalUrl
    ? `${match.externalUrl}#${match.key}` : searchRecordKey(match);
  const activeCredits = new Map(liveCandidates.flatMap(({ match }) =>
    match.credits?.length ? [[resultKey(match), match.credits] as const] : []));
  const pushIfNew = (match: LiveSearchMatch, enforceCap: boolean): boolean => {
    if (!safeRecordTree(match)) return false;
    const recKey = resultKey(match);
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
    merged.push(credits ? { ...match, credits } : match);
    return true;
  };

  const pinnedFallback = fallbackMatches.filter((m) => isPinnedFallbackMatch(m, normQ));
  const restFallback = fallbackMatches.filter((m) => !isPinnedFallbackMatch(m, normQ));
  for (const m of pinnedFallback) {
    if (merged.length >= limit) break;
    pushIfNew(m, false);
  }

  const byCatalog = new Map<string, DdkSearchRowCandidate[]>();
  const sortedLive = [...liveCandidates].sort(
    (a, b) => b.score - a.score || (a.match.rank?.listPlace ?? 0) - (b.match.rank?.listPlace ?? 0)
  );
  for (const item of sortedLive) {
    const bucket = byCatalog.get(item.match.catalog) ?? [];
    bucket.push(item);
    byCatalog.set(item.match.catalog, bucket);
  }
  const queues = [...byCatalog.entries()]
    .sort((a, b) => (b[1][0]?.score ?? 0) - (a[1][0]?.score ?? 0))
    .map(([, items]) => items);

  let progressed = true;
  for (let round = 0; progressed && merged.length < limit; round++) {
    progressed = false;
    for (const queue of queues) {
      if (merged.length >= limit) break;
      const item = queue[round];
      if (!item) continue;
      progressed = true;
      pushIfNew(toPublicSearchMatch(item.match), true);
    }
  }

  for (const m of restFallback) {
    if (merged.length >= limit) break;
    pushIfNew(m, false);
  }
  for (const item of sortedLive) {
    if (merged.length >= limit) break;
    pushIfNew(toPublicSearchMatch(item.match), false);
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

export function createDdkSearchEngine(options: DdkSearchEngineOptions = {}): SearchEngine {
  const endpointUrl = options.endpointUrl ?? DDK_SEARCH_API_URL;
  const allowLocalHttp = options.allowLocalHttp ?? false;
  const catalogIds = options.catalogIds ?? 'all';
  const timeoutMs = options.timeoutMs ?? DEFAULT_LIVE_TIMEOUT_MS;
  const cooldownMs = options.cooldownMs ?? DEFAULT_FAILURE_COOLDOWN_MS;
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

  const fetchLive = async (query: string, exact: boolean) => {
    if (!isAllowedSearchEndpointUrl(endpointUrl, allowLocalHttp)) {
      throw new Error('Disallowed live search endpoint URL.');
    }
    const target = new URL(endpointUrl);
    target.searchParams.set('catalogIds', catalogIds);
    target.searchParams.set('q', query);
    target.searchParams.set('limit', String(limit));
    target.searchParams.set('page', '1');
    if (exact) target.searchParams.set('searchMode', 'literal');
    const res = await strictBrowserFetch(
      target.href,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      },
      fetchImpl
    );
    if (res.redirected || (res.status >= 300 && res.status < 400)) {
      await discardBody(res);
      throw new Error('Live search redirected unexpectedly.');
    }
    if (!res.ok) {
      await discardBody(res);
      throw new Error(`HTTP ${res.status}`);
    }
    const payload = await readBoundedJson(res, MAX_RESPONSE_BYTES, 'Live search response');
    return normalizeDdkSearchResponse(payload);
  };

  async function loadLive(query: string, exact: boolean, cacheKey: string) {
    const startedAt = now();
    try {
      return cache
        ? await cache.getOrLoad(cacheKey, () => fetchLive(query, exact))
        : await fetchLive(query, exact);
    } catch (err) {
      // One slow fan-out says nothing about the next query. Back off on service failures.
      if (!(err instanceof Error && err.name === 'TimeoutError')) cooldownUntil = now() + cooldownMs;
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
    async search(rawQuery, { exact, onLocal }): Promise<MultiCatalogSearchResponse> {
      const query = rawQuery.trim();
      // A cached withdrawal must also suppress the local copy during a service cooldown.
      const cacheKey = `${catalogIds}:${exact ? 'exact' : 'std'}:${query.toLowerCase()}`;
      const cached = cache?.get(cacheKey);
      let pending = !cached && query.length >= MIN_QUERY_CHARS && now() >= cooldownUntil &&
        !buildUnsupportedQueryMessage(parseStructuredQuery(query));
      const remote = pending ? loadLive(query, exact, cacheKey).finally(() => { pending = false; }) : cached;
      const fallbackResult = await fallback.search(rawQuery, { exact });
      const local = { ...fallbackResult, matches: fallbackResult.matches.filter(safeRecordTree) };
      if (pending && onLocal && (local.matches.length || local.topics.length || local.dashboards.length || local.nameAnswers?.length)) {
        onLocal({ ...local, aliasNote: 'Searching more public records…' });
      }

      const live = await remote;
      if (live?.withheld) {
        const hidden = live.withheld;
        local.matches = local.matches.filter((match) => !hidden.has(match.key) &&
          !match.groupedSamRegistrations?.some((item) => hidden.has(item.key)));
      }
      if (!live?.candidates.length) return local;

      const matches = mergeSearchMatchesSafely(local.matches, live.candidates, {
        limit,
        maxPerCatalog,
        query,
      });
      const keepLocalNote = Boolean(local.correction || local.nameAnswers?.length);
      const aliasNote = keepLocalNote
        ? local.aliasNote
        : buildLiveCoverageNote(live.coverageLabels, live.degraded);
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
