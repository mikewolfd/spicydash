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
import { computeBarDomain, NegativeBarNote, SignedBar } from './charts/SignedBar';
import { GlossaryText } from '../ui/TermDef';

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
  items: unsortedItems,
  barColor = 'var(--color-chart-1)',
  dataDateLabel,
}: ProportionalBarBlockProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const items = [...unsortedItems].sort((a, b) => b.amountUsd - a.amountUsd);
  if (items.length === 0) return null;

  // Shares cannot show which way an amount runs, so any negative switches to the amount scale.
  const useAmountScale = items.some((m) => m.hideSharePct || m.amountUsd < 0);
  const barValue = (m: MoneyItem) => (useAmountScale ? m.amountUsd : m.sharePct);
  const maxShare = Math.max(0, ...items.map((m) => m.sharePct));
  // Anchor share bars to an explicit percent scale (50% or 100%) so 22% never fills the whole track.
  const scaleCap = useAmountScale ? undefined : maxShare <= 50 ? 50 : 100;
  const domain = computeBarDomain(
    scaleCap !== undefined ? [...items.map(barValue), scaleCap] : items.map(barValue)
  );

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
  ) : null;

  return (
    <Card as="section">
      <div>
        <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
          <GlossaryText text={title} as="label" />
        </h2>
        <p className="mt-1 text-sm text-ink-secondary"><GlossaryText text={note} /></p>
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
        <NegativeBarNote domain={domain} />
        {scaleCap !== undefined && (
          <div
            aria-hidden="true"
            data-share-scale={`0-${scaleCap}`}
            className="mb-2 flex items-center justify-between border-b border-line-subtle pb-1 font-sans text-xs text-ink-muted tabular-nums"
          >
            <span>0%</span>
            <span>{scaleCap / 2}%</span>
            <span>{scaleCap}% of total</span>
          </div>
        )}
        <div className="space-y-3">
          {items.map((item, idx) => {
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
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <CivicLink
                      text={item.label}
                      destination={item.destination}
                      className="font-medium"
                      fallbackClassName="font-medium text-ink"
                    />
                  </div>
                  <div className="shrink-0 text-right flex items-baseline justify-end gap-1.5 font-sans tabular-nums">
                    <span className="font-semibold text-ink whitespace-nowrap">{formattedValue}</span>
                    {item.shareLabel ? (
                      <span className="text-xs text-ink-muted whitespace-nowrap">
                        ({item.shareLabel})
                      </span>
                    ) : !item.hideSharePct ? (
                      <span className="text-xs text-ink-muted whitespace-nowrap">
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
                  <SignedBar
                    value={barValue(item)}
                    domain={domain}
                    color={barColor}
                    height={8}
                    className="h-2 w-full block"
                  />
                </button>
                <div className="mt-0.5 text-xs text-ink-muted">
                  <GlossaryText text={item.sourceLabel} />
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

