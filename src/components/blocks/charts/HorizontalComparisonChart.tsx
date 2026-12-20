import { ArrowRight } from 'lucide-react';
import type { ComparisonChartSection } from '../../../types/visualizations';
import { projectLinearPercent } from '../../../utils/chartMath';
import { CivicLink } from '../../CivicLink';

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
                {onFilterSelect && (
                  <button
                    type="button"
                    onClick={() => onFilterSelect(pt.label)}
                    className="text-xs font-medium text-[#245c3a] hover:underline cursor-pointer"
                  >
                    Filter table
                  </button>
                )}
              </div>
              <div className="flex items-baseline gap-3 font-mono text-xs tabular-nums">
                <span className="font-semibold text-[#245c3a]">{pt.primaryLabel}</span>
                {pt.secondaryLabel && (
                  <span className="font-semibold text-[#824e09]">{pt.secondaryLabel}</span>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                <div
                  className="h-full rounded-full bg-[#245c3a]"
                  style={{ width: `${pWidth}%` }}
                />
              </div>
              {sWidth != null && (
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                  <div
                    className="h-full rounded-full bg-[#995e0d]"
                    style={{ width: `${sWidth}%` }}
                  />
                </div>
              )}
            </div>

            {pt.note && <div className="text-xs text-muted">{pt.note}</div>}
          </div>
        );
      })}
    </div>
  );
}
