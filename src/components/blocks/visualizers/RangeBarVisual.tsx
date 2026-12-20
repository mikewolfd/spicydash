import { useState } from 'react';
import type { RangeBarItem } from '../../../types/visualizations';
import { projectLogPercent } from '../../../utils/chartMath';
import { CivicLink } from '../../CivicLink';

export interface RangeBarVisualProps {
  minBound: number;
  maxBound: number;
  ticks: { value: number; label: string }[];
  legend: { key: string; label: string; color: string }[];
  items: RangeBarItem[];
}

export function RangeBarVisual({
  minBound,
  maxBound,
  ticks,
  legend,
  items,
}: RangeBarVisualProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeItem = items.find((i) => i.id === activeId) ?? null;

  return (
    <div className="mt-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#4f6055]">
        <div className="flex flex-wrap items-center gap-4">
          {legend.map((l) => (
            <span key={l.key} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: l.color }}
                aria-hidden="true"
              />
              <span>{l.label}</span>
            </span>
          ))}
        </div>
        <span className="font-mono text-xs text-muted">
          Log dollar scale (disclosed range)
        </span>
      </div>

      <div className="hidden sm:grid sm:grid-cols-[220px_1fr_132px] items-center gap-4 pb-2 border-b border-[#dfe5dc] text-xs font-mono text-muted">
        <span className="font-sans font-semibold">Asset & Owner</span>
        <div className="relative h-4">
          {ticks.map((t) => {
            const pct = projectLogPercent(t.value, minBound, maxBound);
            return (
              <span
                key={t.value}
                className="absolute -translate-x-1/2 tabular-nums"
                style={{ left: `${pct}%` }}
              >
                {t.label}
              </span>
            );
          })}
        </div>
        <span className="text-right font-sans font-semibold">Reported Range</span>
      </div>

      <div className="divide-y divide-[#edf1eb]">
        {items.map((item) => {
          const leftPct = projectLogPercent(item.lowValue, minBound, maxBound);
          const rightPct = projectLogPercent(item.highValue, minBound, maxBound);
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
              aria-label={`${item.label}: ${item.directionLabel}, ${item.rangeLabel}${item.dateLabel ? ` on ${item.dateLabel}` : ''}`}
              className={`grid grid-cols-1 sm:grid-cols-[220px_1fr_132px] items-center gap-2 sm:gap-4 py-3 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? '' : 'focus-within:bg-sage-tint'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-[#1a211d] truncate">
                  <CivicLink
                    text={item.label}
                    colKey="entity"
                    destination={item.destination}
                    className="font-semibold"
                  />
                </div>
                <div className="mt-0.5 text-xs text-[#56685d] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span
                    className="font-semibold whitespace-nowrap"
                    style={{ color: item.color }}
                  >
                    {item.directionLabel}
                  </span>
                  {item.sublabel && (
                    <span className="whitespace-nowrap">· {item.sublabel}</span>
                  )}
                  {item.dateLabel && (
                    <span className="font-mono text-muted whitespace-nowrap">
                      · {item.dateLabel}
                    </span>
                  )}
                </div>
              </div>

              <div className="relative h-6 flex items-center">
                {ticks.map((t) => {
                  const pct = projectLogPercent(t.value, minBound, maxBound);
                  return (
                    <span
                      key={t.value}
                      className="pointer-events-none absolute top-1 bottom-1 w-px bg-[#edf1eb]"
                      style={{ left: `${pct}%` }}
                    />
                  );
                })}
                <div className="h-1 w-full rounded-full bg-[#edf1eb]" />
                <div
                  className="absolute h-2.5 rounded-full"
                  style={{
                    left: `${leftPct}%`,
                    width: `${Math.max(0, rightPct - leftPct)}%`,
                    backgroundColor: item.color,
                  }}
                />
                <span
                  className="absolute h-3 w-1 rounded-xs"
                  style={{ left: `${leftPct}%`, backgroundColor: item.color }}
                />
                <span
                  className="absolute h-3 w-1 rounded-xs -translate-x-full"
                  style={{
                    left: `${Math.max(leftPct + 4, rightPct)}%`,
                    backgroundColor: item.color,
                  }}
                />
              </div>

              <div className="font-mono text-xs sm:text-xs font-semibold tabular-nums text-[#1a211d] sm:text-right">
                {item.rangeLabel}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 min-h-[42px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40]">
        {activeItem ? (
          <div>
            <span className="font-semibold text-[#1a211d]">{activeItem.label}</span>
            <span className="mx-1.5 text-input-border">·</span>
            <span style={{ color: activeItem.color }} className="font-semibold">
              {activeItem.directionLabel}
            </span>
            <span className="mx-1.5 text-input-border">·</span>
            <span className="font-mono tabular-nums">{activeItem.rangeLabel}</span>
            {activeItem.detail && (
              <span className="ml-2 text-[#56685d]">{activeItem.detail}</span>
            )}
          </div>
        ) : (
          <span className="text-muted">
            STOCK Act disclosures report dollar ranges rather than exact amounts. Hover or focus any trade bar for full filing context.
          </span>
        )}
      </div>
    </div>
  );
}
