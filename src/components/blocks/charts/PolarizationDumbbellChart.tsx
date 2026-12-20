import { useState } from 'react';
import type { ComparisonChartSection } from '../../../types/visualizations';
import { computeDumbbellSpan, projectLinearPercent } from '../../../utils/chartMath';
import { CivicLink } from '../../CivicLink';

export interface PolarizationDumbbellChartProps {
  chart: ComparisonChartSection;
}

export function PolarizationDumbbellChart({ chart }: PolarizationDumbbellChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const ticks = [0, 25, 50, 75, 100];
  const safeIdx = selectedIdx < chart.points.length ? selectedIdx : 0;
  const activePoint = chart.points[safeIdx] ?? null;

  return (
    <div className="mt-4">
      <div className="hidden sm:grid sm:grid-cols-12 items-center gap-4 pb-2 border-b border-line text-xs font-mono text-ink-muted">
        <span className="sm:col-span-4 font-sans font-semibold text-ink-secondary">
          Chamber and party caucus
        </span>
        <div className="sm:col-span-5 relative h-4">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute -translate-x-1/2 tabular-nums"
              style={{ left: `${t}%` }}
            >
              {t}%
            </span>
          ))}
        </div>
        <span className="sm:col-span-3 text-right font-sans font-semibold text-ink-secondary">
          Scores and gap
        </span>
      </div>

      <div className="divide-y divide-line-subtle">
        {chart.points.map((pt, idx) => {
          const pVal = pt.primaryValue;
          const sVal = pt.secondaryValue ?? pVal;
          const span = computeDumbbellSpan([pVal, sVal]);
          const leftPct = projectLinearPercent(span.min, 0, 100);
          const rightPct = projectLinearPercent(span.max, 0, 100);
          const pPct = projectLinearPercent(pVal, 0, 100);
          const sPct = projectLinearPercent(sVal, 0, 100);
          const isActive = safeIdx === idx;

          return (
            <div
              key={pt.label}
              role="button"
              tabIndex={0}
              onMouseEnter={() => setSelectedIdx(idx)}
              onFocus={() => setSelectedIdx(idx)}
              onClick={() => setSelectedIdx(idx)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedIdx(idx);
                }
              }}
              aria-label={`${pt.label}: ${pt.primaryLabel} vs ${pt.secondaryLabel ?? ''}, ${span.spread}-point gap`}
              className={`grid grid-cols-1 sm:grid-cols-12 items-center gap-2 sm:gap-4 py-3 px-2 rounded-md cursor-pointer transition-colors ${
                isActive ? 'bg-subtle' : 'hover:bg-subtle'
              }`}
            >
              <div className="sm:col-span-4 min-w-0">
                <div className="font-sans text-sm font-semibold text-ink leading-snug">
                  <CivicLink
                    text={pt.label}
                    destination={pt.destination}
                    targetRecordId={pt.targetRecordId}
                    className="font-semibold"
                  />
                </div>
                {pt.meta && (
                  <div className="font-sans text-xs text-ink-muted">{pt.meta}</div>
                )}
              </div>

              <div className="sm:col-span-5">
                <svg
                  viewBox="0 0 240 24"
                  className="block h-6 w-full"
                  aria-hidden="true"
                >
                  {ticks.map((t) => (
                    <line
                      key={t}
                      x1={(t / 100) * 224 + 8}
                      y1={4}
                      x2={(t / 100) * 224 + 8}
                      y2={20}
                      stroke={t === 50 ? 'var(--color-chart-axis)' : 'var(--color-chart-grid)'}
                      strokeWidth={1}
                    />
                  ))}
                  <line
                    x1={8}
                    y1={12}
                    x2={232}
                    y2={12}
                    stroke="var(--color-line-subtle)"
                    strokeWidth={3}
                    strokeLinecap="round"
                  />
                  <line
                    x1={(leftPct / 100) * 224 + 8}
                    y1={12}
                    x2={(rightPct / 100) * 224 + 8}
                    y2={12}
                    stroke="var(--color-chart-axis)"
                    strokeWidth={4}
                    strokeLinecap="round"
                  />
                  <circle
                    cx={(pPct / 100) * 224 + 8}
                    cy={12}
                    r={6}
                    fill="var(--color-chart-1)"
                    stroke="var(--color-card)"
                    strokeWidth={2}
                  />
                  {pt.secondaryValue != null && (
                    <circle
                      cx={(sPct / 100) * 224 + 8}
                      cy={12}
                      r={6}
                      fill="var(--color-chart-2)"
                      stroke="var(--color-card)"
                      strokeWidth={2}
                    />
                  )}
                </svg>
              </div>

              <div className="sm:col-span-3 flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0 font-mono text-xs tabular-nums whitespace-nowrap">
                <div>
                  <span className="font-semibold text-link">{Math.round(pVal)}%</span>
                  <span className="mx-1 text-ink-muted">/</span>
                  <span className="font-semibold text-warn-ink">{Math.round(sVal)}%</span>
                </div>
                <span className="text-ink-muted">{span.spread}-point gap</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 rounded-md border border-line-subtle bg-paper px-3.5 py-2.5 font-sans text-xs text-ink-secondary">
        {activePoint ? (
          <div>
            <span className="font-semibold text-ink">{activePoint.label}:</span>{' '}
            <span className="font-mono text-link font-semibold">
              {activePoint.primaryLabel}
            </span>
            {activePoint.secondaryLabel && (
              <>
                <span className="mx-1.5 text-ink-muted">vs.</span>
                <span className="font-mono text-warn-ink font-semibold">
                  {activePoint.secondaryLabel}
                </span>
              </>
            )}
            {activePoint.note && (
              <span className="ml-2 text-ink-secondary">{activePoint.note}</span>
            )}
          </div>
        ) : (
          <span className="text-ink-muted">
            The connecting line shows the percentage-point gap between the two group averages.
          </span>
        )}
      </div>
    </div>
  );
}
