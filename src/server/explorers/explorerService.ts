import type { DataTableRow } from '../../types/visualizations.ts';
import type { DashboardExploreResponse } from '../../types/entities.ts';
import { buildCsvDocument } from '../../utils/displayNormalization.ts';
import {
  formatExplorerScopeClause,
  formatExplorerScopeText,
} from '../../utils/coverageDisplay.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import { getLiveManifest } from '../manifestService.ts';
import { buildCongressBillsDataset } from './datasets/billDiffsExplorer.ts';
import {
  buildSearchBlob,
  filterSortPaginateExplorerRows,
  type DashboardExploreParams,
  type ExplorerDashboardId,
  type ExplorerDataset,
} from './explorerCore.ts';
import { EXPLORER_REGISTRY } from './registry.ts';

const DATASET_CACHE = new TtlCache<ExplorerDataset>({
  ttlMs: 10 * 60 * 1000,
  maxEntries: 64,
});

function isExplorerDashboardId(id: string): id is ExplorerDashboardId {
  return Object.prototype.hasOwnProperty.call(EXPLORER_REGISTRY, id);
}

async function loadExplorerDataset(
  insightId: string,
  requestedTab?: string
): Promise<ExplorerDataset> {
  const cacheKey = `${insightId}::${requestedTab || 'default'}`;
  const cached = DATASET_CACHE.get(cacheKey);
  if (cached) return cached;

  const manifest = await getLiveManifest();
  const tableCount = (name: string) => manifest.tableRowCounts[name];

  const dataset: ExplorerDataset = isExplorerDashboardId(insightId)
    ? await EXPLORER_REGISTRY[insightId]({ manifest, tableCount, requestedTab })
    : {
        title: 'Explore Records',
        subtitle: 'No explorer dataset configured for this dashboard.',
        searchPlaceholder: 'Search records...',
        sourceTable: 'spicygov',
        activeTab: 'default',
        columns: [],
        rows: [],
      };

  for (const row of dataset.rows) {
    if (!row._searchBlob) row._searchBlob = buildSearchBlob(row);
  }

  DATASET_CACHE.set(cacheKey, dataset);
  return dataset;
}

export async function queryDashboardExplorer(
  params: DashboardExploreParams
): Promise<DashboardExploreResponse> {
  const isFullBillsTab = params.insightId === 'insight-bill-diffs' && params.tab === 'bills';
  const dataset = isFullBillsTab
    ? await buildCongressBillsDataset(params.query, params.filter)
    : await loadExplorerDataset(params.insightId, params.tab);
  const { pageRows, totalRows, page, pageSize, totalPages } =
    filterSortPaginateExplorerRows(dataset.rows, {
      query: isFullBillsTab ? '' : params.query,
      filter: isFullBillsTab ? 'all' : params.filter,
      sort: params.sort,
      dir: params.dir,
      page: params.page,
      pageSize: params.pageSize,
    });

  // Strip internal _filterVal / _searchBlob before sending over wire
  const cleanRows: DataTableRow[] = pageRows.map(
    ({ _filterVal: _f, _searchBlob: _b, ...rest }) => rest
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

export async function exportDashboardExplorerCsv(
  params: DashboardExploreParams
): Promise<{ filename: string; csv: string }> {
  const isFullBillsTab = params.insightId === 'insight-bill-diffs' && params.tab === 'bills';
  const dataset = isFullBillsTab
    ? await buildCongressBillsDataset(params.query, params.filter)
    : await loadExplorerDataset(params.insightId, params.tab);
  const { matchingRows } = filterSortPaginateExplorerRows(dataset.rows, {
    query: isFullBillsTab ? '' : params.query,
    filter: isFullBillsTab ? 'all' : params.filter,
    sort: params.sort,
    dir: params.dir,
    page: 1,
    pageSize: 5000,
  });

  const rawCsv = buildCsvDocument(
    dataset.columns.map((c) => ({ key: c.key, label: c.label })),
    matchingRows.slice(0, 5000).map((r) => r.cells)
  );
  const effectiveSliceOrder = dataset.sliceOrder ?? 'last';
  const scopeClause = formatExplorerScopeClause({
    scannedRows: dataset.scannedRows,
    sourceTotalRows: dataset.sourceTotalRows,
    sliceOrder: effectiveSliceOrder,
  });
  const exportedTruncated = matchingRows.length > 5000;
  let csv = rawCsv;
  if (scopeClause || exportedTruncated) {
    const scopeLine = formatExplorerScopeText({
      totalMatches: matchingRows.length,
      scannedRows: dataset.scannedRows,
      sourceTotalRows: dataset.sourceTotalRows,
      sliceOrder: effectiveSliceOrder,
    });
    const exportSuffix = exportedTruncated ? ' (CSV capped at first 5,000 rows)' : '';
    csv = `# Scope: ${scopeLine}${exportSuffix}\n${rawCsv}`;
  }
  const safeId = `${params.insightId}-${dataset.activeTab}`.replace(/[^a-z0-9_-]/gi, '');
  return { filename: `${safeId}.csv`, csv };
}
