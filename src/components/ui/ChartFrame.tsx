import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MutableRefObject, ReactNode } from 'react';
import { ArrowRight, Table, X } from 'lucide-react';
import { Button } from './Button';
import { GlossaryText } from './TermDef';

export interface ChartDataTableRow {
  label: string;
  values: string[];
}

export function isInteractiveChild(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('a[href], button'));
}

export function handleChartItemKeyDown(params: {
  e: ReactKeyboardEvent;
  idx: number;
  count: number;
  itemRefs: MutableRefObject<Array<HTMLElement | SVGElement | null>>;
  onSelect: (nextIdx: number | null) => void;
  onToggle: (idx: number) => void;
}): void {
  const { e, idx, count, itemRefs, onSelect, onToggle } = params;
  if (count <= 0) return;

  if (e.key === 'Escape') {
    e.preventDefault();
    onSelect(null);
    return;
  }
  if (e.key === 'Enter' || e.key === ' ') {
    if (isInteractiveChild(e.target)) return;
    e.preventDefault();
    onToggle(idx);
    return;
  }

  let nextIdx: number | null = null;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    nextIdx = (idx + 1) % count;
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    nextIdx = (idx - 1 + count) % count;
  } else if (e.key === 'Home') {
    nextIdx = 0;
  } else if (e.key === 'End') {
    nextIdx = count - 1;
  }

  if (nextIdx !== null) {
    e.preventDefault();
    onSelect(nextIdx);
    itemRefs.current[nextIdx]?.focus();
  }
}

export interface ChartFrameProps {
  ariaLabel: string;
  chartVariant?: string;
  scrollBox?: boolean;
  children: ReactNode;
  inspector?: ReactNode;
  inspectorOpen?: boolean;
  onCloseInspector?: () => void;
  tableHeaders?: string[];
  tableRows?: ChartDataTableRow[];
  className?: string;
}

export function ChartFrame({
  ariaLabel,
  chartVariant,
  scrollBox = true,
  children,
  inspector,
  inspectorOpen = false,
  onCloseInspector,
  tableHeaders,
  tableRows,
  className = '',
}: ChartFrameProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [showDataTable, setShowDataTable] = useState(false);

  const updateScrollState = useCallback(() => {
    if (!scrollBox) {
      setCanScrollRight(false);
      return;
    }
    const el = scrollRef.current;
    if (!el) return;
    const remaining = el.scrollWidth - el.clientWidth - el.scrollLeft;
    setCanScrollRight(remaining > 6);
  }, [scrollBox]);

  useEffect(() => {
    window.addEventListener('resize', updateScrollState);
    return () => window.removeEventListener('resize', updateScrollState);
  }, [updateScrollState]);

  // The scroll box keeps its own size when its content grows, so watch the content.
  useEffect(() => {
    updateScrollState();
    const box = scrollRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateScrollState);
    observer.observe(box);
    for (const child of box.children) observer.observe(child);
    return () => observer.disconnect();
  }, [children, updateScrollState]);

  const hasTable = Boolean(
    tableHeaders && tableHeaders.length > 0 && tableRows && tableRows.length > 0
  );

  return (
    <div
      className={`mt-4 space-y-3 ${className}`.trim()}
      data-chart-frame="true"
      data-chart-variant={chartVariant}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && inspectorOpen && onCloseInspector) {
          e.preventDefault();
          onCloseInspector();
        }
      }}
    >
      {scrollBox ? (
        <div
          ref={scrollRef}
          onScroll={updateScrollState}
          role="region"
          aria-label={ariaLabel}
          tabIndex={0}
          className={`w-full overflow-x-auto ${
            canScrollRight ? 'border-r-2 border-r-line-strong' : ''
          }`}
        >
          {children}
        </div>
      ) : (
        <div role="region" aria-label={ariaLabel}>
          {children}
        </div>
      )}

      {inspector && (
        <div
          role={inspectorOpen ? 'status' : undefined}
          aria-live={inspectorOpen ? 'polite' : undefined}
          data-chart-readout={inspectorOpen ? 'open' : 'closed'}
          className={`rounded-md border px-3.5 py-2.5 text-sm text-ink-secondary overflow-hidden ${
            inspectorOpen
              ? 'border-accent/40 bg-subtle text-ink'
              : 'border-line-subtle bg-paper'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 break-words">{inspector}</div>
            {inspectorOpen && onCloseInspector && (
              <button
                type="button"
                onClick={onCloseInspector}
                aria-label="Close chart readout"
                className="shrink-0 inline-flex min-h-11 min-w-11 sm:min-h-6 sm:min-w-6 items-center justify-center rounded-sm px-1.5 py-1 text-xs font-medium text-ink-muted hover:text-ink hover:bg-card focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {(hasTable || scrollBox) && (
        <div>
          <div className="flex items-center justify-between gap-2 min-h-8">
            {hasTable ? (
              <Button
                variant="ghost"
                size="compact"
                aria-expanded={showDataTable}
                onClick={() => setShowDataTable((open) => !open)}
              >
                <Table className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{showDataTable ? 'Hide chart data table' : 'View chart data table'}</span>
              </Button>
            ) : (
              <span />
            )}
            {scrollBox && (
              <span
                aria-hidden="true"
                className={`inline-flex items-center gap-1 text-xs font-medium text-ink-secondary whitespace-nowrap ${
                  canScrollRight ? 'visible' : 'invisible'
                }`}
              >
                <span>Scroll chart</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </span>
            )}
          </div>
          {showDataTable && tableHeaders && tableRows && (
            <div
              data-chart-data-table="true"
              className="mt-2 overflow-x-auto rounded-lg border border-line bg-card"
            >
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-subtle border-b border-line">
                  <tr>
                    {tableHeaders.map((header, idx) => (
                      <th
                        key={`${header}-${idx}`}
                        scope="col"
                        className={`px-3 py-2 text-xs font-semibold text-ink-secondary whitespace-nowrap ${
                          idx > 0 ? 'text-right' : ''
                        }`}
                      >
                        <GlossaryText text={header} as="label" />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {tableRows.map((row, rowIdx) => (
                    <tr key={`${row.label}-${rowIdx}`} className="hover:bg-subtle">
                      <th
                        scope="row"
                        className="px-3 py-2 font-sans text-sm font-medium text-ink whitespace-nowrap"
                      >
                        <GlossaryText text={row.label} />
                      </th>
                      {row.values.map((val, idx) => (
                        <td
                          key={`${row.label}-${rowIdx}-${idx}`}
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

