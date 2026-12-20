import type {
  DataTableColumn,
  DataTableRow,
  InlineCellVisual,
} from '../../../types/visualizations';
import { computeDivergingBarMetrics } from '../../../utils/chartMath';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer';
import { ActionDestination } from '../../ActionDestination';
import { CivicLink } from '../../CivicLink';
import { CellSourceToggle } from '../../ui/CellSourceToggle';

function renderInlineCellVisual(vis: InlineCellVisual, alignRight: boolean) {
  if (vis.kind === 'stance' && vis.stanceLabel) {
    const toneClass =
      vis.tone === 'forest'
        ? 'text-link'
        : vis.tone === 'crimson'
          ? 'text-err-ink'
          : vis.tone === 'marigold'
            ? 'text-warn-ink'
            : vis.tone === 'teal'
              ? 'text-info-ink'
              : 'text-ink-muted';
    return (
      <div className={`mt-0.5 font-sans text-xs font-medium ${toneClass}`}>
        {vis.stanceLabel}
      </div>
    );
  }

  if (vis.kind === 'diverging-bar' && vis.value != null && vis.max != null && vis.max > 0) {
    const { leftPct, widthPct, isNegative } = computeDivergingBarMetrics(
      vis.value,
      vis.max
    );
    const fillClass = isNegative ? 'bg-accent' : 'bg-err-solid';
    const textColor = isNegative ? 'text-link' : 'text-err-ink';
    return (
      <div className={`mt-1.5 flex flex-col ${alignRight ? 'items-end' : 'items-start'}`}>
        <div className="relative h-1.5 w-24 rounded-sm bg-subtle overflow-hidden">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px bg-line-strong"
          />
          <div
            className={`absolute top-0 bottom-0 rounded-sm ${fillClass}`}
            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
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
    const fillClass =
      vis.tone === 'marigold'
        ? 'bg-warn-line'
        : vis.tone === 'crimson'
          ? 'bg-err-solid'
          : vis.tone === 'teal'
            ? 'bg-info-line'
            : 'bg-accent';
    return (
      <div
        className={`mt-1.5 flex items-center ${alignRight ? 'justify-end' : 'justify-start'}`}
      >
        <div className="h-1.5 w-20 overflow-hidden rounded-sm bg-subtle">
          <div
            className={`h-full rounded-sm ${fillClass}`}
            style={{ width: `${pct}%` }}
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
    const fillClass = isOver ? 'bg-err-solid' : isNear ? 'bg-warn-line' : 'bg-accent';
    const textColor = isOver
      ? 'text-err-ink'
      : isNear
        ? 'text-warn-ink'
        : 'text-ink-muted';

    return (
      <div className={`mt-1 flex flex-col ${alignRight ? 'items-end' : 'items-start'}`}>
        <div className="relative h-1.5 w-24 overflow-visible rounded-sm bg-subtle">
          <div
            className={`h-full rounded-sm ${fillClass}`}
            style={{ width: `${pct}%` }}
          />
          {thresholdPct != null && (
            <span
              title={`${vis.threshold}-day review benchmark`}
              className="pointer-events-none absolute -top-0.5 -bottom-0.5 w-0.5 bg-line-strong"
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

export interface DataTableCellProps {
  row: DataTableRow;
  col: DataTableColumn;
  colIdx: number;
  rowNumber?: number;
}

export function DataTableCell({ row, col, colIdx, rowNumber }: DataTableCellProps) {
  const val = row.cells[col.key] ?? '';
  const inlineVis = row.inlineVisuals?.[col.key];
  const cellDest = row.cellDestinations?.[col.key];
  const cellHref = row.cellHrefs?.[col.key];
  const cellSubtext = row.cellSubtext?.[col.key];
  const congressContext = row.cells.congress
    ? `${col.officialIdType ?? col.label} ${row.cells.congress}`
    : col.officialIdType ?? col.label;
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
          colIdx === 0 ? 'font-medium text-ink' : 'text-ink-secondary'
        }`}
      >
        {cellDest && cellDest.kind !== 'external' ? (
          <ActionDestination destination={cellDest} text={val} accent={col.mono} />
        ) : cellDest?.kind === 'external' || cellHref?.url || official ? (
          <CellSourceToggle
            link={
              cellDest?.kind === 'external'
                ? { url: cellDest.url, label: cellDest.label }
                : (cellHref ?? official)!
            }
            val={val}
            mono={col.mono}
            rowContext={
              row.cells.title ||
              row.cells.name ||
              row.cells.agency ||
              row.cells.entity ||
              row.cells.subject ||
              row.cells.summary ||
              Object.entries(row.cells).find(
                ([k, v]) => k !== col.key && Boolean(v?.trim())
              )?.[1]
            }
            rowNumber={rowNumber}
          />
        ) : (
          <CivicLink
            text={val}
            colKey={col.key}
            colLabel={col.label}
            targetRecordId={colIdx === 0 ? row.targetRecordId : undefined}
            accent={col.mono}
          />
        )}
      </div>
      {cellSubtext && (
        <div className="mt-0.5 font-sans text-xs font-normal leading-snug text-ink-muted whitespace-normal">
          {cellSubtext}
        </div>
      )}
      {inlineVis && renderInlineCellVisual(inlineVis, col.align === 'right')}
    </>
  );
}
