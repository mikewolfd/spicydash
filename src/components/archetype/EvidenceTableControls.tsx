import { useState } from 'react';
import { Download, RotateCcw, Search } from 'lucide-react';
import { useIsPhone } from '../../hooks/useMediaQuery';
import type { DataTableRow, DataTableSection } from '../../types/visualizations';
import { exportVisibleRows } from '../../utils/ddkBridge';
import {
  buildCivicCsvFilename,
  triggerFileDownload,
} from '../../utils/downloadFile';
import { trackAction } from '../../utils/telemetry';
import { PhoneTableTools } from '../blocks/table/PhoneTableTools';
import { SortSelect } from '../blocks/table/SortSelect';
import { statutoryNoticeForTable } from '../../data/complianceNotices';
import { Button } from '../ui/Button';
import { ControlRow, TextInput } from '../ui/ControlRow';
import { StatutoryNotice } from '../ui/StatutoryNotice';

interface EvidenceTableControlsProps {
  tbl: DataTableSection;
  /** Every loaded row that matches the filter, in the current order. */
  matchingRows: DataTableRow[];
  filterText: string;
  onChangeFilter: (text: string) => void;
  sortCol: string | null;
  sortDir: 'asc' | 'desc';
  onSelectSort: (col: string | null, dir: 'asc' | 'desc') => void;
  /** Suppresses the inline statutory notice only when the enclosing panel already renders it above the table. */
  hideStatutoryNotice?: boolean;
}

/** Filter box, phone sort menu and CSV download for one table on a record page. */
export function EvidenceTableControls({
  tbl,
  matchingRows,
  filterText,
  onChangeFilter,
  sortCol,
  sortDir,
  onSelectSort,
  hideStatutoryNotice = false,
}: EvidenceTableControlsProps) {
  const isPhone = useIsPhone();
  const [csvStatus, setCsvStatus] = useState<{ failed: boolean; message: string } | null>(
    null
  );
  const statutoryNotice = hideStatutoryNotice ? undefined : statutoryNoticeForTable(tbl.sourceTable);

  function downloadCsv() {
    try {
      const filename = buildCivicCsvFilename({
        baseTitle: tbl.title || tbl.id,
        queryText: filterText.trim() || undefined,
      });
      triggerFileDownload(
        exportVisibleRows(tbl, matchingRows),
        filename,
        'text/csv;charset=utf-8'
      );
      trackAction({
        surface: 'export',
        action_name: 'export_csv',
        item_id: tbl.id,
        result_count: matchingRows.length,
      });
      const rowCount = matchingRows.length.toLocaleString('en-US');
      const total =
        typeof tbl.totalMatches === 'number' && tbl.totalMatches > matchingRows.length
          ? ` of ${tbl.totalMatches.toLocaleString('en-US')}`
          : '';
      setCsvStatus({ failed: false, message: `Downloaded ${rowCount}${total} rows to ${filename}.` });
    } catch (err) {
      console.error('Record table CSV download failed:', err);
      setCsvStatus({ failed: true, message: 'Could not download CSV for this table.' });
    }
  }

  return (
    <div className="space-y-2 max-w-full">
      {statutoryNotice && <StatutoryNotice kind={statutoryNotice} compact />}
      <PhoneTableTools tableTitle={tbl.title} inUse={Boolean(filterText.trim() || sortCol)}>
      <ControlRow>
          <div className="relative w-full sm:w-52">
            <label htmlFor={`filter-${tbl.id}`} className="sr-only">
              Filter {tbl.title}
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <TextInput
              id={`filter-${tbl.id}`}
              type="text"
              value={filterText}
              onChange={(e) => onChangeFilter(e.target.value)}
              placeholder="Filter loaded rows..."
              className="w-full pl-9"
            />
          </div>
        {isPhone && (
          <SortSelect
            tableTitle={tbl.title}
            columns={tbl.columns}
            sortCol={sortCol}
            sortDir={sortDir}
            onSelectSort={onSelectSort}
          />
        )}
        {filterText.trim() && (
          <>
            <span className="text-xs font-semibold text-link tabular-nums whitespace-nowrap">
              1 filter active
            </span>
            <Button variant="secondary" size="compact" onClick={() => onChangeFilter('')}>
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Clear filters</span>
            </Button>
          </>
        )}
        <Button
          variant="secondary"
          disabled={matchingRows.length === 0}
          aria-label={`Download loaded rows for ${tbl.title} as CSV`}
          onClick={downloadCsv}
        >
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>CSV</span>
        </Button>
      </ControlRow>
      {csvStatus && (
        <p
          role={csvStatus.failed ? 'alert' : 'status'}
          className={`text-xs ${csvStatus.failed ? 'text-err-ink' : 'text-ink-secondary'}`}
        >
          {csvStatus.message}
        </p>
      )}
      </PhoneTableTools>
    </div>
  );
}
