import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLiveExplorer } from '../../hooks/useLiveExplorer';
import type { DataTableColumn, DataTableRow } from '../../types/visualizations';
import { formatMissingDetailsNote } from '../../utils/coverageDisplay';
import type { ExplorerRequest } from '../../utils/destinationModel';
import { formatSourceAttributionLine } from '../../utils/homepageFormatting';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';
import { ActionDestination } from '../ActionDestination';
import { CivicLink } from '../CivicLink';
import { AsyncState } from '../ui/AsyncState';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { CellSourceToggle } from '../ui/CellSourceToggle';
import { ControlRow } from '../ui/ControlRow';
import {
  ResponsiveDataTable,
  type ResponsiveTableColumn,
} from '../ui/ResponsiveDataTable';
import { GlossaryText } from '../ui/TermDef';
import { ExplorerFilterBar } from './explorer/ExplorerFilterBar';

interface UnifiedLiveExplorerBlockProps {
  insightId: string;
  submitted?: ExplorerRequest;
  dataDateLabel?: string;
  onExplore: (request: ExplorerRequest) => void;
  onOpenCatalogTable?: (tableName: string) => void;
}

function ExplorerCell({
  row,
  col,
  colIdx,
  rowNumber,
}: {
  row: DataTableRow;
  col: DataTableColumn;
  colIdx: number;
  rowNumber: number;
}) {
  const val = row.cells[col.key] ?? '';
  const cellDest = row.cellDestinations?.[col.key];
  const cellHref = row.cellHrefs?.[col.key];
  const cellSubtext = row.cellSubtext?.[col.key];
  const official =
    !cellDest && !cellHref && Boolean(col.officialIdType)
      ? composeOfficialSourceLink(val, col.officialIdType ?? col.label)
      : null;

  const rowContext =
    row.cells.title ||
    row.cells.name ||
    row.cells.agency ||
    row.cells.entity ||
    row.cells.subject ||
    row.cells.summary ||
    Object.entries(row.cells).find(
      ([k, v]) => k !== col.key && Boolean(v?.trim())
    )?.[1];

  return (
    <>
      <div
        className={`inline-flex items-center gap-1.5 ${
          colIdx === 0 ? 'font-medium text-ink' : 'text-ink-secondary'
        }`}
      >
        {cellDest && cellDest.kind === 'external' ? (
          <CellSourceToggle
            link={{ url: cellDest.url, label: cellDest.label ?? `View source for ${val}` }}
            val={val}
            mono={col.mono}
            rowContext={rowContext}
            rowNumber={rowNumber}
          />
        ) : cellDest ? (
          <ActionDestination destination={cellDest} text={val} accent={col.mono} />
        ) : cellHref?.url ? (
          <CellSourceToggle
            link={cellHref}
            val={val}
            mono={col.mono}
            rowContext={rowContext}
            rowNumber={rowNumber}
          />
        ) : official ? (
          <CellSourceToggle
            link={official}
            val={val}
            mono={col.mono}
            rowContext={rowContext}
            rowNumber={rowNumber}
          />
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
        <div className="mt-0.5 font-sans text-xs font-normal leading-snug text-ink-muted whitespace-normal">
          {cellSubtext}
        </div>
      )}
    </>
  );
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
    activeTab,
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
    buildCsvHref,
    startIdx,
    endIdx,
    hasFiltersActive,
  } = useLiveExplorer(insightId, submitted, onExplore);
  // After a failed load, `data` still holds the rows of an earlier request.
  const result = error ? null : data;
  const missingDetailsNote = formatMissingDetailsNote(result?.missingDetailTables);

  const responsiveColumns = useMemo<ResponsiveTableColumn<DataTableRow>[]>(() => {
    const cols = data?.columns ?? [];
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
        !col.mono &&
        col.align !== 'right' &&
        colIdx !== primaryIdx &&
        /title|summary|issue|description|detail|purpose|subject|finding/i.test(
          `${col.key} ${col.label}`
        ),
      hasValue: (row) => {
        const val = row.cells[col.key];
        return Boolean(val && val.trim().length > 0 && val.trim() !== '—');
      },
      renderCell: (row, rowIdx) => (
        <ExplorerCell row={row} col={col} colIdx={colIdx} rowNumber={rowIdx + 1} />
      ),
    }));
  }, [data?.columns]);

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
                result?.subtitle ||
                'Search matching records, sort any column, browse pages, or export all matching rows as CSV.'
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
        requestedTab={activeTab}
        loading={loading}
        failed={Boolean(error)}
        draftQuery={draftQuery}
        onChangeDraftQuery={setDraftQuery}
        activeFilter={activeFilter}
        hasFiltersActive={hasFiltersActive}
        startIdx={startIdx}
        endIdx={endIdx}
        csvHref={buildCsvHref()}
        onPushUpdate={pushUpdate}
      />

      {missingDetailsNote && <AsyncState kind="partial" detail={missingDetailsNote} />}

      {error ? (
        <AsyncState
          kind="failed"
          subject="searchable records"
          detail={error}
          retryable={errorRetryable}
          onRetry={retry}
          retryLabel="Retry"
          compact
        />
      ) : loading && !data ? (
        <AsyncState
          kind={slow ? 'slow' : 'loading'}
          subject="searchable records"
          variant="rows"
          rows={6}
        />
      ) : (
        <div className={loading ? 'opacity-70 transition-opacity' : ''}>
          <ResponsiveDataTable
            rows={data?.rows ?? []}
            rowKey={(row, idx) => `${row.id}-${idx}`}
            columns={responsiveColumns}
            caption={data?.title || 'Searchable federal records'}
            emptyText={
              hasFiltersActive
                ? 'No records matched this filter. Try clearing the search or choosing another category.'
                : 'This source has no records to list.'
            }
            sortCol={activeSort}
            sortDir={activeDir}
            onSort={handleSort}
          />
        </div>
      )}

      {result && result.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-3 text-xs">
          <span className="text-ink-secondary">
            Page <span className="font-mono tabular-nums">{result.page}</span> of{' '}
            <span className="font-mono tabular-nums">
              {result.totalPages.toLocaleString('en-US')}
            </span>
          </span>
          <ControlRow>
            <Button
              variant="secondary"
              disabled={result.page <= 1 || loading}
              onClick={() => pushUpdate({ page: Math.max(1, result.page - 1) })}
            >
              <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Previous</span>
            </Button>
            <Button
              variant="secondary"
              disabled={result.page >= result.totalPages || loading}
              onClick={() =>
                pushUpdate({ page: Math.min(result.totalPages, result.page + 1) })
              }
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Button>
          </ControlRow>
        </div>
      )}
      {result &&
        (() => {
          const totalRows = result.sourceTotalRows ?? 0;
          const scannedRows = result.scannedRows ?? 0;
          const sampledNote =
            totalRows > scannedRows && scannedRows > 0
              ? `Partial sample (${scannedRows.toLocaleString('en-US')} of ${totalRows.toLocaleString('en-US')} rows indexed)`
              : totalRows > 0
                ? `${totalRows.toLocaleString('en-US')} indexed rows`
                : undefined;
          const attribution = formatSourceAttributionLine({
            sourceTable: result.sourceTable,
            dataDateLabel,
            sampledNote,
          });
          return attribution ? (
            <p className="border-t border-line-subtle pt-2.5 font-sans text-xs text-ink-muted">
              {attribution}
            </p>
          ) : null;
        })()}
    </Card>
  );
}
