import { useEffect, useState } from 'react';
import { Download, RotateCcw, Search } from 'lucide-react';
import type { DashboardExploreResponse } from '../../../types/entities';
import type { ExplorerRequest } from '../../../utils/destinationModel';
import { fetchCsvDownload } from '../../../utils/api';
import { formatExplorerScopeText } from '../../../utils/coverageDisplay';
import { triggerBlobDownload } from '../../../utils/downloadFile';
import { formatAllFilterOptionLabel } from '../../../utils/formatters';
import { Button } from '../../ui/Button';
import { ControlRow, SelectField, TextInput } from '../../ui/ControlRow';
import { FilterChip } from '../../ui/FilterChip';
import { StatusBadge } from '../../ui/StatusBadge';

export interface ExplorerFilterBarProps {
  /** The last response. After a failed load it can describe an earlier request. */
  data: DashboardExploreResponse | null;
  requestedTab: string;
  loading: boolean;
  failed: boolean;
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
  requestedTab,
  loading,
  failed,
  draftQuery,
  onChangeDraftQuery,
  activeFilter,
  hasFiltersActive,
  startIdx,
  endIdx,
  csvHref,
  onPushUpdate,
}: ExplorerFilterBarProps) {
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<{
    kind: 'ok' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setExportStatus(null);
  }, [csvHref]);

  const currentTab = data?.tabs?.some((tab) => tab.id === requestedTab)
    ? requestedTab
    : data?.activeTab;
  const appliedQuery = (data?.query ?? '').trim();
  const activeFilterCount =
    (appliedQuery || draftQuery.trim() ? 1 : 0) + (activeFilter !== 'all' ? 1 : 0);

  async function handleExportCsv() {
    if (exporting) return;
    setExporting(true);
    setExportStatus(null);
    try {
      const { blob, filename, rowCount: headerCount } = await fetchCsvDownload(csvHref);
      triggerBlobDownload(blob, filename);
      const rowCount = headerCount ?? (data?.totalRows ?? 0);
      setExportStatus({
        kind: 'ok',
        message: `Downloaded ${rowCount.toLocaleString('en-US')} ${rowCount === 1 ? 'row' : 'rows'} to ${filename}.`,
      });
    } catch (err) {
      console.error('Explorer CSV download failed:', err);
      setExportStatus({
        kind: 'error',
        message: 'Could not download CSV right now. Check your connection and try again.',
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      {data?.tabs && data.tabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Dataset views"
          className="flex flex-wrap items-center gap-2 border-b border-line-subtle pb-3"
        >
          {data.tabs.map((tab) => {
            const isActive = tab.id === currentTab;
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
              placeholder={data?.searchPlaceholder || 'Search records…'}
              className="w-full pl-9 pr-3"
            />
          </div>

          {!failed && data?.filterOptions && data.filterOptions.length > 1 && (
            <SelectField
              aria-label={data.filterLabel || 'Filter records'}
              value={activeFilter}
              onChange={(e) => onPushUpdate({ filter: e.target.value, page: 1 })}
              className="max-w-60"
            >
              <option value="all">{formatAllFilterOptionLabel(data.filterLabel)}</option>
              {activeFilter !== 'all' &&
                !data.filterOptions.some((opt) => opt.value === activeFilter) && (
                  <option value={activeFilter}>{activeFilter}</option>
                )}
              {data.filterOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </SelectField>
          )}

          <Button type="submit" variant="primary" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </Button>

          {(hasFiltersActive || activeFilterCount > 0) && (
            <>
              <span className="text-xs font-semibold text-link tabular-nums whitespace-nowrap">
                {activeFilterCount} {activeFilterCount === 1 ? 'filter' : 'filters'} active
              </span>
              <Button
                variant="secondary"
                onClick={() => {
                  onChangeDraftQuery('');
                  onPushUpdate({ query: '', filter: 'all', page: 1 });
                }}
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Clear filters</span>
              </Button>
            </>
          )}

          {!failed && data && data.totalRows > 0 && (
            <Button
              variant="secondary"
              disabled={exporting}
              onClick={handleExportCsv}
              className="sm:ml-auto"
              data-export-csv-href={csvHref}
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {exporting
                  ? 'Preparing CSV…'
                  : `Export ${data.totalRows.toLocaleString('en-US')} ${data.totalRows === 1 ? 'row' : 'rows'} (CSV)`}
              </span>
            </Button>
          )}
        </ControlRow>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
        <span role="status" className="font-sans">
          {loading && !data
            ? 'Loading live records…'
            : data && !failed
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
        {!failed && data?.scopeNote && <StatusBadge tone="warn">{data.scopeNote}</StatusBadge>}
      </div>

      {exportStatus && (
        <div
          role={exportStatus.kind === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-xs ${
            exportStatus.kind === 'error'
              ? 'border-err-line bg-err-bg text-err-ink'
              : 'border-line-subtle bg-subtle text-ink-secondary'
          }`}
        >
          <span>{exportStatus.message}</span>
          {exportStatus.kind === 'error' && (
            <Button variant="secondary" size="compact" onClick={handleExportCsv}>
              Try again
            </Button>
          )}
        </div>
      )}
    </>
  );
}
