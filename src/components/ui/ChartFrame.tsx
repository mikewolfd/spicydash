import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowRight, Table } from 'lucide-react';
import { Button } from './Button';

export interface ChartDataTableRow {
  label: string;
  values: string[];
}

export interface ChartFrameProps {
  ariaLabel: string;
  children: ReactNode;
  inspector?: ReactNode;
  tableHeaders?: string[];
  tableRows?: ChartDataTableRow[];
  className?: string;
}

export function ChartFrame({
  ariaLabel,
  children,
  inspector,
  tableHeaders,
  tableRows,
  className = '',
}: ChartFrameProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [showDataTable, setShowDataTable] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const remaining = el.scrollWidth - el.clientWidth - el.scrollLeft;
    setCanScrollRight(remaining > 6);
  }, []);

  useEffect(() => {
    updateScrollState();
    window.addEventListener('resize', updateScrollState);
    return () => window.removeEventListener('resize', updateScrollState);
  }, [updateScrollState]);

  const hasTable = Boolean(tableHeaders && tableHeaders.length > 0 && tableRows && tableRows.length > 0);

  return (
    <div className={`mt-4 space-y-3 ${className}`.trim()}>
      {canScrollRight && (
        <div
          aria-hidden="true"
          className="flex items-center justify-end gap-1.5 text-xs font-medium text-ink-secondary"
        >
          <span>Scroll chart horizontally</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0" />
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={updateScrollState}
        role="region"
        aria-label={ariaLabel}
        tabIndex={0}
        className={`w-full overflow-x-auto rounded-lg border bg-paper p-2 sm:p-3 ${
          canScrollRight
            ? 'border-line border-r-2 border-r-line-strong'
            : 'border-line'
        }`}
      >
        {children}
      </div>

      {inspector && (
        <div className="rounded-md border border-line-subtle bg-paper px-3.5 py-2.5 text-sm text-ink-secondary">
          {inspector}
        </div>
      )}

      {hasTable && (
        <div>
          <Button
            variant="ghost"
            size="compact"
            aria-expanded={showDataTable}
            onClick={() => setShowDataTable((open) => !open)}
          >
            <Table className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{showDataTable ? 'Hide chart data table' : 'View chart data table'}</span>
          </Button>
          {showDataTable && tableHeaders && tableRows && (
            <div className="mt-2 overflow-x-auto rounded-lg border border-line bg-card">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-subtle border-b border-line">
                  <tr>
                    {tableHeaders.map((header, idx) => (
                      <th
                        key={header}
                        scope="col"
                        className={`px-3 py-2 text-xs font-semibold text-ink-secondary whitespace-nowrap ${
                          idx > 0 ? 'text-right' : ''
                        }`}
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {tableRows.map((row) => (
                    <tr key={row.label} className="hover:bg-subtle">
                      <th scope="row" className="px-3 py-2 font-sans text-sm font-medium text-ink whitespace-nowrap">
                        {row.label}
                      </th>
                      {row.values.map((val, idx) => (
                        <td
                          key={`${row.label}-${idx}`}
                          className="px-3 py-2 font-mono text-sm tabular-nums text-ink text-right whitespace-nowrap"
                        >
                          {val}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
