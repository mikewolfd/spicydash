import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ThresholdBarItem } from '../../../types/visualizations';
import { computeThresholdBarsLayout } from '../../../utils/tableVisualizerGeometry';
import { CivicLink } from '../../CivicLink';
import { CardWell } from '../../ui/Card';

export interface ThresholdBarsVisualProps {
  thresholdValue: number;
  thresholdLabel: string;
  unitLabel: string;
  items: ThresholdBarItem[];
}

export function ThresholdBarsVisual({
  thresholdValue,
  thresholdLabel,
  unitLabel,
  items,
}: ThresholdBarsVisualProps) {
  const [activeId, setActiveId] = useState<string | null>(() => items[0]?.id ?? null);
  const { thresholdPct, ticks, rows } = useMemo(
    () => computeThresholdBarsLayout(items, thresholdValue),
    [items, thresholdValue]
  );
  const activeItem = items.find((i) => i.id === activeId) ?? items[0] ?? null;

  const trackW = 400;
  const padX = 6;
  const innerW = trackW - padX * 2;
  const toX = (pct: number) => padX + (pct / 100) * innerW;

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
        {rows.map(({ item, widthPct, barColor, statusColorClass }) => {
          const isActive = activeItem?.id === item.id;

          return (
            <div
              key={item.id}
              tabIndex={0}
              onMouseEnter={() => setActiveId(item.id)}
              onFocus={() => setActiveId(item.id)}
              onClick={() => setActiveId(item.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActiveId(item.id);
                }
              }}
              aria-label={`${item.label}: ${item.valueLabel}${item.meta ? `, ${item.meta}` : ''}`}
              className={`grid grid-cols-1 sm:grid-cols-12 items-center gap-2 sm:gap-4 py-3 cursor-pointer ${
                isActive ? 'bg-subtle' : ''
              }`}
            >
              <div className="sm:col-span-4 min-w-0">
                <div className="text-sm font-semibold text-ink truncate">
                  <CivicLink
                    text={item.label}
                    destination={item.destination}
                    targetRecordId={item.targetRecordId}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    <span className="truncate">{item.label}</span>
                    {item.targetRecordId && (
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                  </CivicLink>
                </div>
                {item.sublabel && (
                  <div className="mt-0.5 text-xs text-ink-muted truncate">
                    {item.sublabel}
                  </div>
                )}
              </div>

              <div className="sm:col-span-5">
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

      {activeItem && (
        <CardWell className="mt-3 text-xs text-ink-secondary">
          <span className="font-semibold text-ink">{activeItem.label}</span>
          {activeItem.detail && (
            <span className="ml-2 text-ink-secondary">{activeItem.detail}</span>
          )}
        </CardWell>
      )}
    </div>
  );
}
