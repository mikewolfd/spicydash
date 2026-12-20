import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { RankedBarItem } from '../../../types/visualizations';
import { CivicLink } from '../../CivicLink';
import { CardWell } from '../../ui/Card';

export interface RankedBarVisualProps {
  legend?: { label: string; color: string }[];
  items: RankedBarItem[];
}

export function RankedBarVisual({ legend, items }: RankedBarVisualProps) {
  const [activeId, setActiveId] = useState<string | null>(() => items[0]?.id ?? null);
  const maxVal = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  const activeItem = items.find((i) => i.id === activeId) ?? items[0] ?? null;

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

      <div className="space-y-3.5">
        {items.map((item) => {
          const widthPct = Math.max(0, (Math.abs(item.value) / maxVal) * 100);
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
              aria-label={`${item.label}: ${item.valueLabel}${item.sublabel ? `, ${item.sublabel}` : ''}`}
              className={`rounded-sm py-1 px-1.5 cursor-pointer ${
                isActive ? 'bg-subtle' : ''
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

              <svg
                viewBox="0 0 400 10"
                preserveAspectRatio="none"
                className="mt-1.5 h-2.5 w-full block"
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
            </div>
          );
        })}
      </div>

      {activeItem && activeItem.detail && (
        <CardWell className="mt-4 text-xs text-ink-secondary">
          <span className="font-semibold text-ink">{activeItem.label}:</span>{' '}
          <span>{activeItem.detail}</span>
        </CardWell>
      )}
    </div>
  );
}
