import { useRef, useState } from 'react';
import type { MoneyItem } from '../../types/visualizations';
import { formatUsdCompact } from '../../utils/formatters';
import { CivicLink } from '../CivicLink';
import { Card } from '../ui/Card';
import {
  ChartFrame,
  handleChartItemKeyDown,
  isInteractiveChild,
} from '../ui/ChartFrame';

interface ProportionalBarBlockProps {
  title: string;
  note: string;
  items: MoneyItem[];
  barColor?: string;
  dataDateLabel?: string;
}

export function ProportionalBarBlock({
  title,
  note,
  items,
  barColor = 'var(--color-chart-1)',
  dataDateLabel,
}: ProportionalBarBlockProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  if (items.length === 0) return null;

  const useAmountScale = items.some((m) => m.hideSharePct);
  const maxShare = Math.max(...items.map((m) => m.sharePct), 1);
  const maxAmount = Math.max(...items.map((m) => Math.abs(m.amountUsd)), 1);

  const safeIdx =
    selectedIdx !== null && selectedIdx < items.length ? selectedIdx : null;
  const activeItem = safeIdx !== null ? items[safeIdx] ?? null : null;

  const toggleIdx = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const hasShare = items.some((m) => Boolean(m.shareLabel) || !m.hideSharePct);
  const tableHeaders = ['Category', 'Amount', ...(hasShare ? ['Share'] : []), 'Source'];
  const tableRows = items.map((item) => ({
    label: item.label,
    values: [
      item.valueLabel ?? formatUsdCompact(item.amountUsd),
      ...(hasShare
        ? [item.shareLabel ?? (!item.hideSharePct ? `${item.sharePct}%` : '—')]
        : []),
      item.sourceLabel,
    ],
  }));

  const inspector = activeItem ? (
    <div className="text-xs text-ink-secondary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold text-ink">{activeItem.label}</span>
        <span className="font-mono font-semibold tabular-nums text-ink">
          {activeItem.valueLabel ?? formatUsdCompact(activeItem.amountUsd)}
          {activeItem.shareLabel
            ? ` (${activeItem.shareLabel})`
            : !activeItem.hideSharePct
              ? ` (${activeItem.sharePct}%)`
              : ''}
        </span>
      </div>
      {activeItem.sourceLabel && (
        <div className="mt-1 text-ink-muted">{activeItem.sourceLabel}</div>
      )}
    </div>
  ) : (
    <span className="text-xs text-ink-muted">
      Tap or press Enter on any bar to inspect exact figures, or use arrow keys to move across bars.
    </span>
  );

  return (
    <Card as="section">
      <div>
        <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
          {title}
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">{note}</p>
      </div>

      <ChartFrame
        ariaLabel={`${title} proportional bar chart`}
        chartVariant="proportional-bars"
        scrollBox={false}
        inspector={inspector}
        inspectorOpen={activeItem !== null}
        onCloseInspector={() => setSelectedIdx(null)}
        tableHeaders={tableHeaders}
        tableRows={tableRows}
      >
        <div className="space-y-3">
          {items.map((item, idx) => {
            const widthPct = useAmountScale
              ? (Math.abs(item.amountUsd) / maxAmount) * 100
              : (item.sharePct / maxShare) * 100;
            const isActive = safeIdx === idx;
            const formattedValue = item.valueLabel ?? formatUsdCompact(item.amountUsd);
            const shareText = item.shareLabel
              ? ` (${item.shareLabel})`
              : !item.hideSharePct
                ? ` (${item.sharePct}%)`
                : '';

            return (
              <div
                key={`${item.label}-${idx}`}
                onClick={(e) => {
                  if (isInteractiveChild(e.target)) return;
                  toggleIdx(idx);
                }}
                className={`rounded-md p-2 transition-colors ${
                  isActive ? 'bg-subtle ring-1 ring-accent/40' : 'hover:bg-subtle'
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <CivicLink
                    text={item.label}
                    destination={item.destination}
                    className="font-medium"
                    fallbackClassName="font-medium text-ink"
                  />
                  <div className="flex items-baseline gap-2 font-mono tabular-nums">
                    <span className="font-semibold text-ink">{formattedValue}</span>
                    {item.shareLabel ? (
                      <span className="text-xs text-ink-muted">
                        ({item.shareLabel})
                      </span>
                    ) : !item.hideSharePct ? (
                      <span className="text-xs text-ink-muted">
                        ({item.sharePct}%)
                      </span>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  data-chart-item-idx={idx}
                  aria-pressed={isActive}
                  aria-label={`${item.label}: ${formattedValue}${shareText}`}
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
                    viewBox="0 0 400 8"
                    preserveAspectRatio="none"
                    className="h-2 w-full block"
                    aria-hidden="true"
                  >
                    <rect width="400" height="8" rx="2" fill="var(--color-subtle)" />
                    <rect
                      width={Math.max(2, (widthPct / 100) * 400)}
                      height="8"
                      rx="2"
                      fill={barColor}
                    />
                  </svg>
                </button>
                <div className="mt-0.5 text-xs text-ink-muted">
                  {item.sourceLabel}
                </div>
              </div>
            );
          })}
        </div>
      </ChartFrame>
      {dataDateLabel && (
        <p className="mt-3 pt-2.5 border-t border-line-subtle font-sans text-xs text-ink-muted">
          Source datasets listed per category above · {dataDateLabel}
        </p>
      )}
    </Card>
  );
}

