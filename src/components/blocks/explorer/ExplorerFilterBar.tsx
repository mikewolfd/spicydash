import { Download, RotateCcw, Search } from 'lucide-react';
import type { DashboardExploreResponse } from '../../../types/entities';
import type { ExplorerRequest } from '../../../utils/destinationModel';
import { formatExplorerScopeText } from '../../../utils/coverageDisplay';
import { formatAllFilterOptionLabel } from '../../../utils/formatters';
import { Button } from '../../ui/Button';
import { ControlRow, SelectField, TextInput } from '../../ui/ControlRow';
import { FilterChip } from '../../ui/FilterChip';
import { StatusBadge } from '../../ui/StatusBadge';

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
          className="flex flex-wrap items-center gap-2 border-b border-line-subtle pb-3"
        >
          {data.tabs.map((tab) => {
            const isActive = tab.id === data.activeTab;
            return (
              <FilterChip
                key={tab.id}
                role="tab"
                active={isActive}
                label={tab.label}
                onClick={() =>
                  onPushUpdate({ tab: tab.id, filter: 'all', sort: undefined, page: 1 })
                }
              />
            );
          })}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onPushUpdate({ query: draftQuery.trim(), page: 1 });
        }}
      >
        <ControlRow>
          <div className="relative flex-1 min-w-52">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <TextInput
              type="text"
              maxLength={120}
              value={draftQuery}
              onChange={(e) => onChangeDraftQuery(e.target.value)}
              aria-label="Search records in this dashboard"
              placeholder={data?.searchPlaceholder || 'Search records...'}
              className="w-full pl-9 pr-3"
            />
          </div>

          {data?.filterOptions && data.filterOptions.length > 1 && (
            <SelectField
              aria-label={data.filterLabel || 'Filter records'}
              value={activeFilter}
              onChange={(e) => onPushUpdate({ filter: e.target.value, page: 1 })}
              className="max-w-60"
            >
              <option value="all">{formatAllFilterOptionLabel(data.filterLabel)}</option>
              {data.filterOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </SelectField>
          )}

          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? 'Searching...' : 'Search'}
          </Button>

          {hasFiltersActive && (
            <Button
              variant="secondary"
              onClick={() => {
                onChangeDraftQuery('');
                onPushUpdate({ query: '', filter: 'all', page: 1 });
              }}
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Reset</span>
            </Button>
          )}

          {data && data.totalRows > 0 && (
            <a
              href={csvHref}
              download
              className="sm:ml-auto inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-card px-3.5 font-sans text-sm font-semibold text-link hover:border-accent-line hover:bg-subtle whitespace-nowrap transition-colors"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Export matching CSV</span>
            </a>
          )}
        </ControlRow>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
        <span role="status" className="font-sans">
          {loading && !data
            ? 'Loading live records...'
            : data
              ? formatExplorerScopeText({
                  totalMatches: data.totalRows,
                  scannedRows: data.scannedRows,
                  sourceTotalRows: data.sourceTotalRows,
                  sliceOrder: data.sliceOrder,
                  startIdx: data.totalRows > 0 ? startIdx : undefined,
                  endIdx: data.totalRows > 0 ? endIdx : undefined,
                })
              : ''}
        </span>
        {data?.scopeNote && <StatusBadge tone="warn">{data.scopeNote}</StatusBadge>}
      </div>
    </>
  );
}
