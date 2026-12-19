import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {
  DashboardExploreResponse,
  DataTableColumn,
  DataTableRow,
} from '../../types/civic';
import type { ExplorerRequest } from '../../utils/destinationModel';
import { fetchDashboardExplore } from '../../utils/multiCatalogClient';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';
import { ActionDestination, SourceLink } from '../ActionDestination';
import { CivicLink } from '../CivicLink';

interface UnifiedLiveExplorerBlockProps {
  insightId: string;
  submitted?: ExplorerRequest;
  onExplore: (request: ExplorerRequest) => void;
  onOpenCatalogTable?: (tableName: string) => void;
}

function ExplorerCell({
  row,
  col,
  colIdx,
}: {
  row: DataTableRow;
  col: DataTableColumn;
  colIdx: number;
}) {
  const val = row.cells[col.key] ?? '';
  const cellDest = row.cellDestinations?.[col.key];
  const cellHref = row.cellHrefs?.[col.key];
  const cellSubtext = row.cellSubtext?.[col.key];
  const isExplicitOfficialCol = Boolean(col.officialIdType);
  const official =
    !cellDest && !cellHref && isExplicitOfficialCol
      ? composeOfficialSourceLink(val, col.officialIdType ?? col.label)
      : null;

  return (
    <>
      <div
        className={`inline-flex items-center gap-1.5 ${
          colIdx === 0 ? 'font-medium text-[#1a211d]' : 'text-[#3a4a40]'
        }`}
      >
        {cellDest ? (
          <ActionDestination destination={cellDest} text={val} accent={col.mono} />
        ) : cellHref?.url ? (
          <SourceLink link={cellHref} text={val} />
        ) : official ? (
          <SourceLink link={official} text={val} />
        ) : (
          <CivicLink
            text={val}
            colKey={col.key}
            colLabel={col.label}
            accent={col.mono}
          />
        )}
      </div>
      {cellSubtext && (
        <div className="mt-0.5 font-sans text-xs font-normal leading-snug text-[#596a5f] whitespace-normal">
          {cellSubtext}
        </div>
      )}
    </>
  );
}

