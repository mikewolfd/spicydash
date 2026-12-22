import type { CivicDestination, EntityArchetypeId } from '../../types/navigation.ts';
import type {
  DataTableColumn,
  DataTableRow,
} from '../../types/visualizations.ts';
import type {
  DashboardExplorerFilterOption,
  DashboardExplorerTab,
} from '../../types/entities.ts';
import {
  asString as s } from '../../utils/civicPrimitives.ts';
import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
  formatCourtName,
} from '../../utils/civicLabelFormatters.ts';
import { validateArchetypeDestination } from '../dossiers/linkValidator.ts';
import { archetypeForOrgKind } from '../graph/graphIndexBuilders.ts';
import type { MultiCatalogDataCache, OrgEntityMeta } from '../graph/graphTypes.ts';
import {
  formatLifecycleEventKind,
  formatRelationshipLabel,
  formatUsdCompact,
} from '../../utils/formatters.ts';
import { readBoundedParquetSlice } from '../core/parquetSlice.ts';
import type { CatalogManifestCache } from '../manifestService.ts';
import type { queryLifecycleTimeline } from '../graph/graphQueries.ts';
import type { getMultiCatalogData } from '../graph/graphStore.ts';

export type ExplorerMultiCatalogData = Awaited<ReturnType<typeof getMultiCatalogData>>;
export type ExplorerLifecycleResponse = Awaited<ReturnType<typeof queryLifecycleTimeline>>;

export const EXPLORER_DASHBOARD_IDS = [
  'insight-budget',
  'insight-contracting-atlas',
  'insight-office-spending',
  'insight-money-influence',
  'insight-corporate-shadow-footprint',
  'insight-ownership-interlocks',
  'insight-nonprofit-grant-flow',
  'insight-jfc-coalitions',
  'insight-fec-fara-enforcement',
  'insight-three-branch-trading',
  'insight-judicial-recusal',
  'insight-foreign-footprint',
  'insight-revolving-door',
  'insight-pre-flagged-conflicts',
  'insight-bill-diffs',
  'insight-scorecards',
  'insight-hearing-intelligence',
  'insight-exec-leg-friction',
  'insight-popular-act-churn',
  'insight-rulemaking',
  'insight-loper-bright-risk',
  'insight-telecom-independent',
  'insight-gao-oversight',
  'insight-healthcare',
  'insight-provider-integrity',
  'insight-judiciary-precedent',
  'insight-corporate-distress',
  'insight-agency-lineage',
  'insight-catalog-integrity',
  'insight-topic-atlas',
] as const;

export type ExplorerDashboardId = (typeof EXPLORER_DASHBOARD_IDS)[number];

