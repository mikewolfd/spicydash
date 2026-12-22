import { useChartSelection } from '../../../hooks/useChartSelection';
import type {
  ChartExplorerFilter,
  ComparisonChartSection,
} from '../../../types/visualizations';
import { projectLinearPercent } from '../../../utils/chartMath';
import { Button } from '../../ui/Button';
import { ChartFrame } from '../../ui/ChartFrame';
import { ChartItemLink } from '../../ui/ChartItemLink';

export interface HorizontalComparisonChartProps {
  chart: ComparisonChartSection;
  onFilterSelect?: (target: ChartExplorerFilter) => void;
}

export function HorizontalComparisonChart({
  chart,
  onFilterSelect,
}: HorizontalComparisonChartProps) {
  const { activeIdx, clear, itemProps, rowProps } = useChartSelection(chart.points.length);
  const maxVal = Math.max(
    ...chart.points.flatMap((p) => [
      Math.abs(p.primaryValue),
      p.secondaryValue != null ? Math.abs(p.secondaryValue) : 0,
    ]),
    1
  );

  const activePoint = activeIdx !== null ? chart.points[activeIdx] ?? null : null;

  const hasSecondary = Boolean(chart.secondarySeriesName || chart.points.some((p) => p.secondaryLabel));
  const tableHeaders = [
    'Category',
    chart.primarySeriesName || 'Value',
    ...(hasSecondary ? [chart.secondarySeriesName || 'Comparison'] : []),
  ];
  const tableRows = chart.points.map((pt) => ({
    label: pt.label,
    values: [
      pt.primaryLabel,
      ...(hasSecondary ? [pt.secondaryLabel ?? '—'] : []),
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
            <span className="font-semibold text-warn-ink">{activePoint.secondaryLabel}</span>
          )}
        </div>
      </div>
      {activePoint.note && (
        <div className="mt-1 text-ink-secondary">{activePoint.note}</div>
      )}
    </div>
  ) : (
    <span className="font-sans text-xs text-ink-muted">
      Tap or press Enter on any bar to inspect exact figures, or use arrow keys to move across bars.
    </span>
  );

  return (
    <ChartFrame
      ariaLabel={`${chart.title} horizontal bar chart`}
      chartVariant={chart.variant ?? 'horizontal'}
      scrollBox={false}
      inspector={inspector}
      inspectorOpen={activePoint !== null}
      onCloseInspector={clear}
      tableHeaders={tableHeaders}
      tableRows={tableRows}
    >
      <div className="space-y-3">
        {chart.points.map((pt, index) => {
          const { explorerFilter } = pt;
          const pWidth = projectLinearPercent(Math.abs(pt.primaryValue), 0, maxVal);
          const sWidth =
            pt.secondaryValue == null
              ? null
              : projectLinearPercent(Math.abs(pt.secondaryValue), 0, maxVal);
          const isActive = activeIdx === index;

          return (
            <div
              key={`${pt.label}-${index}`}
              {...rowProps(index)}
              className={`space-y-1.5 rounded-md p-2 transition-colors ${
                isActive ? 'bg-subtle ring-1 ring-accent/40' : 'hover:bg-subtle'
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                  <ChartItemLink
                    label={pt.label}
                    destination={pt.destination}
                    targetRecordId={pt.targetRecordId}
                  />
                  {pt.meta && (
                    <span className="font-sans text-xs font-normal text-ink-muted">
                      · {pt.meta}
                    </span>
                  )}
                  {onFilterSelect && explorerFilter && (
                    <Button
                      variant="ghost"
                      size="compact"
                      aria-label={`Filter table to ${pt.label}`}
                      onClick={() => onFilterSelect(explorerFilter)}
                    >
                      Filter table
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap items-baseline gap-3 font-mono text-xs tabular-nums">
                  <span className="font-semibold text-link">{pt.primaryLabel}</span>
                  {pt.secondaryLabel && (
                    <span className="font-semibold text-warn-ink">{pt.secondaryLabel}</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                {...itemProps(index)}
                aria-label={`${pt.label}: ${pt.primaryLabel}${pt.secondaryLabel ? `, ${pt.secondaryLabel}` : ''}`}
                className="flex min-h-11 sm:min-h-6 w-full flex-col justify-center space-y-1 rounded-sm py-1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <span className="block h-2.5 w-full overflow-hidden rounded-sm bg-subtle">
                  <span
                    className="block h-full rounded-sm bg-accent"
                    style={{ width: `${pWidth}%` }}
                  />
                </span>
                {sWidth != null && (
                  <span className="block h-2.5 w-full overflow-hidden rounded-sm bg-subtle">
                    <span
                      className="block h-full rounded-sm bg-warn-line"
                      style={{ width: `${sWidth}%` }}
                    />
                  </span>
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