export function UnifiedLiveExplorerBlock({
  insightId,
  submitted,
  onExplore,
  onOpenCatalogTable,
}: UnifiedLiveExplorerBlockProps) {
  const activeQuery = submitted?.query ?? '';
  const activeFilter = submitted?.filter ?? 'all';
  const activeTab = submitted?.tab ?? '';
  const activeSort = submitted?.sort ?? '';
  const activeDir: 'asc' | 'desc' = submitted?.dir === 'asc' ? 'asc' : 'desc';
  const activePage = submitted?.page ?? 1;

  const [draftQuery, setDraftQuery] = useState(activeQuery);
  const [data, setData] = useState<DashboardExploreResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const reqIdRef = useRef(0);

  useEffect(() => {
    setDraftQuery(activeQuery);
  }, [activeQuery]);

  useEffect(() => {
    const reqId = ++reqIdRef.current;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchDashboardExplore(
      insightId,
      {
        q: activeQuery,
        filter: activeFilter,
        tab: activeTab || undefined,
        sort: activeSort || undefined,
        dir: activeSort ? activeDir : undefined,
        page: activePage,
        pageSize: 25,
      },
      controller.signal
    )
      .then((res) => {
        if (reqIdRef.current !== reqId) return;
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || reqIdRef.current !== reqId) return;
        setError(
          err instanceof Error ? err.message : 'Unable to load searchable records.'
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [insightId, activeQuery, activeFilter, activeTab, activeSort, activeDir, activePage, retryNonce]);

  function pushUpdate(patch: Partial<ExplorerRequest>) {
    onExplore({
      query: patch.query !== undefined ? patch.query : activeQuery,
      filter: patch.filter !== undefined ? patch.filter : activeFilter,
      tab: patch.tab !== undefined ? patch.tab : activeTab || undefined,
      sort: patch.sort !== undefined ? patch.sort : activeSort || undefined,
      dir: patch.dir !== undefined ? patch.dir : activeSort ? activeDir : undefined,
      page: patch.page !== undefined ? patch.page : 1,
    });
  }

  function handleSort(colKey: string) {
    if (activeSort === colKey) {
      pushUpdate({ sort: colKey, dir: activeDir === 'desc' ? 'asc' : 'desc', page: 1 });
    } else {
      pushUpdate({ sort: colKey, dir: 'desc', page: 1 });
    }
  }

  function buildCsvHref(): string {
    const qs = new URLSearchParams({ format: 'csv' });
    if (activeQuery) qs.set('q', activeQuery);
    if (activeFilter && activeFilter !== 'all') qs.set('filter', activeFilter);
    if (data?.activeTab || activeTab) qs.set('tab', data?.activeTab || activeTab);
    if (activeSort) {
      qs.set('sort', activeSort);
      qs.set('dir', activeDir);
    }
    return `/api/insights/${encodeURIComponent(insightId)}/explore?${qs.toString()}`;
  }

  const startIdx = data && data.totalRows > 0 ? (data.page - 1) * data.pageSize + 1 : 0;
  const endIdx = data ? Math.min(data.page * data.pageSize, data.totalRows) : 0;
  const hasFiltersActive =
    Boolean(activeQuery.trim()) || (activeFilter !== '' && activeFilter !== 'all');

  return (
    <section
      id="dashboard-live-explorer"
      aria-label="Searchable federal records"
      className="scroll-mt-24 rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#edf1eb]">
        <div className="min-w-0">
          <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
            {data?.title || 'Search & Filter Live Federal Records'}
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-[#4f6055]">
            {data?.subtitle || 'Search across the full indexed slice, sort any column, paginate, or export all matching rows as CSV.'}
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs shrink-0">
          {data?.sourceTable && onOpenCatalogTable && (
            <button
              type="button"
              onClick={() => onOpenCatalogTable(data.sourceTable)}
              className="font-medium text-[#245c3a] hover:underline cursor-pointer whitespace-nowrap"
            >
              Source data →
            </button>
          )}
        </div>
      </div>

      {/* Optional Multi-Table Tabs */}
      {data?.tabs && data.tabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Dataset views"
          className="flex flex-wrap items-center gap-1.5 border-b border-[#edf1eb] pb-3"
        >
          {data.tabs.map((tab) => {
            const isActive = tab.id === data.activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() =>
                  pushUpdate({ tab: tab.id, filter: 'all', sort: undefined, page: 1 })
                }
                className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'border-[#245c3a] bg-[#245c3a] text-white'
                    : 'border-[#dfe5dc] bg-[#fcfcf7] text-[#3a4a40] hover:border-[#245c3a] hover:text-[#1a211d]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Search, Filter & Export Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          pushUpdate({ query: draftQuery.trim(), page: 1 });
        }}
        className="flex flex-wrap items-center gap-2.5"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            maxLength={120}
            value={draftQuery}
            onChange={(e) => setDraftQuery(e.target.value)}
            aria-label="Search records in this dashboard"
            placeholder={data?.searchPlaceholder || 'Search records...'}
            className="w-full rounded-md border border-input-border bg-[#fcfcf7] pl-9 pr-3 py-2 text-sm text-[#1a211d] placeholder:text-muted focus:border-[#245c3a] focus:outline-none focus:ring-2 focus:ring-[#245c3a]/20"
          />
        </div>

        {data?.filterOptions && data.filterOptions.length > 1 && (
          <select
            aria-label={data.filterLabel || 'Filter records'}
            value={activeFilter}
            onChange={(e) => pushUpdate({ filter: e.target.value, page: 1 })}
            className="max-w-[240px] rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 text-xs font-medium text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
          >
            <option value="all">All {data.filterLabel ? `${data.filterLabel.toLowerCase()}s` : 'categories'}</option>
            {data.filterOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        <button
          type="submit"
          disabled={loading}
          className="rounded-md bg-[#245c3a] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#1b472c] transition-colors cursor-pointer whitespace-nowrap"
        >
          {loading ? 'Searching...' : 'Search'}
        </button>

        {hasFiltersActive && (
          <button
            type="button"
            onClick={() => {
              setDraftQuery('');
              pushUpdate({ query: '', filter: 'all', page: 1 });
            }}
            className="inline-flex items-center gap-1 rounded-md border border-[#dfe5dc] bg-white px-2.5 py-2 text-xs font-semibold text-[#4f6055] hover:border-[#245c3a] hover:text-[#245c3a] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        )}

        {data && data.totalRows > 0 && (
          <a
            href={buildCsvHref()}
            download
            className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 text-xs font-semibold text-[#245c3a] hover:bg-[#e9f1ea] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export matching CSV</span>
          </a>
        )}
      </form>

      {/* Scope Note & Count Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4f6055]">
        <span role="status" className="font-mono tabular-nums">
          {loading && !data
            ? 'Loading live records...'
            : data
              ? data.totalRows > 0
                ? `Showing ${startIdx.toLocaleString('en-US')}–${endIdx.toLocaleString('en-US')} of ${data.totalRows.toLocaleString('en-US')} matching ${data.totalRows === 1 ? 'record' : 'records'}${data.sourceTotalRows && data.sourceTotalRows > (data.scannedRows ?? 0) ? ` (indexed from ${data.sourceTotalRows.toLocaleString('en-US')} total catalog rows)` : ''}`
                : '0 matching records'
              : ''}
        </span>
        {data?.scopeNote && (
          <span className="rounded border border-[#e3d3b8] bg-[#fcf8f0] px-2.5 py-1 text-xs text-[#5c4d35]">
            {data.scopeNote}
          </span>
        )}
      </div>

      {/* Error State */}
      {error && (
        <div role="alert" className="rounded-lg border border-[#e6cbc6] bg-[#fff9f8] p-4 text-xs text-[#6e2c18] flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            className="font-semibold text-[#245c3a] hover:underline cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto border-t border-[#edf1eb]">
        <table className="w-full border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-[#dfe5dc] bg-[#f8faf7] text-xs font-semibold text-muted">
              {(data?.columns ?? []).map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={
                    activeSort === col.key
                      ? activeDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                  className={`py-2.5 px-2.5 first:pl-2 last:pr-2 align-bottom ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.sortable !== false ? (
                    <button
                      type="button"
                      onClick={() => handleSort(col.key)}
                      className={`inline-flex items-center gap-1 hover:text-[#245c3a] cursor-pointer ${
                        col.align === 'right' ? 'justify-end text-right' : 'text-left'
                      }`}
                    >
                      <span>{col.label}</span>
                      {activeSort === col.key ? (
                        <span aria-hidden="true">{activeDir === 'asc' ? '↑' : '↓'}</span>
                      ) : (
                        <ArrowUpDown className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#edf1eb]">
            {loading && !data ? (
              Array.from({ length: 6 }).map((_, idx) => (
                <tr key={`exp-skel-${idx}`} className="animate-pulse">
                  <td colSpan={6} className="py-3 px-2">
                    <div className="h-4 w-full rounded bg-[#f1f4ef]" />
                  </td>
                </tr>
              ))
            ) : data && data.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(1, data.columns.length)}
                  className="py-8 text-center text-sm text-muted"
                >
                  No records matched this filter. Try clearing the search or choosing another category.
                </td>
              </tr>
            ) : (
              (data?.rows ?? []).map((row, rowIdx) => (
                <tr
                  key={`${row.id}-${rowIdx}`}
                  className={`hover:bg-[#fcfcf7] ${loading ? 'opacity-60' : ''}`}
                >
                  {(data?.columns ?? []).map((col, colIdx) => (
                    <td
                      key={col.key}
                      className={`py-2.5 px-2.5 first:pl-2 last:pr-2 align-top ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      } ${col.mono ? 'font-mono text-xs tabular-nums whitespace-nowrap' : ''}`}
                    >
                      <ExplorerCell row={row} col={col} colIdx={colIdx} />
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
      {data && data.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf1eb] pt-3 text-xs">
          <span className="font-mono text-muted tabular-nums">
            Page {data.page} of {data.totalPages.toLocaleString('en-US')}
          </span>
          <div className="inline-flex items-center gap-2">
            <button
              type="button"
              disabled={data.page <= 1 || loading}
              onClick={() => pushUpdate({ page: Math.max(1, data.page - 1) })}
              className="inline-flex items-center gap-1 rounded-md border border-input-border bg-white px-3 py-1.5 font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={data.page >= data.totalPages || loading}
              onClick={() => pushUpdate({ page: Math.min(data.totalPages, data.page + 1) })}
              className="inline-flex items-center gap-1 rounded-md border border-input-border bg-white px-3 py-1.5 font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
