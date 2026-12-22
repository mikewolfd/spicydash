import { useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { StackedSplitItem } from '../../../types/visualizations';
import { CivicLink } from '../../CivicLink';
import {
  ChartFrame,
  handleChartItemKeyDown,
  isInteractiveChild,
} from '../../ui/ChartFrame';

export interface StackedSplitVisualProps {
  title?: string;
  primarySeriesName: string;
  secondarySeriesName: string;
  primaryColor: string;
  secondaryColor: string;
  items: StackedSplitItem[];
}

/** A total with no split behind it. Percentages mean nothing here. */
function hasNoSplit(item: StackedSplitItem): boolean {
  return item.primaryValue === 0 && item.secondaryValue === 0;
}

function describeLargerSide(
  item: StackedSplitItem,
  primarySeriesName: string,
  secondarySeriesName: string
): string {
  if (hasNoSplit(item)) return 'Split not reported';
  const isPrimary = item.primaryPct >= item.secondaryPct;
  const name = isPrimary ? primarySeriesName : secondarySeriesName;
  return `${isPrimary ? item.primaryPct : item.secondaryPct}% ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

function splitTexts(item: StackedSplitItem): [string, string] {
  return hasNoSplit(item)
    ? ['Not reported', 'Not reported']
    : [item.primaryText, item.secondaryText];
}

export function StackedSplitVisual({
  title,
  primarySeriesName,
  secondarySeriesName,
  primaryColor,
  secondaryColor,
  items,
}: StackedSplitVisualProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const maxTotal = Math.max(...items.map((i) => i.totalValue), 1);
  const safeIdx =
    selectedIdx !== null && selectedIdx < items.length ? selectedIdx : null;
  const activeItem = safeIdx !== null ? items[safeIdx] ?? null : null;

  const toggleIdx = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const tableHeaders = ['Item', primarySeriesName, secondarySeriesName, 'Total'];
  const tableRows = items.map((item) => ({
    label: item.label,
    values: [...splitTexts(item), item.totalLabel],
  }));

  const inspector = activeItem ? (
    <div className="text-xs text-ink-secondary flex flex-wrap items-center justify-between gap-2">
      <div>
        <span className="font-semibold text-ink">{activeItem.label}</span>
        {activeItem.detail && (
          <span className="ml-2 text-ink-secondary">{activeItem.detail}</span>
        )}
      </div>
      {hasNoSplit(activeItem) ? (
        <span className="font-semibold text-ink">Split not reported</span>
      ) : (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
            <svg width="8" height="8" viewBox="0 0 8 8" className="shrink-0" aria-hidden="true">
              <rect width="8" height="8" rx="1.5" fill={primaryColor} />
            </svg>
            <span className="font-mono tabular-nums">{activeItem.primaryText}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
            <svg width="8" height="8" viewBox="0 0 8 8" className="shrink-0" aria-hidden="true">
              <rect width="8" height="8" rx="1.5" fill={secondaryColor} />
            </svg>
            <span className="font-mono tabular-nums">{activeItem.secondaryText}</span>
          </span>
        </div>
      )}
    </div>
  ) : (
    <span className="text-xs text-ink-muted">
      Tap or press Enter on any bar to inspect split totals, or use arrow keys to move across bars.
    </span>
  );

  return (
    <div className="mt-4">
      <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
            <rect width="10" height="10" rx="2" fill={primaryColor} />
          </svg>
          <span>{primarySeriesName}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
            <rect width="10" height="10" rx="2" fill={secondaryColor} />
          </svg>
          <span>{secondarySeriesName}</span>
        </span>
      </div>

      <ChartFrame
        ariaLabel={title ? `${title} — stacked split bar chart` : 'Stacked split bar chart'}
        chartVariant="stacked-split"
        scrollBox={false}
        inspector={inspector}
        inspectorOpen={activeItem !== null}
        onCloseInspector={() => setSelectedIdx(null)}
        tableHeaders={tableHeaders}
        tableRows={tableRows}
      >
        <div className="space-y-4">
          {items.map((item, idx) => {
            const totalWidth = Math.max(0, (item.totalValue / maxTotal) * 400);
            const noSplit = hasNoSplit(item);
            const primaryW = noSplit ? 0 : (item.primaryPct / 100) * totalWidth;
            const secondaryW = noSplit ? 0 : (item.secondaryPct / 100) * totalWidth;
            const isActive = safeIdx === idx;

            return (
              <div
                key={item.id}
                onClick={(e) => {
                  if (isInteractiveChild(e.target)) return;
                  toggleIdx(idx);
                }}
                className={`rounded-md py-1.5 px-2 transition-colors ${
                  isActive ? 'bg-subtle ring-1 ring-accent/40' : 'hover:bg-subtle'
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                    <CivicLink
                      text={item.label}
                      destination={item.destination}
                      targetRecordId={item.targetRecordId}
                      className="inline-flex items-center gap-1 font-semibold"
                    >
                      <span>{item.label}</span>
                      {item.targetRecordId && (
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                    </CivicLink>
                    {item.sublabel && (
                      <span className="text-xs text-ink-muted">· {item.sublabel}</span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-2.5 text-xs shrink-0">
                    <span className="text-ink-muted">
                      {describeLargerSide(item, primarySeriesName, secondarySeriesName)}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-ink">
                      {item.totalLabel}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  data-chart-item-idx={idx}
                  aria-pressed={isActive}
                  aria-label={`${item.label}: ${item.totalLabel} total. ${noSplit ? 'Split not reported' : `${item.primaryText}, ${item.secondaryText}`}`}
                  onClick={() => toggleIdx(idx)}
                  onKeyDown={(e) =>
                    handleChartItemKeyDown({
                      e,
                      idx,
                      count: items.length,
                      itemRefs,
                      onSelect: setSelectedIdx,
                      onToggle: toggleIdx,
                    })
                  }
                  className="mt-1 flex min-h-11 sm:min-h-6 w-full items-center rounded-sm py-1.5 cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <svg
                    viewBox="0 0 400 12"
                    preserveAspectRatio="none"
                    className="h-3 w-full block"
                    aria-hidden="true"
                  >
                    <rect width="400" height="12" rx="2" fill="var(--color-subtle)" />
                    {noSplit && totalWidth > 0 && (
                      <rect
                        data-bar="no-split"
                        width={totalWidth}
                        height={12}
                        fill="var(--color-chart-axis)"
                      />
                    )}
                    {primaryW > 0 && (
                      <rect x={0} y={0} width={primaryW} height={12} fill={primaryColor} />
                    )}
                    {secondaryW > 0 && (
                      <rect
                        x={primaryW}
                        y={0}
                        width={secondaryW}
                        height={12}
                        fill={secondaryColor}
                      />
                    )}
                  </svg>
                </button>
              </div>
            );
          })}
        </div>
      </ChartFrame>
    </div>
  );
}
