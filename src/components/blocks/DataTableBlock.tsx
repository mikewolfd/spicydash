import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useIsPhone } from '../../hooks/useMediaQuery';
import {
  makeWidgetParamPrefix,
  useUrlWidgetParam,
} from '../../hooks/useUrlWidgetParams';
import type { DataTableRow, DataTableSection } from '../../types/visualizations';
import { exportVisibleRows } from '../../utils/ddkBridge';
import {
  buildCivicCsvFilename,
  triggerFileDownload,
} from '../../utils/downloadFile';
import { formatSourceAttributionLine } from '../../utils/homepageFormatting';
import { spellOutDates } from '../../utils/readerText';
import { ActionDestination } from '../ActionDestination';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ResponsiveDataTable } from '../ui/ResponsiveDataTable';
import { GlossaryText } from '../ui/TermDef';
import { RecordList } from './RecordList';
import { canDrawVisual, TableVisualizer } from './TableVisualizers';
import { DataTableCell } from './table/DataTableCell';
import { DataTableToolbar } from './table/DataTableToolbar';
import { sortTableRows } from './table/sortTableRows';

const PHONE_INITIAL_ROWS = 10;
const PHONE_PAGE_STEP = 10;

interface DataTableBlockProps {
  section: DataTableSection;
  dataDateLabel?: string;
  fallbackSourceTable?: string;
  onOpenRecordId?: (recordId: string) => void;
  onOpenCatalogTable?: (tableName: string) => void;
  onInspectTrail?: (trailId: string) => void;
}

