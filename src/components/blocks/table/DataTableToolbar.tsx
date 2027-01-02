import { Download, RotateCcw } from 'lucide-react';
import { useIsPhone } from '../../../hooks/useMediaQuery';
import type { DataTableSection } from '../../../types/visualizations';
import { describeTableRowCount } from '../../../utils/coverageDisplay';
import type { DrawerChartSql } from '../../../utils/drawerSnippetBuilder';
import { Button } from '../../ui/Button';
import { ControlRow, TextInput } from '../../ui/ControlRow';
import { PhoneTableTools } from './PhoneTableTools';
import { SortSelect } from './SortSelect';
import { isShortList, showsWholeList } from './tableDisplay';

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
  displayedRowCount: number;
  onDownloadCsv: () => void;
  csvStatus?: { kind: 'ok' | 'error'; message: string } | null;
  onInspectTrail?: (trailId: string) => void;
  onOpenCatalogTable?: (tableName: string, chartSql?: DrawerChartSql) => void;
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
  displayedRowCount,
  onDownloadCsv,
  csvStatus = null,
  onInspectTrail,
  onOpenCatalogTable,
}: DataTableToolbarProps) {
  const isPhone = useIsPhone();
  const showTools = !showVisual && !isShortList(section);
  const hasFilterActive = filterText.trim().length > 0;
  return (
    <div className="space-y-2 max-w-full">
      <ControlRow>
        {hasVisual && (
          <div
            role="group"
            aria-label={`Display mode for ${section.title}`}
            className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-stretch overflow-hidden rounded-md border border-line-strong bg-subtle"
          >
            <button
              type="button"
              onClick={() => onChangeViewMode('visual')}
              aria-pressed={viewMode === 'visual'}
              className={`min-h-11 sm:min-h-0 sm:h-full px-3 font-sans text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'visual'
                  ? 'bg-card text-ink'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Visual
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`min-h-11 sm:min-h-0 sm:h-full border-l border-line-strong px-3 font-sans text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-card text-ink'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Table
            </button>
          </div>
        )}

        {showTools && (
          <PhoneTableTools tableTitle={section.title} inUse={hasFilterActive || sortCol !== null}>
        {(useRecords || isPhone) && (
          <SortSelect
            tableTitle={section.title}
            columns={section.columns}
            sortCol={sortCol}
            sortDir={sortDir}
            onSelectSort={onSelectSort}
          />
        )}

            <TextInput
              type="text"
              value={filterText}
              onChange={(e) => onChangeFilterText(e.target.value)}
              placeholder="Filter these rows"
              aria-label={`Filter ${section.title}`}
              className="w-full sm:w-44"
            />
            {hasFilterActive && (
              <>
                <span className="text-xs font-semibold text-link tabular-nums whitespace-nowrap">
                  1 filter active
                </span>
                <Button variant="secondary" size="compact" onClick={() => onChangeFilterText('')}>
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Clear filters</span>
                </Button>
              </>
            )}
          <Button
            variant="secondary"
            disabled={!visibleRowCount}
            aria-label={`Download visible rows for ${section.title} as CSV`}
            onClick={onDownloadCsv}
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>CSV</span>
          </Button>
          </PhoneTableTools>
        )}

        {section.trailId && onInspectTrail && (
          <Button variant="ghost" onClick={() => onInspectTrail(section.trailId!)}>
            <span>How this table is built →</span>
          </Button>
        )}

        {section.sourceTable && onOpenCatalogTable && (
          <Button
            variant="ghost"
            onClick={() =>
              onOpenCatalogTable(
                section.sourceTable!,
                section.reproduceSql?.trim()
                  ? {
                      title: section.title,
                      sql: section.reproduceSql,
                      note: section.sqlNote,
                    }
                  : undefined
              )
            }
          >
            <span>Source data →</span>
          </Button>
        )}
      </ControlRow>

      {!showVisual && section.rows.length > 0 && (
        <p role="status" className={showsWholeList(section) ? 'sr-only' : 'font-sans text-xs text-ink-muted'}>
          {describeTableRowCount(section, {
            shown: displayedRowCount,
            matching: visibleRowCount,
            isFiltered: hasFilterActive,
          })}
        </p>
      )}
      {csvStatus && (
        <div
          role={csvStatus.kind === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`flex flex-wrap items-center gap-2 text-xs ${
            csvStatus.kind === 'error' ? 'text-err-ink' : 'text-ink-secondary'
          }`}
        >
          <span>{csvStatus.message}</span>
          {csvStatus.kind === 'error' && (
            <Button variant="secondary" size="compact" onClick={onDownloadCsv}>
              Try again
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
