import { useMemo, useState } from 'react';
import type { BubblePoint } from '../../../types/visualizations';
import { computeBubbleScatterLayout } from '../../../utils/tableVisualizerGeometry';
import { CivicLink } from '../../CivicLink';
import { ChartFrame } from '../../ui/ChartFrame';

export interface BubbleScatterVisualProps {
  xAxisLabel: string;
  yAxisLabel: string;
  sizeNote: string;
  xUnit: 'count' | 'usd';
  yUnit: 'usd' | 'count';
  quadrantLabels?: { topLeft: string; bottomRight: string };
  legend: { key: string; label: string; color: string }[];
  points: BubblePoint[];
}

function renderBubbleDetailBar(activePoint: BubblePoint | null) {
  if (!activePoint) {
    return (
      <div className="text-xs text-ink-muted">
        Select any point to inspect manufacturer, total public spending, patient count, and average annual cost per patient.
      </div>
    );
  }

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-ink-secondary">
      <div className="min-w-0">
        <div className="font-semibold text-ink">
          <CivicLink
            text={activePoint.label}
            destination={activePoint.destination}
            className="font-semibold"
          />
          {activePoint.sublabel && (
            <span className="ml-1.5 font-normal text-ink-secondary">
              ·{' '}
              <CivicLink
                text={activePoint.sublabel}
                destination={activePoint.sublabelDestination}
                colKey="manufacturer"
              />
            </span>
          )}
        </div>
        <div className="mt-0.5 text-ink-muted">
          {activePoint.detail ?? activePoint.groupLabel}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
        <span className="font-mono tabular-nums font-semibold text-link">
          {activePoint.sizeLabel}
        </span>
        <span className="text-ink-secondary">
          <span className="font-mono tabular-nums">{activePoint.xLabel}</span> patients
        </span>
        <span className="font-mono tabular-nums font-semibold text-warn-ink">
          {activePoint.yLabel}
        </span>
      </div>
    </div>
  );
}

