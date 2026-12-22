import { useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { DumbbellItem } from '../../../types/visualizations';
import { computeDumbbellSpan, projectLinearPercent } from '../../../utils/chartMath';
import { CivicLink } from '../../CivicLink';
import {
  ChartFrame,
  handleChartItemKeyDown,
  isInteractiveChild,
} from '../../ui/ChartFrame';
import { phoneTicks, ScaleAxisLabels, ScaleTrack } from '../charts/ScaleTrack';

export interface DumbbellVisualProps {
  title?: string;
  min: number;
  max: number;
  unit: string;
  series: { key: string; label: string; color: string }[];
  items: DumbbellItem[];
}

function renderDumbbellInspector(
  activeItem: DumbbellItem | null,
  seriesByKey: Map<string, { key: string; label: string; color: string }>
) {
  if (!activeItem) {
    return (
      <span className="text-xs text-ink-muted">
        Tap or press Enter on any row to inspect group scores, or use arrow keys to move across rows.
      </span>
    );
  }
  return (
    <div className="text-xs text-ink-secondary flex flex-wrap items-center justify-between gap-2">
      <div>
        <span className="font-semibold text-ink">{activeItem.label}</span>
        {activeItem.spreadLabel && (
          <span className="ml-2 font-mono text-ink-secondary">
            ({activeItem.spreadLabel})
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        {activeItem.dots.map((d) => {
          const s = seriesByKey.get(d.seriesKey);
          return (
            <span key={d.seriesKey} className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <svg width="8" height="8" viewBox="0 0 8 8" className="shrink-0" aria-hidden="true">
                <circle cx="4" cy="4" r="3.5" fill={s?.color ?? 'var(--color-chart-1)'} />
              </svg>
              <span>{s?.label ?? d.seriesKey}:</span>
              <span className="font-mono tabular-nums">{d.label}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function DumbbellVisual({
  title,
  min,
  max,
  unit,
  series,
  items,
}: DumbbellVisualProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const seriesByKey = new Map(series.map((s) => [s.key, s]));
  const safeIdx =
    selectedIdx !== null && selectedIdx < items.length ? selectedIdx : null;
  const activeItem = safeIdx !== null ? items[safeIdx] ?? null : null;
  const ticks = [0, 25, 50, 75, 100].map((pct) => ({
    pct,
    label: `${Math.round(min + (pct / 100) * (max - min))}${unit}`,
  }));

  const toggleIdx = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const tableHeaders = ['Lawmaker', ...series.map((s) => s.label), 'Spread'];
  const tableRows = items.map((item) => {
    const dotBySeries = new Map(item.dots.map((d) => [d.seriesKey, d]));
    return {
      label: item.label,
      values: [
        ...series.map((s) => dotBySeries.get(s.key)?.label ?? 'N/A'),
        item.spreadLabel ?? '—',
      ],
    };
  });

  const inspector = renderDumbbellInspector(activeItem, seriesByKey);

  return (
    <div className="mt-4">
      <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
              <circle cx="5" cy="5" r="4" fill={s.color} />
            </svg>
            <span>{s.label}</span>
          </span>
        ))}
      </div>

      <ChartFrame
        ariaLabel={title ? `${title} — group score dumbbell chart` : 'Group score dumbbell chart'}
        chartVariant="dumbbell"
        scrollBox={false}
        inspector={inspector}
        inspectorOpen={activeItem !== null}
        onCloseInspector={() => setSelectedIdx(null)}
        tableHeaders={tableHeaders}
        tableRows={tableRows}
      >
        <div className="hidden sm:grid sm:grid-cols-12 items-center gap-4 px-2 pb-2 border-b border-line text-xs text-ink-muted">
          <span className="sm:col-span-4 font-sans font-semibold text-ink-secondary">Lawmaker</span>
          <ScaleAxisLabels ticks={ticks} className="sm:col-span-5" />
          <span className="sm:col-span-3 text-right font-sans font-semibold text-ink-secondary">
            Group scores
          </span>
        </div>

        <div className="divide-y divide-line-subtle">
          {items.map((item, idx) => {
            const span = computeDumbbellSpan(item.dots.map((d) => d.value));
            const dots = item.dots.map((d, dotIdx) => {
              const seriesMeta = seriesByKey.get(d.seriesKey);
              return {
                key: d.seriesKey,
                pct: projectLinearPercent(d.value, min, max),
                color: seriesMeta?.color ?? 'var(--color-chart-1)',
                title: `${seriesMeta?.label ?? d.seriesKey}: ${d.label}`,
                raised: item.dots
                  .slice(0, dotIdx)
                  .some((prev) => Math.abs(prev.value - d.value) <= 2),
              };
            });
            const isActive = safeIdx === idx;
            const dotBySeries = new Map(item.dots.map((d) => [d.seriesKey, d]));

            return (
              <div
                key={item.id}
                onClick={(e) => {
                  if (isInteractiveChild(e.target)) return;
                  toggleIdx(idx);
                }}
                className={`grid grid-cols-1 sm:grid-cols-12 items-center gap-2 sm:gap-4 py-3 px-2 rounded-md ${
                  isActive ? 'bg-subtle ring-1 ring-accent/40' : 'hover:bg-subtle'
                }`}
              >
                <div className="sm:col-span-4 min-w-0">
                  <div className="text-sm font-semibold text-ink leading-snug">
                    <CivicLink
                      text={item.label}
                      colKey="lawmaker"
                      destination={item.destination}
                      targetRecordId={item.targetRecordId}
                      className="inline-flex items-center gap-1 font-semibold"
                    >
                      <span>{item.label}</span>
                      {item.targetRecordId && (
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                    </CivicLink>
                  </div>
                  {item.sublabel && (
                    <div className="font-mono text-xs text-ink-muted">{item.sublabel}</div>
                  )}
                </div>

                <div className="sm:col-span-5">
                  <button
                    type="button"
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    data-chart-item-idx={idx}
                    aria-pressed={isActive}
                    aria-label={`${item.label} (${item.sublabel ?? ''}): ${item.dots.map((d) => `${seriesByKey.get(d.seriesKey)?.label ?? d.seriesKey} ${d.label}`).join(', ')}`}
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
                    className="flex min-h-11 sm:min-h-7 w-full items-center rounded-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <ScaleTrack
                      ticks={ticks}
                      spanStart={projectLinearPercent(span.min, min, max)}
                      spanEnd={projectLinearPercent(span.max, min, max)}
                      dots={dots}
                      isActive={isActive}
                    />
                  </button>
                  <ScaleAxisLabels ticks={phoneTicks(ticks)} className="sm:hidden" />
                </div>

                <div className="sm:col-span-3 flex items-center justify-start sm:justify-end gap-1.5 font-mono text-xs tabular-nums whitespace-nowrap">
                  {series.map((s, sIdx) => {
                    const dot = dotBySeries.get(s.key);
                    return (
                      <span key={s.key} className="inline-flex items-center">
                        {sIdx > 0 && <span className="mr-1.5 text-ink-muted">/</span>}
                        <span className={dot ? 'font-semibold text-ink' : 'text-ink-muted'}>
                          {dot ? dot.label : 'N/A'}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </ChartFrame>
    </div>
  );
}

