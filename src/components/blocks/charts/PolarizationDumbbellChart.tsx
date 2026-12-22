import { useRef, useState } from 'react';
import type { ComparisonChartSection, ComparisonPoint } from '../../../types/visualizations';
import { computeDumbbellSpan, projectLinearPercent } from '../../../utils/chartMath';
import { CivicLink } from '../../CivicLink';
import {
  ChartFrame,
  handleChartItemKeyDown,
  isInteractiveChild,
} from '../../ui/ChartFrame';
import { phoneTicks, ScaleAxisLabels, ScaleTrack, type ScaleDot } from './ScaleTrack';

export interface PolarizationDumbbellChartProps {
  chart: ComparisonChartSection;
}

const TICKS = [0, 25, 50, 75, 100].map((pct) => ({ pct, label: `${pct}%` }));

/** The gap needs both scores; with one missing there is no gap to state. */
function describePair(pt: ComparisonPoint) {
  const hasSecond = pt.secondaryValue != null;
  const values = hasSecond ? [pt.primaryValue, pt.secondaryValue!] : [pt.primaryValue];
  const span = computeDumbbellSpan(values);
  return {
    span,
    firstText: `${Math.round(pt.primaryValue)}%`,
    secondText: hasSecond ? `${Math.round(pt.secondaryValue!)}%` : 'N/A',
    gapText: hasSecond ? `${span.spread}-point gap` : 'Gap not available',
  };
}

export function PolarizationDumbbellChart({ chart }: PolarizationDumbbellChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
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
    const { span, secondText } = describePair(pt);
    return {
      label: pt.label,
      values: [
        pt.primaryLabel,
        pt.secondaryValue != null ? pt.secondaryLabel ?? secondText : 'N/A',
        pt.secondaryValue != null ? `${span.spread} pts` : 'N/A',
      ],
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
      <div className="hidden sm:grid sm:grid-cols-12 items-center gap-4 px-2 pb-2 border-b border-line text-xs text-ink-muted">
        <span className="sm:col-span-4 font-sans font-semibold text-ink-secondary">
          Chamber and party caucus
        </span>
        <ScaleAxisLabels ticks={TICKS} className="sm:col-span-5" />
        <span className="sm:col-span-3 text-right font-sans font-semibold text-ink-secondary">
          Scores and gap
        </span>
      </div>

      <div className="divide-y divide-line-subtle">
        {chart.points.map((pt, idx) => {
          const { span, firstText, secondText, gapText } = describePair(pt);
          const dots: ScaleDot[] = [
            {
              key: 'first',
              pct: projectLinearPercent(pt.primaryValue, 0, 100),
              color: 'var(--color-chart-1)',
            },
          ];
          if (pt.secondaryValue != null) {
            dots.push({
              key: 'second',
              pct: projectLinearPercent(pt.secondaryValue, 0, 100),
              color: 'var(--color-chart-2)',
              raised: Math.abs(pt.secondaryValue - pt.primaryValue) <= 2,
            });
          }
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
                  aria-label={`${pt.label}: ${pt.primaryLabel} vs ${pt.secondaryValue != null ? pt.secondaryLabel ?? secondText : 'no second score'}, ${gapText}`}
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
                  <ScaleTrack
                    ticks={TICKS}
                    spanStart={projectLinearPercent(span.min, 0, 100)}
                    spanEnd={projectLinearPercent(span.max, 0, 100)}
                    dots={dots}
                    isActive={isActive}
                  />
                </button>
                <ScaleAxisLabels ticks={phoneTicks(TICKS)} className="sm:hidden" />
              </div>

              <div className="sm:col-span-3 flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0 font-mono text-xs tabular-nums whitespace-nowrap">
                <div>
                  <span className="font-semibold text-link">{firstText}</span>
                  <span className="mx-1 text-ink-muted">/</span>
                  <span className="font-semibold text-warn-ink">{secondText}</span>
                </div>
                <span className="text-ink-muted">{gapText}</span>
              </div>
            </div>
          );
        })}
      </div>
    </ChartFrame>
  );
}

