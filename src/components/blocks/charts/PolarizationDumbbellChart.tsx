import { useState } from 'react';
import type { ComparisonChartSection } from '../../../types/visualizations';
import { computeDumbbellSpan, projectLinearPercent } from '../../../utils/chartMath';
import { CivicLink } from '../../CivicLink';

export interface PolarizationDumbbellChartProps {
  chart: ComparisonChartSection;
}

export function PolarizationDumbbellChart({ chart }: PolarizationDumbbellChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const ticks = [0, 25, 50, 75, 100];
  const activePoint = hoveredIdx != null ? chart.points[hoveredIdx] ?? null : null;

  return (
    <div className="mt-4">
      <div className="hidden sm:grid sm:grid-cols-[232px_1fr_118px] items-center gap-4 pb-2 border-b border-[#dfe5dc] text-xs font-mono text-muted">
        <span className="font-sans font-semibold">Chamber & Party Caucus</span>
        <div className="relative h-4">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute -translate-x-1/2 tabular-nums"
              style={{ left: `${t}%` }}
            >
              {t}%
            </span>
          ))}
        </div>
        <span className="text-right font-sans font-semibold">Scores & Gap</span>
      </div>

      <div className="divide-y divide-[#edf1eb]">
        {chart.points.map((pt, idx) => {
          const pVal = pt.primaryValue;
          const sVal = pt.secondaryValue ?? pVal;
          const span = computeDumbbellSpan([pVal, sVal]);
          const leftPct = projectLinearPercent(span.min, 0, 100);
          const rightPct = projectLinearPercent(span.max, 0, 100);
          const isActive = hoveredIdx === idx;
          const isDimmed = hoveredIdx != null && !isActive;

          return (
            <div
              key={pt.label}
              tabIndex={0}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(idx)}
              onBlur={() => setHoveredIdx(null)}
              aria-label={`${pt.label}: ${pt.primaryLabel} vs ${pt.secondaryLabel ?? ''}, ${span.spread}-point gap`}
              className={`grid grid-cols-1 sm:grid-cols-[232px_1fr_118px] items-center gap-2 sm:gap-4 py-3.5 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? '' : 'focus-within:bg-sage-tint'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-[#1a211d] leading-snug">
                  <CivicLink
                    text={pt.label}
                    destination={pt.destination}
                    targetRecordId={pt.targetRecordId}
                    className="font-semibold"
                  />
                </div>
                {pt.meta && (
                  <div className="text-xs text-[#56685d]">{pt.meta}</div>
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
                <span
                  title={pt.primaryLabel}
                  className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 top-1/2 rounded-full border-2 border-white bg-[#245c3a] shadow-xs"
                  style={{ left: `${projectLinearPercent(pVal, 0, 100)}%` }}
                />
                {pt.secondaryValue != null && (
                  <span
                    title={pt.secondaryLabel}
                    className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 top-1/2 rounded-full border-2 border-white bg-[#995e0d] shadow-xs"
                    style={{ left: `${projectLinearPercent(sVal, 0, 100)}%` }}
                  />
                )}
              </div>

              <div className="flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0 font-mono text-xs tabular-nums whitespace-nowrap">
                <div>
                  <span className="font-semibold text-[#245c3a]">{Math.round(pVal)}%</span>
                  <span className="mx-1 text-input-border">/</span>
                  <span className="font-semibold text-[#824e09]">{Math.round(sVal)}%</span>
                </div>
                <span className="text-xs text-muted">{span.spread}-pt gap</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 min-h-[44px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40]">
        {activePoint ? (
          <div>
            <span className="font-semibold text-[#1a211d]">{activePoint.label}:</span>{' '}
            <span className="font-mono text-[#245c3a] font-semibold">
              {activePoint.primaryLabel}
            </span>
            {activePoint.secondaryLabel && (
              <>
                <span className="mx-1.5 text-input-border">vs.</span>
                <span className="font-mono text-[#824e09] font-semibold">
                  {activePoint.secondaryLabel}
                </span>
              </>
            )}
            {activePoint.note && (
              <span className="ml-2 text-[#4f6055]">{activePoint.note}</span>
            )}
          </div>
        ) : (
          <span className="text-muted">
            The line shows the difference in percentage points between the two group averages.
          </span>
        )}
      </div>
    </div>
  );
}
