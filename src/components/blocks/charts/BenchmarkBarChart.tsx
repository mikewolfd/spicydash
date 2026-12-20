import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ComparisonChartSection } from '../../../types/visualizations';
import { computeBenchmarkBarLayout } from '../../../utils/comparisonChartGeometry';
import { CivicLink } from '../../CivicLink';

export interface BenchmarkBarChartProps {
  chart: ComparisonChartSection;
}

export function BenchmarkBarChart({ chart }: BenchmarkBarChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const { benchmark, benchmarkPct, ticks, rows } = useMemo(
    () => computeBenchmarkBarLayout(chart),
    [chart]
  );
  const activePoint = hoveredIdx != null ? chart.points[hoveredIdx] ?? null : null;

  return (
    <div className="mt-4">
      <div className="hidden sm:grid sm:grid-cols-[200px_1fr_132px] items-end gap-4 pb-2 border-b border-[#dfe5dc] text-xs font-mono text-muted">
        <span className="font-sans font-semibold">Agency</span>
        <div className="relative h-8">
          {ticks.map((t) => (
            <span
              key={t.value}
              className="absolute bottom-0 -translate-x-1/2 tabular-nums"
              style={{ left: `${t.pct}%` }}
            >
              {t.value}d
            </span>
          ))}
          <span
            className="absolute top-0 -translate-x-1/2 font-sans text-xs font-semibold text-[#b84434] whitespace-nowrap"
            style={{ left: `${benchmarkPct}%` }}
          >
            {benchmark}d reference
          </span>
        </div>
        <span className="text-right font-sans font-semibold">Avg. days</span>
      </div>

      <div className="divide-y divide-[#edf1eb]">
        {rows.map(({ pt, idx, widthPct, barColor, statusColorClass, deltaText }) => {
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
              aria-label={`${pt.label}: ${pt.primaryLabel}, ${deltaText} (${benchmark}-day benchmark)`}
              className={`grid grid-cols-1 sm:grid-cols-[200px_1fr_132px] items-center gap-2 sm:gap-4 py-3 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? '' : 'focus-within:bg-sage-tint'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-[#1a211d] truncate">
                  <CivicLink
                    text={pt.label}
                    destination={pt.destination}
                    targetRecordId={pt.targetRecordId}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    <span className="truncate">{pt.label}</span>
                    {pt.targetRecordId && (
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                  </CivicLink>
                </div>
                {pt.meta && (
                  <div className="text-xs text-[#56685d] truncate">{pt.meta}</div>
                )}
              </div>

              <div className="relative h-6 flex items-center">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${widthPct}%`, backgroundColor: barColor }}
                  />
                </div>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 border-l-2 border-dashed border-[#b84434]/75"
                  style={{ left: `${benchmarkPct}%` }}
                />
              </div>

              <div className="flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0 font-mono text-xs tabular-nums whitespace-nowrap">
                <span className="font-semibold text-[#1a211d]">{pt.primaryLabel}</span>
                <span className={`text-xs font-medium ${statusColorClass}`}>{deltaText}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 min-h-[46px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40]">
        {activePoint ? (
          <div>
            <span className="font-semibold text-[#1a211d]">{activePoint.label}</span>
            {activePoint.meta && (
              <span className="ml-2 text-[#56685d]">· {activePoint.meta}</span>
            )}
            {activePoint.note && (
              <div className="mt-0.5 text-[#4f6055]">{activePoint.note}</div>
            )}
          </div>
        ) : (
          <span className="text-muted">
            Dashed vertical line marks the {benchmark}-day Executive Order 12866 review benchmark. Hover any agency for full volume and major-rule context.
          </span>
        )}
      </div>
    </div>
  );
}
