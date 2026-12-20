import { Download, RotateCcw, Search } from 'lucide-react';
import type { DashboardExploreResponse } from '../../../types/entities';
import type { ExplorerRequest } from '../../../utils/destinationModel';
import { formatAllFilterOptionLabel } from '../../../utils/formatters';

export interface ExplorerFilterBarProps {
  data: DashboardExploreResponse | null;
  loading: boolean;
  draftQuery: string;
  onChangeDraftQuery: (val: string) => void;
  activeFilter: string;
  hasFiltersActive: boolean;
  startIdx: number;
  endIdx: number;
  csvHref: string;
  onPushUpdate: (patch: Partial<ExplorerRequest>) => void;
}

export function ExplorerFilterBar({
  data,
  loading,
  draftQuery,
  onChangeDraftQuery,
  activeFilter,
  hasFiltersActive,
  startIdx,
  endIdx,
  csvHref,
  onPushUpdate,
}: ExplorerFilterBarProps) {
  return (
    <>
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
                  onPushUpdate({ tab: tab.id, filter: 'all', sort: undefined, page: 1 })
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

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onPushUpdate({ query: draftQuery.trim(), page: 1 });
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
            onChange={(e) => onChangeDraftQuery(e.target.value)}
            aria-label="Search records in this dashboard"
            placeholder={data?.searchPlaceholder || 'Search records...'}
            className="w-full rounded-md border border-input-border bg-[#fcfcf7] pl-9 pr-3 py-2 text-sm text-[#1a211d] placeholder:text-muted focus:border-[#245c3a] focus:outline-none focus:ring-2 focus:ring-[#245c3a]/20"
          />
        </div>

        {data?.filterOptions && data.filterOptions.length > 1 && (
          <select
            aria-label={data.filterLabel || 'Filter records'}
            value={activeFilter}
            onChange={(e) => onPushUpdate({ filter: e.target.value, page: 1 })}
            className="max-w-[240px] rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 text-xs font-medium text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
          >
            <option value="all">{formatAllFilterOptionLabel(data.filterLabel)}</option>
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
              onChangeDraftQuery('');
              onPushUpdate({ query: '', filter: 'all', page: 1 });
            }}
            className="inline-flex items-center gap-1 rounded-md border border-[#dfe5dc] bg-white px-2.5 py-2 text-xs font-semibold text-[#4f6055] hover:border-[#245c3a] hover:text-[#245c3a] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        )}

        {data && data.totalRows > 0 && (
          <a
            href={csvHref}
            download
            className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 text-xs font-semibold text-[#245c3a] hover:bg-[#e9f1ea] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export matching CSV</span>
          </a>
        )}
      </form>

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
    </>
  );
}
