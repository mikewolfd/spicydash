import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ComparisonChartSection } from '../../../types/visualizations';
import { computeStackedCompositionLayout } from '../../../utils/comparisonChartGeometry';
import { CivicLink } from '../../CivicLink';

export interface StackedCompositionChartProps {
  chart: ComparisonChartSection;
}

export function StackedCompositionChart({ chart }: StackedCompositionChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const rows = useMemo(
    () => computeStackedCompositionLayout(chart.points),
    [chart.points]
  );
  const activePoint = hoveredIdx != null ? chart.points[hoveredIdx] ?? null : null;

  return (
    <div className="mt-4 space-y-3.5">
      {rows.map(({ pt, idx, barWidthPct, pShare, sShare }) => {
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
            aria-label={`${pt.label}: ${pt.callout ?? ''} (${pt.primaryLabel}${pt.secondaryLabel ? `, ${pt.secondaryLabel}` : ''})`}
            className={`rounded-md py-0.5 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
              isDimmed ? '' : 'focus-within:bg-sage-tint'
            }`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs sm:text-sm">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                <CivicLink
                  text={pt.label}
                  destination={pt.destination}
                  targetRecordId={pt.targetRecordId}
                  className="inline-flex items-center gap-1 font-semibold"
                >
                  <span>{pt.label}</span>
                  {pt.targetRecordId && (
                    <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                </CivicLink>
                {pt.meta && (
                  <span className="text-xs font-normal text-[#56685d]">· {pt.meta}</span>
                )}
              </div>

              <div className="flex flex-wrap items-baseline gap-2.5 font-mono text-xs tabular-nums">
                <span className="text-[#245c3a]">{pt.primaryLabel}</span>
                {pt.secondaryLabel && (
                  <span className="text-[#824e09]">{pt.secondaryLabel}</span>
                )}
                {pt.callout && (
                  <span className="font-semibold text-[#1a211d]">{pt.callout}</span>
                )}
              </div>
            </div>

            <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-[#edf1eb]">
              <div
                className="flex h-full overflow-hidden rounded-full"
                style={{ width: `${barWidthPct}%` }}
              >
                {pShare > 0 && (
                  <div
                    className="h-full bg-[#245c3a]"
                    style={{ width: `${pShare}%` }}
                  />
                )}
                {sShare > 0 && (
                  <div
                    className="h-full bg-[#995e0d]"
                    style={{ width: `${sShare}%` }}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })}

      <div className="mt-4 min-h-[46px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40]">
        {activePoint ? (
          <div>
            <span className="font-semibold text-[#1a211d]">{activePoint.label}</span>
            {activePoint.meta && (
              <span className="ml-1.5 text-[#56685d]">· {activePoint.meta}</span>
            )}
            {activePoint.note && (
              <div className="mt-0.5 text-[#4f6055]">{activePoint.note}</div>
            )}
          </div>
        ) : (
          <span className="text-muted">
            Bar length shows combined total while segments show the exact share of each funding channel. Hover any row for full context.
          </span>
        )}
      </div>
    </div>
  );
}
