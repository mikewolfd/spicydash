import type { ComparisonPoint } from '../../../types/visualizations';
import type { ExplorerRequest } from '../../../types/navigation';

export function GaoBacklogChart({ points, onExploreFilter }: {
  points: ComparisonPoint[];
  onExploreFilter?: (filter: Partial<ExplorerRequest>) => void;
}) {
  const max = Math.max(1, ...points.map((p) => p.primaryValue));
  return (
    <div className="mt-4 space-y-4 text-sm">
      {[true, false].map((congress) => {
        const rows = points.filter((p) => p.backlog?.congress === congress);
        if (!rows.length) return null;
        return (
          <div key={String(congress)} className={congress ? '' : 'border-t-2 border-ink pt-3'}>
            <h3 className="font-semibold">{congress ? 'Matters for Congressional Consideration' : 'Executive agencies'}</h3>
            {rows.map(({ label, backlog, primaryValue, primaryLabel, tableFilter }) => {
              if (!backlog) return null;
              return (
                <div key={label} className="grid grid-cols-2 gap-x-5 gap-y-1 border-b border-line-subtle py-3 sm:grid-cols-3 sm:items-center">
                  <div className="col-span-2 min-w-0 sm:col-span-1">
                    {onExploreFilter && tableFilter ? (
                      <button type="button" className="min-h-11 text-left text-link underline sm:min-h-6"
                        onClick={() => onExploreFilter(tableFilter)}>{label}</button>
                    ) : label}
                    <p className="text-xs text-ink-muted">{backlog.open} open{backlog.dated !== backlog.open && `, ${backlog.dated} dated`}</p>
                  </div>
                  <div>
                    <span className="tabular-nums">Median {primaryLabel}</span>
                    <div className="relative mx-1.5 my-2 h-px bg-line-strong">
                      <span className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-lg bg-ink"
                        style={{ left: `${100 * primaryValue / max}%` }} />
                    </div>
                  </div>
                  <div>
                    <span className="tabular-nums">{backlog.olderShare.toFixed(1)}% over 5 years</span>
                    <div className="mt-1.5 h-2 bg-subtle"><div className="h-full bg-chart-1" style={{ width: `${backlog.olderShare}%` }} /></div>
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
