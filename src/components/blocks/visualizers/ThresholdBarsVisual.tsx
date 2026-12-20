import { useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ThresholdBarItem } from '../../../types/visualizations';
import { computeThresholdBarsLayout } from '../../../utils/tableVisualizerGeometry';
import { CivicLink } from '../../CivicLink';
import {
  ChartFrame,
  handleChartItemKeyDown,
  isInteractiveChild,
} from '../../ui/ChartFrame';

export interface ThresholdBarsVisualProps {
  title?: string;
  thresholdValue: number;
  thresholdLabel: string;
  unitLabel: string;
  items: ThresholdBarItem[];
}

export function ThresholdBarsVisual({
  title,
  thresholdValue,
  thresholdLabel,
  unitLabel,
  items,
}: ThresholdBarsVisualProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const { thresholdPct, ticks, rows } = useMemo(
    () => computeThresholdBarsLayout(items, thresholdValue),
    [items, thresholdValue]
  );
  const safeIdx =
    selectedIdx !== null && selectedIdx < rows.length ? selectedIdx : null;
  const activeItem = safeIdx !== null ? rows[safeIdx]?.item ?? null : null;

  const trackW = 400;
  const padX = 6;
  const innerW = trackW - padX * 2;
  const toX = (pct: number) => padX + (pct / 100) * innerW;

  const toggleIdx = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const tableHeaders = ['Item', 'Value', 'Details'];
  const tableRows = items.map((item) => ({
    label: item.label,
    values: [item.valueLabel, item.meta ?? '—'],
  }));

  const inspector = activeItem ? (
    <div className="text-xs text-ink-secondary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold text-ink">{activeItem.label}</span>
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
      Tap or press Enter on any bar to inspect details against the {thresholdValue}{unitLabel} benchmark, or use arrow keys to move across bars.
    </span>
  );

  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
            <rect width="10" height="10" rx="2" fill="var(--color-chart-4)" />
          </svg>
          <span>
            Past {thresholdValue}
            {unitLabel} benchmark
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
            <rect width="10" height="10" rx="2" fill="var(--color-chart-2)" />
          </svg>
          <span>Near benchmark</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
            <rect width="10" height="10" rx="2" fill="var(--color-chart-1)" />
          </svg>
          <span>Below benchmark</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-3 w-0 border-l-2 border-dashed border-err-ink"
            aria-hidden="true"
          />
          <span>{thresholdLabel}</span>
        </span>
      </div>

      <ChartFrame
        ariaLabel={title ? `${title} — benchmark threshold bar chart` : 'Benchmark threshold bar chart'}
        chartVariant="threshold-bars"
        scrollBox={false}
        inspector={inspector}
        inspectorOpen={activeItem !== null}
        onCloseInspector={() => setSelectedIdx(null)}
        tableHeaders={tableHeaders}
        tableRows={tableRows}
      >
        <div className="hidden sm:grid sm:grid-cols-12 items-end gap-4 pb-2 border-b border-line text-xs text-ink-muted">
          <span className="sm:col-span-4 font-sans font-semibold text-ink-secondary">
            Active rule and agency
          </span>
          <div className="sm:col-span-5">
            <svg viewBox={`0 0 ${trackW} 32`} className="h-8 w-full block" aria-hidden="true">
              <text
                x={toX(thresholdPct)}
                y={12}
                textAnchor={thresholdPct < 20 ? 'start' : thresholdPct > 80 ? 'end' : 'middle'}
                fontSize="12"
                fontWeight="600"
                fill="var(--color-err-ink)"
              >
                {thresholdValue}
                {unitLabel} benchmark
              </text>
              {ticks.map((t, idx) => (
                <text
                  key={t.value}
                  x={toX(t.pct)}
                  y={28}
                  textAnchor={idx === 0 ? 'start' : idx === ticks.length - 1 ? 'end' : 'middle'}
                  fontSize="12"
                  fill="var(--color-ink-muted)"
                  className="font-mono"
                >
                  {t.value}
                  {unitLabel}
                </text>
              ))}
            </svg>
          </div>
          <span className="sm:col-span-3 text-right font-sans font-semibold text-ink-secondary">
            Hold and meetings
          </span>
        </div>

        <div className="divide-y divide-line-subtle">
          {rows.map(({ item, widthPct, barColor, statusColorClass }, idx) => {
            const isActive = safeIdx === idx;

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
                      destination={item.destination}
                      targetRecordId={item.targetRecordId}
                      className="inline-flex items-center gap-1 font-semibold"
                    >
                      <span>{item.label}</span>
                      {item.targetRecordId && (
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                    </CivicLink>
                  </div>
                  {item.sublabel && (
                    <div className="mt-0.5 text-xs text-ink-muted leading-snug">
                      {item.sublabel}
                    </div>
                  )}
                </div>

                <div className="sm:col-span-5">
                  <button
                    type="button"
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    data-chart-item-idx={idx}
                    aria-pressed={isActive}
                    aria-label={`${item.label}: ${item.valueLabel}${item.meta ? `, ${item.meta}` : ''}`}
                    onClick={() => toggleIdx(idx)}
                    onKeyDown={(e) =>
                      handleChartItemKeyDown({
                        e,
                        idx,
                        count: rows.length,
                        itemRefs,
                        onSelect: setSelectedIdx,
                        onToggle: toggleIdx,
                      })
                    }
                    className="flex min-h-11 sm:min-h-6 w-full items-center rounded-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <svg viewBox={`0 0 ${trackW} 24`} className="h-6 w-full block" aria-hidden="true">
                      <rect
                        x={padX}
                        y={7}
                        width={innerW}
                        height={10}
                        rx={2}
                        fill="var(--color-subtle)"
                      />
                      <rect
                        x={padX}
                        y={7}
                        width={Math.max(2, (widthPct / 100) * innerW)}
                        height={10}
                        rx={2}
                        fill={barColor}
                      />
                      <line
                        x1={toX(thresholdPct)}
                        y1={1}
                        x2={toX(thresholdPct)}
                        y2={23}
                        stroke="var(--color-err-ink)"
                        strokeWidth="2"
                        strokeDasharray="3 2"
                      />
                    </svg>
                  </button>
                </div>

                <div className="sm:col-span-3 flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0 text-xs whitespace-nowrap">
                  <span className={`font-mono font-semibold tabular-nums ${statusColorClass}`}>
                    {item.valueLabel}
                  </span>
                  {item.meta && (
                    <span className="text-xs text-ink-muted">{item.meta}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </ChartFrame>
    </div>
  );
}

