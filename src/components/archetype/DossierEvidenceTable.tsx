import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { useIsPhone } from '../../hooks/useMediaQuery';
import {
  makeWidgetParamPrefix,
  useUrlWidgetParam,
} from '../../hooks/useUrlWidgetParams';
import type {
  DataTableColumn,
  DataTableRow,
  DataTableSection,
} from '../../types/visualizations';
import { formatCoverageEmptyMessage } from '../../utils/coverageDisplay';
import { formatSourceAttributionLine } from '../../utils/homepageFormatting';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';
import { ActionDestination, SourceLink } from '../ActionDestination';
import { CivicLink } from '../CivicLink';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { CellSourceToggle } from '../ui/CellSourceToggle';
import { ControlRow, TextInput } from '../ui/ControlRow';
import { ResponsiveDataTable } from '../ui/ResponsiveDataTable';
import { GlossaryText } from '../ui/TermDef';

const DESKTOP_INITIAL_ROWS = 5;
const PHONE_INITIAL_ROWS = 4;
const TABLE_PAGE_STEP = 20;

function renderEvidenceCellContent(
  tbl: DataTableSection,
  row: DataTableRow,
  col: DataTableColumn,
  isEoTable: boolean,
  rowEoNum: string,
  rowNumber: number
) {
  const val = row.cells[col.key] ?? '';
  const cellDestination = row.cellDestinations?.[col.key];
  const isEoTitleCell = isEoTable && col.key === 'title' && Boolean(rowEoNum);

  if (cellDestination && cellDestination.kind !== 'external') {
    return (
      <ActionDestination
        destination={cellDestination}
        text={val}
        accent={col.mono}
        className="font-medium"
      />
    );
  }
  if (
    tbl.id.startsWith('topic-') ||
    tbl.id === 'agency-subagencies' ||
    tbl.id.endsWith('-names')
  ) {
    return <span>{val}</span>;
  }
  if (isEoTitleCell) {
    return (
      <CivicLink
        text={val}
        explicitArchetype="executive-order"
        explicitKey={rowEoNum}
        className="font-medium text-link"
      />
    );
  }
  const externalLink =
    cellDestination?.kind === 'external'
      ? { url: cellDestination.url, label: cellDestination.label }
      : row.cellHrefs?.[col.key] ??
        ((Boolean(col.officialIdType) ||
          col.key === 'docNum' ||
          col.key === 'rin' ||
          col.key === 'gaoReport' ||
          col.key === 'citation') &&
        val &&
        val !== 'N/A'
          ? composeOfficialSourceLink(val, col.label)
          : null);
  if (externalLink) {
    const contextVal =
      row.cells.title ||
      row.cells.name ||
      row.cells.rule ||
      row.cells.action ||
      row.cells.subject ||
      row.cells.summary ||
      row.cells.recommendation ||
      row.cells.entity ||
      Object.entries(row.cells).find(
        ([k, v]) => k !== col.key && Boolean(v?.trim())
      )?.[1];
    return (
      <CellSourceToggle
        link={externalLink}
        val={val}
        mono={col.mono}
        rowContext={contextVal}
        rowNumber={rowNumber}
      />
    );
  }
  return (
    <CivicLink
      text={val}
      colKey={col.key}
      colLabel={col.label}
      accent={col.mono}
    />
  );
}

