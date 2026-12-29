import type { ComparisonPoint } from '../../../types/visualizations';
import type { ExplorerRequest } from '../../../types/navigation';

export function GaoBacklogChart({ points, onExploreFilter }: {
  points: ComparisonPoint[];
  onExploreFilter?: (filter: Partial<ExplorerRequest>) => void;
}) {
  const max = Math.max(0, ...points.map((p) => p.primaryValue));
  const maxLabel = points.find(p => p.primaryValue === max)?.primaryLabel;
  return (
    <div className="mt-4 space-y-4 text-sm">
      <p className="text-ink-secondary">
        An open recommendation is one the Government Accountability Office (GAO) is still following up on.
        Undated items count toward the open total. Only dated items count toward median age and the share over five years.
      </p>
      {[true, false].map((congress) => {
        const rows = points.filter((p) => p.backlog?.congress === congress);
        if (!rows.length) return null;
        return (
          <div key={String(congress)} className={congress ? '' : 'border-t-2 border-ink pt-3'}>
            <h3 className="font-semibold">{congress ? 'Recommendations for Congress' : 'Executive agencies'}</h3>
            {rows.map(({ label, backlog, primaryValue, primaryLabel, tableFilter }) => {
              if (!backlog) return null;
              return (
                <div key={label} className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-2 border-b border-line-subtle py-3 sm:items-center">
                  <div className="min-w-0 min-[420px]:col-span-2 sm:col-span-1">
                    {onExploreFilter && tableFilter ? (
                      <button type="button" className="min-h-11 text-left text-link underline sm:min-h-6"
                        onClick={() => onExploreFilter(tableFilter)}>{label}</button>
                    ) : label}
                    <p className="text-xs text-ink-muted">{backlog.open} open{backlog.dated !== backlog.open && `, ${backlog.dated} dated`}</p>
                  </div>
                  <div>
                    <span className="tabular-nums">Median {primaryLabel}</span>
                    <div aria-hidden="true">
                      <div className="relative mx-1.5 my-2 h-px bg-line-strong">
                        <span className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-md bg-ink"
                          style={{ left: `${max ? 100 * primaryValue / max : 0}%` }} />
                      </div>
                      <div className="flex justify-between text-xs text-ink-secondary"><span>0</span><span>{maxLabel}</span></div>
                    </div>
                  </div>
                  <div>
                    <span className="tabular-nums">{backlog.olderShare.toFixed(1)}% over 5 years</span>
                    <div aria-hidden="true" className="mt-1.5 h-2 bg-subtle ring-1 ring-line outline-1 outline-line-strong">
                      <div className="h-full bg-chart-1" style={{ width: `${backlog.olderShare}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
