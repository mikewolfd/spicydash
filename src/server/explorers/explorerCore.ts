import type { EntityArchetypeId } from '../../types/navigation.ts';
import type {
  DataTableColumn,
  DataTableRow,
} from '../../types/visualizations.ts';
import type {
  DashboardExplorerFilterOption,
  DashboardExplorerTab,
} from '../../types/entities.ts';
import { asOptionalNumber, asString as s } from '../../utils/civicPrimitives.ts';
import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../utils/civicLabelFormatters.ts';
import {
  formatRelationshipLabel,
  formatUsdCompact,
} from '../../utils/formatters.ts';
import {
  openReleaseTableParts,
  readBoundedParquetSlice,
  readFilteredReleaseTable,
} from '../core/parquetSlice.ts';
import { logDegradedRead } from '../logger.ts';
import type { CatalogManifestCache } from '../manifestService.ts';
import type { getMultiCatalogData } from '../graph/graphStore.ts';

export type ExplorerMultiCatalogData = Awaited<ReturnType<typeof getMultiCatalogData>>;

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
  /** Value the filter compares with. */
  _filterVal?: string;
  /** Further filter values, for a row that belongs to more than one filter option. */
  _extraFilterVals?: string[];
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
  sliceOrder?: 'first' | 'last' | 'most_recent';
  scopeNote?: string;
  columns: DataTableColumn[];
  rows: ExplorerRow[];
  /** Adds links to the rows of one page, so that large datasets do not hold them for every row. */
  decorateRow?: (row: ExplorerRow) => ExplorerRow;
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

/** Tables up to this size are searched in full. Larger ones wait for the search engine. */
const FULL_READ_MAX_ROWS = 200_000;
/** Compressed size of the requested columns only: a table can be large because of one text column. */
const FULL_READ_MAX_COLUMN_BYTES = 32 * 1024 * 1024;
/** Raw rows of larger full reads are not kept in the shared slice cache next to the built dataset. */
const SHARED_CACHE_MAX_ROWS = 50_000;

const FAILED_READS = new WeakMap<ExplorerManifest, string[]>();

export type ExplorerManifest = Parameters<typeof readBoundedParquetSlice>[0];

/** Tables that could not be read for this manifest object, even when a loader handled the error. */
export function failedExplorerReads(manifest: ExplorerManifest): string[] {
  return FAILED_READS.get(manifest) ?? [];
}

async function requestedColumnBytes(
  manifest: ExplorerManifest,
  tableName: string,
  columns: string[]
): Promise<number> {
  const wanted = new Set(columns);
  let bytes = 0;
  for (const part of await openReleaseTableParts(manifest, tableName)) {
    for (const group of part.meta.row_groups) {
      for (const { meta_data: column } of group.columns) {
        if (column && wanted.has(column.path_in_schema[0])) {
          bytes += Number(column.total_compressed_size);
        }
      }
    }
  }
  return bytes;
}

async function canReadAllRows(
  manifest: ExplorerManifest,
  tableName: string,
  columns: string[],
  maxFullRows: number
): Promise<boolean> {
  const rowCount = manifest.byTableName[tableName]?.rowCount ?? 0;
  if (rowCount <= 0 || rowCount > maxFullRows) return false;
  return (await requestedColumnBytes(manifest, tableName, columns)) <= FULL_READ_MAX_COLUMN_BYTES;
}

/**
 * Reads the rows an explorer searches: the whole table when it is small enough, otherwise
 * `maxRows` rows from one end. With `requireComplete` a table that no longer fits is an
 * error instead of a silent sample. `maxFullRows` raises the row limit for one table that has
 * many short rows. Errors reject; do not turn them into an empty list.
 */
export async function readExplorerSliceRows(
  manifest: ExplorerManifest,
  tableName: string,
  columns: string[],
  maxRows = 1500,
  hardCap = 1500,
  options?: { fromHead?: boolean; requireComplete?: boolean; maxFullRows?: number }
): Promise<Record<string, unknown>[]> {
  try {
    const readAll = await canReadAllRows(
      manifest,
      tableName,
      columns,
      options?.maxFullRows ?? FULL_READ_MAX_ROWS
    );
    if (!readAll && options?.requireComplete) {
      throw new Error(`${tableName} is too large to read in full`);
    }
    const rowCount = manifest.byTableName[tableName]?.rowCount ?? 0;
    if (readAll && rowCount > SHARED_CACHE_MAX_ROWS) {
      return await readFilteredReleaseTable(manifest, tableName, columns, undefined);
    }
    const res = await readBoundedParquetSlice(
      manifest,
      tableName,
      columns,
      readAll ? rowCount : maxRows,
      readAll ? rowCount : hardCap,
      { fromHead: options?.fromHead }
    );
    return res.rows;
  } catch (err) {
    FAILED_READS.set(manifest, [...failedExplorerReads(manifest), tableName]);
    logDegradedRead('dashboardExplorer', tableName, err);
    throw err;
  }
}

