import type { EntityArchetypeId } from '../../types/navigation.ts';
import type {
  DataTableColumn,
  DataTableRow,
} from '../../types/visualizations.ts';
import type {
  DashboardExplorerFilterOption,
  DashboardExplorerTab,
  ExplorerSliceOrder,
} from '../../types/entities.ts';
import {
  asString as s } from '../../utils/civicPrimitives.ts';
import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../utils/civicLabelFormatters.ts';
import {
  formatLifecycleEventKind,
  formatRelationshipLabel,
  formatUsdCompact,
} from '../../utils/formatters.ts';
import { readBoundedParquetSlice } from '../core/parquetSlice.ts';
import { logDegradedRead } from '../logger.ts';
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

export type ExplorerRow = DataTableRow & {
  /** The value listed in the filter menu. */
  _filterVal?: string;
  /** Other exact values that select this row, such as the ones chart bars use. */
  _alsoMatches?: string[];
  _searchBlob?: string;
};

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
  sliceOrder?: ExplorerSliceOrder;
  scopeNote?: string;
  /** Lookup tables that failed, so the names, dates or links they add are missing. */
  missingDetailTables?: string[];
  columns: DataTableColumn[];
  rows: ExplorerRow[];
}

export interface ExplorerLoaderContext {
  manifest: CatalogManifestCache;
  tableCount: (name: string) => number | undefined;
  requestedTab?: string;
  /** Tables that only add names, dates or links and could not be read. */
  missingLookups: Set<string>;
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

/**
 * Reads the table a view lists. A failure is thrown, so the reader sees a load
 * error instead of an empty table.
 */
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

/**
 * Reads a table that only adds names, dates or links to rows from another
 * table. A failure is recorded on the context, so the response can say what is
 * missing.
 */
export async function readExplorerLookupRows(
  ctx: Pick<ExplorerLoaderContext, 'manifest' | 'missingLookups'>,
  tableName: string,
  columns: string[],
  maxRows?: number,
  hardCap?: number,
  options?: { fromHead?: boolean }
): Promise<Record<string, unknown>[]> {
  try {
    return await readExplorerSliceRows(ctx.manifest, tableName, columns, maxRows, hardCap, options);
  } catch (err) {
    logDegradedRead('dashboardExplorer', tableName, err);
    ctx.missingLookups.add(tableName);
    return [];
  }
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
  T extends DataTableRow &
    Pick<ExplorerRow, '_filterVal' | '_alsoMatches' | '_searchBlob'>,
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
      (r) =>
        r._filterVal?.toLowerCase() === fLower ||
        r._alsoMatches?.some((value) => value.toLowerCase() === fLower)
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
  const rows: ExplorerRow[] = matched.map((e, i) => {
    const relLabel = formatRelationshipLabel(e.relationshipType);
    const subj = normalizeDisplayName(e.subjectLabel);
    const obj = normalizeDisplayName(e.objectLabel);
    return {
      id: `corp-edge-${i}`,
      _filterVal: relLabel,
      _alsoMatches: [isShadow ? obj : subj],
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
