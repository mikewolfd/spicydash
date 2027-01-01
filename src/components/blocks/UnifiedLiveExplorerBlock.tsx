import { ProviderOwnershipTree } from '../entities/ProviderOwnershipTree';
import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLiveExplorer } from '../../hooks/useLiveExplorer';
import { useIsPhone } from '../../hooks/useMediaQuery';
import type { DashboardExploreResponse } from '../../types/entities';
import type { DataTableRow } from '../../types/visualizations';
import type { ExplorerRequest } from '../../utils/destinationModel';
import { formatSourceAttributionLine } from '../../utils/homepageFormatting';
import { AsyncState } from '../ui/AsyncState';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ControlRow } from '../ui/ControlRow';
import {
  ResponsiveDataTable,
  type ResponsiveTableColumn,
} from '../ui/ResponsiveDataTable';
import { GlossaryText } from '../ui/TermDef';
import { ExplorerFilterBar } from './explorer/ExplorerFilterBar';
import { DataTableCell } from './table/DataTableCell';
import { withReadableDates } from './table/tableDisplay';

interface UnifiedLiveExplorerBlockProps {
  insightId: string;
  submitted?: ExplorerRequest;
  dataDateLabel?: string;
  onExplore: (request: ExplorerRequest) => void;
  onOpenCatalogTable?: (tableName: string) => void;
}

function buildSearchedNote(data: DashboardExploreResponse): string | undefined {
  const totalRows = data.sourceTotalRows ?? 0;
  if (totalRows <= 0) return undefined;
  const total = totalRows.toLocaleString('en-US');
  if (!data.scannedRows) return `The source holds ${total} records`;
  if (totalRows > data.scannedRows) {
    return `Searches ${data.scannedRows.toLocaleString('en-US')} of ${total} records`;
  }
  // A table can leave out blanks, repeats and subtotals, so its count and the source's differ.
  return data.listedRows !== undefined && data.listedRows < totalRows
    ? `lists ${data.listedRows.toLocaleString('en-US')} records, from ${total} rows in the source`
    : `${total} records`;
}

/** Text longer than this needs a wide column, or its rows become very tall. */
const LONG_TEXT_CHARS = 60;

export function hasLongText(rows: readonly DataTableRow[], key: string): boolean {
  return rows.some((row) => (row.cells[key] ?? '').length > LONG_TEXT_CHARS);
}

export function UnifiedLiveExplorerBlock({
  insightId,
  submitted,
  dataDateLabel,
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
    slow,
    error,
    errorRetryable,
    retry,
    pushUpdate,
    handleSort,
    loadCsv,
    startIdx,
    endIdx,
    hasFiltersActive,
  } = useLiveExplorer(insightId, submitted, onExplore);
  const isPhone = useIsPhone();

  const responsiveColumns = useMemo<ResponsiveTableColumn<DataTableRow>[]>(() => {
    const cols = withReadableDates(data?.columns ?? [], data?.rows ?? []);
    const primaryIdx = Math.max(
      0,
      cols.findIndex((c) => !c.mono && c.align !== 'right')
    );
    return cols.map((col, colIdx) => ({
      key: col.key,
      label: col.label,
      align: col.align,
      mono: col.mono,
      sortable: col.sortable !== false,
      isPrimaryTitle: colIdx === primaryIdx,
      isWideText:
        !col.mono && col.align !== 'right' && colIdx !== primaryIdx && hasLongText(data?.rows ?? [], col.key),
      hasValue: (row) => {
        const val = row.cells[col.key];
        return Boolean(val && val.trim().length > 0 && val.trim() !== '—');
      },
      renderCell: (row, rowIdx) => (
        <DataTableCell row={row} col={col} colIdx={colIdx} rowNumber={rowIdx + 1} />
      ),
    }));
  }, [data?.columns, data?.rows]);

  const attribution = data
    ? formatSourceAttributionLine({
        sourceTable: data.sourceTable,
        dataDateLabel,
        sampledNote: buildSearchedNote(data),
      })
    : null;

  return (
    <Card
      as="section"
      id="dashboard-live-explorer"
      ariaLabel="Searchable federal records"
      className="scroll-mt-24 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-3 border-b border-line-subtle">
        <div className="min-w-0">
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            <GlossaryText text={data?.title || 'Search and filter live federal records'} />
          </h2>
          <p className="mt-0.5 text-sm text-ink-secondary">
            <GlossaryText
              text={
                data?.subtitle ||
                'Search matching records, sort the results, browse pages, or export all matching rows as CSV.'
              }
            />
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs shrink-0">
          {data?.sourceTable && onOpenCatalogTable && (
            <Button
              variant="ghost"
              size="compact"
              onClick={() => onOpenCatalogTable(data.sourceTable)}
            >
              Source data →
            </Button>
          )}
        </div>
      </div>

      <ExplorerFilterBar
        data={data}
        loading={loading}
        hasFailed={Boolean(error)}
        draftQuery={draftQuery}
        onChangeDraftQuery={setDraftQuery}
        activeFilter={activeFilter}
        activeSort={activeSort}
        activeDir={activeDir}
        hasFiltersActive={hasFiltersActive}
        startIdx={startIdx}
        endIdx={endIdx}
        loadCsv={loadCsv}
        onPushUpdate={pushUpdate}
      />

      {error && (
        <AsyncState
          kind="failed"
          subject="searchable records"
          detail={error}
          retryable={errorRetryable}
          onRetry={retry}
          retryLabel="Retry"
          compact
        />
      )}

      {loading && !data ? (
        <AsyncState
          kind={slow ? 'slow' : 'loading'}
          subject="searchable records"
          variant="rows"
          rows={6}
        />
      ) : error && !data?.rows.length ? null : insightId === 'healthcare-provider-ownership' && data ? (
        !loading && !error && <ProviderOwnershipTree data={data} />
      ) : (
        <div className={loading ? 'opacity-70 transition-opacity' : ''}>
          <ResponsiveDataTable
            rows={data?.rows ?? []}
            rowKey={(row, idx) => `${row.id}-${idx}`}
            columns={responsiveColumns}
            caption={data?.title || 'Searchable federal records'}
            emptyText={data?.listedRows === 0
              ? 'This release has no records for this table.'
              : 'No records matched this filter. Try clearing the search or choosing another category.'}
            sortCol={activeSort}
            sortDir={activeDir}
            onSort={isPhone ? undefined : handleSort}
          />
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-3 text-xs">
          <span className="text-ink-secondary">
            Page <span className="font-mono tabular-nums">{data.page}</span> of{' '}
            <span className="font-mono tabular-nums">
              {data.totalPages.toLocaleString('en-US')}
            </span>
          </span>
          <ControlRow>
            <Button
              variant="secondary"
              disabled={data.page <= 1 || loading}
              onClick={() => pushUpdate({ page: Math.max(1, data.page - 1) })}
            >
              <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Previous</span>
            </Button>
            <Button
              variant="secondary"
              disabled={data.page >= data.totalPages || loading}
              onClick={() =>
                pushUpdate({ page: Math.min(data.totalPages, data.page + 1) })
              }
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Button>
          </ControlRow>
        </div>
      )}
      {attribution && (
        <p className="border-t border-line-subtle pt-2.5 font-sans text-xs text-ink-muted">
          {attribution}
        </p>
      )}
    </Card>
  );
}
