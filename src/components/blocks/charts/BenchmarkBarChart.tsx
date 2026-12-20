import { useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ComparisonChartSection } from '../../../types/visualizations';
import { computeBenchmarkBarLayout } from '../../../utils/comparisonChartGeometry';
import { CivicLink } from '../../CivicLink';
import {
  ChartFrame,
  handleChartItemKeyDown,
  isInteractiveChild,
} from '../../ui/ChartFrame';

export interface BenchmarkBarChartProps {
  chart: ComparisonChartSection;
}

export function BenchmarkBarChart({ chart }: BenchmarkBarChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const { benchmark, benchmarkPct, ticks, rows } = useMemo(
    () => computeBenchmarkBarLayout(chart),
    [chart]
  );
  const safeIdx =
    selectedIdx !== null && selectedIdx < chart.points.length ? selectedIdx : null;
  const activeRow = safeIdx !== null ? rows[safeIdx] ?? null : null;

  const toggleIdx = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const tableHeaders = [
    'Agency',
    chart.primarySeriesName || 'Average days',
    `${benchmark}d benchmark delta`,
  ];
  const tableRows = rows.map(({ pt, deltaText }) => ({
    label: pt.label,
    values: [pt.primaryLabel, deltaText],
  }));

  const inspector = activeRow ? (
    <div className="font-sans text-xs text-ink-secondary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <span className="font-semibold text-ink">{activeRow.pt.label}</span>
          {activeRow.pt.meta && (
            <span className="ml-2 text-ink-muted">· {activeRow.pt.meta}</span>
          )}
        </div>
        <div className="flex flex-wrap items-baseline gap-2 font-mono tabular-nums">
          <span className="font-semibold text-ink">{activeRow.pt.primaryLabel}</span>
          <span className={`font-medium ${activeRow.statusColorClass}`}>
            {activeRow.deltaText}
          </span>
        </div>
      </div>
      {activeRow.pt.note && (
        <div className="mt-1 text-ink-secondary">{activeRow.pt.note}</div>
      )}
    </div>
  ) : (
    <span className="font-sans text-xs text-ink-muted">
      Dashed line marks the {benchmark}-day benchmark. Tap or press Enter on any agency bar to inspect details, or use arrow keys to move across bars.
    </span>
  );

  return (
    <ChartFrame
      ariaLabel={`${chart.title} benchmark chart`}
      chartVariant="benchmark-bar"
      scrollBox={false}
      inspector={inspector}
      inspectorOpen={activeRow !== null}
      onCloseInspector={() => setSelectedIdx(null)}
      tableHeaders={tableHeaders}
      tableRows={tableRows}
    >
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
          Average days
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
              key={`${pt.label}-${idx}`}
              onClick={(e) => {
                if (isInteractiveChild(e.target)) return;
                toggleIdx(idx);
              }}
              className={`grid grid-cols-1 sm:grid-cols-12 items-center gap-2 sm:gap-4 py-3 px-2 rounded-md transition-colors ${
                isActive ? 'bg-subtle ring-1 ring-accent/40' : 'hover:bg-subtle'
              }`}
            >
              <div className="sm:col-span-3 min-w-0">
                <div className="font-sans text-sm font-semibold text-ink leading-snug">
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
                </div>
                {pt.meta && (
                  <div className="font-sans text-xs text-ink-muted">{pt.meta}</div>
                )}
              </div>

              <div className="sm:col-span-6">
                <button
                  type="button"
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  data-chart-item-idx={idx}
                  aria-pressed={isActive}
                  aria-label={`${pt.label}: ${pt.primaryLabel}, ${deltaText} (${benchmark}-day benchmark)`}
                  onClick={() => toggleIdx(idx)}
                  onKeyDown={(e) =>
                    handleChartItemKeyDown({
                      e,
                      idx,
                      count: rows.length,
                      itemRefs,
                      onSelect: setSelectedIdx,
                      onToggle: toggleIdx,
                    })
                  }
                  className="relative flex min-h-11 sm:min-h-6 w-full items-center rounded-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <span className="block h-2.5 w-full overflow-hidden rounded-sm bg-subtle border border-line-subtle">
                    <span
                      className={`block h-full rounded-sm ${barClass}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 border-l-2 border-dashed border-err-line"
                    style={{ left: `${benchmarkPct}%` }}
                  />
                </button>
              </div>

              <div className="sm:col-span-3 flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0 font-mono text-xs tabular-nums whitespace-nowrap">
                <span className="font-semibold text-ink">{pt.primaryLabel}</span>
                <span className={`font-medium ${statusColorClass}`}>{deltaText}</span>
              </div>
            </div>
          );
        })}
      </div>
    </ChartFrame>
  );
}