export interface DashboardExploreParams {
  insightId: string;
  query?: string;
  filter?: string;
  tab?: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export type ExplorerRow = DataTableRow & { _filterVal?: string; _searchBlob?: string };

export interface ExplorerDataset {
  title: string;
  subtitle: string;
  searchPlaceholder: string;
  sourceTable: string;
  tabs?: DashboardExplorerTab[];
  activeTab: string;
  filterLabel?: string;
  filterOptions?: DashboardExplorerFilterOption[];
  sourceTotalRows?: number;
  scannedRows?: number;
  sliceOrder?: 'first' | 'last' | 'most_recent';
  scopeNote?: string;
  columns: DataTableColumn[];
  rows: ExplorerRow[];
}

export interface ExplorerLoaderContext {
  manifest: CatalogManifestCache;
  tableCount: (name: string) => number | undefined;
  requestedTab?: string;
}

export type ExplorerDatasetLoader = (
  ctx: ExplorerLoaderContext
) => Promise<ExplorerDataset>;

const explorerCollator = new Intl.Collator('en-US', {
  numeric: true,
  sensitivity: 'base',
});

const EXPLORER_FULL_READ_MAX_ROWS = 100_000;
const EXPLORER_FULL_READ_MAX_BYTES = 20 * 1024 * 1024;

export async function readExplorerSliceRows(
  manifest: Parameters<typeof readBoundedParquetSlice>[0],
  tableName: string,
  columns: string[],
  maxRows = 1500,
  hardCap = 1500,
  options?: { fromHead?: boolean }
): Promise<Record<string, unknown>[]> {
  const entry = manifest.byTableName[tableName];
  const canReadFull =
    entry &&
    entry.rowCount > 0 &&
    entry.rowCount <= EXPLORER_FULL_READ_MAX_ROWS &&
    (entry.byteLength ?? 0) <= EXPLORER_FULL_READ_MAX_BYTES;
  const effectiveMax = canReadFull ? Math.max(maxRows, entry.rowCount) : maxRows;
  const effectiveHardCap = canReadFull ? Math.max(hardCap, entry.rowCount) : hardCap;
  const res = await readBoundedParquetSlice(
    manifest,
    tableName,
    columns,
    effectiveMax,
    effectiveHardCap,
    options
  );
  return res.rows;
}

export function fmtExplorerUsd(v: number): string {
  if (!Number.isFinite(v) || v === 0) return '—';
  return formatUsdCompact(v);
}

export function parseExplorerDateKey(v: unknown): string {
  const txt = s(v);
  const iso = txt.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const mdy = txt.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (mdy) return `${mdy[3]}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
  return '';
}

export function topFilterOptions(
  values: string[],
  limit = 18
): DashboardExplorerFilterOption[] {
  const counts = new Map<string, number>();
  for (const raw of values) {
    const val = raw.trim();
    if (!val || val === '—') continue;
    counts.set(val, (counts.get(val) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([value, count]) => ({ value, label: `${value} (${count})`, count }));
}

export function buildSearchBlob(row: DataTableRow): string {
  return [
    ...Object.values(row.cells),
    ...Object.values(row.cellSubtext ?? {}),
  ]
    .join(' ')
    .toLowerCase();
}

/**
 * Pure filtering, sorting, and pagination helper (also unit-tested directly).
 */
export function filterSortPaginateExplorerRows<
  T extends DataTableRow & { _filterVal?: string; _searchBlob?: string },
>(
  rows: T[],
  params: {
    query?: string;
    filter?: string;
    sort?: string;
    dir?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }
): {
  matchingRows: T[];
  pageRows: T[];
  totalRows: number;
  page: number;
  pageSize: number;
  totalPages: number;
} {
  const q = (params.query ?? '').trim().toLowerCase();
  const terms = q ? q.split(/\s+/).filter(Boolean) : [];
  const filter = (params.filter ?? 'all').trim();
  const pageSize = Math.max(5, Math.min(100, params.pageSize ?? 25));

  let matching = rows;
  if (filter && filter !== 'all') {
    const fLower = filter.toLowerCase();
    matching = matching.filter(
      (r) => (r._filterVal ?? '').toLowerCase() === fLower
    );
  }
  if (terms.length > 0) {
    matching = matching.filter((r) => {
      const blob = r._searchBlob ?? buildSearchBlob(r);
      return terms.every((t) => blob.includes(t));
    });
  }

  if (params.sort) {
    const sortCol = params.sort;
    const dir = params.dir === 'asc' ? 'asc' : 'desc';
    matching = [...matching].sort((a, b) => {
      const av = a.sortValues?.[sortCol] ?? a.cells[sortCol] ?? '';
      const bv = b.sortValues?.[sortCol] ?? b.cells[sortCol] ?? '';
      if (typeof av === 'number' && typeof bv === 'number') {
        return dir === 'asc' ? av - bv : bv - av;
      }
      const order = explorerCollator.compare(String(av), String(bv));
      return dir === 'asc' ? order : -order;
    });
  }

  const totalRows = matching.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const page = Math.max(1, Math.min(totalPages, params.page ?? 1));
  const start = (page - 1) * pageSize;
  const pageRows = matching.slice(start, start + pageSize);

  return { matchingRows: matching, pageRows, totalRows, page, pageSize, totalPages };
}

export function buildCorporateRelationshipExplorerDataset(
  edges: ExplorerMultiCatalogData['edges'],
  mode: 'shadow-footprint' | 'ownership-interlocks'
): ExplorerDataset {
  const isShadow = mode === 'shadow-footprint';
  const targetRelTypes = isShadow
    ? new Set(['ultimate_parent', 'connected_organization', 'subsidiary_of'])
    : new Set(['ten_percent_owner_of', 'director_of', 'officer_of']);
  const matched = edges.filter((e) => targetRelTypes.has(e.relationshipType));
  const rows: ExplorerRow[] = matched.slice(0, 2500).map((e, i) => {
    const relLabel = formatRelationshipLabel(e.relationshipType);
    const subj = normalizeDisplayName(e.subjectLabel);
    const obj = normalizeDisplayName(e.objectLabel);
    return {
      id: `corp-edge-${i}`,
      _filterVal: relLabel,
      cells: {
        subject: subj,
        relation: relLabel,
        object: obj,
        detail: cleanRoleDetail(e.roleDetail, subj) || '—',
        dates: formatCleanDateToken(e.validFrom) || (e.isCurrent ? 'Current' : '—'),
      },
      cellDestinations: {
        subject: {
          kind: 'archetype' as const,
          archetype: (e.subjectKind === 'person'
            ? 'corporate-insider'
            : e.relationshipType === 'connected_organization'
              ? 'pac-committee'
              : 'corporate-family') as EntityArchetypeId,
          key: e.subjectId,
        },
        object: {
          kind: 'archetype' as const,
          archetype: 'corporate-family' as EntityArchetypeId,
          key: e.objectId,
        },
      },
    };
  });
  return {
    title: isShadow
      ? 'Explore corporate parent and connected PAC links'
      : 'Explore 10% ownership and corporate board interlocks',
    subtitle: isShadow
      ? 'Searchable parent-company hierarchies and corporate-sponsored political action committees.'
      : 'Searchable SEC Form 4 and 13D 10% beneficial owners, corporate officers, and board directors.',
    searchPlaceholder: 'Search company, executive, investor, or PAC name…',
    sourceTable: 'spicyentities.projected_relationships',
    activeTab: 'default',
    filterLabel: 'Relationship type',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: matched.length,
    scannedRows: rows.length,
    sliceOrder: matched.length > rows.length ? 'first' : undefined,
    columns: [
      { key: 'subject', label: 'Person or organization' },
      { key: 'relation', label: 'Relationship' },
      { key: 'object', label: 'Company or parent' },
      { key: 'detail', label: 'Role detail' },
      { key: 'dates', label: 'Filed or status', mono: true },
    ],
    rows,
  };
}

export function buildLifecycleExplorerDataset(
  res: ExplorerLifecycleResponse,
  scope: 'agencies' | 'entities'
): ExplorerDataset {
  const rows: ExplorerRow[] = res.items.map((ev, i) => ({
    id: `life-${ev.id}-${i}`,
    _filterVal: formatLifecycleEventKind(ev.eventKind),
    cells: {
      date: ev.date || 'Undated',
      entity: normalizeDisplayName(ev.entityName),
      change: formatLifecycleEventKind(ev.eventKind),
      related: ev.relatedName ? normalizeDisplayName(ev.relatedName) : '—',
      evidence: ev.evidence ? ev.evidence.slice(0, 140) : '—',
    },
    cellDestinations: {
      entity: ev.entityDestination ?? { kind: 'none' },
      ...(ev.relatedDestination ? { related: ev.relatedDestination } : { related: { kind: 'none' } }),
    },
    sortValues: { date: ev.date || '' },
  }));
  return {
    title:
      scope === 'agencies'
        ? 'Explore federal agency reorganizations and lineage'
        : 'Explore organization name and identifier changes',
    subtitle:
      scope === 'agencies'
        ? 'Searchable federal agency splits, mergers, renamings, and statutory successor transitions.'
        : 'Searchable organization renames, mergers, and identifier redirects across public registries.',
    searchPlaceholder:
      scope === 'agencies'
        ? 'Search agency or predecessor (e.g. INS, DHS, Energy, Commerce)…'
        : 'Search organization name, change type, or ID…',
    sourceTable:
      scope === 'agencies' ? 'refspec.agency_events' : 'spicyentities.lifecycle_events',
    activeTab: 'default',
    filterLabel: 'Change type',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows:
      scope === 'agencies' ? res.totalAgencyEvents : res.totalLifecycleEvents,
    scannedRows: rows.length,
    columns: [
      { key: 'date', label: 'Effective date', mono: true },
      { key: 'entity', label: scope === 'agencies' ? 'Successor agency' : 'Organization' },
      { key: 'change', label: 'Transition' },
      { key: 'related', label: scope === 'agencies' ? 'Predecessor' : 'Related record' },
      { key: 'evidence', label: 'Statutory or source note' },
    ],
    rows,
  };
}

export interface ExplorerEntityLookup {
  resolveCourt: (rawCourt: string) => CivicDestination | undefined;
  resolveJudge: (rawJudge: string) => CivicDestination | undefined;
  resolveMember: (rawName: string) => CivicDestination | undefined;
  resolveCompany: (rawName: string) => CivicDestination | undefined;
  resolveFilerOrg: (rawName: string) => CivicDestination | undefined;
}

const CORP_SUFFIX_RE =
  /\b(?:inc|incorporated|llc|llp|lp|ltd|limited|corp|corporation|co|company|plc|holdings?|group|usa|us|primarycare|pharma|pharmaceuticals?|pharmaceutical|laboratories|labs|therapeutics|biotech|biosciences|healthcare|medical)\b\.?/gi;

function cleanEntityKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripCorpSuffixes(raw: string): string {
  return cleanEntityKey(raw.replace(CORP_SUFFIX_RE, ' '));
}

function normalizePersonNameKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(?:hon|judge|justice|magistrate|chief|sen|senator|rep|representative|mr|ms|mrs|dr|jr|sr|ii|iii|iv|v)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCourtKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^u\.?\s*s\.?\s+/i, '')
    .replace(/^united states\s+/i, '')
    .replace(/\bbankr\.?\s*/g, 'bankruptcy court ')
    .replace(/\bn\.?\s*d\.?\s*/g, 'northern district of ')
    .replace(/\bs\.?\s*d\.?\s*/g, 'southern district of ')
    .replace(/\be\.?\s*d\.?\s*/g, 'eastern district of ')
    .replace(/\bw\.?\s*d\.?\s*/g, 'western district of ')
    .replace(/\bc\.?\s*d\.?\s*/g, 'central district of ')
    .replace(/\bm\.?\s*d\.?\s*/g, 'middle district of ')
    .replace(/\bd\.?\s*c\.?\b/g, 'district of columbia')
    .replace(/\bd\.\s*/g, 'district of ')
    .replace(/\bn\.?\s*y\.?\b/g, 'new york')
    .replace(/\bca\b|\bcal\.?\b/g, 'california')
    .replace(/\btx\b|\btex\.?\b/g, 'texas')
    .replace(/\bpa\b|\bpenn\.?\b/g, 'pennsylvania')
    .replace(/\bva\b/g, 'virginia')
    .replace(/\bil\b|\bill\.?\b/g, 'illinois')
    .replace(/\bfl\b|\bfla\.?\b/g, 'florida')
    .replace(/\bga\b/g, 'georgia')
    .replace(/\bdel\.?\b/g, 'delaware')
    .replace(/\bma\b|\bmass\.?\b/g, 'massachusetts')
    .replace(/\bmd\b/g, 'maryland')
    .replace(/\bmo\b/g, 'missouri')
    .replace(/\bmich\.?\b/g, 'michigan')
    .replace(/\bwash\.?\b/g, 'washington')
    .replace(/\bcolo\.?\b/g, 'colorado')
    .replace(/\bariz\.?\b/g, 'arizona')
    .replace(/\bnev\.?\b/g, 'nevada')
    .replace(/\bconn\.?\b/g, 'connecticut')
    .replace(/\bn\.?\s*j\.?\b/g, 'new jersey')
    .replace(/\bdist\.?\b/g, 'district')
    .replace(/\bct\.?\b/g, 'court')
    .replace(/,\s*/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreExplorerOrg(multi: MultiCatalogDataCache, org: OrgEntityMeta): number {
  let score = multi.edgeCountByEntityId.get(org.orgId) ?? 0;
  if (org.secCik) score += 1000;
  if (org.fecCommitteeId) score += 200;
  if (org.uei) score += 50;
  if (org.orgKind === 'sec_registrant') score += 500;
  if (org.orgKind === 'lda_client') score += 100;
  return score;
}

const EXPLORER_LOOKUP_CACHE = new WeakMap<MultiCatalogDataCache, ExplorerEntityLookup>();

function setBestExplorerOrg(
  map: Map<string, OrgEntityMeta>,
  multi: MultiCatalogDataCache,
  key: string,
  org: OrgEntityMeta
): void {
  if (!key || key.length < 3) return;
  const existing = map.get(key);
  if (!existing || scoreExplorerOrg(multi, org) > scoreExplorerOrg(multi, existing)) {
    map.set(key, org);
  }
}

export function getExplorerEntityLookup(multi: MultiCatalogDataCache): ExplorerEntityLookup {
  const cached = EXPLORER_LOOKUP_CACHE.get(multi);
  if (cached) return cached;

  const courtsByNorm = new Map<string, OrgEntityMeta>();
  const orgsByExact = new Map<string, OrgEntityMeta>();
  const orgsByStripped = new Map<string, OrgEntityMeta>();

  for (const org of multi.orgMetaById.values()) {
    const name = org.canonicalName.trim();
    if (!name) continue;
    if (org.orgKind === 'court') {
      const ck = normalizeCourtKey(name);
      if (ck) setBestExplorerOrg(courtsByNorm, multi, ck, org);
      const ckNoOf = ck.replace(/\bof\b/g, '').replace(/\s+/g, ' ').trim();
      if (ckNoOf) setBestExplorerOrg(courtsByNorm, multi, ckNoOf, org);
      const exactCk = cleanEntityKey(name);
      if (exactCk) setBestExplorerOrg(courtsByNorm, multi, exactCk, org);
    }
    const ek = cleanEntityKey(name);
    if (ek) setBestExplorerOrg(orgsByExact, multi, ek, org);
    const sk = stripCorpSuffixes(name);
    if (sk && sk.length >= 4 && !/^(?:american|united|national|federal|general|first|new|us|usa|the)$/.test(sk)) {
      setBestExplorerOrg(orgsByStripped, multi, sk, org);
    }
  }

  const judgesByExact = new Map<string, string>();
  const judgesByFirstLast = new Map<string, string[]>();
  const membersByExact = new Map<string, string>();
  const membersByFirstLast = new Map<string, string[]>();

  for (const person of multi.people.byId.values()) {
    const full = normalizePersonNameKey(person.name);
    if (!full) continue;
    const parts = full.split(' ').filter(Boolean);
    const firstLast = parts.length >= 2 ? `${parts[0]} ${parts[parts.length - 1]}` : full;

    if (person.role === 'judge') {
      if (!judgesByExact.has(full)) judgesByExact.set(full, person.id);
      const list = judgesByFirstLast.get(firstLast);
      if (list) list.push(person.id);
      else judgesByFirstLast.set(firstLast, [person.id]);
    }
    if (person.bioguide || person.role === 'member_of_congress' || person.terms.length > 0) {
      const targetKey = person.bioguide || person.id;
      if (!membersByExact.has(full)) membersByExact.set(full, targetKey);
      const list = membersByFirstLast.get(firstLast);
      if (list) list.push(targetKey);
      else membersByFirstLast.set(firstLast, [targetKey]);
    }
  }

  const validateOrgDest = (org: OrgEntityMeta | undefined): CivicDestination | undefined => {
    if (!org) return undefined;
    const isLinkedAgency = multi.agencyByOrg.has(org.orgId);
    const arch: EntityArchetypeId = archetypeForOrgKind(org.orgKind, isLinkedAgency);
    const validated = validateArchetypeDestination(multi, arch, org.orgId);
    return validated.kind === 'archetype' ? validated : undefined;
  };

  const resolveCourt = (rawCourt: string): CivicDestination | undefined => {
    const trimmed = rawCourt.trim();
    if (!trimmed || trimmed === '—' || /^federal court$/i.test(trimmed)) return undefined;
    const expanded = formatCourtName(trimmed);
    const candidates = [trimmed, expanded];
    for (const cand of candidates) {
      const ck = normalizeCourtKey(cand);
      const ckNoOf = ck.replace(/\bof\b/g, '').replace(/\s+/g, ' ').trim();
      const hit =
        courtsByNorm.get(ck) ??
        courtsByNorm.get(ckNoOf) ??
        courtsByNorm.get(cleanEntityKey(cand)) ??
        (ck.startsWith('district court ')
          ? courtsByNorm.get(`district court ${ck.slice('district court '.length)}`)
          : undefined) ??
        (!ck.includes('bankruptcy') && !ck.includes('district') && !ck.includes('appeals') && !ck.includes('supreme')
          ? courtsByNorm.get(`district court ${ck}`) ?? courtsByNorm.get(`bankruptcy court ${ck}`)
          : undefined);
      if (hit) {
        const dest = validateArchetypeDestination(multi, 'court', hit.orgId);
        if (dest.kind === 'archetype') return dest;
      }
    }
    return undefined;
  };

  const resolveJudge = (rawJudge: string): CivicDestination | undefined => {
    const key = normalizePersonNameKey(rawJudge);
    if (!key || key.length < 4) return undefined;
    const exactId = judgesByExact.get(key);
    if (exactId) {
      const dest = validateArchetypeDestination(multi, 'federal-judge', exactId);
      if (dest.kind === 'archetype') return dest;
    }
    const parts = key.split(' ').filter(Boolean);
    if (parts.length >= 2) {
      const fl = `${parts[0]} ${parts[parts.length - 1]}`;
      const bucket = judgesByFirstLast.get(fl);
      if (bucket && bucket.length === 1) {
        const dest = validateArchetypeDestination(multi, 'federal-judge', bucket[0]);
        if (dest.kind === 'archetype') return dest;
      }
    }
    return undefined;
  };

  const resolveMember = (rawName: string): CivicDestination | undefined => {
    const key = normalizePersonNameKey(rawName);
    if (!key || key.length < 4) return undefined;
    const exactKey = membersByExact.get(key);
    if (exactKey) {
      const dest = validateArchetypeDestination(multi, 'member-of-congress', exactKey);
      if (dest.kind === 'archetype') return dest;
    }
    const parts = key.split(' ').filter(Boolean);
    if (parts.length >= 2) {
      const fl = `${parts[0]} ${parts[parts.length - 1]}`;
      const bucket = membersByFirstLast.get(fl);
      if (bucket && bucket.length === 1) {
        const dest = validateArchetypeDestination(multi, 'member-of-congress', bucket[0]);
        if (dest.kind === 'archetype') return dest;
      }
    }
    return undefined;
  };

  const resolveCompany = (rawName: string): CivicDestination | undefined => {
    const cleaned = rawName.trim();
    if (!cleaned || /^overall$/i.test(cleaned) || /^all manufacturers/i.test(cleaned)) return undefined;
    const ek = cleanEntityKey(cleaned);
    const exact = orgsByExact.get(ek);
    if (exact) return validateOrgDest(exact);
    const sk = stripCorpSuffixes(cleaned);
    if (sk && sk.length >= 4) {
      const stripped = orgsByStripped.get(sk);
      if (stripped) return validateOrgDest(stripped);
      const tokens = sk.split(' ').filter(Boolean);
      if (tokens.length >= 2 && tokens[0].length >= 5) {
        const leadHit = orgsByStripped.get(tokens[0]);
        if (leadHit && leadHit.secCik) return validateOrgDest(leadHit);
      }
    }
    return undefined;
  };

  const resolveFilerOrg = (rawName: string): CivicDestination | undefined => {
    const cleaned = rawName.trim();
    if (!cleaned || /^public filer$/i.test(cleaned) || cleaned.includes(',')) return undefined;
    const ek = cleanEntityKey(cleaned);
    const exact = orgsByExact.get(ek);
    if (exact) return validateOrgDest(exact);
    const sk = stripCorpSuffixes(cleaned);
    if (sk && sk.length >= 5) {
      const stripped = orgsByStripped.get(sk);
      if (stripped) return validateOrgDest(stripped);
    }
    return undefined;
  };

  const lookup: ExplorerEntityLookup = {
    resolveCourt,
    resolveJudge,
    resolveMember,
    resolveCompany,
    resolveFilerOrg,
  };
  EXPLORER_LOOKUP_CACHE.set(multi, lookup);
  return lookup;
}

const LDA_ISSUE_TO_CRS_TOPIC_SLUG: Record<string, string> = {
  HCR: 'health',
  MMM: 'health',
  PHA: 'health',
  TAX: 'taxation',
  BUD: 'economics-and-public-finance',
  ENG: 'energy',
  FUE: 'energy',
  UTI: 'energy',
  ENV: 'environmental-protection',
  DEF: 'armed-forces-and-national-security',
  FIN: 'finance-and-financial-sector',
  BAN: 'finance-and-financial-sector',
  TEC: 'science-technology-communications',
  CPI: 'science-technology-communications',
  TRD: 'foreign-trade-and-international-finance',
  TRA: 'transportation-and-public-works',
  EDU: 'education',
  AGR: 'agriculture-and-food',
  HOU: 'housing-and-community-development',
  IMM: 'immigration',
  LAW: 'crime-and-law-enforcement',
  LBR: 'labor-and-employment',
  RET: 'social-welfare',
  VET: 'armed-forces-and-national-security',
};

export function resolveLdaIssueTopicSlug(issueCode: string): string | undefined {
  return LDA_ISSUE_TO_CRS_TOPIC_SLUG[issueCode.trim().toUpperCase()];
}

export function resolveLdaIssueTopicHref(issueCode: string): string | undefined {
  const slug = resolveLdaIssueTopicSlug(issueCode);
  return slug ? `#/topic/${slug}` : undefined;
}
