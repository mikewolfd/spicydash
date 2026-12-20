import { ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLiveExplorer } from '../../hooks/useLiveExplorer';
import type { DataTableColumn, DataTableRow } from '../../types/visualizations';
import type { ExplorerRequest } from '../../utils/destinationModel';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';
import { ActionDestination, SourceLink } from '../ActionDestination';
import { CivicLink } from '../CivicLink';
import { ExplorerFilterBar } from './explorer/ExplorerFilterBar';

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
  const official =
    !cellDest && !cellHref && Boolean(col.officialIdType)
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
  const {
    activeFilter,
    activeSort,
    activeDir,
    draftQuery,
    setDraftQuery,
    data,
    loading,
    error,
    retry,
    pushUpdate,
    handleSort,
    buildCsvHref,
    startIdx,
    endIdx,
    hasFiltersActive,
  } = useLiveExplorer(insightId, submitted, onExplore);

  return (
    <section
      id="dashboard-live-explorer"
      aria-label="Searchable federal records"
      className="scroll-mt-24 rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#edf1eb]">
        <div className="min-w-0">
          <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
            {data?.title || 'Search & Filter Live Federal Records'}
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-[#4f6055]">
            {data?.subtitle ||
              'Search across the full indexed slice, sort any column, paginate, or export all matching rows as CSV.'}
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

      <ExplorerFilterBar
        data={data}
        loading={loading}
        draftQuery={draftQuery}
        onChangeDraftQuery={setDraftQuery}
        activeFilter={activeFilter}
        hasFiltersActive={hasFiltersActive}
        startIdx={startIdx}
        endIdx={endIdx}
        csvHref={buildCsvHref()}
        onPushUpdate={pushUpdate}
      />

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#e6cbc6] bg-[#fff9f8] p-4 text-xs text-[#6e2c18] flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={retry}
            className="font-semibold text-[#245c3a] hover:underline cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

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
