import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ComparisonChartSection } from '../../../types/visualizations';
import { computeStackedCompositionLayout } from '../../../utils/comparisonChartGeometry';
import { CivicLink } from '../../CivicLink';

export interface StackedCompositionChartProps {
  chart: ComparisonChartSection;
}

export function StackedCompositionChart({ chart }: StackedCompositionChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const rows = useMemo(
    () => computeStackedCompositionLayout(chart.points),
    [chart.points]
  );
  const safeIdx = selectedIdx < chart.points.length ? selectedIdx : 0;
  const activePoint = chart.points[safeIdx] ?? null;

  return (
    <div className="mt-4 space-y-3">
      {rows.map(({ pt, idx, barWidthPct, pShare, sShare }) => {
        const isActive = safeIdx === idx;

        return (
          <div
            key={pt.label}
            role="button"
            tabIndex={0}
            onMouseEnter={() => setSelectedIdx(idx)}
            onFocus={() => setSelectedIdx(idx)}
            onClick={() => setSelectedIdx(idx)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setSelectedIdx(idx);
              }
            }}
            aria-label={`${pt.label}: ${pt.callout ?? ''} (${pt.primaryLabel}${pt.secondaryLabel ? `, ${pt.secondaryLabel}` : ''})`}
            className={`rounded-md p-2 cursor-pointer transition-colors ${
              isActive ? 'bg-subtle' : 'hover:bg-subtle'
            }`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                <CivicLink
                  text={pt.label}
                  destination={pt.destination}
                  targetRecordId={pt.targetRecordId}
                  className="inline-flex items-center gap-1 font-semibold"
                >
                  <span>{pt.label}</span>
                  {pt.targetRecordId && (
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                </CivicLink>
                {pt.meta && (
                  <span className="font-sans text-xs font-normal text-ink-muted">
                    · {pt.meta}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-baseline gap-2.5 font-mono text-xs tabular-nums">
                <span className="text-link">{pt.primaryLabel}</span>
                {pt.secondaryLabel && (
                  <span className="text-warn-ink">{pt.secondaryLabel}</span>
                )}
                {pt.callout && (
                  <span className="font-semibold text-ink">{pt.callout}</span>
                )}
              </div>
            </div>

            <div className="mt-1.5 h-3 w-full overflow-hidden rounded-sm bg-subtle border border-line-subtle">
              <div
                className="flex h-full overflow-hidden rounded-sm"
                style={{ width: `${barWidthPct}%` }}
              >
                {pShare > 0 && (
                  <div
                    className="h-full bg-accent"
                    style={{ width: `${pShare}%` }}
                  />
                )}
                {sShare > 0 && (
                  <div
                    className="h-full bg-warn-line"
                    style={{ width: `${sShare}%` }}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })}

      <div className="mt-4 rounded-md border border-line-subtle bg-paper px-3.5 py-2.5 font-sans text-xs text-ink-secondary">
        {activePoint ? (
          <div>
            <span className="font-semibold text-ink">{activePoint.label}</span>
            {activePoint.meta && (
              <span className="ml-1.5 text-ink-muted">· {activePoint.meta}</span>
            )}
            {activePoint.note && (
              <div className="mt-0.5 text-ink-secondary">{activePoint.note}</div>
            )}
          </div>
        ) : (
          <span className="text-ink-muted">
            Bar length shows combined total while segments show the share of each channel. Select any row for full context.
          </span>
        )}
      </div>
    </div>
  );
}
