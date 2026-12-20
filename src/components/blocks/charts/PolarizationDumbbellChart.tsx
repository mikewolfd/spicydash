import { useRef, useState } from 'react';
import type { ComparisonChartSection } from '../../../types/visualizations';
import { computeDumbbellSpan, projectLinearPercent } from '../../../utils/chartMath';
import { CivicLink } from '../../CivicLink';
import {
  ChartFrame,
  handleChartItemKeyDown,
  isInteractiveChild,
} from '../../ui/ChartFrame';

export interface PolarizationDumbbellChartProps {
  chart: ComparisonChartSection;
}

export function PolarizationDumbbellChart({ chart }: PolarizationDumbbellChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const ticks = [0, 25, 50, 75, 100];
  const safeIdx =
    selectedIdx !== null && selectedIdx < chart.points.length ? selectedIdx : null;
  const activePoint = safeIdx !== null ? chart.points[safeIdx] ?? null : null;

  const toggleIdx = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const tableHeaders = [
    'Chamber and caucus',
    chart.primarySeriesName || 'Group A',
    ...(chart.secondarySeriesName ? [chart.secondarySeriesName] : ['Group B']),
    'Gap',
  ];
  const tableRows = chart.points.map((pt) => {
    const pVal = pt.primaryValue;
    const sVal = pt.secondaryValue ?? pVal;
    const span = computeDumbbellSpan([pVal, sVal]);
    return {
      label: pt.label,
      values: [pt.primaryLabel, pt.secondaryLabel ?? `${Math.round(sVal)}%`, `${span.spread} pts`],
    };
  });

  const inspector = activePoint ? (
    <div className="font-sans text-xs text-ink-secondary">
      <span className="font-semibold text-ink">{activePoint.label}:</span>{' '}
      <span className="font-mono text-link font-semibold">
        {activePoint.primaryLabel}
      </span>
      {activePoint.secondaryLabel && (
        <>
          <span className="mx-1.5 text-ink-muted">vs.</span>
          <span className="font-mono text-warn-ink font-semibold">
            {activePoint.secondaryLabel}
          </span>
        </>
      )}
      {activePoint.note && (
        <span className="ml-2 text-ink-secondary">{activePoint.note}</span>
      )}
    </div>
  ) : (
    <span className="font-sans text-xs text-ink-muted">
      Tap or press Enter on any row to inspect group scores and gaps, or use arrow keys to move across rows.
    </span>
  );

  return (
    <ChartFrame
      ariaLabel={`${chart.title} polarization dumbbell chart`}
      chartVariant="polarization-dumbbell"
      scrollBox={false}
      inspector={inspector}
      inspectorOpen={activePoint !== null}
      onCloseInspector={() => setSelectedIdx(null)}
      tableHeaders={tableHeaders}
      tableRows={tableRows}
    >
      <div className="hidden sm:grid sm:grid-cols-12 items-center gap-4 pb-2 border-b border-line text-xs font-mono text-ink-muted">
        <span className="sm:col-span-4 font-sans font-semibold text-ink-secondary">
          Chamber and party caucus
        </span>
        <div className="sm:col-span-5 relative h-4">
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
        <span className="sm:col-span-3 text-right font-sans font-semibold text-ink-secondary">
          Scores and gap
        </span>
      </div>

      <div className="divide-y divide-line-subtle">
        {chart.points.map((pt, idx) => {
          const pVal = pt.primaryValue;
          const sVal = pt.secondaryValue ?? pVal;
          const span = computeDumbbellSpan([pVal, sVal]);
          const leftPct = projectLinearPercent(span.min, 0, 100);
          const rightPct = projectLinearPercent(span.max, 0, 100);
          const pPct = projectLinearPercent(pVal, 0, 100);
          const sPct = projectLinearPercent(sVal, 0, 100);
          const isActive = safeIdx === idx;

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
              <div className="sm:col-span-4 min-w-0">
                <div className="font-sans text-sm font-semibold text-ink leading-snug">
                  <CivicLink
                    text={pt.label}
                    destination={pt.destination}
                    targetRecordId={pt.targetRecordId}
                    className="font-semibold"
                  />
                </div>
                {pt.meta && (
                  <div className="font-sans text-xs text-ink-muted">{pt.meta}</div>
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
                  aria-label={`${pt.label}: ${pt.primaryLabel} vs ${pt.secondaryLabel ?? ''}, ${span.spread}-point gap`}
                  onClick={() => toggleIdx(idx)}
                  onKeyDown={(e) =>
                    handleChartItemKeyDown({
                      e,
                      idx,
                      count: chart.points.length,
                      itemRefs,
                      onSelect: setSelectedIdx,
                      onToggle: toggleIdx,
                    })
                  }
                  className="flex min-h-11 sm:min-h-6 w-full items-center rounded-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <svg
                    viewBox="0 0 240 24"
                    className="block h-6 w-full"
                    aria-hidden="true"
                  >
                    {ticks.map((t) => (
                      <line
                        key={t}
                        x1={(t / 100) * 224 + 8}
                        y1={4}
                        x2={(t / 100) * 224 + 8}
                        y2={20}
                        stroke={t === 50 ? 'var(--color-chart-axis)' : 'var(--color-chart-grid)'}
                        strokeWidth={1}
                      />
                    ))}
                    <line
                      x1={8}
                      y1={12}
                      x2={232}
                      y2={12}
                      stroke="var(--color-line-subtle)"
                      strokeWidth={3}
                      strokeLinecap="round"
                    />
                    <line
                      x1={(leftPct / 100) * 224 + 8}
                      y1={12}
                      x2={(rightPct / 100) * 224 + 8}
                      y2={12}
                      stroke="var(--color-chart-axis)"
                      strokeWidth={4}
                      strokeLinecap="round"
                    />
                    <circle
                      cx={(pPct / 100) * 224 + 8}
                      cy={12}
                      r={6}
                      fill="var(--color-chart-1)"
                      stroke="var(--color-card)"
                      strokeWidth={2}
                    />
                    {pt.secondaryValue != null && (
                      <circle
                        cx={(sPct / 100) * 224 + 8}
                        cy={12}
                        r={6}
                        fill="var(--color-chart-2)"
                        stroke="var(--color-card)"
                        strokeWidth={2}
                      />
                    )}
                  </svg>
                </button>
              </div>

              <div className="sm:col-span-3 flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0 font-mono text-xs tabular-nums whitespace-nowrap">
                <div>
                  <span className="font-semibold text-link">{Math.round(pVal)}%</span>
                  <span className="mx-1 text-ink-muted">/</span>
                  <span className="font-semibold text-warn-ink">{Math.round(sVal)}%</span>
                </div>
                <span className="text-ink-muted">{span.spread}-point gap</span>
              </div>
            </div>
          );
        })}
      </div>
    </ChartFrame>
  );
}

