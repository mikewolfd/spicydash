import { Download } from 'lucide-react';
import type { DataTableSection } from '../../../types/visualizations';

export interface DataTableToolbarProps {
  section: DataTableSection;
  hasVisual: boolean;
  viewMode: 'visual' | 'table';
  onChangeViewMode: (mode: 'visual' | 'table') => void;
  showVisual: boolean;
  useRecords: boolean;
  sortCol: string | null;
  sortDir: 'asc' | 'desc';
  onSelectSort: (col: string | null, dir: 'asc' | 'desc') => void;
  filterText: string;
  onChangeFilterText: (val: string) => void;
  visibleRowCount: number;
  onDownloadCsv: () => void;
  onInspectTrail?: (trailId: string) => void;
  onOpenCatalogTable?: (tableName: string) => void;
}

export function DataTableToolbar({
  section,
  hasVisual,
  viewMode,
  onChangeViewMode,
  showVisual,
  useRecords,
  sortCol,
  sortDir,
  onSelectSort,
  filterText,
  onChangeFilterText,
  visibleRowCount,
  onDownloadCsv,
  onInspectTrail,
  onOpenCatalogTable,
}: DataTableToolbarProps) {
  return (
    <div className="flex max-w-full flex-wrap items-center gap-2">
      {hasVisual && (
        <div
          role="group"
          aria-label={`Display mode for ${section.title}`}
          className="inline-flex items-center rounded-md border border-[#dfe5dc] bg-[#f3f6f1] p-0.5 text-xs"
        >
          <button
            type="button"
            onClick={() => onChangeViewMode('visual')}
            aria-pressed={viewMode === 'visual'}
            className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'visual'
                ? 'bg-white text-[#1a211d] shadow-2xs'
                : 'text-[#56685d] hover:text-[#1a211d]'
            }`}
          >
            Visual
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('table')}
            aria-pressed={viewMode === 'table'}
            className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'table'
                ? 'bg-white text-[#1a211d] shadow-2xs'
                : 'text-[#56685d] hover:text-[#1a211d]'
            }`}
          >
            Table
          </button>
        </div>
      )}

      {!showVisual && useRecords && (
        <select
          aria-label={`Sort ${section.title}`}
          value={sortCol ? `${sortCol}:${sortDir}` : ''}
          onChange={(e) => {
            const [column, direction] = e.target.value.split(':');
            onSelectSort(column || null, direction === 'asc' ? 'asc' : 'desc');
          }}
          className="max-w-full rounded-md border border-input-border bg-white px-2 py-1 text-xs"
        >
          <option value="">Default order</option>
          {section.columns
            .filter((c) => c.sortable !== false)
            .flatMap((c) =>
              ['asc', 'desc'].map((dir) => (
                <option key={c.key + dir} value={`${c.key}:${dir}`}>
                  {c.label} · {dir === 'asc' ? 'ascending' : 'descending'}
                </option>
              ))
            )}
        </select>
      )}

      {!showVisual && section.rows.length > 4 && (
        <input
          type="text"
          value={filterText}
          onChange={(e) => onChangeFilterText(e.target.value)}
          placeholder="Filter these rows"
          aria-label={`Filter ${section.title}`}
          className="w-36 sm:w-40 rounded-md border border-input-border bg-[#fcfcf7] px-2.5 py-1 text-xs text-[#1a211d] placeholder:text-muted focus:border-[#245c3a] focus:outline-none"
        />
      )}

      {!showVisual && section.rows.length > 0 && (
        <>
          <span role="status" className="text-xs tabular-nums text-muted">
            {visibleRowCount} of {section.rows.length}{' '}
            {section.rows.length === 1 ? 'row' : 'rows'}
          </span>
          <button
            type="button"
            disabled={!visibleRowCount}
            aria-label={`Download visible rows for ${section.title} as CSV`}
            onClick={onDownloadCsv}
            className="inline-flex items-center gap-1 rounded-md border border-input-border px-2.5 py-1.5 text-xs font-semibold text-[#245c3a] hover:bg-[#e9f1ea] cursor-pointer disabled:opacity-60 disabled:cursor-default"
          >
            <Download size={14} aria-hidden="true" /> CSV
          </button>
        </>
      )}

      {section.trailId && onInspectTrail && (
        <button
          type="button"
          onClick={() => onInspectTrail(section.trailId!)}
          className="text-xs font-semibold text-[#245c3a] hover:underline cursor-pointer whitespace-nowrap shrink-0"
        >
          Inspect trail SQL →
        </button>
      )}

      {section.sourceTable && onOpenCatalogTable && (
        <button
          type="button"
          onClick={() => onOpenCatalogTable(section.sourceTable!)}
          className="text-xs font-medium text-[#245c3a] hover:underline cursor-pointer whitespace-nowrap shrink-0"
        >
          Source data →
        </button>
      )}
    </div>
  );
}