export function DossierEvidenceTable({
  tbl,
  dataDateLabel,
  fallbackSourceTable,
  defaultCollapsed = false,
  forceExpanded = false,
}: {
  tbl: DataTableSection;
  dataDateLabel?: string;
  fallbackSourceTable?: string;
  defaultCollapsed?: boolean;
  forceExpanded?: boolean;
}) {
  const isPhone = useIsPhone();
  const initialLimit = isPhone ? PHONE_INITIAL_ROWS : DESKTOP_INITIAL_ROWS;
  const paramPrefix = makeWidgetParamPrefix(tbl.id, 'tb');
  const [filterText, setFilterText] = useUrlWidgetParam(`${paramPrefix}f`, '');
  const [visibleCount, setVisibleCount] = useState(initialLimit);
  const [isOpen, setIsOpen] = useState(!defaultCollapsed || forceExpanded);

  useEffect(() => {
    if (forceExpanded) setIsOpen(true);
    else if (defaultCollapsed) setIsOpen(false);
  }, [forceExpanded, defaultCollapsed]);

  useEffect(() => {
    setVisibleCount(initialLimit);
  }, [tbl.id, tbl.rows.length, initialLimit]);

  const filteredRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return tbl.rows;
    return tbl.rows.filter(
      (row) =>
        Object.values(row.cells).some((v) => v.toLowerCase().includes(q)) ||
        Object.values(row.cellSubtext ?? {}).some((v) =>
          v.toLowerCase().includes(q)
        )
    );
  }, [tbl.rows, filterText]);

  const displayedRows = filteredRows.slice(0, visibleCount);
  const hasMoreRows = filteredRows.length > displayedRows.length;
  const isExpanded = visibleCount > initialLimit;
  const isEoTable =
    tbl.id === 'recent-executive-orders' ||
    tbl.id === 'agency-executive-orders';

  const countSummary =
    tbl.coverage?.state === 'failed' || tbl.fetchFailed
      ? 'Source query unavailable'
      : tbl.coverage?.state === 'not_covered'
        ? 'Outside source coverage'
        : tbl.coverage?.state === 'not_loaded'
          ? 'Not loaded'
          : tbl.coverage?.state === 'partial_sample' && tbl.rows.length === 0
            ? `Sampled (${tbl.coverage.loadedRows.toLocaleString('en-US')} of ${tbl.coverage.sourceTotalRows.toLocaleString('en-US')} rows checked)`
            : filterText.trim()
              ? `Showing ${displayedRows.length.toLocaleString('en-US')} of ${filteredRows.length.toLocaleString('en-US')} filtered rows (${tbl.rows.length.toLocaleString('en-US')} loaded)`
              : typeof tbl.totalMatches === 'number' && tbl.totalMatches > tbl.rows.length
                ? `Showing ${displayedRows.length.toLocaleString('en-US')} of ${tbl.rows.length.toLocaleString('en-US')} loaded (${tbl.totalMatches.toLocaleString('en-US')} total matches)`
                : `Showing ${displayedRows.length.toLocaleString('en-US')} of ${tbl.rows.length.toLocaleString('en-US')} ${tbl.rows.length === 1 ? 'record' : 'records'}`;

  const titleColIndex = useMemo(() => {
    const preferred = tbl.columns.findIndex((c) =>
      /^(title|name|summary|subject|description|action|rule|recommendation|entity)$/i.test(c.key)
    );
    return preferred >= 0 ? preferred : 0;
  }, [tbl.columns]);

  const emptyText = tbl.coverage
    ? formatCoverageEmptyMessage(tbl.coverage)
    : tbl.fetchFailed
      ? 'Could not retrieve rows from this source right now.'
      : filterText.trim()
        ? `No loaded rows match “${filterText.trim()}”.`
        : 'No matching rows were returned for this record.';

  if (defaultCollapsed && !isOpen) {
    const totalLabel = (
      typeof tbl.totalMatches === 'number' && tbl.totalMatches > tbl.rows.length
        ? tbl.totalMatches
        : tbl.rows.length
    ).toLocaleString('en-US');
    return (
      <Card id={tbl.id} className="scroll-mt-24">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-editorial font-semibold text-xl text-ink">
              <GlossaryText text={tbl.title} />
            </h2>
            <p className="mt-0.5 font-sans text-xs text-ink-secondary">
              {totalLabel} {tbl.rows.length === 1 ? 'row' : 'rows'} available
            </p>
          </div>
          <Button variant="secondary" onClick={() => setIsOpen(true)}>
            Show {tbl.rows.length.toLocaleString('en-US')} {tbl.rows.length === 1 ? 'row' : 'rows'}
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card id={tbl.id} className="scroll-mt-24">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0 sm:flex-1">
          <h2 className="font-editorial font-semibold text-xl text-ink">
            <GlossaryText text={tbl.title} />
          </h2>
          <p className="mt-1 font-sans text-sm text-ink-secondary max-w-prose">
            <GlossaryText text={tbl.subtitle} />
          </p>
          {tbl.scopeNote && (
            <p className="mt-2 inline-block rounded-md bg-subtle px-3 py-1.5 font-sans text-xs text-ink-secondary">
              <GlossaryText text={tbl.scopeNote} />
            </p>
          )}
        </div>
        <div className="flex w-full sm:w-auto flex-col sm:items-end gap-2 min-w-0 max-w-full">
          <span className="font-sans text-xs text-ink-muted">
            {countSummary}
          </span>
          {tbl.rows.length > 6 && (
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
                  onChange={(e) => {
                    setFilterText(e.target.value);
                    setVisibleCount(initialLimit);
                  }}
                  placeholder="Filter loaded rows..."
                  className="w-full pl-9"
                />
              </div>
              {filterText.trim().length > 0 && (
                <>
                  <span className="text-xs font-semibold text-link tabular-nums whitespace-nowrap">
                    1 filter active
                  </span>
                  <Button
                    variant="secondary"
                    size="compact"
                    onClick={() => {
                      setFilterText('');
                      setVisibleCount(initialLimit);
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Clear filters</span>
                  </Button>
                </>
              )}
            </ControlRow>
          )}
        </div>
      </div>

      <div className="mt-4">
        <ResponsiveDataTable<DataTableRow>
          rows={displayedRows}
          rowKey={(row, idx) => `${row.id}-${idx}`}
          caption={tbl.title}
          emptyText={emptyText}
          columns={tbl.columns.map((col, colIdx) => ({
            key: col.key,
            label: col.label,
            align: col.align,
            mono: col.mono,
            sortable: false,
            isPrimaryTitle: colIdx === titleColIndex,
            isWideText: Boolean(col.fullWidth),
            hasValue: (row) => Boolean(row.cells[col.key] || row.cellSubtext?.[col.key]),
            renderCell: (row, rowIdx) => {
              const val = row.cells[col.key] ?? '';
              const cellSubtext = row.cellSubtext?.[col.key];
              const isConflictCell =
                col.key === 'flag' &&
                /(?:conflict|disagree)/i.test(val);
              const rowEoNum = isEoTable
                ? (row.cells.eo ?? '').replace(/^EO\s+/i, '').trim()
                : '';
              return (
                <div className={isConflictCell ? 'font-medium text-info-ink' : ''}>
                  {renderEvidenceCellContent(tbl, row, col, isEoTable, rowEoNum, rowIdx + 1)}
                  {cellSubtext && (
                    <div className="mt-1 font-sans text-xs font-normal leading-snug text-ink-secondary whitespace-normal line-clamp-2">
                      {cellSubtext}
                    </div>
                  )}
                </div>
              );
            },
          }))}
        />
      </div>

      {(hasMoreRows || isExpanded) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3">
          <span className="font-sans text-xs text-ink-muted">
            Showing {displayedRows.length.toLocaleString('en-US')} of{' '}
            {filteredRows.length.toLocaleString('en-US')}{' '}
            {filterText.trim() ? 'filtered' : 'loaded'} rows
          </span>
          <ControlRow>
            {hasMoreRows && (
              <Button
                variant="secondary"
                onClick={() =>
                  setVisibleCount((prev) =>
                    Math.min(filteredRows.length, prev + TABLE_PAGE_STEP)
                  )
                }
              >
                Show {Math.min(TABLE_PAGE_STEP, filteredRows.length - displayedRows.length)} more
              </Button>
            )}
            {isExpanded && (
              <Button variant="ghost" onClick={() => setVisibleCount(initialLimit)}>
                Show fewer
              </Button>
            )}
          </ControlRow>
        </div>
      )}
      <EvidenceTableAttribution
        tbl={tbl}
        dataDateLabel={dataDateLabel}
        fallbackSourceTable={fallbackSourceTable}
      />
    </Card>
  );
}

function EvidenceTableAttribution({
  tbl,
  dataDateLabel,
  fallbackSourceTable,
}: {
  tbl: DataTableSection;
  dataDateLabel?: string;
  fallbackSourceTable?: string;
}) {
  const sampledNote =
    tbl.coverage?.state === 'partial_sample'
      ? `Partial sample (${tbl.coverage.loadedRows.toLocaleString('en-US')} of ${tbl.coverage.sourceTotalRows.toLocaleString('en-US')} rows checked)`
      : typeof tbl.totalMatches === 'number' && tbl.totalMatches > tbl.rows.length
        ? `Loaded ${tbl.rows.length.toLocaleString('en-US')} of ${tbl.totalMatches.toLocaleString('en-US')} matches`
        : undefined;
  const attribution = formatSourceAttributionLine({
    sourceTable: tbl.sourceTable,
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
