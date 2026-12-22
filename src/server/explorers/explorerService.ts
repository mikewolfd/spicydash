import { getStableDashboardTitle } from '../../data/dashboardDirectory.ts';
import type { DataTableRow } from '../../types/visualizations.ts';
import type { DashboardExploreResponse } from '../../types/entities.ts';
import { escapeCsvCell } from '../../utils/civicPrimitives.ts';
import { buildCsvDocument } from '../../utils/displayNormalization.ts';
import {
  buildCivicCsvFilename,
  formatCsvScopeComment,
} from '../../utils/downloadFile.ts';
import {
  formatExplorerScopeClause,
  formatExplorerScopeText,
  formatMissingDetailsNote,
} from '../../utils/coverageDisplay.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import { validateRowCellDestinations } from '../dossiers/linkValidator.ts';
import { getMultiCatalogData } from '../graph/graphStore.ts';
import { logDegradedRead } from '../logger.ts';
import { getLiveManifest } from '../manifestService.ts';
import { buildCongressBillsDataset } from './datasets/billDiffsExplorer.ts';
import {
  buildSearchBlob,
  filterSortPaginateExplorerRows,
  type DashboardExploreParams,
  type ExplorerDataset,
  type ExplorerLoaderContext,
} from './explorerCore.ts';
import { CANONICAL_EXPLORER_REGISTRY } from './canonicalExplorerRegistry.ts';

const DATASET_CACHE = new TtlCache<ExplorerDataset>({
  ttlMs: 10 * 60 * 1000,
  maxEntries: 6,
});

function isCanonicalExplorerSlug(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(CANONICAL_EXPLORER_REGISTRY, id);
}

async function createLoaderContext(requestedTab?: string): Promise<ExplorerLoaderContext> {
  const manifest = await getLiveManifest();
  return {
    manifest,
    tableCount: (name) => manifest.tableRowCounts[name],
    requestedTab,
    missingLookups: new Set(),
  };
}

function withMissingLookups(dataset: ExplorerDataset, ctx: ExplorerLoaderContext): ExplorerDataset {
  return ctx.missingLookups.size > 0
    ? { ...dataset, missingDetailTables: [...ctx.missingLookups] }
    : dataset;
}

async function loadExplorerDataset(
  insightId: string,
  requestedTab?: string
): Promise<ExplorerDataset> {
  const cacheKey = `${insightId}::${requestedTab || 'default'}`;
  const cached = DATASET_CACHE.get(cacheKey);
  if (cached) return cached;

  const ctx = await createLoaderContext(requestedTab);
  const loaded: ExplorerDataset = isCanonicalExplorerSlug(insightId)
    ? await CANONICAL_EXPLORER_REGISTRY[insightId](ctx)
    : {
        title: 'Explore records',
        subtitle: 'No explorer dataset configured for this dashboard.',
        searchPlaceholder: 'Search records…',
        sourceTable: 'spicygov',
        activeTab: 'default',
        columns: [],
        rows: [],
      };
  const dataset = withMissingLookups(loaded, ctx);

  for (const row of dataset.rows) {
    if (!row._searchBlob) row._searchBlob = buildSearchBlob(row);
  }

  // The next request tries a failed lookup again, so only a full dataset is kept.
  if (!dataset.missingDetailTables) DATASET_CACHE.set(cacheKey, dataset);
  return dataset;
}

/**
 * Loads the rows for a request. The bills tab searches a table too large to
 * keep in the cache, so its loader applies the query and filter itself.
 */
async function loadRequestedDataset(
  params: DashboardExploreParams
): Promise<{ dataset: ExplorerDataset; query?: string; filter?: string }> {
  if (params.insightId === 'bill-version-changes' && params.tab === 'bills') {
    const ctx = await createLoaderContext(params.tab);
    const dataset = await buildCongressBillsDataset(ctx, params.query, params.filter);
    return { dataset: withMissingLookups(dataset, ctx), query: '', filter: 'all' };
  }
  return {
    dataset: await loadExplorerDataset(params.insightId, params.tab),
    query: params.query,
    filter: params.filter,
  };
}

export async function queryDashboardExplorer(
  params: DashboardExploreParams
): Promise<DashboardExploreResponse> {
  const { dataset, query, filter } = await loadRequestedDataset(params);
  const { pageRows, totalRows, page, pageSize, totalPages } =
    filterSortPaginateExplorerRows(dataset.rows, {
      query,
      filter,
      sort: params.sort,
      dir: params.dir,
      page: params.page,
      pageSize: params.pageSize,
    });

  const multiData = await getMultiCatalogData().catch((err) => {
    logDegradedRead('explorers', 'link_validator_graph', err);
    return null;
  });
  // Strip the fields used only for filtering and search, and validate all outgoing archetype links (IA-14)
  const cleanRows: DataTableRow[] = pageRows.map(
    ({ _filterVal: _f, _alsoMatches: _a, _searchBlob: _b, ...rest }) => {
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
    missingDetailTables: dataset.missingDetailTables,
    columns: dataset.columns,
    rows: cleanRows,
  };
}

export interface ExplorerCsvStreamPlan {
  filename: string;
  rowCount: number;
  scopeComment?: string;
  /** True when a lookup table failed, so the file should not be cached. */
  incomplete: boolean;
  columns: { key: string; label: string }[];
  rows: { cells: Record<string, string> }[];
}

export async function prepareDashboardExplorerCsvStream(
  params: DashboardExploreParams
): Promise<ExplorerCsvStreamPlan> {
  const { dataset, query, filter } = await loadRequestedDataset(params);
  const { matchingRows } = filterSortPaginateExplorerRows(dataset.rows, {
    query,
    filter,
    sort: params.sort,
    dir: params.dir,
    page: 1,
    pageSize: Math.max(1, dataset.rows.length),
  });

  const effectiveSliceOrder = dataset.sliceOrder ?? 'last';
  const scopeClause = formatExplorerScopeClause({
    scannedRows: dataset.scannedRows,
    sourceTotalRows: dataset.sourceTotalRows,
    sliceOrder: effectiveSliceOrder,
  });
  const missingNote = formatMissingDetailsNote(dataset.missingDetailTables);
  let scopeComment: string | undefined;
  if (scopeClause || missingNote) {
    const scopeLine = formatExplorerScopeText({
      totalMatches: matchingRows.length,
      scannedRows: dataset.scannedRows,
      sourceTotalRows: dataset.sourceTotalRows,
      sliceOrder: effectiveSliceOrder,
    });
    scopeComment = formatCsvScopeComment(
      missingNote ? `${scopeLine}. ${missingNote}` : scopeLine
    );
  }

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
    scopeComment,
    incomplete: Boolean(dataset.missingDetailTables),
    columns: dataset.columns.map((c) => ({ key: c.key, label: c.label })),
    rows: matchingRows,
  };
}

export async function exportDashboardExplorerCsv(
  params: DashboardExploreParams
): Promise<{ filename: string; csv: string; rowCount: number }> {
  const plan = await prepareDashboardExplorerCsvStream(params);
  const rawCsv = buildCsvDocument(
    plan.columns,
    plan.rows.map((r) => r.cells)
  );
  const csv = plan.scopeComment ? `${plan.scopeComment}\n${rawCsv}` : rawCsv;
  return { filename: plan.filename, csv, rowCount: plan.rowCount };
}

export { escapeCsvCell };
