import type {
  DataTableColumn,
  DataTableRow,
  InlineCellVisual,
} from '../../../types/visualizations';
import { computeDivergingBarMetrics } from '../../../utils/chartMath';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer';
import { ActionDestination, SourceLink } from '../../ActionDestination';
import { CivicLink } from '../../CivicLink';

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

export interface DataTableCellProps {
  row: DataTableRow;
  col: DataTableColumn;
  colIdx: number;
}

export function DataTableCell({ row, col, colIdx }: DataTableCellProps) {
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
          colIdx === 0 ? 'font-medium text-[#1a211d]' : 'text-[#3a4a40]'
        }`}
      >
        {cellDest ? (
          <ActionDestination destination={cellDest} text={val} accent={col.mono} />
        ) : cellHref?.url ? (
          <SourceLink link={cellHref} text={val} />
        ) : official ? (
          <SourceLink link={official} text={val} />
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
        <div className="mt-0.5 font-sans text-xs font-normal leading-snug text-[#596a5f] whitespace-normal">
          {cellSubtext}
        </div>
      )}
      {inlineVis && renderInlineCellVisual(inlineVis, col.align === 'right')}
    </>
  );
}
