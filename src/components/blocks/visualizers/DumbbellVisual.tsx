import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { DumbbellItem } from '../../../types/visualizations';
import { computeDumbbellSpan, projectLinearPercent } from '../../../utils/chartMath';
import { CivicLink } from '../../CivicLink';
import { CardWell } from '../../ui/Card';

export interface DumbbellVisualProps {
  min: number;
  max: number;
  unit: string;
  series: { key: string; label: string; color: string }[];
  items: DumbbellItem[];
}

export function DumbbellVisual({
  min,
  max,
  unit,
  series,
  items,
}: DumbbellVisualProps) {
  const [activeId, setActiveId] = useState<string | null>(() => items[0]?.id ?? null);
  const seriesByKey = new Map(series.map((s) => [s.key, s]));
  const activeItem = items.find((i) => i.id === activeId) ?? items[0] ?? null;
  const ticks = [0, 25, 50, 75, 100];

  const trackW = 400;
  const padX = 10;
  const innerW = trackW - padX * 2;
  const toX = (pct: number) => padX + (pct / 100) * innerW;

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

      <div className="hidden sm:grid sm:grid-cols-12 items-center gap-4 pb-2 border-b border-line text-xs text-ink-muted">
        <span className="sm:col-span-4 font-sans font-semibold text-ink-secondary">Lawmaker</span>
        <div className="sm:col-span-5">
          <svg viewBox={`0 0 ${trackW} 18`} className="h-4.5 w-full block" aria-hidden="true">
            {ticks.map((t) => (
              <text
                key={t}
                x={toX(t)}
                y={13}
                textAnchor={t === 0 ? 'start' : t === 100 ? 'end' : 'middle'}
                fontSize="12"
                fill="var(--color-ink-muted)"
                className="font-mono"
              >
                {t}
                {unit}
              </text>
            ))}
          </svg>
        </div>
        <span className="sm:col-span-3 text-right font-sans font-semibold text-ink-secondary">
          LCV / Her / AFL
        </span>
      </div>

      <div className="divide-y divide-line-subtle">
        {items.map((item) => {
          const span = computeDumbbellSpan(item.dots.map((d) => d.value));
          const leftPct = projectLinearPercent(span.min, min, max);
          const rightPct = projectLinearPercent(span.max, min, max);
          const isActive = activeItem?.id === item.id;
          const dotBySeries = new Map(item.dots.map((d) => [d.seriesKey, d]));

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
              aria-label={`${item.label} (${item.sublabel ?? ''}): ${item.dots.map((d) => `${seriesByKey.get(d.seriesKey)?.label ?? d.seriesKey} ${d.label}`).join(', ')}`}
              className={`grid grid-cols-1 sm:grid-cols-12 items-center gap-2 sm:gap-4 py-3 cursor-pointer ${
                isActive ? 'bg-subtle' : ''
              }`}
            >
              <div className="sm:col-span-4 min-w-0">
                <div className="text-sm font-semibold text-ink truncate">
                  <CivicLink
                    text={item.label}
                    colKey="lawmaker"
                    destination={item.destination}
                    targetRecordId={item.targetRecordId}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    <span className="truncate">{item.label}</span>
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
                <svg
                  viewBox={`0 0 ${trackW} 28`}
                  className="h-7 w-full block"
                  aria-hidden="true"
                >
                  {ticks.map((t) => (
                    <line
                      key={t}
                      x1={toX(t)}
                      y1={4}
                      x2={toX(t)}
                      y2={24}
                      stroke={t === 50 ? 'var(--color-chart-axis)' : 'var(--color-chart-grid)'}
                      strokeWidth="1"
                    />
                  ))}
                  <line
                    x1={padX}
                    y1={14}
                    x2={trackW - padX}
                    y2={14}
                    stroke="var(--color-chart-grid)"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  <line
                    x1={toX(leftPct)}
                    y1={14}
                    x2={toX(rightPct)}
                    y2={14}
                    stroke="var(--color-chart-axis)"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  {item.dots.map((d, dotIdx) => {
                    const pos = projectLinearPercent(d.value, min, max);
                    const sMeta = seriesByKey.get(d.seriesKey);
                    const duplicateBefore = item.dots
                      .slice(0, dotIdx)
                      .some((prev) => Math.abs(prev.value - d.value) <= 2);
                    return (
                      <circle
                        key={d.seriesKey}
                        cx={toX(pos)}
                        cy={duplicateBefore ? 8 : 14}
                        r={isActive ? 7 : 6}
                        fill={sMeta?.color ?? 'var(--color-chart-1)'}
                        stroke="var(--color-card)"
                        strokeWidth="2"
                      >
                        <title>
                          {`${sMeta?.label ?? d.seriesKey}: ${d.label}`}
                        </title>
                      </circle>
                    );
                  })}
                </svg>
              </div>

              <div className="sm:col-span-3 flex items-center justify-start sm:justify-end gap-1.5 font-mono text-xs tabular-nums whitespace-nowrap">
                {series.map((s, idx) => {
                  const dot = dotBySeries.get(s.key);
                  return (
                    <span key={s.key} className="inline-flex items-center">
                      {idx > 0 && <span className="mr-1.5 text-ink-muted">/</span>}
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

      {activeItem && (
        <CardWell className="mt-3 text-xs text-ink-secondary flex flex-wrap items-center justify-between gap-2">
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
        </CardWell>
      )}
    </div>
  );
}
