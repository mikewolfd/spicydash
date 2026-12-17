import { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpDown, Download, ExternalLink } from 'lucide-react';
import type { DataTableColumn, DataTableRow, DataTableSection, InlineCellVisual } from '../../types/civic';
import { computeDivergingBarMetrics } from '../../utils/chartMath';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';
import { ActionDestination, SourceLink } from '../ActionDestination';
import { CivicLink } from '../CivicLink';
import { RecordList } from './RecordList';
import { TableVisualizer } from './TableVisualizers';

import { exportVisibleRows } from '../../utils/ddkBridge';
import { triggerFileDownload } from '../../utils/downloadFile';

const collator = new Intl.Collator('en-US', { numeric: true, sensitivity: 'base' });

interface DataTableBlockProps {
  section: DataTableSection;
  onOpenRecordId?: (recordId: string) => void;
  onOpenCatalogTable?: (tableName: string) => void;
  onInspectTrail?: (trailId: string) => void;
}

function renderInlineCellVisual(vis: InlineCellVisual, alignRight: boolean) {
  if (vis.kind === 'stance' && vis.stanceLabel) {
    const toneClass =
      vis.tone === 'forest'
        ? 'text-[#245c3a]'
        : vis.tone === 'crimson'
          ? 'text-[#b84434]'
          : vis.tone === 'marigold'
            ? 'text-[#9a6510]'
            : vis.tone === 'teal'
              ? 'text-[#2f6f8f]'
              : 'text-[#56685d]';
    return (
      <div className={`mt-0.5 text-xs font-medium ${toneClass}`}>
        {vis.stanceLabel}
      </div>
    );
  }

  if (vis.kind === 'diverging-bar' && vis.value != null && vis.max != null && vis.max > 0) {
    const { leftPct, widthPct, isNegative } = computeDivergingBarMetrics(
      vis.value,
      vis.max
    );
    const fillColor = isNegative ? '#245c3a' : '#b84434';
    const textColor = isNegative ? 'text-[#245c3a]' : 'text-[#b84434]';
    return (
      <div className={`mt-1.5 flex flex-col ${alignRight ? 'items-end' : 'items-start'}`}>
        <div className="relative h-1.5 w-24 rounded-full bg-[#edf1eb]">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-0.5 -bottom-0.5 left-1/2 w-px bg-[#8ea093]"
          />
          <div
            className="absolute top-0 bottom-0 rounded-full"
            style={{
              left: `${leftPct}%`,
              width: `${widthPct}%`,
              backgroundColor: fillColor,
            }}
          />
        </div>
        {vis.sublabel && (
          <div className={`mt-0.5 font-mono text-xs tabular-nums ${textColor}`}>
            {vis.sublabel}
          </div>
        )}
      </div>
    );
  }

  if (vis.kind === 'bar' && vis.value != null && vis.max != null && vis.max > 0) {
    const pct = Math.max(0, Math.min(100, (vis.value / vis.max) * 100));
    const fillColor =
      vis.tone === 'marigold'
        ? '#d99b1e'
        : vis.tone === 'crimson'
          ? '#b84434'
          : vis.tone === 'teal'
            ? '#2f6f8f'
            : '#245c3a';
    return (
      <div
        className={`mt-1.5 flex items-center ${alignRight ? 'justify-end' : 'justify-start'}`}
      >
        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#edf1eb]">
          <div
            className="h-full rounded-full"
            style={{ width: `${pct}%`, backgroundColor: fillColor }}
          />
        </div>
      </div>
    );
  }

  if (
    vis.kind === 'threshold-bar' &&
    vis.value != null &&
    vis.max != null &&
    vis.max > 0
  ) {
    const pct = Math.max(0, Math.min(100, (vis.value / vis.max) * 100));
    const thresholdPct =
      vis.threshold != null ? Math.min(100, (vis.threshold / vis.max) * 100) : null;
    const isOver = vis.threshold != null && vis.value > vis.threshold;
    const isNear =
      vis.threshold != null && !isOver && vis.value >= vis.threshold * 0.75;
    const fillColor = isOver ? '#b84434' : isNear ? '#d99b1e' : '#245c3a';
    const textColor = isOver
      ? 'text-[#b84434]'
      : isNear
        ? 'text-[#9a6510]'
        : 'text-[#56685d]';

    return (
      <div className={`mt-1 flex flex-col ${alignRight ? 'items-end' : 'items-start'}`}>
        <div className="relative h-1.5 w-24 overflow-visible rounded-full bg-[#edf1eb]">
          <div
            className="h-full rounded-full"
            style={{ width: `${pct}%`, backgroundColor: fillColor }}
          />
          {thresholdPct != null && (
            <span
              title={`${vis.threshold}-day review benchmark`}
              className="pointer-events-none absolute -top-0.5 -bottom-0.5 w-0.5 bg-[#1a211d]/50"
              style={{ left: `${thresholdPct}%` }}
            />
          )}
        </div>
        {vis.sublabel && (
          <div className={`mt-0.5 font-mono text-xs tabular-nums ${textColor}`}>
            {vis.sublabel}
          </div>
        )}
      </div>
    );
  }

  return null;
}

function CellContent({ row, col, colIdx }: { row: DataTableRow; col: DataTableColumn; colIdx: number }) {
  const val = row.cells[col.key] ?? '';
  const inlineVis = row.inlineVisuals?.[col.key];
  const cellDest = row.cellDestinations?.[col.key];
  const cellHref = row.cellHrefs?.[col.key];
  const cellSubtext = row.cellSubtext?.[col.key];
  const congressContext = row.cells.congress
    ? `${col.officialIdType ?? col.label} ${row.cells.congress}`
    : col.officialIdType ?? col.label;
  // Never infer external links merely because col.mono is true!
  // Only compose official URLs when column declares officialIdType or an explicit federal ID column key.
  const isExplicitOfficialCol =
    Boolean(col.officialIdType) ||
    /^(?:rin|docket|usc|stat|cfr|plaw|table3|gaoReport|bill|cik|ein|bioguide|uei|npi|govinfo)$/i.test(
      col.key
    );
  const official =
    !cellDest && !cellHref && isExplicitOfficialCol
      ? composeOfficialSourceLink(val, congressContext)
      : null;
  return (
    <>
      <div
        className={`inline-flex items-center gap-1.5 ${
          colIdx === 0
            ? 'font-medium text-[#1a211d]'
            : 'text-[#3a4a40]'
        }`}
      >
        {cellDest ? (
          <ActionDestination
            destination={cellDest}
            text={val}
            accent={col.mono}
          />
        ) : cellHref?.url ? (
          <SourceLink link={cellHref} text={val} />
        ) : official ? (
          <SourceLink link={official} text={val} />
        ) : (
          <CivicLink
            text={val}
            colKey={col.key}
            colLabel={col.label}
            targetRecordId={
              colIdx === 0 ? row.targetRecordId : undefined
            }
            accent={col.mono}
          />
        )}
      </div>
      {cellSubtext && (
        <div className="mt-0.5 font-sans text-xs font-normal leading-snug text-[#596a5f] whitespace-normal">
          {cellSubtext}
        </div>
      )}
      {inlineVis &&
        renderInlineCellVisual(inlineVis, col.align === 'right')}
    </>
  );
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
            [row.cells[key], row.cellSubtext?.[key]].some(text => text?.toLowerCase().includes(q))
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
    triggerFileDownload(exportVisibleRows(section, visibleRows), `${section.id}.csv`, 'text/csv;charset=utf-8');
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
  const useRecords = !hasRowDestinations && section.columns.some(col => col.fullWidth);
  const emptyText = section.rows.length ? 'No rows match this filter. Clear it to see all rows in this table.' : 'No rows available for this release.';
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
          <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">
            {section.subtitle}
          </p>
          {section.scopeNote && (
            <p className="mt-1.5 text-xs text-[#4f6055] bg-[#f8faf7] border border-[#e3eae1] rounded-md px-2.5 py-1.5 inline-block">
              {section.scopeNote}
            </p>
          )}
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-2">
          {hasVisual && (
            <div
              role="group"
              aria-label={`Display mode for ${section.title}`}
              className="inline-flex items-center rounded-md border border-[#dfe5dc] bg-[#f3f6f1] p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setViewMode('visual')}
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
                onClick={() => setViewMode('table')}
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
              onChange={e => {
                const [column, direction] = e.target.value.split(':');
                setSortCol(column || null);
                setSortDir(direction === 'asc' ? 'asc' : 'desc');
              }}
              className="max-w-full rounded-md border border-input-border bg-white px-2 py-1 text-xs"
            >
              <option value="">Default order</option>
              {section.columns.filter(c => c.sortable !== false).flatMap(c =>
                ['asc', 'desc'].map(dir => (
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
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter these rows"
              aria-label={`Filter ${section.title}`}
              className="w-36 sm:w-40 rounded-md border border-input-border bg-[#fcfcf7] px-2.5 py-1 text-xs text-[#1a211d] placeholder:text-muted focus:border-[#245c3a] focus:outline-none"
            />
          )}

          {!showVisual && section.rows.length > 0 && (
            <>
              <span role="status" className="text-xs tabular-nums text-muted">
                {visibleRows.length} of {section.rows.length} {section.rows.length === 1 ? 'row' : 'rows'}
              </span>
              <button
                type="button"
                disabled={!visibleRows.length}
                aria-label={`Download visible rows for ${section.title} as CSV`}
                onClick={downloadRows}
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
      </div>

      {showVisual && section.visual ? (
        <TableVisualizer
          visual={section.visual}
          onOpenRecordId={onOpenRecordId}
        />
      ) : useRecords ? (
        <div className="mt-4">
          <RecordList<DataTableRow>
            rows={visibleRows}
            emptyText={emptyText}
            fields={section.columns.map((col, colIdx) => ({
              label: col.label, mono: col.mono, fullWidth: col.fullWidth,
              render: row => <CellContent row={row} col={col} colIdx={colIdx} />,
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
                    aria-sort={sortCol === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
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
                        {sortCol === col.key ? <span aria-hidden="true">{sortDir === 'asc' ? '↑' : '↓'}</span> :
                          <ArrowUpDown className="h-3 w-3 shrink-0" aria-hidden="true" />}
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
                <tr><td colSpan={totalCols} className="py-6 text-center text-sm text-muted">
                  {emptyText}
                </td></tr>
              )}
              {visibleRows.map((row, rowIdx) => (
                <tr key={`${row.id}-${rowIdx}`} className="hover:bg-[#fcfcf7]">
                  {section.columns.map((col, colIdx) => {
                    const keepNoWrap = col.mono && (row.cells[col.key]?.length ?? 0) <= 13;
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
                        <CellContent row={row} col={col} colIdx={colIdx} />
                      </td>
                    );
                  })}
                  {hasRowDestinations && (
                    <td className="py-3 pl-1.5 text-right align-top">
                      {row.rowDestination &&
                        row.rowDestination.kind !== 'none' && (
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
