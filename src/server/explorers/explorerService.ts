import { getStableDashboardTitle } from '../../data/dashboardDirectory.ts';
import type { DataTableRow } from '../../types/visualizations.ts';
import type { DashboardExploreResponse } from '../../types/entities.ts';
import { escapeCsvCell } from '../../utils/civicPrimitives.ts';
import {
  buildCivicCsvFilename,
  formatCsvScopeComment,
} from '../../utils/downloadFile.ts';
import {
  formatExplorerScopeClause,
  formatExplorerScopeText,
} from '../../utils/coverageDisplay.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import { validateRowCellDestinations } from '../dossiers/linkValidator.ts';
import { getMultiCatalogData } from '../graph/graphStore.ts';
import { logDegradedRead } from '../logger.ts';
import { getLiveManifest, type CatalogManifestCache } from '../manifestService.ts';
import { loadCongressBillsPage } from './datasets/congressBillsExplorer.ts';
import {
  buildSearchBlob,
  failedExplorerReads,
  filterSortPaginateExplorerRows,
  withSortableColumns,
  type DashboardExploreParams,
  type ExplorerDataset,
  type ExplorerDatasetLoader,
  type ExplorerRow,
} from './explorerCore.ts';
import { CANONICAL_EXPLORER_REGISTRY } from './canonicalExplorerRegistry.ts';

/** Search text is prepared once per row, except for tables where that would use too much memory. */
const MAX_ROWS_WITH_SEARCH_TEXT = 50_000;

interface KnownTabs {
  ids: Set<string>;
  /** Tab that opens when none is requested; unknown until a request without a tab was served. */
  defaultTab?: string;
}

async function buildExplorerDataset(
  loader: ExplorerDatasetLoader,
  requestedTab: string | undefined,
  readManifest: () => Promise<CatalogManifestCache>
): Promise<ExplorerDataset> {
  // A manifest object of its own for this load, so that failed reads can be told apart per load.
  const manifest = { ...(await readManifest()) };
  const dataset = await loader({
    manifest,
    tableCount: (name) => manifest.tableRowCounts[name],
    requestedTab,
  });
  // Several loaders replace a failed read with an empty list. An empty list would be shown,
  // and cached, as "no records", so the whole load fails instead and the reader can retry.
  if (failedExplorerReads(manifest).length > 0) {
    throw new Error('These records could not be loaded right now. Please try again.');
  }
  if (dataset.rows.length <= MAX_ROWS_WITH_SEARCH_TEXT) {
    for (const row of dataset.rows) row._searchBlob ??= buildSearchBlob(row);
  }
  return { ...dataset, columns: withSortableColumns(dataset.columns, dataset.rows) };
}

/**
 * Loads explorer datasets and keeps them for ten minutes. Entries are stored under the tab
 * that was really opened, so an unknown tab name shares the entry of the default tab.
 */
export function createExplorerDatasetStore(
  registry: Record<string, ExplorerDatasetLoader>,
  readManifest: () => Promise<CatalogManifestCache> = getLiveManifest
) {
  const cache = new TtlCache<ExplorerDataset>({ ttlMs: 10 * 60 * 1000, maxEntries: 24 });
  const tabsByDashboard = new Map<string, KnownTabs>();

  const resolveTab = (insightId: string, requestedTab: string | undefined): string | undefined => {
    const known = tabsByDashboard.get(insightId);
    if (!known) return requestedTab;
    return requestedTab && known.ids.has(requestedTab) ? requestedTab : known.defaultTab;
  };

  return {
    async load(insightId: string, requestedTab?: string): Promise<ExplorerDataset> {
      if (!Object.prototype.hasOwnProperty.call(registry, insightId)) {
        throw new Error('This dashboard has no searchable records.');
      }
      const tab = resolveTab(insightId, requestedTab);
      const key = `${insightId}::${tab ?? ''}`;
      const dataset = await cache.getOrLoad(key, () =>
        buildExplorerDataset(registry[insightId], tab, readManifest)
      );

      const openedDefault = !tab || tab !== dataset.activeTab;
      tabsByDashboard.set(insightId, {
        ids: new Set([dataset.activeTab, ...(dataset.tabs ?? []).map((t) => t.id)]),
        defaultTab: openedDefault ? dataset.activeTab : tabsByDashboard.get(insightId)?.defaultTab,
      });
      if (openedDefault) {
        cache.delete(key);
        cache.set(`${insightId}::${dataset.activeTab}`, dataset);
      }
      return dataset;
    },
    get size(): number {
      return cache.size;
    },
  };
}

const DATASET_STORE = createExplorerDatasetStore(CANONICAL_EXPLORER_REGISTRY);

