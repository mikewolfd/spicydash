import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ThresholdBarItem } from '../../../types/visualizations';
import { computeThresholdBarsLayout } from '../../../utils/tableVisualizerGeometry';
import { CivicLink } from '../../CivicLink';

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
  const [activeId, setActiveId] = useState<string | null>(null);
  const { thresholdPct, ticks, rows } = useMemo(
    () => computeThresholdBarsLayout(items, thresholdValue),
    [items, thresholdValue]
  );
  const activeItem = items.find((i) => i.id === activeId) ?? null;

  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-[#4f6055]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#b84434]" aria-hidden="true" />
          <span>
            Past {thresholdValue}
            {unitLabel} benchmark
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#995e0d]" aria-hidden="true" />
          <span>Near benchmark</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#245c3a]" aria-hidden="true" />
          <span>Below benchmark</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-3 w-0 border-l-2 border-dashed border-[#b84434]"
            aria-hidden="true"
          />
          <span>{thresholdLabel}</span>
        </span>
      </div>

      <div className="hidden sm:grid sm:grid-cols-[240px_1fr_140px] items-end gap-4 pb-2 border-b border-[#dfe5dc] text-xs font-mono text-muted">
        <span className="font-sans font-semibold">Active Rule & Agency</span>
        <div className="relative h-8">
          {ticks.map((t) => (
            <span
              key={t.value}
              className="absolute bottom-0 -translate-x-1/2 tabular-nums"
              style={{ left: `${t.pct}%` }}
            >
              {t.value}
              {unitLabel}
            </span>
          ))}
          <span
            className="absolute top-0 -translate-x-1/2 font-sans text-xs font-semibold text-[#b84434] whitespace-nowrap"
            style={{ left: `${thresholdPct}%` }}
          >
            {thresholdValue}
            {unitLabel} benchmark
          </span>
        </div>
        <span className="text-right font-sans font-semibold">Hold & Meetings</span>
      </div>

      <div className="divide-y divide-[#edf1eb]">
        {rows.map(({ item, widthPct, barColor, statusColorClass }) => {
          const isActive = activeId === item.id;
          const isDimmed = activeId != null && !isActive;

          return (
            <div
              key={item.id}
              tabIndex={0}
              onMouseEnter={() => setActiveId(item.id)}
              onMouseLeave={() => setActiveId(null)}
              onFocus={() => setActiveId(item.id)}
              onBlur={() => setActiveId(null)}
              aria-label={`${item.label}: ${item.valueLabel}${item.meta ? `, ${item.meta}` : ''}`}
              className={`grid grid-cols-1 sm:grid-cols-[240px_1fr_140px] items-center gap-2 sm:gap-4 py-3 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? '' : 'focus-within:bg-sage-tint'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-[#1a211d] truncate">
                  <CivicLink
                    text={item.label}
                    destination={item.destination}
                    targetRecordId={item.targetRecordId}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    <span className="truncate">{item.label}</span>
                    {item.targetRecordId && (
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                  </CivicLink>
                </div>
                {item.sublabel && (
                  <div className="mt-0.5 text-xs text-[#56685d] truncate">
                    {item.sublabel}
                  </div>
                )}
              </div>

              <div className="relative h-6 flex items-center">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${widthPct}%`, backgroundColor: barColor }}
                  />
                </div>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 border-l-2 border-dashed border-[#b84434]/75"
                  style={{ left: `${thresholdPct}%` }}
                />
              </div>

              <div className="flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0 font-mono text-xs tabular-nums whitespace-nowrap">
                <span className={`font-semibold ${statusColorClass}`}>{item.valueLabel}</span>
                {item.meta && (
                  <span className="text-xs text-[#56685d]">{item.meta}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 min-h-[44px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40]">
        {activeItem ? (
          <div>
            <span className="font-semibold text-[#1a211d]">{activeItem.label}</span>
            {activeItem.detail && (
              <span className="ml-2 text-[#4f6055]">{activeItem.detail}</span>
            )}
          </div>
        ) : (
          <span className="text-muted">
            Hover or focus any active rulemaking bar to inspect RIN, White House submission date, and outside-party meeting activity.
          </span>
        )}
      </div>
    </div>
  );
}
