import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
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
import { describeTableRowCount, formatCoverageEmptyMessage } from '../../utils/coverageDisplay';
import { formatSourceAttributionLine } from '../../utils/homepageFormatting';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';
import { spellOutDates } from '../../utils/readerText';
import { ActionDestination } from '../ActionDestination';
import { PartialRowsNotice } from '../blocks/table/PartialRowsNotice';
import { sortTableRows } from '../blocks/table/sortTableRows';
import { CivicLink } from '../CivicLink';
import { Card } from '../ui/Card';
import { CellSourceToggle } from '../ui/CellSourceToggle';
import { CollapsedTableCard } from '../ui/CollapsedTableCard';
import { ResponsiveDataTable } from '../ui/ResponsiveDataTable';
import { ShowMore } from '../ui/ShowMore';
import { GlossaryText } from '../ui/TermDef';
import { EvidenceTableControls } from './EvidenceTableControls';

const DESKTOP_INITIAL_ROWS = 5;
const PHONE_INITIAL_ROWS = 4;
const TABLE_PAGE_STEP = 20;
const FILTER_MIN_ROWS = 7;

function renderEvidenceCellContent(
  tbl: DataTableSection,
  row: DataTableRow,
  col: DataTableColumn,
  isEoTable: boolean,
  rowEoNum: string,
  rowNumber: number
) {
  const cellSubtext = row.cellSubtext?.[col.key];
  const subtext = cellSubtext ? (
    <span className="mt-0.5 block font-sans text-xs font-normal leading-snug text-ink-secondary whitespace-normal line-clamp-2">
      {cellSubtext}
    </span>
  ) : null;
  const withSubtext = (content: ReactNode) => (
    <>
      {content}
      {subtext}
    </>
  );
  const val = row.cells[col.key] ?? '';
  const cellDestination = row.cellDestinations?.[col.key];
  const isEoTitleCell = isEoTable && col.key === 'title' && Boolean(rowEoNum);

  if (cellDestination && cellDestination.kind !== 'external') {
    return withSubtext(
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
    return withSubtext(<span>{val}</span>);
  }
  if (isEoTitleCell) {
    return withSubtext(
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
        subtext={subtext}
      />
    );
  }
  return withSubtext(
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
  const rowsId = useId();
  const initialLimit = isPhone ? PHONE_INITIAL_ROWS : DESKTOP_INITIAL_ROWS;
  const paramPrefix = makeWidgetParamPrefix(tbl.id, 'tb');
  const [urlFilterText, setFilterText] = useUrlWidgetParam(`${paramPrefix}f`, '');
  const [sortCol, setSortCol] = useUrlWidgetParam(`${paramPrefix}s`, '');
  const [rawSortDir, setSortDir] = useUrlWidgetParam(`${paramPrefix}d`, 'desc');
  const sortDir: 'asc' | 'desc' = rawSortDir === 'asc' ? 'asc' : 'desc';
  // Short tables have no filter box, so a filter left in the address must not hide rows.
  const showFilter = tbl.rows.length >= FILTER_MIN_ROWS;
  const filterText = showFilter ? urlFilterText : '';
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
    const matching = q
      ? tbl.rows.filter((row) =>
          [...Object.values(row.cells), ...Object.values(row.cellSubtext ?? {})].some((v) =>
            v.toLowerCase().includes(q)
          )
        )
      : tbl.rows;
    return sortCol ? sortTableRows(matching, sortCol, sortDir) : matching;
  }, [tbl.rows, filterText, sortCol, sortDir]);

  const selectSort = (col: string | null, dir: 'asc' | 'desc') => {
    setSortCol(col ?? '');
    setSortDir(dir);
  };
  const toggleHeaderSort = (colKey: string) => {
    if (colKey === sortCol) return selectSort(colKey, sortDir === 'desc' ? 'asc' : 'desc');
    const isNumeric = tbl.columns.find((c) => c.key === colKey)?.align === 'right';
    return selectSort(colKey, isNumeric ? 'desc' : 'asc');
  };

  const displayedRows = filteredRows.slice(0, visibleCount);
  const isEoTable =
    tbl.id === 'recent-executive-orders' ||
    tbl.id === 'agency-executive-orders';

  const isFiltered = Boolean(filterText.trim());

  const titleColIndex = useMemo(() => {
    const preferred = tbl.columns.findIndex((c) =>
      /^(title|name|summary|subject|description|action|rule|recommendation|entity)$/i.test(c.key)
    );
    return preferred >= 0 ? preferred : 0;
  }, [tbl.columns]);

  const emptyText =
    isFiltered && tbl.rows.length > 0
      ? `No loaded rows match “${filterText.trim()}”.`
      : tbl.coverage
        ? formatCoverageEmptyMessage(tbl.coverage)
        : tbl.fetchFailed
          ? 'Could not retrieve rows from this source right now.'
          : 'No matching rows were returned for this record.';

  if (defaultCollapsed && !isOpen) {
    return <CollapsedTableCard table={tbl} onOpen={() => setIsOpen(true)} />;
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
              <GlossaryText text={spellOutDates(tbl.scopeNote)} />
            </p>
          )}
        </div>
        <div className="flex w-full sm:w-auto flex-col sm:items-end gap-2 min-w-0 max-w-full">
          <span role="status" className="font-sans text-xs text-ink-muted">
            {describeTableRowCount(tbl, {
              shown: displayedRows.length,
              matching: filteredRows.length,
              isFiltered,
            })}
          </span>
          <EvidenceTableControls
            tbl={tbl}
            matchingRows={filteredRows}
            showFilter={showFilter}
            filterText={filterText}
            onChangeFilter={(text) => {
              setFilterText(text);
              setVisibleCount(initialLimit);
            }}
            sortCol={sortCol || null}
            sortDir={sortDir}
            onSelectSort={selectSort}
          />
        </div>
      </div>

      {isFiltered && <PartialRowsNotice table={tbl} />}
      <div className="mt-4">
        <ResponsiveDataTable<DataTableRow>
          rowsId={rowsId}
          rows={displayedRows}
          rowKey={(row, idx) => `${row.id}-${idx}`}
          caption={tbl.title}
          emptyText={emptyText}
          sortCol={sortCol || null}
          sortDir={sortDir}
          onSort={isPhone ? undefined : toggleHeaderSort}
          columns={tbl.columns.map((col, colIdx) => ({
            key: col.key,
            label: col.label,
            align: col.align,
            mono: col.mono,
            sortable: col.sortable,
            isPrimaryTitle: colIdx === titleColIndex,
            isWideText: Boolean(col.fullWidth),
            hasValue: (row) => Boolean(row.cells[col.key] || row.cellSubtext?.[col.key]),
            renderCell: (row, rowIdx) => {
              const val = row.cells[col.key] ?? '';
              const isConflictCell =
                col.key === 'flag' &&
                /(?:conflict|disagree)/i.test(val);
              const rowEoNum = isEoTable
                ? (row.cells.eo ?? '').replace(/^EO\s+/i, '').trim()
                : '';
              return (
                <div className={isConflictCell ? 'font-medium text-info-ink' : ''}>
                  {renderEvidenceCellContent(tbl, row, col, isEoTable, rowEoNum, rowIdx + 1)}
                </div>
              );
            },
          }))}
        />
      </div>

      <ShowMore
        listId={rowsId}
        shown={displayedRows.length}
        total={filteredRows.length}
        initial={initialLimit}
        step={TABLE_PAGE_STEP}
        noun={['row', 'rows']}
        listName={tbl.title}
        onChange={setVisibleCount}
        className="mt-4 border-t border-line-subtle pt-3"
      >
        <span className="font-sans text-xs text-ink-muted">
          Showing {displayedRows.length.toLocaleString('en-US')} of{' '}
          {filteredRows.length.toLocaleString('en-US')} {isFiltered ? 'matching' : 'loaded'} rows
        </span>
      </ShowMore>
      {tbl.allRows && (
        <p className="mt-3 text-sm">
          <ActionDestination destination={tbl.allRows.destination} text={tbl.allRows.text} />
        </p>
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