export function BubbleScatterVisual({
  xAxisLabel,
  yAxisLabel,
  sizeNote,
  xUnit,
  yUnit,
  quadrantLabels,
  legend,
  points,
}: BubbleScatterVisualProps) {
  const [activeId, setActiveId] = useState<string | null>(() => points[0]?.id ?? null);

  const layout = useMemo(
    () => computeBubbleScatterLayout(points, xUnit, yUnit),
    [points, xUnit, yUnit]
  );
  const { width, height, padL, padT, plotW, plotH, xTicks, yTicks, plotted } = layout;

  const activePoint =
    points.find((p) => p.id === activeId) ?? points[0] ?? null;

  const tableHeaders = ['Item', 'Group', xAxisLabel, yAxisLabel, 'Total'];
  const tableRows = points.map((p) => ({
    label: p.label,
    values: [p.groupLabel, p.xLabel, p.yLabel, p.sizeLabel],
  }));

  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
        <div className="flex flex-wrap items-center gap-4">
          {legend.map((l) => (
            <span key={l.key} className="inline-flex items-center gap-1.5">
              <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
                <circle cx="5" cy="5" r="4" fill={l.color} />
              </svg>
              <span>{l.label}</span>
            </span>
          ))}
        </div>
        <span className="text-xs text-ink-muted">{sizeNote}</span>
      </div>

      <ChartFrame
        ariaLabel={`Bubble scatter plot comparing ${xAxisLabel} and ${yAxisLabel}`}
        inspector={renderBubbleDetailBar(activePoint)}
        tableHeaders={tableHeaders}
        tableRows={tableRows}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full block min-w-160"
          role="group"
          aria-label={`Bubble scatter plot comparing ${xAxisLabel} and ${yAxisLabel}`}
        >
          <line
            x1={padL + plotW / 2}
            y1={padT}
            x2={padL + plotW / 2}
            y2={padT + plotH}
            stroke="var(--color-chart-grid)"
            strokeDasharray="4 4"
          />
          <line
            x1={padL}
            y1={padT + plotH / 2}
            x2={padL + plotW}
            y2={padT + plotH / 2}
            stroke="var(--color-chart-grid)"
            strokeDasharray="4 4"
          />

          {quadrantLabels && (
            <>
              <text
                x={padL + 8}
                y={padT - 8}
                fontSize="12"
                fill="var(--color-ink-muted)"
                className="font-sans"
              >
                {quadrantLabels.topLeft}
              </text>
              <text
                x={padL + plotW - 4}
                y={padT - 8}
                textAnchor="end"
                fontSize="12"
                fill="var(--color-ink-muted)"
                className="font-sans"
              >
                {quadrantLabels.bottomRight}
              </text>
            </>
          )}

          {yTicks.map((t) => (
            <g key={`y-${t.value}`}>
              <line x1={padL} y1={t.y} x2={padL + plotW} y2={t.y} stroke="var(--color-chart-grid)" />
              <text
                x={padL - 10}
                y={t.y + 4}
                textAnchor="end"
                fontSize="12"
                fill="var(--color-ink-muted)"
                className="font-mono"
              >
                {t.label}
              </text>
            </g>
          ))}

          {xTicks.map((t) => (
            <g key={`x-${t.value}`}>
              <line x1={t.x} y1={padT} x2={t.x} y2={padT + plotH} stroke="var(--color-chart-grid)" />
              <text
                x={t.x}
                y={padT + plotH + 18}
                textAnchor="middle"
                fontSize="12"
                fill="var(--color-ink-muted)"
                className="font-mono"
              >
                {t.label}
              </text>
            </g>
          ))}

          <line
            x1={padL}
            y1={padT + plotH}
            x2={padL + plotW}
            y2={padT + plotH}
            stroke="var(--color-chart-axis)"
          />
          <line
            x1={padL}
            y1={padT}
            x2={padL}
            y2={padT + plotH}
            stroke="var(--color-chart-axis)"
          />

          <text
            x={padL + plotW / 2}
            y={height - 10}
            textAnchor="middle"
            fontSize="12"
            fontWeight="600"
            fill="var(--color-ink-secondary)"
          >
            {xAxisLabel}
          </text>
          <text
            x={16}
            y={padT + plotH / 2}
            textAnchor="middle"
            fontSize="12"
            fontWeight="600"
            fill="var(--color-ink-secondary)"
            transform={`rotate(-90 16 ${padT + plotH / 2})`}
          >
            {yAxisLabel}
          </text>

          {plotted.map(({ pt, cx, cy, r, shortBrand, labelX, labelY, labelAnchor, needsLeader, showLabel }) => {
            const isActive = activePoint?.id === pt.id;
            return (
              <g
                key={pt.id}
                role="button"
                tabIndex={0}
                className="cursor-pointer"
                aria-label={`${pt.label} by ${pt.sublabel ?? 'manufacturer'}: ${pt.xLabel} patients, ${pt.yLabel} per patient, ${pt.sizeLabel} total`}
                onMouseEnter={() => setActiveId(pt.id)}
                onFocus={() => setActiveId(pt.id)}
                onClick={() => setActiveId(pt.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveId(pt.id);
                  }
                }}
              >
                {showLabel && needsLeader && (
                  <line
                    x1={cx}
                    y1={cy}
                    x2={labelX}
                    y2={labelY - 4}
                    stroke="var(--color-chart-axis)"
                    strokeWidth="1"
                    strokeDasharray="2 2"
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={Math.max(46, r)}
                  fill="transparent"
                  pointerEvents="none"
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={isActive ? r + 2.5 : r}
                  fill={pt.color}
                  fillOpacity={isActive ? 0.9 : 0.72}
                  stroke={isActive ? 'var(--color-ink)' : pt.color}
                  strokeWidth={isActive ? 2 : 1.5}
                />
                {showLabel && (
                  <text
                    x={labelX}
                    y={labelY}
                    textAnchor={labelAnchor}
                    fontSize="12"
                    fontWeight={isActive ? '700' : '600'}
                    fill="var(--color-ink)"
                  >
                    {shortBrand}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </ChartFrame>
    </div>
  );
}
