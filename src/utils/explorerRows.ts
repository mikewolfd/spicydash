/**
 * Search, filters, sorting and pages of a dashboard's records table. The build uses it to
 * prepare the tables and the browser to answer a reader, so both agree.
 */
import type { DataTableColumn, DataTableRow } from '../types/visualizations.ts';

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
  /** The agency exactly as the source names it, for the filter of one agency and its offices. */
  _agency?: { name: string; code: string; rin: string };
};

const explorerCollator = new Intl.Collator('en-US', {
  numeric: true,
  sensitivity: 'base',
});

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

const sortKeysOf = (rows: readonly DataTableRow[], column: string): SortKey[] => {
  const typed = rows.some((r) => r.sortValues?.[column] !== undefined);
  return rows.map((row) => toSortKey(typed ? row.sortValues?.[column] : row.cells[column]));
};

/** The place of each row when a column is put in order. Equal values share a place, and a missing value has none. */
export function rankRows(rows: readonly DataTableRow[], column: string): (number | null)[] {
  const keys = sortKeysOf(rows, column);
  const ranks: (number | null)[] = keys.map(() => null);
  const inOrder = keys.flatMap((key, at) => (key === null ? [] : [{ key, at }])).sort((a, b) => compareSortKeys(a.key, b.key, 'asc'));
  let rank = 0;
  inOrder.forEach(({ key, at }, n) => {
    if (n > 0 && compareSortKeys(inOrder[n - 1].key, key, 'asc') !== 0) rank++;
    ranks[at] = rank;
  });
  return ranks;
}

function sortExplorerRows<T extends DataTableRow>(rows: T[], column: string, dir: 'asc' | 'desc'): T[] {
  const typed = rows.some((r) => r.sortValues?.[column] !== undefined);
  if (!typed && !isSortableExplorerColumn(rows, column)) return rows;
  const keys = sortKeysOf(rows, column);
  return rows
    .map((row, i) => ({ row, key: keys[i] }))
    .sort((a, b) => compareSortKeys(a.key, b.key, dir))
    .map(({ row }) => row);
}

/** Which of the matching rows a page shows. A page past the end is the last one. */
export function pageRange(totalRows: number, params: Pick<DashboardExploreParams, 'page' | 'pageSize'>) {
  const pageSize = Math.max(5, Math.min(100, params.pageSize ?? 25));
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const page = Math.max(1, Math.min(totalPages, params.page ?? 1));
  const start = (page - 1) * pageSize;
  return { totalRows, totalPages, page, pageSize, start, end: start + pageSize };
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

  const { start, end, ...page } = pageRange(matching.length, params);
  return { ...page, matchingRows: matching, pageRows: matching.slice(start, end) };
}
