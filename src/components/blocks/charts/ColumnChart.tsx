import { useState } from 'react';

export interface ChartColumn {
  id: string;
  /** Short name under the column, such as a year. */
  label: string;
  value: number;
  valueLabel: string;
  /** The full reading of the column, such as "2024: 12 trips". */
  reading: string;
}

export interface ColumnChartProps {
  columns: ChartColumn[];
  ariaLabel: string;
  /** Half-width charts have room for fewer labels. */
  compact?: boolean;
  readoutTestId?: string;
}

/** Past this many, a column is too narrow to press on a phone, so a slider picks one instead. */
const MAX_PRESSABLE_COLUMNS = 12;
const PHONE_LABELED_COLUMNS = 7;
const PHONE_AXIS_LABELS = 4;

function findPeak(columns: ChartColumn[]): number {
  return columns.reduce((best, col, idx) => (col.value > columns[best].value ? idx : best), 0);
}

/** The first, the last and evenly spaced labels between them, none right next to the last. */
function showsAxisLabel(idx: number, count: number, wanted: number): boolean {
  if (count <= wanted || idx === 0 || idx === count - 1) return true;
  const step = Math.ceil(count / wanted);
  return idx % step === 0 && count - 1 - idx >= Math.ceil(step * 0.75);
}

function visibilityClass(onPhone: boolean, onDesktop: boolean): string {
  if (onPhone) return onDesktop ? '' : 'sm:invisible';
  return onDesktop ? 'invisible sm:visible' : 'invisible';
}

/** Amounts over time, oldest on the left. The last column is read out until the reader picks another. */
export function ColumnChart({ columns, ariaLabel, compact = false, readoutTestId }: ColumnChartProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  if (columns.length === 0) return null;
  const picked = columns.findIndex((c) => c.id === selectedId);
  const activeIdx = picked >= 0 ? picked : columns.length - 1;
  const max = Math.max(1, ...columns.map((c) => c.value));
  const peakIdx = findPeak(columns);
  const usesSlider = columns.length > MAX_PRESSABLE_COLUMNS;
  const labeledColumns = compact ? 10 : 20;
  const showsValue = (idx: number, limit: number, clearance: number) =>
    columns.length <= limit ||
    idx === activeIdx ||
    (idx === peakIdx && Math.abs(idx - activeIdx) >= clearance);

  return (
    <div>
      <div
        role="status"
        aria-live="polite"
        data-testid={readoutTestId}
        className="mt-3 flex flex-wrap items-baseline justify-between gap-2 rounded-md bg-subtle px-3 py-2 text-xs"
      >
        <span className="font-semibold text-ink tabular-nums">{columns[activeIdx].reading}</span>
        <span className="text-ink-secondary">
          {usesSlider ? 'Move the slider to read each bar' : 'Choose a bar to see its count'}
        </span>
      </div>
      <div
        role="group"
        aria-label={ariaLabel}
        className="mt-4 grid h-44 grid-flow-col auto-cols-fr gap-0.5 sm:gap-1.5"
      >
        {columns.map((col, idx) => {
          const isActive = idx === activeIdx;
          const pct = col.value > 0 ? Math.max(3, Math.round((col.value / max) * 100)) : 0;
          const content = (
            <>
              {/* The label's height is taken off here, so every column has the same scale and base */}
              <span className="flex w-full min-h-0 flex-1 flex-col justify-end border-b border-line-strong pt-5">
                <span className="relative mx-auto block w-full max-w-20" style={{ height: `${pct}%` }}>
                  <span
                    data-chart-value-label="true"
                    aria-hidden="true"
                    className={`absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap font-mono text-xs leading-none tabular-nums ${
                      isActive ? 'font-semibold text-ink' : 'font-medium text-ink-secondary'
                    } ${visibilityClass(
                      showsValue(idx, PHONE_LABELED_COLUMNS, 5),
                      showsValue(idx, labeledColumns, 3)
                    )}`}
                  >
                    {col.valueLabel}
                  </span>
                  <span
                    className={`block h-full w-full rounded-t-sm transition-colors ${
                      isActive ? 'bg-link' : 'bg-accent-line/50 group-hover:bg-accent-line/80'
                    }`}
                  />
                </span>
              </span>
              <span
                data-chart-axis-label="true"
                aria-hidden="true"
                className={`mt-1.5 font-mono text-xs leading-none tabular-nums whitespace-nowrap ${
                  isActive ? 'font-semibold text-ink' : 'text-ink-secondary'
                } ${visibilityClass(
                  showsAxisLabel(idx, columns.length, PHONE_AXIS_LABELS),
                  showsAxisLabel(idx, columns.length, compact ? 8 : 20)
                )}`}
              >
                {col.label}
              </span>
            </>
          );
          if (usesSlider) {
            return (
              <div
                key={col.id}
                onPointerEnter={() => setSelectedId(col.id)}
                className="group flex h-full min-w-0 flex-col items-center"
              >
                {content}
              </div>
            );
          }
          return (
            <button
              key={col.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => setSelectedId(col.id)}
              className="group flex h-full min-w-0 cursor-pointer flex-col items-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
            >
              <span className="sr-only">{col.reading}</span>
              {content}
            </button>
          );
        })}
      </div>
      {usesSlider && (
        <input
          type="range"
          min={0}
          max={columns.length - 1}
          value={activeIdx}
          onChange={(e) => setSelectedId(columns[Number(e.target.value)].id)}
          aria-label={`${ariaLabel}: pick a bar`}
          aria-valuetext={columns[activeIdx].reading}
          className="mt-1 block min-h-11 w-full cursor-pointer accent-link sm:min-h-6"
        />
      )}
    </div>
  );
}
