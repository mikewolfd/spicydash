import { useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { RankedBarItem } from '../../../types/visualizations';
import { CivicLink } from '../../CivicLink';
import {
  ChartFrame,
  handleChartItemKeyDown,
  isInteractiveChild,
} from '../../ui/ChartFrame';

export interface RankedBarVisualProps {
  title?: string;
  legend?: { label: string; color: string }[];
  items: RankedBarItem[];
}

export function RankedBarVisual({ title, legend, items }: RankedBarVisualProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const maxVal = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  const safeIdx =
    selectedIdx !== null && selectedIdx < items.length ? selectedIdx : null;
  const activeItem = safeIdx !== null ? items[safeIdx] ?? null : null;

  const toggleIdx = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const hasMeta = items.some((i) => Boolean(i.meta));
  const tableHeaders = ['Item', 'Value', ...(hasMeta ? ['Context'] : [])];
  const tableRows = items.map((item) => ({
    label: item.label,
    values: [item.valueLabel, ...(hasMeta ? [item.meta ?? '—'] : [])],
  }));

  const inspector = activeItem ? (
    <div className="text-xs text-ink-secondary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <span className="font-semibold text-ink">{activeItem.label}</span>
          {activeItem.sublabel && (
            <span className="ml-1.5 text-ink-muted">· {activeItem.sublabel}</span>
          )}
        </div>
        <span className="font-mono font-semibold tabular-nums text-ink">
          {activeItem.valueLabel}
          {activeItem.meta ? ` · ${activeItem.meta}` : ''}
        </span>
      </div>
      {activeItem.detail && (
        <div className="mt-1 text-ink-secondary">{activeItem.detail}</div>
      )}
    </div>
  ) : (
    <span className="text-xs text-ink-muted">
      Tap or press Enter on any bar to inspect exact figures, or use arrow keys to move across bars.
    </span>
  );

  return (
    <div className="mt-4">
      {legend && legend.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
          {legend.map((l) => (
            <span key={l.label} className="inline-flex items-center gap-1.5">
              <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
                <rect width="10" height="10" rx="2" fill={l.color} />
              </svg>
              <span>{l.label}</span>
            </span>
          ))}
        </div>
      )}

      <ChartFrame
        ariaLabel={title ? `${title} — ranked horizontal bar chart` : 'Ranked horizontal bar chart'}
        chartVariant="ranked-bars"
        scrollBox={false}
        inspector={inspector}
        inspectorOpen={activeItem !== null}
        onCloseInspector={() => setSelectedIdx(null)}
        tableHeaders={tableHeaders}
        tableRows={tableRows}
      >
        <div className="space-y-3">
          {items.map((item, idx) => {
            const widthPct = Math.max(0, (Math.abs(item.value) / maxVal) * 100);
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
                    {item.meta && <span className="text-ink-muted">{item.meta}</span>}
                    <span className="font-mono font-semibold tabular-nums text-ink">
                      {item.valueLabel}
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
                  aria-label={`${item.label}: ${item.valueLabel}${item.sublabel ? `, ${item.sublabel}` : ''}`}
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
                    viewBox="0 0 400 10"
                    preserveAspectRatio="none"
                    className="h-2.5 w-full block"
                    aria-hidden="true"
                  >
                    <rect width="400" height="10" rx="2" fill="var(--color-subtle)" />
                    <rect
                      width={Math.max(2, (widthPct / 100) * 400)}
                      height="10"
                      rx="2"
                      fill={item.color ?? 'var(--color-chart-1)'}
                    />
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