export function fmtExplorerUsd(v: number): string {
  if (!Number.isFinite(v) || v === 0) return '—';
  return formatUsdCompact(v);
}

export const NOT_REPORTED = 'Not reported';

/** Formats a dollar amount as reported: a missing amount is not $0, and $0 is not missing. */
export function fmtReportedUsd(value: unknown): string {
  const amount = asOptionalNumber(value);
  return amount === null ? NOT_REPORTED : formatUsdCompact(amount);
}

/** Formats a count as reported, with the same rule for missing values. */
export function fmtReportedCount(value: unknown): string {
  const count = asOptionalNumber(value);
  return count === null ? NOT_REPORTED : count.toLocaleString('en-US');
}

/**
 * Sort values for the numbers and dates that a record reports. Missing ones are left
 * out, so that they sort last in both directions.
 */
export function reportedSortValues(
  values: Record<string, number | string | null | undefined>
): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && value !== '') out[key] = value;
  }
  return out;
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

const MISSING_CELL_RE =
  /^(?:[—–-]*|n\/a|undated|unknown|not (?:reported|recorded|stated|listed|available|loaded)\b.*|unreadable\b.*)$/i;
/** Money, percentages, decimals, grouped or signed numbers and US dates: text order is wrong for these. */
const FORMATTED_QUANTITY_RE =
  /^(?:[+−-]?\s?\$\s?[\d,.]+\s?[KMBT]?(?: per share)?|[+−-]?[\d,]*\.\d+\s?[KMBT%]?|[+−-]?\d[\d,]*\s?[KMBT%]|[+−-]\d[\d,]*|\d{1,3}(?:,\d{3})+(?: [a-z ]+)?|\d{1,2}\/\d{1,2}\/\d{2,4})$/i;

/**
 * Whether a column can be put in a true order: it has typed sort values, or its text
 * is words, codes, years or ISO dates that sort correctly as text.
 */
export function isSortableExplorerColumn(rows: DataTableRow[], key: string): boolean {
  let shown = 0;
  let quantities = 0;
  for (const row of rows) {
    if (row.sortValues?.[key] !== undefined) return true;
    const text = (row.cells[key] ?? '').trim();
    if (MISSING_CELL_RE.test(text)) continue;
    shown += 1;
    if (FORMATTED_QUANTITY_RE.test(text)) quantities += 1;
  }
  return shown === 0 || quantities * 4 < shown;
}

/** Turns sorting off for the columns that would come out in the wrong order. */
export function withSortableColumns(columns: DataTableColumn[], rows: DataTableRow[]): DataTableColumn[] {
  return columns.map((col) =>
    col.sortable !== false && !isSortableExplorerColumn(rows, col.key) ? { ...col, sortable: false } : col
  );
}

type SortKey = number | string | null;

function toSortKey(value: number | string | undefined): SortKey {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = (value ?? '').trim();
  return MISSING_CELL_RE.test(text) ? null : text;
}

/** Orders two sort keys. A missing value comes last in either direction. */
export function compareSortKeys(a: SortKey, b: SortKey, dir: 'asc' | 'desc'): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  const order =
    typeof a === 'number' && typeof b === 'number'
      ? a - b
      : explorerCollator.compare(String(a), String(b));
  return dir === 'asc' ? order : -order;
}

function sortExplorerRows<T extends DataTableRow>(rows: T[], column: string, dir: 'asc' | 'desc'): T[] {
  const typed = rows.some((r) => r.sortValues?.[column] !== undefined);
  if (!typed && !isSortableExplorerColumn(rows, column)) return rows;
  return rows
    .map((row) => ({ row, key: toSortKey(typed ? row.sortValues?.[column] : row.cells[column]) }))
    .sort((a, b) => compareSortKeys(a.key, b.key, dir))
    .map(({ row }) => row);
}

/**
 * Pure filtering, sorting, and pagination helper (also unit-tested directly).
 */
export function filterSortPaginateExplorerRows<T extends ExplorerRow>(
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
        (r._filterVal ?? '').toLowerCase() === fLower ||
        Boolean(r._extraFilterVals?.some((v) => v.toLowerCase() === fLower))
    );
  }
  if (terms.length > 0) {
    matching = matching.filter((r) => {
      const blob = r._searchBlob ?? buildSearchBlob(r);
      return terms.every((t) => blob.includes(t));
    });
  }

  if (params.sort) {
    matching = sortExplorerRows(matching, params.sort, params.dir === 'asc' ? 'asc' : 'desc');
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
      sortValues: reportedSortValues({ dates: e.validFrom }),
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
