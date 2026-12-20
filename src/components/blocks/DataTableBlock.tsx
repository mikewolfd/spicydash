import { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpDown } from 'lucide-react';
import type { DataTableRow, DataTableSection } from '../../types/visualizations';
import { exportVisibleRows } from '../../utils/ddkBridge';
import { triggerFileDownload } from '../../utils/downloadFile';
import { ActionDestination } from '../ActionDestination';
import { RecordList } from './RecordList';
import { TableVisualizer } from './TableVisualizers';
import { DataTableCell } from './table/DataTableCell';
import { DataTableToolbar } from './table/DataTableToolbar';

const collator = new Intl.Collator('en-US', { numeric: true, sensitivity: 'base' });

interface DataTableBlockProps {
  section: DataTableSection;
  onOpenRecordId?: (recordId: string) => void;
  onOpenCatalogTable?: (tableName: string) => void;
  onInspectTrail?: (trailId: string) => void;
}

export function DataTableBlock({
  section,
  onOpenRecordId,
  onOpenCatalogTable,
  onInspectTrail,
}: DataTableBlockProps) {
  const hasVisual = Boolean(section.visual);
  const [viewMode, setViewMode] = useState<'visual' | 'table'>(
    hasVisual ? 'visual' : 'table'
  );
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [filterText, setFilterText] = useState('');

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

    if (!sortCol) return filtered;

    return [...filtered].sort((a, b) => {
      const av = a.sortValues?.[sortCol] ?? a.cells[sortCol] ?? '';
      const bv = b.sortValues?.[sortCol] ?? b.cells[sortCol] ?? '';
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      const order = collator.compare(String(av), String(bv));
      return sortDir === 'asc' ? order : -order;
    });
  }, [section.rows, section.columns, sortCol, sortDir, filterText]);

  function downloadRows() {
    triggerFileDownload(
      exportVisibleRows(section, visibleRows),
      `${section.id}.csv`,
      'text/csv;charset=utf-8'
    );
  }

  function handleSort(colKey: string) {
    if (sortCol === colKey) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortCol(colKey);
      setSortDir('desc');
    }
  }

  const hasRowDestinations = section.rows.some(
    (r) => r.rowDestination && r.rowDestination.kind !== 'none'
  );
  const useRecords = !hasRowDestinations && section.columns.some((col) => col.fullWidth);
  const emptyText = section.rows.length
    ? 'No rows match this filter. Clear it to see all rows in this table.'
    : 'No rows available for this release.';
  const totalCols = section.columns.length + (hasRowDestinations ? 1 : 0);
  const isDense = totalCols >= 5;
  const cellPad = isDense ? 'px-1.5' : 'px-2.5';

  return (
    <section
      id={section.id}
      className="scroll-mt-24 rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 basis-64 grow">
          <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
            {section.title}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">{section.subtitle}</p>
          {section.scopeNote && (
            <p className="mt-1.5 text-xs text-[#4f6055] bg-[#f8faf7] border border-[#e3eae1] rounded-md px-2.5 py-1.5 inline-block">
              {section.scopeNote}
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
          onDownloadCsv={downloadRows}
          onInspectTrail={onInspectTrail}
          onOpenCatalogTable={onOpenCatalogTable}
        />
      </div>

      {showVisual && section.visual ? (
        <TableVisualizer visual={section.visual} onOpenRecordId={onOpenRecordId} />
      ) : useRecords ? (
        <div className="mt-4">
          <RecordList<DataTableRow>
            rows={visibleRows}
            emptyText={emptyText}
            fields={section.columns.map((col, colIdx) => ({
              label: col.label,
              mono: col.mono,
              fullWidth: col.fullWidth,
              render: (row) => <DataTableCell row={row} col={col} colIdx={colIdx} />,
            }))}
          />
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table
            className={`w-full border-collapse text-left ${
              isDense ? 'text-xs' : 'text-xs sm:text-sm'
            }`}
          >
            <thead>
              <tr className="border-b border-[#dfe5dc] text-xs font-semibold text-muted">
                {section.columns.map((col) => (
                  <th
                    scope="col"
                    aria-sort={
                      sortCol === col.key
                        ? sortDir === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : undefined
                    }
                    key={col.key}
                    className={`py-2.5 ${cellPad} first:pl-0 last:pr-0 align-bottom leading-snug ${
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
                        {sortCol === col.key ? (
                          <span aria-hidden="true">{sortDir === 'asc' ? '↑' : '↓'}</span>
                        ) : (
                          <ArrowUpDown className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                ))}
                {hasRowDestinations && (
                  <th className="py-2.5 pl-1.5 text-right sr-only">Action</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1eb]">
              {!visibleRows.length && (
                <tr>
                  <td colSpan={totalCols} className="py-6 text-center text-sm text-muted">
                    {emptyText}
                  </td>
                </tr>
              )}
              {visibleRows.map((row, rowIdx) => (
                <tr key={`${row.id}-${rowIdx}`} className="hover:bg-[#fcfcf7]">
                  {section.columns.map((col, colIdx) => {
                    const keepNoWrap =
                      col.mono && (row.cells[col.key]?.length ?? 0) <= 13;
                    return (
                      <td
                        key={col.key}
                        className={`py-3 ${cellPad} first:pl-0 last:pr-0 align-top ${
                          col.align === 'right' ? 'text-right' : 'text-left'
                        } ${
                          col.mono
                            ? `font-mono text-xs sm:text-xs tabular-nums ${
                                keepNoWrap ? 'whitespace-nowrap' : ''
                              }`
                            : ''
                        }`}
                      >
                        <DataTableCell row={row} col={col} colIdx={colIdx} />
                      </td>
                    );
                  })}
                  {hasRowDestinations && (
                    <td className="py-3 pl-1.5 text-right align-top">
                      {row.rowDestination && row.rowDestination.kind !== 'none' && (
                        <ActionDestination
                          destination={row.rowDestination}
                          text={row.rowDestination.label ?? 'Open'}
                          className="inline-flex items-center gap-0.5 text-xs font-semibold whitespace-nowrap"
                        >
                          {row.rowDestination.kind === 'search' ? undefined : (
                            <>
                              <span>{row.rowDestination.label ?? 'Open'}</span>
                              <ArrowRight
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                            </>
                          )}
                        </ActionDestination>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