interface ExplorerSelection {
  dataset: ExplorerDataset;
  rows: ExplorerRow[];
  totalRows: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** The rows a request asks for: one page, or every match for a download. */
async function selectExplorerRows(
  params: DashboardExploreParams,
  scope: 'page' | 'all'
): Promise<ExplorerSelection> {
  if (params.insightId === 'bill-version-changes' && params.tab === 'bills') {
    const bills = await loadCongressBillsPage(params, scope);
    return { ...bills, rows: bills.dataset.rows };
  }
  const dataset = await DATASET_STORE.load(params.insightId, params.tab);
  const sortable = dataset.columns.some((c) => c.key === params.sort && c.sortable !== false);
  const rule = params.filter ? dataset.filterRule?.(params.filter) : null;
  const { matchingRows, pageRows, ...paging } = filterSortPaginateExplorerRows(rule ? dataset.rows.filter(rule) : dataset.rows, {
    ...params,
    ...(rule ? { filter: 'all' } : {}),
    sort: sortable ? params.sort : undefined,
  });
  const rows = scope === 'all' ? matchingRows : pageRows;
  return {
    ...paging,
    dataset,
    rows: scope === 'page' && dataset.decorateRow ? rows.map(dataset.decorateRow) : rows,
  };
}

export async function queryDashboardExplorer(
  params: DashboardExploreParams
): Promise<DashboardExploreResponse> {
  const { dataset, rows, totalRows, page, pageSize, totalPages } = await selectExplorerRows(params, 'page');

  const multiData = await getMultiCatalogData().catch((err) => {
    logDegradedRead('explorers', 'link_validator_graph', err);
    return null;
  });
  // Strip the internal fields and validate all outgoing archetype links (IA-14)
  const cleanRows: DataTableRow[] = rows.map(
    ({ _filterVal: _f, _extraFilterVals: _e, _searchBlob: _b, _agency: _a, ...rest }) => {
      const validated = multiData
        ? validateRowCellDestinations(multiData, rest.cells, rest.cellDestinations)
        : rest.cellDestinations;
      return {
        ...rest,
        ...(validated ? { cellDestinations: validated } : { cellDestinations: undefined }),
      };
    }
  );

  return {
    insightId: params.insightId,
    title: dataset.title,
    subtitle: dataset.subtitle,
    searchPlaceholder: dataset.searchPlaceholder,
    sourceTable: dataset.sourceTable,
    tabs: dataset.tabs,
    activeTab: dataset.activeTab,
    filterLabel: dataset.filterLabel,
    filterOptions: dataset.filterOptions,
    activeFilter: params.filter || 'all',
    query: params.query || '',
    sort: params.sort,
    dir: params.dir === 'asc' ? 'asc' : 'desc',
    page,
    pageSize,
    totalRows,
    totalPages,
    scannedRows: dataset.scannedRows,
    sourceTotalRows: dataset.sourceTotalRows,
    sliceOrder:
      typeof dataset.sourceTotalRows === 'number' &&
      typeof dataset.scannedRows === 'number' &&
      dataset.sourceTotalRows > dataset.scannedRows
        ? (dataset.sliceOrder ?? 'last')
        : undefined,
    scopeNote: dataset.scopeNote,
    columns: dataset.columns,
    rows: cleanRows,
  };
}

export interface ExplorerCsvStreamPlan {
  filename: string;
  rowCount: number;
  scopeComment?: string;
  columns: { key: string; label: string }[];
  rows: { cells: Record<string, string> }[];
}

export async function prepareDashboardExplorerCsvStream(
  params: DashboardExploreParams
): Promise<ExplorerCsvStreamPlan> {
  const { dataset, rows: matchingRows, totalRows } = await selectExplorerRows(params, 'all');

  const effectiveSliceOrder = dataset.sliceOrder ?? 'last';
  const scopeClause = formatExplorerScopeClause({
    scannedRows: dataset.scannedRows,
    sourceTotalRows: dataset.sourceTotalRows,
    sliceOrder: effectiveSliceOrder,
  });
  const scopeText = [
    scopeClause
      ? formatExplorerScopeText({
          totalMatches: totalRows,
          scannedRows: dataset.scannedRows,
          sourceTotalRows: dataset.sourceTotalRows,
          sliceOrder: effectiveSliceOrder,
        })
      : '',
    matchingRows.length < totalRows
      ? `This file holds the first ${matchingRows.length.toLocaleString('en-US')} of ${totalRows.toLocaleString('en-US')} matching records`
      : '',
    dataset.scopeNote ?? '',
  ]
    .filter(Boolean)
    .join('. ');

  const baseTitle = getStableDashboardTitle(params.insightId, dataset.title);
  const isNonDefaultTab =
    Boolean(dataset.tabs && dataset.tabs.length > 1 && dataset.activeTab !== dataset.tabs[0]?.id);
  const activeTabLabel = isNonDefaultTab
    ? dataset.tabs?.find((t) => t.id === dataset.activeTab)?.label ?? dataset.activeTab
    : undefined;
  const activeFilterLabel =
    params.filter && params.filter !== 'all'
      ? dataset.filterOptions?.find((o) => o.value === params.filter)?.label ?? params.filter
      : undefined;
  const filename = buildCivicCsvFilename({
    baseTitle,
    tabLabel: activeTabLabel,
    filterValue: activeFilterLabel,
    queryText: params.query,
  });

  return {
    filename,
    rowCount: matchingRows.length,
    scopeComment: scopeText ? formatCsvScopeComment(scopeText) : undefined,
    columns: dataset.columns.map((c) => ({ key: c.key, label: c.label })),
    rows: matchingRows,
  };
}

export { escapeCsvCell };
