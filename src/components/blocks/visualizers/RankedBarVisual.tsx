import { useChartSelection } from '../../../hooks/useChartSelection';
import type { RankedBarItem } from '../../../types/visualizations';
import { ChartFrame } from '../../ui/ChartFrame';
import { ChartItemLink } from '../../ui/ChartItemLink';

export interface RankedBarVisualProps {
  title?: string;
  legend?: { label: string; color: string }[];
  items: RankedBarItem[];
}

export function RankedBarVisual({ title, legend, items }: RankedBarVisualProps) {
  const { activeIdx, clear, itemProps, rowProps } = useChartSelection(items.length);
  const maxVal = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  const activeItem = activeIdx !== null ? items[activeIdx] ?? null : null;

  const hasMeta = items.some((i) => Boolean(i.meta));
  const tableHeaders = ['Item', 'Value', ...(hasMeta ? ['Context'] : [])];
  const tableRows = items.map((item) => ({
    label: item.label,
    values: [item.valueLabel, ...(hasMeta ? [item.meta ?? '—'] : [])],
  }));

  const inspector = activeItem ? (
    <div className="text-xs text-ink-secondary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <span className="font-semibold text-ink">{activeItem.label}</span>
          {activeItem.sublabel && (
            <span className="ml-1.5 text-ink-muted">· {activeItem.sublabel}</span>
          )}
        </div>
        <span className="font-mono font-semibold tabular-nums text-ink">
          {activeItem.valueLabel}
          {activeItem.meta ? ` · ${activeItem.meta}` : ''}
        </span>
      </div>
      {activeItem.detail && (
        <div className="mt-1 text-ink-secondary">{activeItem.detail}</div>
      )}
    </div>
  ) : (
    <span className="text-xs text-ink-muted">
      Tap or press Enter on any bar to inspect exact figures, or use arrow keys to move across bars.
    </span>
  );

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

      <ChartFrame
        ariaLabel={title ? `${title} — ranked horizontal bar chart` : 'Ranked horizontal bar chart'}
        chartVariant="ranked-bars"
        scrollBox={false}
        inspector={inspector}
        inspectorOpen={activeItem !== null}
        onCloseInspector={clear}
        tableHeaders={tableHeaders}
        tableRows={tableRows}
      >
        <div className="space-y-3">
          {items.map((item, idx) => {
            const widthPct = Math.max(0, (Math.abs(item.value) / maxVal) * 100);
            const isActive = activeIdx === idx;

            return (
              <div
                key={item.id}
                {...rowProps(idx)}
                className={`rounded-md py-1.5 px-2 transition-colors ${
                  isActive ? 'bg-subtle ring-1 ring-accent/40' : 'hover:bg-subtle'
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                    <ChartItemLink
                      label={item.label}
                      destination={item.destination}
                      targetRecordId={item.targetRecordId}
                    />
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

                <button
                  type="button"
                  {...itemProps(idx)}
                  aria-label={`${item.label}: ${item.valueLabel}${item.sublabel ? `, ${item.sublabel}` : ''}`}
                  className="mt-1 flex min-h-11 sm:min-h-6 w-full items-center rounded-sm py-1.5 cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <svg
                    viewBox="0 0 400 10"
                    preserveAspectRatio="none"
                    className="h-2.5 w-full block"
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
                </button>
              </div>
            );
          })}
        </div>
      </ChartFrame>
    </div>
  );
}

