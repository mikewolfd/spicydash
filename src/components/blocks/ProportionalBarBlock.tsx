import type { MoneyItem } from '../../types/visualizations';
import { formatUsdCompact } from '../../utils/formatters';
import { CivicLink } from '../CivicLink';
import { Card } from '../ui/Card';

interface ProportionalBarBlockProps {
  title: string;
  note: string;
  items: MoneyItem[];
  barColor?: string;
}

export function ProportionalBarBlock({
  title,
  note,
  items,
  barColor = 'var(--color-chart-1)',
}: ProportionalBarBlockProps) {
  if (items.length === 0) return null;
  const useAmountScale = items.some((m) => m.hideSharePct);
  const maxShare = Math.max(...items.map((m) => m.sharePct), 1);
  const maxAmount = Math.max(...items.map((m) => Math.abs(m.amountUsd)), 1);

  return (
    <Card as="section">
      <div>
        <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
          {title}
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">{note}</p>
      </div>

      <div className="mt-5 space-y-4">
        {items.map((item) => {
          const widthPct = useAmountScale
            ? (Math.abs(item.amountUsd) / maxAmount) * 100
            : (item.sharePct / maxShare) * 100;
          return (
            <div key={item.label}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <CivicLink
                  text={item.label}
                  destination={item.destination}
                  className="font-medium"
                  fallbackClassName="font-medium text-ink"
                />
                <div className="flex items-baseline gap-2 font-mono tabular-nums">
                  <span className="font-semibold text-ink">
                    {item.valueLabel ?? formatUsdCompact(item.amountUsd)}
                  </span>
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
              <svg
                viewBox="0 0 400 8"
                preserveAspectRatio="none"
                className="mt-1.5 h-2 w-full block"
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
              <div className="mt-1 text-xs text-ink-muted">
                {item.sourceLabel}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
