import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ComparisonChartSection } from '../../../types/visualizations';
import { computeBenchmarkBarLayout } from '../../../utils/comparisonChartGeometry';
import { CivicLink } from '../../CivicLink';

export interface BenchmarkBarChartProps {
  chart: ComparisonChartSection;
}

export function BenchmarkBarChart({ chart }: BenchmarkBarChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const { benchmark, benchmarkPct, ticks, rows } = useMemo(
    () => computeBenchmarkBarLayout(chart),
    [chart]
  );
  const safeIdx = selectedIdx < chart.points.length ? selectedIdx : 0;
  const activePoint = chart.points[safeIdx] ?? null;

  return (
    <div className="mt-4">
      <div className="hidden sm:grid sm:grid-cols-12 items-end gap-4 pb-2 border-b border-line text-xs font-mono text-ink-muted">
        <span className="sm:col-span-3 font-sans font-semibold text-ink-secondary">Agency</span>
        <div className="sm:col-span-6 relative h-8">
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
            className="absolute top-0 -translate-x-1/2 font-sans text-xs font-semibold text-err-ink whitespace-nowrap"
            style={{ left: `${benchmarkPct}%` }}
          >
            {benchmark}d reference
          </span>
        </div>
        <span className="sm:col-span-3 text-right font-sans font-semibold text-ink-secondary">
          Avg. days
        </span>
      </div>

      <div className="divide-y divide-line-subtle">
        {rows.map(({ pt, idx, widthPct, statusColorClass, deltaText }) => {
          const isActive = safeIdx === idx;
          const isOver = pt.primaryValue > benchmark;
          const isNear = !isOver && pt.primaryValue >= benchmark * 0.78;
          const barClass = isOver
            ? 'bg-err-solid'
            : isNear
              ? 'bg-warn-line'
              : 'bg-accent';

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
              aria-label={`${pt.label}: ${pt.primaryLabel}, ${deltaText} (${benchmark}-day benchmark)`}
              className={`grid grid-cols-1 sm:grid-cols-12 items-center gap-2 sm:gap-4 py-3 px-2 rounded-md cursor-pointer transition-colors ${
                isActive ? 'bg-subtle' : 'hover:bg-subtle'
              }`}
            >
              <div className="sm:col-span-3 min-w-0">
                <div className="font-sans text-sm font-semibold text-ink truncate">
                  <CivicLink
                    text={pt.label}
                    destination={pt.destination}
                    targetRecordId={pt.targetRecordId}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    <span className="truncate">{pt.label}</span>
                    {pt.targetRecordId && (
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                  </CivicLink>
                </div>
                {pt.meta && (
                  <div className="font-sans text-xs text-ink-muted truncate">{pt.meta}</div>
                )}
              </div>

              <div className="sm:col-span-6 relative h-6 flex items-center">
                <div className="h-2.5 w-full overflow-hidden rounded-sm bg-subtle border border-line-subtle">
                  <div
                    className={`h-full rounded-sm ${barClass}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 border-l-2 border-dashed border-err-line"
                  style={{ left: `${benchmarkPct}%` }}
                />
              </div>

              <div className="sm:col-span-3 flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0 font-mono text-xs tabular-nums whitespace-nowrap">
                <span className="font-semibold text-ink">{pt.primaryLabel}</span>
                <span className={`font-medium ${statusColorClass}`}>{deltaText}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 rounded-md border border-line-subtle bg-paper px-3.5 py-2.5 font-sans text-xs text-ink-secondary">
        {activePoint ? (
          <div>
            <span className="font-semibold text-ink">{activePoint.label}</span>
            {activePoint.meta && (
              <span className="ml-2 text-ink-muted">· {activePoint.meta}</span>
            )}
            {activePoint.note && (
              <div className="mt-0.5 text-ink-secondary">{activePoint.note}</div>
            )}
          </div>
        ) : (
          <span className="text-ink-muted">
            Dashed vertical line marks the {benchmark}-day Executive Order 12866 review benchmark. Select any agency for full volume and major-rule context.
          </span>
        )}
      </div>
    </div>
  );
}
