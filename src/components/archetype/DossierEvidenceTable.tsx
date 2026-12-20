import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type {
  DataTableColumn,
  DataTableRow,
  DataTableSection,
} from '../../types/visualizations';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';
import { ActionDestination, SourceLink } from '../ActionDestination';
import { CivicLink } from '../CivicLink';

const INITIAL_TABLE_ROWS = 10;
const TABLE_PAGE_STEP = 25;

function renderEvidenceCellContent(
  tbl: DataTableSection,
  row: DataTableRow,
  col: DataTableColumn,
  isEoTable: boolean,
  rowEoNum: string
) {
  const val = row.cells[col.key] ?? '';
  const cellDestination = row.cellDestinations?.[col.key];
  const cellHref = row.cellHrefs?.[col.key];
  const isEoTitleCell = isEoTable && col.key === 'title' && Boolean(rowEoNum);
  const isDirectExternalCol =
    Boolean(col.officialIdType) ||
    col.key === 'docNum' ||
    col.key === 'rin' ||
    col.key === 'gaoReport' ||
    col.key === 'citation';
  const directOfficial =
    !cellDestination &&
    !cellHref &&
    isDirectExternalCol &&
    val &&
    val !== 'N/A'
      ? composeOfficialSourceLink(val, col.label)
      : null;

  if (cellDestination) {
    return (
      <ActionDestination
        destination={cellDestination}
        text={val}
        accent={col.mono}
        className="font-medium"
      />
    );
  }
  if (cellHref?.url) {
    return <SourceLink link={cellHref} text={val} />;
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
        className="font-medium text-[#1a211d] hover:text-[#245c3a]"
      />
    );
  }
  if (directOfficial) {
    return <SourceLink link={directOfficial} text={val} />;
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

export function DossierEvidenceTable({ tbl }: { tbl: DataTableSection }) {
  const [filterText, setFilterText] = useState('');
  const [visibleCount, setVisibleCount] = useState(INITIAL_TABLE_ROWS);

  useEffect(() => {
    setFilterText('');
    setVisibleCount(INITIAL_TABLE_ROWS);
  }, [tbl.id, tbl.rows.length]);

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
  const isExpanded = visibleCount > INITIAL_TABLE_ROWS;
  const isEoTable =
    tbl.id === 'recent-executive-orders' ||
    tbl.id === 'agency-executive-orders';

  const countSummary = tbl.fetchFailed
    ? 'Source query unavailable'
    : filterText.trim()
      ? `Showing ${displayedRows.length} of ${filteredRows.length} filtered rows (${tbl.rows.length} loaded)`
      : typeof tbl.totalMatches === 'number' && tbl.totalMatches > tbl.rows.length
        ? `Showing ${displayedRows.length} of ${tbl.rows.length.toLocaleString('en-US')} loaded (${tbl.totalMatches.toLocaleString('en-US')} total matches)`
        : `Showing ${displayedRows.length} of ${tbl.rows.length.toLocaleString('en-US')} ${tbl.rows.length === 1 ? 'record' : 'records'}`;

  return (
    <section
      id={tbl.id}
      className="scroll-mt-24 rounded-xl border border-[#dfe5dc] bg-white overflow-hidden"
    >
      <div className="p-5 sm:p-6 border-b border-[#edf1eb]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
              {tbl.title}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">
              {tbl.subtitle}
            </p>
            {tbl.scopeNote && (
              <p className="mt-1.5 text-xs text-[#4f6055] bg-[#f8faf7] border border-[#e3eae1] rounded-md px-2.5 py-1.5 inline-block">
                {tbl.scopeNote}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
            <span className="font-mono text-xs text-muted tabular-nums">
              {countSummary}
            </span>
            {tbl.rows.length > 6 && (
              <div className="relative">
                <label htmlFor={`filter-${tbl.id}`} className="sr-only">
                  Filter {tbl.title}
                </label>
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  id={`filter-${tbl.id}`}
                  type="text"
                  value={filterText}
                  onChange={(e) => {
                    setFilterText(e.target.value);
                    setVisibleCount(INITIAL_TABLE_ROWS);
                  }}
                  placeholder="Filter loaded rows..."
                  className="max-w-full w-44 sm:w-52 rounded-md border border-input-border bg-[#fcfcf7] pl-8 pr-2.5 py-1.5 text-xs text-[#1a211d] placeholder:text-muted focus-visible:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]/30"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-[#dfe5dc] bg-[#f3f6f1]/70 text-xs font-semibold uppercase tracking-wide text-[#4f6055]">
              {tbl.columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-3 ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#edf1eb]">
            {displayedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={tbl.columns.length}
                  className="px-4 py-6 text-center text-xs text-muted"
                >
                  {tbl.fetchFailed
                    ? 'Could not retrieve rows from this source right now.'
                    : filterText.trim()
                      ? `No loaded rows match “${filterText.trim()}”.`
                      : 'No matching rows were returned for this record.'}
                </td>
              </tr>
            ) : (
              displayedRows.map((row, idx) => {
                const rowEoNum = isEoTable
                  ? (row.cells.eo ?? '').replace(/^EO\s+/i, '').trim()
                  : '';
                return (
                  <tr
                    key={`${row.id}-${idx}`}
                    className="hover:bg-[#fcfcf7] transition-colors"
                  >
                    {tbl.columns.map((col) => {
                      const val = row.cells[col.key] ?? '';
                      const cellSubtext = row.cellSubtext?.[col.key];
                      const isConflictCell =
                        col.key === 'flag' &&
                        val.toLowerCase().includes('conflict');
                      return (
                        <td
                          key={col.key}
                          className={`px-4 py-3 align-top ${
                            col.align === 'right' ? 'text-right' : ''
                          } ${
                            col.mono
                              ? 'font-mono text-xs tabular-nums whitespace-nowrap'
                              : ''
                          } ${
                            isConflictCell
                              ? 'font-semibold text-[#8c3b23]'
                              : 'text-[#1a211d]'
                          }`}
                        >
                          {renderEvidenceCellContent(
                            tbl,
                            row,
                            col,
                            isEoTable,
                            rowEoNum
                          )}
                          {cellSubtext && (
                            <div className="mt-1 font-sans text-xs font-normal leading-relaxed text-[#4f6055] whitespace-normal">
                              {cellSubtext}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {(hasMoreRows || isExpanded) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1eb] bg-[#fcfcf7] px-5 py-3 text-xs">
          <span className="font-mono text-muted tabular-nums">
            Showing {displayedRows.length} of {filteredRows.length}{' '}
            {filterText.trim() ? 'filtered' : 'loaded'} rows
          </span>
          <div className="flex items-center gap-2">
            {hasMoreRows && (
              <button
                type="button"
                onClick={() =>
                  setVisibleCount((prev) =>
                    Math.min(filteredRows.length, prev + TABLE_PAGE_STEP)
                  )
                }
                className="rounded-md border border-input-border bg-white px-3 py-1.5 font-semibold text-[#245c3a] hover:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
              >
                Show{' '}
                {Math.min(
                  TABLE_PAGE_STEP,
                  filteredRows.length - displayedRows.length
                )}{' '}
                more
              </button>
            )}
            {isExpanded && (
              <button
                type="button"
                onClick={() => setVisibleCount(INITIAL_TABLE_ROWS)}
                className="rounded-md border border-[#dfe5dc] bg-white px-3 py-1.5 font-medium text-[#4f6055] hover:border-[#245c3a] hover:text-[#1a211d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
              >
                Show fewer
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
