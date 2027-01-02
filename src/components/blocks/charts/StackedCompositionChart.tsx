import { useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ComparisonChartSection } from '../../../types/visualizations';
import { computeStackedCompositionLayout } from '../../../utils/comparisonChartGeometry';
import { CivicLink } from '../../CivicLink';
import {
  ChartFrame,
  handleChartItemKeyDown,
  isInteractiveChild,
} from '../../ui/ChartFrame';

export interface StackedCompositionChartProps {
  chart: ComparisonChartSection;
}

export function StackedCompositionChart({ chart }: StackedCompositionChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const rows = useMemo(
    () => computeStackedCompositionLayout(chart.points),
    [chart.points]
  );
  const safeIdx =
    selectedIdx !== null && selectedIdx < chart.points.length ? selectedIdx : null;
  const activePoint = safeIdx !== null ? chart.points[safeIdx] ?? null : null;

  const toggleIdx = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const hasSecondary = Boolean(chart.secondarySeriesName || chart.points.some((p) => p.secondaryLabel));
  const hasCallout = chart.points.some((p) => Boolean(p.callout));
  const tableHeaders = [
    'Record',
    chart.primarySeriesName || 'Primary',
    ...(hasSecondary ? [chart.secondarySeriesName || 'Secondary'] : []),
    ...(hasCallout ? ['Total'] : []),
  ];
  const numericOnly = (raw: string | undefined): string =>
    (raw ?? '—').replace(/\s*(?:Part D|Medicaid|combined|spending|revenue|expenses|firm income)$/i, '').trim() || '—';
  const tableRows = chart.points.map((pt) => ({
    label: pt.label,
    values: [
      numericOnly(pt.primaryLabel),
      ...(hasSecondary ? [numericOnly(pt.secondaryLabel)] : []),
      ...(hasCallout ? [numericOnly(pt.callout)] : []),
    ],
  }));

  const inspector = activePoint ? (
    <div className="font-sans text-xs text-ink-secondary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <span className="font-semibold text-ink">{activePoint.label}</span>
          {activePoint.meta && (
            <span className="ml-1.5 text-ink-muted">· {activePoint.meta}</span>
          )}
        </div>
        <div className="flex flex-wrap items-baseline gap-2.5 font-mono tabular-nums">
          <span className="text-link">{activePoint.primaryLabel}</span>
          {activePoint.secondaryLabel && (
            <span className="text-warn-ink">{activePoint.secondaryLabel}</span>
          )}
          {activePoint.callout && (
            <span className="font-semibold text-ink">{activePoint.callout}</span>
          )}
        </div>
      </div>
      {activePoint.note && (
        <div className="mt-1 text-ink-secondary">{activePoint.note}</div>
      )}
    </div>
  ) : null;

  return (
    <ChartFrame
      ariaLabel={`${chart.title} stacked composition chart`}
      chartVariant="stacked-composition"
      scrollBox={false}
      inspector={inspector}
      inspectorOpen={activePoint !== null}
      onCloseInspector={() => setSelectedIdx(null)}
      tableHeaders={tableHeaders}
      tableRows={tableRows}
    >
      <div className="space-y-3">
        {rows.map(({ pt, idx, barWidthPct, pShare, sShare }) => {
          const isActive = safeIdx === idx;

          return (
            <div
              key={`${pt.label}-${idx}`}
              onClick={(e) => {
                if (isInteractiveChild(e.target)) return;
                toggleIdx(idx);
              }}
              className={`rounded-md p-2 transition-colors ${
                isActive ? 'bg-subtle ring-1 ring-accent/40' : 'hover:bg-subtle'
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

              <button
                type="button"
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                data-chart-item-idx={idx}
                aria-pressed={isActive}
                aria-label={`${pt.label}: ${pt.callout ?? ''} (${pt.primaryLabel}${pt.secondaryLabel ? `, ${pt.secondaryLabel}` : ''})`}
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
                className="mt-1 flex min-h-11 sm:min-h-6 w-full items-center rounded-sm py-1.5 cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <span className="block h-3 w-full overflow-hidden rounded-sm bg-subtle border border-line-subtle">
                  <span
                    className="flex h-full overflow-hidden rounded-sm"
                    style={{ width: `${barWidthPct}%` }}
                  >
                    {pShare > 0 && (
                      <span
                        className="block h-full bg-chart-1"
                        style={{ width: `${pShare}%` }}
                      />
                    )}
                    {sShare > 0 && (
                      <span
                        className="block h-full bg-chart-2"
                        style={{ width: `${sShare}%` }}
                      />
                    )}
                  </span>
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </ChartFrame>
  );
}

