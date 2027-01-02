import { Fragment, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { RankedBarItem } from '../../../types/visualizations';
import { CivicLink } from '../../CivicLink';
import {
  ChartFrame,
  handleChartItemKeyDown,
  isInteractiveChild,
} from '../../ui/ChartFrame';
import { FilterChip } from '../../ui/FilterChip';
import { computeBarDomain, NegativeBarNote, SignedBar } from '../charts/SignedBar';
import { TitleText } from '../../ui/TitleText';

export interface RankedBarMatrix {
  labels: string[];
  cells: (number | null)[][];
  caption: string;
  note?: string;
}

export interface RankedBarVisualProps {
  title?: string;
  legend?: { label: string; color: string }[];
  items: RankedBarItem[];
  fullBar?: number;
  dividerAfterIndex?: number;
  dividerLabel?: string;
  matrix?: RankedBarMatrix;
}

function matrixCellClass(value: number | null, isDiagonal: boolean): string {
  if (isDiagonal) return 'bg-subtle text-ink-muted';
  if (value == null) return 'bg-paper text-ink-muted';
  if (value >= 80) return 'bg-accent text-inverse font-semibold';
  if (value >= 60) return 'bg-tint text-ink font-semibold';
  if (value >= 40) return 'bg-subtle text-ink';
  return 'bg-warn-bg text-warn-ink';
}

export function RankedBarVisual({
  title,
  legend,
  items,
  fullBar,
  dividerAfterIndex,
  dividerLabel,
  matrix,
}: RankedBarVisualProps) {
  const [viewMode, setViewMode] = useState<'bars' | 'matrix'>('bars');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const domain = computeBarDomain([...items.map((i) => i.value), fullBar]);
  const safeIdx =
    selectedIdx !== null && selectedIdx < items.length ? selectedIdx : null;
  const activeItem = safeIdx !== null ? items[safeIdx] ?? null : null;

  const toggleIdx = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const hasMeta = items.some((i) => Boolean(i.meta));
  const tableHeaders = ['Item', 'Value', ...(hasMeta ? ['Context'] : [])];
  const tableRows = items.map((item) => ({
    label: item.label,
    values: [item.valueLabel, ...(hasMeta ? [item.meta ?? '—'] : [])],
  }));

  const inspector = activeItem ? (
    <div className="text-xs text-ink-secondary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <span className="font-semibold text-ink">{activeItem.label}</span>
          {activeItem.sublabel && (
            <span className="ml-1.5 text-ink-muted">· {activeItem.sublabel}</span>
          )}
        </div>
        <span className="font-mono font-semibold tabular-nums text-ink">
          {activeItem.valueLabel}
          {activeItem.meta ? ` · ${activeItem.meta}` : ''}
        </span>
      </div>
      {activeItem.detail && (
        <div className="mt-1 text-ink-secondary">{activeItem.detail}</div>
      )}
    </div>
  ) : null;

  return (
    <div className="mt-4">
      {matrix && (
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="View format">
          <FilterChip label="Top and bottom pairs" selected={viewMode === 'bars'} onClick={() => setViewMode('bars')} />
          <FilterChip label={`${matrix.labels.length}×${matrix.labels.length} matrix`} selected={viewMode === 'matrix'} onClick={() => setViewMode('matrix')} />
        </div>
      )}
      {legend && legend.length > 0 && viewMode === 'bars' && (
        <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
          {legend.map((l) => (
            <span key={l.label} className="inline-flex items-center gap-1.5">
              <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
                <rect width="10" height="10" rx="2" fill={l.color} />
              </svg>
              <span>{l.label}</span>
            </span>
          ))}
        </div>
      )}

      {matrix && viewMode === 'matrix' ? (
        <div className="space-y-2" data-agreement-matrix="true">
          <div className="overflow-x-auto rounded-lg border border-line bg-card">
            <table className="w-full border-collapse text-center text-xs font-sans tabular-nums">
              <caption className="sr-only">{matrix.caption}</caption>
              <thead className="bg-subtle border-b border-line">
                <tr>
                  <th scope="col" className="px-2 py-2 text-left font-semibold text-ink-secondary sticky left-0 bg-subtle">
                    Justice
                  </th>
                  {matrix.labels.map((name) => (
                    <th key={name} scope="col" className="px-2 py-2 font-semibold text-ink-secondary whitespace-nowrap">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {matrix.labels.map((rowName, rIdx) => (
                  <tr key={rowName}>
                    <th scope="row" className="px-2 py-2 text-left font-semibold text-ink whitespace-nowrap sticky left-0 bg-card border-r border-line-subtle">
                      {rowName}
                    </th>
                    {matrix.cells[rIdx].map((val, cIdx) => {
                      const isDiag = rIdx === cIdx;
                      return (
                        <td
                          key={`${rowName}-${matrix.labels[cIdx]}`}
                          className={`px-2 py-2 whitespace-nowrap border-r border-line-subtle last:border-r-0 ${matrixCellClass(val, isDiag)}`}
                          aria-label={
                            isDiag
                              ? `${rowName} self`
                              : `${rowName} and ${matrix.labels[cIdx]}: ${val == null ? 'fewer than 10 shared split cases' : `${val}%`}`
                          }
                        >
                          {isDiag ? '—' : val == null ? 'n/a' : `${val}%`}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {matrix.note && <p className="text-xs text-ink-secondary">{matrix.note}</p>}
        </div>
      ) : (
      <ChartFrame
        ariaLabel={title ? `${title} — ranked horizontal bar chart` : 'Ranked horizontal bar chart'}
        chartVariant="ranked-bars"
        scrollBox={false}
        inspector={inspector}
        inspectorOpen={activeItem !== null}
        onCloseInspector={() => setSelectedIdx(null)}
        tableHeaders={tableHeaders}
        tableRows={tableRows}
      >
        <NegativeBarNote domain={domain} />
        <div className="space-y-3">
          {items.map((item, idx) => {
            const isActive = safeIdx === idx;

            return (
              <Fragment key={item.id}>
              <div
                onClick={(e) => {
                  if (isInteractiveChild(e.target)) return;
                  toggleIdx(idx);
                }}
                className={`rounded-md py-1.5 px-2 transition-colors ${
                  isActive ? 'bg-subtle ring-1 ring-accent/40' : 'hover:bg-subtle'
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                    <CivicLink
                      text={item.label}
                      destination={item.destination}
                      targetRecordId={item.targetRecordId}
                      className="inline-flex items-center gap-1 font-semibold"
                    >
                      <span><TitleText text={item.label} /></span>
                      {item.targetRecordId && (
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                    </CivicLink>
                    {item.sublabel && (
                      <span className="text-xs text-ink-muted">· {item.sublabel}</span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-2.5 text-xs shrink-0">
                    {item.meta && <span className="text-ink-muted">{item.meta}</span>}
                    <span className="font-mono font-semibold tabular-nums text-ink">
                      {item.valueLabel}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  data-chart-item-idx={idx}
                  aria-pressed={isActive}
                  aria-label={`${item.label}: ${item.valueLabel}${item.sublabel ? `, ${item.sublabel}` : ''}`}
                  onClick={() => toggleIdx(idx)}
                  onKeyDown={(e) =>
                    handleChartItemKeyDown({
                      e,
                      idx,
                      count: items.length,
                      itemRefs,
                      onSelect: setSelectedIdx,
                      onToggle: toggleIdx,
                    })
                  }
                  className="mt-1 flex min-h-11 sm:min-h-6 w-full items-center rounded-sm py-1.5 cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <SignedBar
                    value={item.value}
                    domain={domain}
                    color={item.color ?? 'var(--color-chart-1)'}
                    height={10}
                    className="h-2.5 w-full block"
                  />
                </button>
              </div>
              {dividerAfterIndex === idx && dividerLabel && (
                <div
                  data-ranked-divider="true"
                  className="flex items-center gap-3 py-1 text-xs font-medium text-ink-muted"
                >
                  <span className="h-px flex-1 border-t border-dashed border-line" aria-hidden="true" />
                  <span>{dividerLabel}</span>
                  <span className="h-px flex-1 border-t border-dashed border-line" aria-hidden="true" />
                </div>
              )}
              </Fragment>
            );
          })}
        </div>
      </ChartFrame>
      )}
    </div>
  );
}

