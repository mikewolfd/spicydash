import { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Search } from 'lucide-react';
import { useIsPhone } from '../../../hooks/useMediaQuery';
import type { DashboardExploreResponse } from '../../../types/entities';
import type { ExplorerRequest } from '../../../utils/destinationModel';
import type { ExplorerCsv } from '../../../utils/explorerPages';
import { formatExplorerScopeText } from '../../../utils/coverageDisplay';
import { triggerBlobDownload } from '../../../utils/downloadFile';
import { formatAllFilterOptionLabel } from '../../../utils/formatters';
import { classifyFetchError } from '../../../utils/userSafeError';
import { statutoryNoticeForTable } from '../../../data/complianceNotices';
import { Button } from '../../ui/Button';
import { ChipRow } from '../../ui/ChipRow';
import { ControlRow, SelectField, TextInput } from '../../ui/ControlRow';
import { FilterChip } from '../../ui/FilterChip';
import { StatusBadge } from '../../ui/StatusBadge';
import { StatutoryNotice } from '../../ui/StatutoryNotice';
import { SortSelect } from '../table/SortSelect';

export interface ExplorerFilterBarProps {
  data: DashboardExploreResponse | null;
  loading: boolean;
  /** The last request failed, so the counts in `data` do not describe it. */
  hasFailed?: boolean;
  draftQuery: string;
  onChangeDraftQuery: (val: string) => void;
  activeFilter: string;
  activeSort?: string;
  activeDir?: 'asc' | 'desc';
  hasFiltersActive: boolean;
  startIdx: number;
  endIdx: number;
  /** Changes whenever the rows it would download change. */
  loadCsv: (signal: AbortSignal) => Promise<ExplorerCsv>;
  onPushUpdate: (patch: Partial<ExplorerRequest>) => void;
}

export function ExplorerFilterBar({
  data,
  loading,
  hasFailed = false,
  draftQuery,
  onChangeDraftQuery,
  activeFilter,
  activeSort = '',
  activeDir = 'desc',
  hasFiltersActive,
  startIdx,
  endIdx,
  loadCsv,
  onPushUpdate,
}: ExplorerFilterBarProps) {
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<{
    kind: 'ok' | 'error';
    message: string;
  } | null>(null);

  const downloadRef = useRef<AbortController | null>(null);

  // A download belongs to the rows it was started for: a new search or leaving the page stops it
  useEffect(() => {
    setExportStatus(null);
    return () => downloadRef.current?.abort();
  }, [loadCsv]);

  const isPhone = useIsPhone();
  // Only what has been applied counts: text still being typed filters nothing yet.
  const hasCategoryFilter = activeFilter !== '' && activeFilter !== 'all';
  const hasAppliedQuery = hasCategoryFilter
    ? Boolean((data?.query ?? '').trim())
    : hasFiltersActive;
  const activeFilterCount = (hasAppliedQuery ? 1 : 0) + (hasCategoryFilter ? 1 : 0);
  const statutoryNotice = statutoryNoticeForTable(data?.sourceTable);

  async function handleExportCsv() {
    if (exporting) return;
    const controller = new AbortController();
    downloadRef.current = controller;
    setExporting(true);
    setExportStatus(null);
    try {
      const { csv, filename, rowCount } = await loadCsv(controller.signal);
      triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
      setExportStatus({
        kind: 'ok',
        message: `Downloaded ${rowCount.toLocaleString('en-US')} ${rowCount === 1 ? 'row' : 'rows'} to ${filename}.`,
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('Explorer CSV download failed:', err);
      setExportStatus({
        kind: 'error',
        message: classifyFetchError(err, 'the CSV file').userMessage,
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      {data?.tabs && data.tabs.length > 1 && (
        <ChipRow label="Dataset views" className="border-b border-line-subtle pb-3">
          {data.tabs.map((tab) => {
            const isActive = tab.id === data.activeTab;
            return (
              <FilterChip
                key={tab.id}
                selected={isActive}
                label={tab.label}
                onClick={() =>
                  onPushUpdate({ tab: tab.id, filter: 'all', sort: '', page: 1 })
                }
              />
            );
          })}
        </ChipRow>
      )}

      {statutoryNotice && <StatutoryNotice kind={statutoryNotice} compact />}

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

          {data?.filterOptions && data.filterOptions.length > 1 && (
            <SelectField
              aria-label={data.filterLabel || 'Filter records'}
              value={activeFilter}
              onChange={(e) => onPushUpdate({ filter: e.target.value, page: 1 })}
              className="max-w-60"
            >
              <option value="all">{formatAllFilterOptionLabel(data.filterLabel)}</option>
              {hasCategoryFilter && !data.filterOptions.some((opt) => opt.value === activeFilter) && (
                // A link can set a filter that is not in the short list, such as one agency and its offices.
                <option value={activeFilter}>{activeFilter}</option>
              )}
              {data.filterOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </SelectField>
          )}

          {isPhone && data && data.columns.length > 0 && data.totalRows > 1 && (
            <SortSelect
              tableTitle={data.title}
              columns={data.columns}
              sortCol={activeSort || null}
              sortDir={activeDir}
              onSelectSort={(col, dir) =>
                onPushUpdate({ sort: col ?? '', dir, page: 1 })
              }
            />
          )}

          <Button type="submit" variant="secondary" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </Button>

          {activeFilterCount > 0 && (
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

          {data && data.totalRows > 0 && (
            <Button
              variant="secondary"
              disabled={exporting}
              onClick={handleExportCsv}
              className="sm:ml-auto"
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

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary min-w-0">
        <span role="status" className="font-sans">
          {loading && !data
            ? 'Loading live records…'
            : data && !hasFailed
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
        {data?.scopeNote && (
          <StatusBadge
            tone="warn"
            className="whitespace-normal max-w-full text-left leading-snug"
          >
            {data.scopeNote}
          </StatusBadge>
        )}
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