export function DataTableBlock({
  section,
  dataDateLabel,
  fallbackSourceTable,
  onOpenRecordId,
  onOpenCatalogTable,
  onInspectTrail,
}: DataTableBlockProps) {
  const isPhone = useIsPhone();
  const hasVisual = canDrawVisual(section.visual);
  const paramPrefix = makeWidgetParamPrefix(section.id, 'tb');
  const defaultViewMode: 'visual' | 'table' = hasVisual && !section.startAsTable ? 'visual' : 'table';
  const [rawViewMode, setRawViewMode] = useUrlWidgetParam(
    `${paramPrefix}v`,
    defaultViewMode
  );
  const viewMode: 'visual' | 'table' =
    hasVisual && rawViewMode === 'visual' ? 'visual' : 'table';
  const setViewMode = (next: 'visual' | 'table') => setRawViewMode(next);

  const [rawSortCol, setRawSortCol] = useUrlWidgetParam(`${paramPrefix}s`, '');
  const sortCol: string | null = rawSortCol || null;
  const setSortCol = (next: string | null) => setRawSortCol(next ?? '');

  const [rawSortDir, setRawSortDir] = useUrlWidgetParam(`${paramPrefix}d`, 'desc');
  const sortDir: 'asc' | 'desc' = rawSortDir === 'asc' ? 'asc' : 'desc';
  const setSortDir = (next: 'asc' | 'desc') => setRawSortDir(next);

  const [filterText, setFilterText] = useUrlWidgetParam(`${paramPrefix}f`, '');
  const [phoneVisibleCount, setPhoneVisibleCount] = useState(PHONE_INITIAL_ROWS);
  const [csvStatus, setCsvStatus] = useState<{ kind: 'ok' | 'error'; message: string } | null>(null);

  useEffect(() => {
    setPhoneVisibleCount(PHONE_INITIAL_ROWS);
    setCsvStatus(null);
  }, [section.id, filterText]);

  const showVisual = hasVisual && viewMode === 'visual';

  const visibleRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const filtered = q
      ? section.rows.filter((row) =>
          section.columns.some(({ key }) =>
            [row.cells[key], row.cellSubtext?.[key]].some((text) =>
              text?.toLowerCase().includes(q)
            )
          )
        )
      : section.rows;

    return sortCol ? sortTableRows(filtered, sortCol, sortDir) : filtered;
  }, [section.rows, section.columns, sortCol, sortDir, filterText]);

  const renderedRows = isPhone ? visibleRows.slice(0, phoneVisibleCount) : visibleRows;
  const hasMoreOnPhone = isPhone && visibleRows.length > renderedRows.length;

  function downloadRows() {
    try {
      const filename = buildCivicCsvFilename({
        baseTitle: section.title || section.id,
        queryText: filterText.trim() || undefined,
      });
      triggerFileDownload(
        exportVisibleRows(section, visibleRows),
        filename,
        'text/csv;charset=utf-8'
      );
      setCsvStatus({
        kind: 'ok',
        message: `Downloaded ${visibleRows.length.toLocaleString('en-US')} ${visibleRows.length === 1 ? 'row' : 'rows'} to ${filename}.`,
      });
    } catch (err) {
      console.error('Table CSV download failed:', err);
      setCsvStatus({
        kind: 'error',
        message: 'Could not download CSV for this table.',
      });
    }
  }

  function handleSort(colKey: string) {
    if (sortCol === colKey) {
      setSortDir(sortDir === 'desc' ? 'asc' : 'desc');
    } else {
      const isNumeric = section.columns.find((c) => c.key === colKey)?.align === 'right';
      setSortCol(colKey);
      setSortDir(isNumeric ? 'desc' : 'asc');
    }
  }

  const hasRowDestinations = section.rows.some(
    (r) => r.rowDestination && r.rowDestination.kind !== 'none'
  );
  const useRecords = !hasRowDestinations && section.columns.some((col) => col.fullWidth);
  const emptyText = section.rows.length
    ? 'No rows match this filter. Clear it to see all rows in this table.'
    : 'No rows available for this release.';

  return (
    <Card id={section.id} className="scroll-mt-24">
      <div className="flex flex-col md:flex-row md:flex-wrap md:items-start md:justify-between gap-3 md:gap-x-6">
        <div className="min-w-0 md:min-w-80 md:flex-1">
          <h2 className="font-editorial font-semibold text-xl text-ink">
            <GlossaryText text={section.title} />
          </h2>
          <p className="mt-1 font-sans text-sm text-ink-secondary max-w-prose">
            <GlossaryText text={section.subtitle} />
          </p>
          {section.scopeNote && (
            <p className="mt-2 inline-block rounded-md bg-subtle px-3 py-1.5 font-sans text-xs text-ink-secondary">
              <GlossaryText text={spellOutDates(section.scopeNote)} />
            </p>
          )}
        </div>

        <DataTableToolbar
          section={section}
          hasVisual={hasVisual}
          viewMode={viewMode}
          onChangeViewMode={setViewMode}
          showVisual={showVisual}
          useRecords={useRecords}
          sortCol={sortCol}
          sortDir={sortDir}
          onSelectSort={(col, dir) => {
            setSortCol(col);
            setSortDir(dir);
          }}
          filterText={filterText}
          onChangeFilterText={setFilterText}
          visibleRowCount={visibleRows.length}
          displayedRowCount={renderedRows.length}
          onDownloadCsv={downloadRows}
          csvStatus={csvStatus}
          onInspectTrail={onInspectTrail}
          onOpenCatalogTable={onOpenCatalogTable}
        />
      </div>

      {showVisual && section.visual ? (
        <TableVisualizer
          title={section.title}
          visual={section.visual}
          onOpenRecordId={onOpenRecordId}
        />
      ) : useRecords ? (
        <div className="mt-4">
          <RecordList<DataTableRow>
            rows={renderedRows}
            emptyText={emptyText}
            fields={section.columns.map((col, colIdx) => ({
              label: col.label,
              mono: col.mono,
              fullWidth: col.fullWidth,
              render: (row) => (
                <DataTableCell row={row} col={col} colIdx={colIdx} linkKnownIdColumns />
              ),
            }))}
          />
        </div>
      ) : (
        <div className="mt-4">
          <ResponsiveDataTable<DataTableRow>
            rows={renderedRows}
            rowKey={(row, idx) => `${row.id}-${idx}`}
            caption={section.title}
            emptyText={emptyText}
            sortCol={sortCol}
            sortDir={sortDir}
            onSort={isPhone ? undefined : handleSort}
            hasRowAction={hasRowDestinations}
            columns={section.columns.map((col, colIdx) => ({
              key: col.key,
              label: col.label,
              align: col.align,
              mono: col.mono,
              sortable: col.sortable,
              isPrimaryTitle: colIdx === 0,
              isWideText: Boolean(col.fullWidth),
              hasValue: (row) => Boolean(row.cells[col.key] || row.cellSubtext?.[col.key]),
              renderCell: (row, rowIdx) => (
                <DataTableCell
                  row={row}
                  col={col}
                  colIdx={colIdx}
                  rowNumber={rowIdx + 1}
                  linkKnownIdColumns
                />
              ),
            }))}
            renderRowAction={(row) =>
              row.rowDestination && row.rowDestination.kind !== 'none' ? (
                <ActionDestination
                  destination={row.rowDestination}
                  text={row.rowDestination.label ?? 'Open'}
                  className="inline-flex items-center gap-1 text-sm font-semibold whitespace-nowrap"
                >
                  {row.rowDestination.kind === 'search' ? undefined : (
                    <>
                      <span>{row.rowDestination.label ?? 'Open'}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </>
                  )}
                </ActionDestination>
              ) : null
            }
          />
        </div>
      )}

      {!showVisual && (hasMoreOnPhone || (isPhone && phoneVisibleCount > PHONE_INITIAL_ROWS)) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line-subtle">
          <span className="font-sans text-xs text-ink-muted">
            Showing {renderedRows.length.toLocaleString('en-US')} of{' '}
            {visibleRows.length.toLocaleString('en-US')} rows
          </span>
          <div className="flex items-center gap-2">
            {hasMoreOnPhone && (
              <Button
                variant="secondary"
                onClick={() =>
                  setPhoneVisibleCount((c) => Math.min(visibleRows.length, c + PHONE_PAGE_STEP))
                }
              >
                Show {Math.min(PHONE_PAGE_STEP, visibleRows.length - renderedRows.length)} more
              </Button>
            )}
            {isPhone && phoneVisibleCount > PHONE_INITIAL_ROWS && (
              <Button
                variant="ghost"
                onClick={() => setPhoneVisibleCount(PHONE_INITIAL_ROWS)}
              >
                Show fewer
              </Button>
            )}
          </div>
        </div>
      )}
      <DataTableAttributionFooter
        section={section}
        dataDateLabel={dataDateLabel}
        fallbackSourceTable={fallbackSourceTable}
      />
    </Card>
  );
}

function DataTableAttributionFooter({
  section,
  dataDateLabel,
  fallbackSourceTable,
}: {
  section: DataTableSection;
  dataDateLabel?: string;
  fallbackSourceTable?: string;
}) {
  const sampledNote =
    section.coverage?.state === 'partial_sample'
      ? `Partial sample (${section.coverage.loadedRows.toLocaleString('en-US')} of ${section.coverage.sourceTotalRows.toLocaleString('en-US')} rows checked)`
      : typeof section.totalMatches === 'number' && section.totalMatches > section.rows.length
        ? `Showing ${section.rows.length.toLocaleString('en-US')} of ${section.totalMatches.toLocaleString('en-US')} matching rows`
        : undefined;
  const attribution = formatSourceAttributionLine({
    sourceTable: section.sourceTable,
    fallbackSourceTable,
    dataDateLabel,
    sampledNote,
  });
  if (!attribution) return null;
  return (
    <p className="mt-3 pt-2.5 border-t border-line-subtle font-sans text-xs text-ink-muted">
      {attribution}
    </p>
  );
}
