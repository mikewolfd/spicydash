import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { StackedSplitItem } from '../../../types/visualizations';
import { CivicLink } from '../../CivicLink';
import { CardWell } from '../../ui/Card';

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
  const [activeId, setActiveId] = useState<string | null>(() => items[0]?.id ?? null);
  const maxTotal = Math.max(...items.map((i) => i.totalValue), 1);
  const activeItem = items.find((i) => i.id === activeId) ?? items[0] ?? null;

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

      <div className="space-y-4">
        {items.map((item) => {
          const totalWidth = Math.max(0, (item.totalValue / maxTotal) * 400);
          const primaryW = (item.primaryPct / 100) * totalWidth;
          const secondaryW = (item.secondaryPct / 100) * totalWidth;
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
              aria-label={`${item.label}: ${item.totalLabel} total. ${item.primaryText}, ${item.secondaryText}`}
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
                  <span className="text-ink-muted">
                    {item.primaryPct >= item.secondaryPct
                      ? `${item.primaryPct}% oppose`
                      : `${item.secondaryPct}% support`}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-ink">
                    {item.totalLabel}
                  </span>
                </div>
              </div>

              <svg
                viewBox="0 0 400 12"
                preserveAspectRatio="none"
                className="mt-1.5 h-3 w-full block"
                aria-hidden="true"
              >
                <rect width="400" height="12" rx="2" fill="var(--color-subtle)" />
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
            </div>
          );
        })}
      </div>

      {activeItem && (
        <CardWell className="mt-4 text-xs text-ink-secondary flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-semibold text-ink">{activeItem.label}</span>
            {activeItem.detail && (
              <span className="ml-2 text-ink-secondary">{activeItem.detail}</span>
            )}
          </div>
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
        </CardWell>
      )}
    </div>
  );
}
