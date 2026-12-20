import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { RankedBarItem } from '../../../types/visualizations';
import { CivicLink } from '../../CivicLink';

export interface RankedBarVisualProps {
  legend?: { label: string; color: string }[];
  items: RankedBarItem[];
}

export function RankedBarVisual({ legend, items }: RankedBarVisualProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const maxVal = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  const activeItem = items.find((i) => i.id === activeId) ?? null;

  return (
    <div className="mt-4">
      {legend && legend.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-[#4f6055]">
          {legend.map((l) => (
            <span key={l.label} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: l.color }}
                aria-hidden="true"
              />
              <span>{l.label}</span>
            </span>
          ))}
        </div>
      )}

      <div className="space-y-3.5">
        {items.map((item) => {
          const widthPct = Math.max(0, (Math.abs(item.value) / maxVal) * 100);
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
              aria-label={`${item.label}: ${item.valueLabel}${item.sublabel ? `, ${item.sublabel}` : ''}`}
              className={`rounded-md py-1 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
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
                  {item.meta && <span className="text-muted">{item.meta}</span>}
                  <span className="font-semibold text-[#1a211d]">
                    {item.valueLabel}
                  </span>
                </div>
              </div>

              <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                <div
                  className="h-full rounded-full transition-opacity duration-150"
                  style={{
                    width: `${widthPct}%`,
                    backgroundColor: item.color ?? '#245c3a',
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {activeItem && activeItem.detail && (
        <div className="mt-4 rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2.5 text-xs text-[#3a4a40]">
          <span className="font-semibold text-[#1a211d]">{activeItem.label}:</span>{' '}
          <span>{activeItem.detail}</span>
        </div>
      )}
    </div>
  );
}
