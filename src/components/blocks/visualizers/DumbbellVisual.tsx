import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { DumbbellItem } from '../../../types/visualizations';
import { computeDumbbellSpan, projectLinearPercent } from '../../../utils/chartMath';
import { CivicLink } from '../../CivicLink';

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
  const [activeId, setActiveId] = useState<string | null>(null);
  const seriesByKey = new Map(series.map((s) => [s.key, s]));
  const activeItem = items.find((i) => i.id === activeId) ?? null;
  const ticks = [0, 25, 50, 75, 100];

  return (
    <div className="mt-4">
      <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-[#4f6055]">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: s.color }}
              aria-hidden="true"
            />
            <span>{s.label}</span>
          </span>
        ))}
      </div>

      <div className="hidden sm:grid sm:grid-cols-[200px_1fr_140px] items-center gap-4 pb-2 border-b border-[#dfe5dc] text-xs font-mono text-muted">
        <span className="font-sans font-semibold">Lawmaker</span>
        <div className="relative h-4">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute -translate-x-1/2 tabular-nums"
              style={{ left: `${t}%` }}
            >
              {t}
              {unit}
            </span>
          ))}
        </div>
        <span className="text-right font-sans font-semibold">LCV / Her / AFL</span>
      </div>

      <div className="divide-y divide-[#edf1eb]">
        {items.map((item) => {
          const span = computeDumbbellSpan(item.dots.map((d) => d.value));
          const leftPct = projectLinearPercent(span.min, min, max);
          const rightPct = projectLinearPercent(span.max, min, max);
          const isActive = activeId === item.id;
          const isDimmed = activeId != null && !isActive;
          const dotBySeries = new Map(item.dots.map((d) => [d.seriesKey, d]));

          return (
            <div
              key={item.id}
              tabIndex={0}
              onMouseEnter={() => setActiveId(item.id)}
              onMouseLeave={() => setActiveId(null)}
              onFocus={() => setActiveId(item.id)}
              onBlur={() => setActiveId(null)}
              aria-label={`${item.label} (${item.sublabel ?? ''}): ${item.dots.map((d) => `${seriesByKey.get(d.seriesKey)?.label ?? d.seriesKey} ${d.label}`).join(', ')}`}
              className={`grid grid-cols-1 sm:grid-cols-[200px_1fr_140px] items-center gap-2 sm:gap-4 py-3 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? '' : 'focus-within:bg-sage-tint'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-[#1a211d] truncate">
                  <CivicLink
                    text={item.label}
                    colKey="lawmaker"
                    destination={item.destination}
                    targetRecordId={item.targetRecordId}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    <span className="truncate">{item.label}</span>
                    {item.targetRecordId && (
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                  </CivicLink>
                </div>
                {item.sublabel && (
                  <div className="font-mono text-xs text-muted">{item.sublabel}</div>
                )}
              </div>

              <div className="relative h-6 flex items-center">
                {ticks.map((t) => (
                  <span
                    key={t}
                    className={`pointer-events-none absolute top-1 bottom-1 w-px ${
                      t === 50 ? 'bg-[#cfd8cc]' : 'bg-[#edf1eb]'
                    }`}
                    style={{ left: `${t}%` }}
                  />
                ))}
                <div className="h-1 w-full rounded-full bg-[#edf1eb]" />
                <div
                  className="absolute h-1.5 rounded-full bg-input-border"
                  style={{
                    left: `${leftPct}%`,
                    width: `${Math.max(0, rightPct - leftPct)}%`,
                  }}
                />
                {item.dots.map((d, dotIdx) => {
                  const pos = projectLinearPercent(d.value, min, max);
                  const sMeta = seriesByKey.get(d.seriesKey);
                  const duplicateBefore = item.dots
                    .slice(0, dotIdx)
                    .some((prev) => Math.abs(prev.value - d.value) <= 2);
                  return (
                    <span
                      key={d.seriesKey}
                      title={`${sMeta?.label ?? d.seriesKey}: ${d.label}`}
                      className="absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-white shadow-xs transition-transform duration-150"
                      style={{
                        left: `${pos}%`,
                        top: duplicateBefore ? '2px' : '50%',
                        transform: duplicateBefore
                          ? 'translateX(-50%)'
                          : 'translate(-50%, -50%)',
                        backgroundColor: sMeta?.color ?? '#245c3a',
                      }}
                    />
                  );
                })}
              </div>

              <div className="flex items-center justify-start sm:justify-end gap-1.5 font-mono text-xs tabular-nums whitespace-nowrap">
                {series.map((s, idx) => {
                  const dot = dotBySeries.get(s.key);
                  return (
                    <span key={s.key} className="inline-flex items-center">
                      {idx > 0 && <span className="mr-1.5 text-input-border">/</span>}
                      <span
                        className="font-semibold"
                        style={{ color: dot ? s.color : 'var(--color-muted)' }}
                      >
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

      <div className="mt-3 min-h-[44px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40] flex flex-wrap items-center justify-between gap-2">
        {activeItem ? (
          <>
            <div>
              <span className="font-semibold text-[#1a211d]">{activeItem.label}</span>
              {activeItem.spreadLabel && (
                <span className="ml-2 font-mono text-[#4f6055]">
                  ({activeItem.spreadLabel})
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
              {activeItem.dots.map((d) => {
                const s = seriesByKey.get(d.seriesKey);
                return (
                  <span
                    key={d.seriesKey}
                    className="font-semibold"
                    style={{ color: s?.color ?? '#1a211d' }}
                  >
                    {s?.label ?? d.seriesKey}: {d.label}
                  </span>
                );
              })}
            </div>
          </>
        ) : (
          <span className="text-muted">
            Hover over a member or focus their row to compare the two published scores.
          </span>
        )}
      </div>
    </div>
  );
}
