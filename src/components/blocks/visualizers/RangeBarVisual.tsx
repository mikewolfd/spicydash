import { useRef, useState } from 'react';
import type { RangeBarItem } from '../../../types/visualizations';
import { projectLogPercent } from '../../../utils/chartMath';
import { CivicLink } from '../../CivicLink';
import {
  ChartFrame,
  handleChartItemKeyDown,
  isInteractiveChild,
} from '../../ui/ChartFrame';

export interface RangeBarVisualProps {
  title?: string;
  minBound: number;
  maxBound: number;
  ticks: { value: number; label: string }[];
  legend: { key: string; label: string; color: string }[];
  items: RangeBarItem[];
}

export function RangeBarVisual({
  title,
  minBound,
  maxBound,
  ticks,
  legend,
  items,
}: RangeBarVisualProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const safeIdx =
    selectedIdx !== null && selectedIdx < items.length ? selectedIdx : null;
  const activeItem = safeIdx !== null ? items[safeIdx] ?? null : null;

  const trackW = 400;
  const padX = 8;
  const innerW = trackW - padX * 2;
  const toX = (pct: number) => padX + (pct / 100) * innerW;

  const toggleIdx = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const tableHeaders = ['Asset and owner', 'Direction', 'Reported range', 'Date'];
  const tableRows = items.map((item) => ({
    label: item.label,
    values: [item.directionLabel, item.rangeLabel, item.dateLabel ?? '—'],
  }));

  const inspector = activeItem ? (
    <div className="text-xs text-ink-secondary">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold text-ink">{activeItem.label}</span>
        <span className="text-ink-muted" aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1 font-semibold text-ink">
          <svg width="8" height="8" viewBox="0 0 8 8" className="shrink-0" aria-hidden="true">
            <rect width="8" height="8" rx="1.5" fill={activeItem.color} />
          </svg>
          {activeItem.directionLabel}
        </span>
        <span className="text-ink-muted" aria-hidden="true">·</span>
        <span className="font-mono tabular-nums text-ink">{activeItem.rangeLabel}</span>
        {activeItem.detail && (
          <span className="text-ink-secondary">{activeItem.detail}</span>
        )}
      </div>
      <p className="mt-1 text-xs text-ink-muted">
        STOCK Act disclosures report dollar ranges rather than exact amounts.
      </p>
    </div>
  ) : (
    <span className="text-xs text-ink-muted">
      Tap or press Enter on any range bar to inspect disclosure details, or use arrow keys to move across bars.
    </span>
  );

  return (
    <div className="mt-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
        <div className="flex flex-wrap items-center gap-4">
          {legend.map((l) => (
            <span key={l.key} className="inline-flex items-center gap-1.5">
              <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
                <rect width="10" height="10" rx="2" fill={l.color} />
              </svg>
              <span>{l.label}</span>
            </span>
          ))}
        </div>
        <span className="text-xs text-ink-muted">
          Log dollar scale (disclosed range)
        </span>
      </div>

      <ChartFrame
        ariaLabel={title ? `${title} — disclosed dollar range chart` : 'Disclosed dollar range chart'}
        chartVariant="range-bars"
        scrollBox={false}
        inspector={inspector}
        inspectorOpen={activeItem !== null}
        onCloseInspector={() => setSelectedIdx(null)}
        tableHeaders={tableHeaders}
        tableRows={tableRows}
      >
        <div className="hidden sm:grid sm:grid-cols-12 items-center gap-4 pb-2 border-b border-line text-xs text-ink-muted">
          <span className="sm:col-span-4 font-sans font-semibold text-ink-secondary">
            Asset and owner
          </span>
          <div className="sm:col-span-5">
            <svg viewBox={`0 0 ${trackW} 18`} className="h-4.5 w-full block" aria-hidden="true">
              {ticks.map((t, idx) => {
                const pct = projectLogPercent(t.value, minBound, maxBound);
                return (
                  <text
                    key={t.value}
                    x={toX(pct)}
                    y={13}
                    textAnchor={idx === 0 ? 'start' : idx === ticks.length - 1 ? 'end' : 'middle'}
                    fontSize="12"
                    fill="var(--color-ink-muted)"
                    className="font-mono"
                  >
                    {t.label}
                  </text>
                );
              })}
            </svg>
          </div>
          <span className="sm:col-span-3 text-right font-sans font-semibold text-ink-secondary">
            Reported range
          </span>
        </div>

        <div className="divide-y divide-line-subtle">
          {items.map((item, idx) => {
            const leftPct = projectLogPercent(item.lowValue, minBound, maxBound);
            const rightPct = projectLogPercent(item.highValue, minBound, maxBound);
            const isActive = safeIdx === idx;
            const x1 = toX(leftPct);
            const x2 = Math.max(x1 + 10, toX(rightPct));

            return (
              <div
                key={item.id}
                onClick={(e) => {
                  if (isInteractiveChild(e.target)) return;
                  toggleIdx(idx);
                }}
                className={`grid grid-cols-1 sm:grid-cols-12 items-center gap-2 sm:gap-4 py-3 px-2 rounded-md ${
                  isActive ? 'bg-subtle ring-1 ring-accent/40' : 'hover:bg-subtle'
                }`}
              >
                <div className="sm:col-span-4 min-w-0">
                  <div className="text-sm font-semibold text-ink leading-snug">
                    <CivicLink
                      text={item.label}
                      colKey="entity"
                      destination={item.destination}
                      className="font-semibold"
                    />
                  </div>
                  <div className="mt-0.5 text-xs text-ink-secondary flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span className="inline-flex items-center gap-1 font-semibold text-ink whitespace-nowrap">
                      <svg width="8" height="8" viewBox="0 0 8 8" className="shrink-0" aria-hidden="true">
                        <rect width="8" height="8" rx="1.5" fill={item.color} />
                      </svg>
                      {item.directionLabel}
                    </span>
                    {item.sublabel && (
                      <span className="whitespace-nowrap">· {item.sublabel}</span>
                    )}
                    {item.dateLabel && (
                      <span className="font-mono text-ink-muted whitespace-nowrap">
                        · {item.dateLabel}
                      </span>
                    )}
                  </div>
                </div>

                <div className="sm:col-span-5">
                  <button
                    type="button"
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    data-chart-item-idx={idx}
                    aria-pressed={isActive}
                    aria-label={`${item.label}: ${item.directionLabel}, ${item.rangeLabel}${item.dateLabel ? ` on ${item.dateLabel}` : ''}`}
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
                    className="flex min-h-11 sm:min-h-6 w-full items-center rounded-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <svg viewBox={`0 0 ${trackW} 24`} className="h-6 w-full block" aria-hidden="true">
                      {ticks.map((t) => {
                        const pct = projectLogPercent(t.value, minBound, maxBound);
                        return (
                          <line
                            key={t.value}
                            x1={toX(pct)}
                            y1={4}
                            x2={toX(pct)}
                            y2={20}
                            stroke="var(--color-chart-grid)"
                            strokeWidth="1"
                          />
                        );
                      })}
                      <rect
                        x={padX}
                        y={10}
                        width={innerW}
                        height={4}
                        rx={2}
                        fill="var(--color-chart-grid)"
                      />
                      <rect
                        x={x1}
                        y={7}
                        width={x2 - x1}
                        height={10}
                        rx={2}
                        fill={item.color}
                      />
                      <rect x={x1} y={5} width={3} height={14} rx={1} fill={item.color} />
                      <rect x={x2 - 3} y={5} width={3} height={14} rx={1} fill={item.color} />
                    </svg>
                  </button>
                </div>

                <div className="sm:col-span-3 font-mono text-xs font-semibold tabular-nums text-ink sm:text-right">
                  {item.rangeLabel}
                </div>
              </div>
            );
          })}
        </div>
      </ChartFrame>
    </div>
  );
}

