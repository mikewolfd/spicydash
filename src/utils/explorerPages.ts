/** Answers a reader's search, filter, sort, page or download from one published records table. */
import { getStableDashboardTitle } from '../data/dashboardDirectory.ts';
import type {
  DashboardExploreResponse,
  DashboardExplorerFilterOption,
  DashboardExplorerTab,
} from '../types/entities.ts';
import type { DataTableColumn, DataTableRow } from '../types/visualizations.ts';
import { selectCongressBills, type PublishedBills } from './billExplorer.ts';
import { selectBlockedRows, tableFiles, type BlockedExplorer } from './explorerBlocks.ts';
import { formatExplorerScopeClause, formatExplorerScopeText } from './coverageDisplay.ts';
import { buildCivicCsvFilename, formatCsvScopeComment } from './downloadFile.ts';
import {
  filterSortPaginateExplorerRows,
  type DashboardExploreParams,
  type ExplorerRow,
} from './explorerRows.ts';
import { tableForCsv, writeCsv } from './tableCsv.ts';

/** A dashboard's records table as published: every row, with checked links. */
export interface PublishedExplorer {
  insightId: string;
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
  /** Set for the table of bills, whose rows are written when they are shown. */
  bills?: PublishedBills;
}

/** Rows the site shows at a time. */
export const EXPLORER_PAGE_SIZE = 10;

/** The first page of every tab of a dashboard, in one small file. */
export interface ExplorerFirstPages {
  defaultTab: string;
  tabs: Record<string, DashboardExploreResponse>;
}

/** Addresses may name an agency by code; the build lists that code among the row's filter values. */
function selectRows(explorer: PublishedExplorer, params: DashboardExploreParams) {
  if (explorer.bills) return selectCongressBills(explorer.bills, params);
  const sortable = explorer.columns.some((c) => c.key === params.sort && c.sortable !== false);
  return filterSortPaginateExplorerRows(explorer.rows, {
    ...params,
    sort: sortable ? params.sort : undefined,
  });
}

function toShownRow({
  _filterVal: _f,
  _extraFilterVals: _e,
  _searchBlob: _b,
  _agency: _a,
  ...row
}: ExplorerRow): DataTableRow {
  return row;
}

type ShownPage = Pick<DashboardExploreResponse, 'page' | 'pageSize' | 'totalRows' | 'totalPages' | 'listedRows'> & {
  pageRows: ExplorerRow[];
};

function describePage(
  explorer: Omit<PublishedExplorer, 'rows' | 'bills'>,
  params: DashboardExploreParams,
  { pageRows, page, pageSize, totalRows, totalPages, listedRows }: ShownPage
): DashboardExploreResponse {
  const isSlice =
    typeof explorer.sourceTotalRows === 'number' &&
    typeof explorer.scannedRows === 'number' &&
    explorer.sourceTotalRows > explorer.scannedRows;
  return {
    ...explorer,
    activeFilter: params.filter || 'all',
    query: params.query || '',
    sort: params.sort,
    dir: params.dir === 'asc' ? 'asc' : 'desc',
    page,
    pageSize,
    totalRows,
    totalPages,
    listedRows,
    sliceOrder: isSlice ? (explorer.sliceOrder ?? 'last') : undefined,
    rows: pageRows.map(toShownRow),
  };
}

export function pageOfExplorer(explorer: PublishedExplorer, params: DashboardExploreParams): DashboardExploreResponse {
  const { bills, rows, ...described } = explorer;
  const { pageRows, page, pageSize, totalRows, totalPages } = selectRows(explorer, params);
  return describePage(described, params, {
    pageRows,
    page,
    pageSize,
    totalRows,
    totalPages,
    listedRows: bills ? undefined : rows.length,
  });
}

/** A table as the build publishes it: whole, or cut into blocks when it is large. */
export type ExplorerFile = PublishedExplorer | BlockedExplorer;

/** `folder` holds the blocks of a large table. */
export async function pageOfFile(
  file: ExplorerFile,
  folder: string,
  params: DashboardExploreParams,
  signal?: AbortSignal
): Promise<DashboardExploreResponse> {
  if (!('blocks' in file)) return pageOfExplorer(file, params);
  const { blocks, ...described } = file;
  const { readAll: _all, ...shown } = await selectBlockedRows(file, params, tableFiles(folder, signal));
  return describePage(described, params, { ...shown, listedRows: blocks.isBills ? undefined : blocks.rows });
}

export async function csvOfFile(
  file: ExplorerFile,
  folder: string,
  params: DashboardExploreParams,
  signal?: AbortSignal
): Promise<ExplorerCsv> {
  if (!('blocks' in file)) return csvOfExplorer(file, params);
  const { readAll } = await selectBlockedRows(file, params, tableFiles(folder, signal));
  return writeExplorerCsv(file, params, await readAll());
}

export interface ExplorerCsv {
  filename: string;
  rowCount: number;
  csv: string;
}

/** Every matching row as CSV. Its first line says what the file leaves out, if anything. */
export function csvOfExplorer(explorer: PublishedExplorer, params: DashboardExploreParams): ExplorerCsv {
  return writeExplorerCsv(explorer, params, selectRows(explorer, params).matchingRows);
}

function writeExplorerCsv(
  explorer: Omit<PublishedExplorer, 'rows' | 'bills'>,
  params: DashboardExploreParams,
  matchingRows: ExplorerRow[]
): ExplorerCsv {
  const slice = {
    scannedRows: explorer.scannedRows,
    sourceTotalRows: explorer.sourceTotalRows,
    sliceOrder: explorer.sliceOrder ?? 'last',
  };
  const scopeText = [
    formatExplorerScopeClause(slice)
      ? formatExplorerScopeText({ totalMatches: matchingRows.length, ...slice })
      : '',
    explorer.scopeNote ?? '',
  ]
    .filter(Boolean)
    .join('. ');

  const isNonDefaultTab =
    (explorer.tabs?.length ?? 0) > 1 && explorer.activeTab !== explorer.tabs?.[0]?.id;
  const filename = buildCivicCsvFilename({
    baseTitle: getStableDashboardTitle(explorer.insightId, explorer.title),
    tabLabel: isNonDefaultTab
      ? (explorer.tabs?.find((t) => t.id === explorer.activeTab)?.label ?? explorer.activeTab)
      : undefined,
    filterValue:
      params.filter && params.filter !== 'all'
        ? (explorer.filterOptions?.find((o) => o.value === params.filter)?.label ?? params.filter)
        : undefined,
    queryText: params.query,
  });
  const { headings, lines } = tableForCsv(explorer.columns, matchingRows);
  const csv = writeCsv([headings, ...lines]);
  return {
    filename,
    rowCount: matchingRows.length,
    csv: scopeText ? `${formatCsvScopeComment(scopeText)}\n${csv}` : csv,
  };
}
