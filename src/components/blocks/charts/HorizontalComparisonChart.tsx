import { ArrowRight } from 'lucide-react';
import type { ComparisonChartSection } from '../../../types/visualizations';
import { projectLinearPercent } from '../../../utils/chartMath';
import { CivicLink } from '../../CivicLink';
import { Button } from '../../ui/Button';

export interface HorizontalComparisonChartProps {
  chart: ComparisonChartSection;
  onFilterSelect?: (filterValue: string) => void;
}

export function HorizontalComparisonChart({
  chart,
  onFilterSelect,
}: HorizontalComparisonChartProps) {
  const maxVal = Math.max(
    ...chart.points.flatMap((p) => [
      Math.abs(p.primaryValue),
      p.secondaryValue != null ? Math.abs(p.secondaryValue) : 0,
    ]),
    1
  );

  return (
    <div className="mt-4 space-y-4">
      {chart.points.map((pt, index) => {
        const pWidth = projectLinearPercent(Math.abs(pt.primaryValue), 0, maxVal);
        const sWidth =
          pt.secondaryValue == null
            ? null
            : projectLinearPercent(Math.abs(pt.secondaryValue), 0, maxVal);

        return (
          <div key={`${pt.label}-${index}`} className="space-y-1.5">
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
                {onFilterSelect && (
                  <Button
                    variant="ghost"
                    size="compact"
                    onClick={() => onFilterSelect(pt.label)}
                  >
                    Filter table
                  </Button>
                )}
              </div>
              <div className="flex items-baseline gap-3 font-mono text-xs tabular-nums">
                <span className="font-semibold text-link">{pt.primaryLabel}</span>
                {pt.secondaryLabel && (
                  <span className="font-semibold text-warn-ink">{pt.secondaryLabel}</span>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <div className="h-2.5 w-full overflow-hidden rounded-sm bg-subtle">
                <div
                  className="h-full rounded-sm bg-accent"
                  style={{ width: `${pWidth}%` }}
                />
              </div>
              {sWidth != null && (
                <div className="h-2.5 w-full overflow-hidden rounded-sm bg-subtle">
                  <div
                    className="h-full rounded-sm bg-warn-line"
                    style={{ width: `${sWidth}%` }}
                  />
                </div>
              )}
            </div>

            {pt.note && <div className="font-sans text-xs text-ink-muted">{pt.note}</div>}
          </div>
        );
      })}
    </div>
  );
}
