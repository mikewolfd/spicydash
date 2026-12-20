import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { StackedSplitItem } from '../../../types/visualizations';
import { CivicLink } from '../../CivicLink';

export interface StackedSplitVisualProps {
  primarySeriesName: string;
  secondarySeriesName: string;
  primaryColor: string;
  secondaryColor: string;
  items: StackedSplitItem[];
}

export function StackedSplitVisual({
  primarySeriesName,
  secondarySeriesName,
  primaryColor,
  secondaryColor,
  items,
}: StackedSplitVisualProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const maxTotal = Math.max(...items.map((i) => i.totalValue), 1);
  const activeItem = items.find((i) => i.id === activeId) ?? null;

  return (
    <div className="mt-4">
      <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-[#4f6055]">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-xs"
            style={{ backgroundColor: primaryColor }}
            aria-hidden="true"
          />
          <span>{primarySeriesName}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-xs"
            style={{ backgroundColor: secondaryColor }}
            aria-hidden="true"
          />
          <span>{secondarySeriesName}</span>
        </span>
      </div>

      <div className="space-y-4">
        {items.map((item) => {
          const totalWidthPct = Math.max(0, (item.totalValue / maxTotal) * 100);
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
              aria-label={`${item.label}: ${item.totalLabel} total. ${item.primaryText}, ${item.secondaryText}`}
              className={`rounded-md py-0.5 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? '' : 'focus-within:bg-sage-tint'
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs sm:text-sm">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                  <CivicLink
                    text={item.label}
                    destination={item.destination}
                    targetRecordId={item.targetRecordId}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    <span>{item.label}</span>
                    {item.targetRecordId && (
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                  </CivicLink>
                  {item.sublabel && (
                    <span className="text-xs text-[#56685d]">· {item.sublabel}</span>
                  )}
                </div>

                <div className="flex items-baseline gap-2.5 font-mono text-xs tabular-nums shrink-0">
                  <span className="text-muted">
                    {item.primaryPct >= item.secondaryPct
                      ? `${item.primaryPct}% oppose`
                      : `${item.secondaryPct}% support`}
                  </span>
                  <span className="font-semibold text-[#1a211d]">
                    {item.totalLabel}
                  </span>
                </div>
              </div>

              <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                <div
                  className="flex h-full overflow-hidden rounded-full"
                  style={{ width: `${totalWidthPct}%` }}
                >
                  {item.primaryPct > 0 && (
                    <div
                      className="h-full"
                      style={{
                        width: `${item.primaryPct}%`,
                        backgroundColor: primaryColor,
                      }}
                    />
                  )}
                  {item.secondaryPct > 0 && (
                    <div
                      className="h-full"
                      style={{
                        width: `${item.secondaryPct}%`,
                        backgroundColor: secondaryColor,
                      }}
                    />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 min-h-[44px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40] flex flex-wrap items-center justify-between gap-2">
        {activeItem ? (
          <>
            <div>
              <span className="font-semibold text-[#1a211d]">{activeItem.label}</span>
              {activeItem.detail && (
                <span className="ml-2 text-[#4f6055]">{activeItem.detail}</span>
              )}
            </div>
            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span style={{ color: primaryColor }} className="font-semibold">
                {activeItem.primaryText}
              </span>
              <span style={{ color: secondaryColor }} className="font-semibold">
                {activeItem.secondaryText}
              </span>
            </div>
          </>
        ) : (
          <span className="text-muted">
            Hover or focus any spender bar to inspect exact oppose vs. support ad totals and top targeted race.
          </span>
        )}
      </div>
    </div>
  );
}
