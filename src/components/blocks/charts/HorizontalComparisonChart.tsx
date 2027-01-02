import { useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ExplorerRequest } from '../../../types/navigation';
import type { ComparisonChartSection, ComparisonPoint } from '../../../types/visualizations';
import { CivicLink } from '../../CivicLink';
import { Button } from '../../ui/Button';
import {
  ChartFrame,
  handleChartItemKeyDown,
  isInteractiveChild,
} from '../../ui/ChartFrame';
import { computeBarDomain, NegativeBarNote, SignedBar } from './SignedBar';

/**
 * `tableFilter` is the exact explorer filter that lists the records behind a bar.
 * It must come from the server: a bar's label is display text, not a search term.
 */
export type FilterableComparisonPoint = ComparisonPoint & {
  tableFilter?: Partial<ExplorerRequest>;
};

export interface HorizontalComparisonChartProps {
  chart: ComparisonChartSection;
  onExploreFilter?: (filter: Partial<ExplorerRequest>) => void;
}

export function HorizontalComparisonChart({
  chart,
  onExploreFilter,
}: HorizontalComparisonChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const points: FilterableComparisonPoint[] = chart.points;
  const domain = computeBarDomain(points.flatMap((p) => [p.primaryValue, p.secondaryValue]));

  const safeIdx =
    selectedIdx !== null && selectedIdx < chart.points.length ? selectedIdx : null;
  const activePoint = safeIdx !== null ? chart.points[safeIdx] ?? null : null;

  const toggleIdx = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const hasSecondary = Boolean(chart.secondarySeriesName || chart.points.some((p) => p.secondaryLabel));
  const tableHeaders = [
    'Category',
    chart.primarySeriesName || 'Value',
    ...(hasSecondary ? [chart.secondarySeriesName || 'Comparison'] : []),
  ];
  const stripUnitSuffix = (raw: string) =>
    raw.replace(/\s+(?:in-house expenses|outside firm income|firm income|spending|expenses|revenue|combined|Part D|Medicaid)$/i, '');
  const tableRows = chart.points.map((pt) => ({
    label: pt.label,
    values: [
      stripUnitSuffix(pt.primaryLabel),
      ...(hasSecondary ? [stripUnitSuffix(pt.secondaryLabel ?? '—')] : []),
    ],
  }));

  const inspector = activePoint ? (
    <div className="font-sans text-xs text-ink-secondary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <span className="font-semibold text-ink">{activePoint.label}</span>
          {activePoint.meta && (
            <span className="ml-1.5 text-ink-muted">· {activePoint.meta}</span>
          )}
        </div>
        <div className="flex flex-wrap items-baseline gap-3 font-mono tabular-nums">
          <span className="font-semibold text-link">{activePoint.primaryLabel}</span>
          {activePoint.secondaryLabel && (
            <span className="font-semibold text-info-ink">{activePoint.secondaryLabel}</span>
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
      ariaLabel={`${chart.title} horizontal bar chart`}
      chartVariant={chart.variant ?? 'horizontal'}
      scrollBox={false}
      inspector={inspector}
      inspectorOpen={activePoint !== null}
      onCloseInspector={() => setSelectedIdx(null)}
      tableHeaders={tableHeaders}
      tableRows={tableRows}
    >
      <NegativeBarNote domain={domain} />
      <div className="space-y-3">
        {points.map((pt, index) => {
          const { tableFilter } = pt;
          const isActive = safeIdx === index;

          return (
            <div
              key={`${pt.label}-${index}`}
              onClick={(e) => {
                if (isInteractiveChild(e.target)) return;
                toggleIdx(index);
              }}
              className={`space-y-1.5 rounded-md p-2 transition-colors ${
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
                  {onExploreFilter && tableFilter && (
                    <Button
                      variant="ghost"
                      size="compact"
                      aria-label={`Filter table to ${pt.label}`}
                      onClick={() => onExploreFilter(tableFilter)}
                    >
                      Filter table
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap items-baseline gap-3 font-mono text-xs tabular-nums">
                  <span className="font-semibold text-link">{pt.primaryLabel}</span>
                  {pt.secondaryLabel && (
                    <span className="font-semibold text-info-ink">{pt.secondaryLabel}</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                data-chart-item-idx={index}
                aria-pressed={isActive}
                aria-label={`${pt.label}: ${pt.primaryLabel}${pt.secondaryLabel ? `, ${pt.secondaryLabel}` : ''}`}
                onClick={() => toggleIdx(index)}
                onKeyDown={(e) =>
                  handleChartItemKeyDown({
                    e,
                    idx: index,
                    count: chart.points.length,
                    itemRefs,
                    onSelect: setSelectedIdx,
                    onToggle: toggleIdx,
                  })
                }
                className="flex min-h-11 sm:min-h-6 w-full flex-col justify-center space-y-1 rounded-sm py-1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <SignedBar
                  value={pt.primaryValue}
                  domain={domain}
                  color="var(--color-chart-1)"
                  height={10}
                  className="block h-2.5 w-full"
                />
                {pt.secondaryValue != null && (
                  <SignedBar
                    value={pt.secondaryValue}
                    domain={domain}
                    color="var(--color-chart-2)"
                    height={10}
                    className="block h-2.5 w-full"
                  />
                )}
              </button>

              {pt.note && <div className="font-sans text-xs text-ink-muted">{pt.note}</div>}
            </div>
          );
        })}
      </div>
    </ChartFrame>
  );
}

