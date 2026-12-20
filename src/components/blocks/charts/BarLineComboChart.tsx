import { useMemo, useState } from 'react';
import { useCivicNavigation } from '../../../context/CivicNavigationContext';
import type {
  ComparisonChartSection,
  ComparisonPoint,
} from '../../../types/visualizations';
import {
  computeBarLineComboLayout,
  extractShortBarValue,
} from '../../../utils/comparisonChartGeometry';

export interface BarLineComboChartProps {
  chart: ComparisonChartSection;
  onOpenRecordId?: (recordId: string) => void;
}

function renderBarLineInspector(
  activePoint: ComparisonPoint | null,
  lineColor: string
) {
  return (
    <div className="mt-3 min-h-[54px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2.5 text-xs text-[#3a4a40] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      {activePoint ? (
        <>
          <div>
            <span className="font-semibold text-[#1a211d]">{activePoint.label}</span>
            {activePoint.meta && (
              <span className="ml-2 font-mono text-muted">{activePoint.meta}</span>
            )}
            {activePoint.note && (
              <div className="mt-0.5 text-[#4f6055]">{activePoint.note}</div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums whitespace-nowrap shrink-0">
            <span className="font-semibold text-[#245c3a]">{activePoint.primaryLabel}</span>
            {activePoint.secondaryLabel && (
              <span className="font-semibold text-[#824e09]">{activePoint.secondaryLabel}</span>
            )}
            {activePoint.lineLabel && (
              <span className="font-semibold" style={{ color: lineColor }}>
                {activePoint.lineLabel}
              </span>
            )}
          </div>
        </>
      ) : (
        <div className="text-muted">
          Hover over a year or focus it with the keyboard to see spending by category, revenue and the deficit.
        </div>
      )}
    </div>
  );
}

function renderBarLineTrendOverlay(params: {
  linePath: string;
  lineColor: string;
  plotted: ReturnType<typeof computeBarLineComboLayout>['plotted'];
  hoveredIdx: number | null;
}) {
  const { linePath, lineColor, plotted, hoveredIdx } = params;
  return (
    <g className="pointer-events-none">
      <path
        d={linePath}
        fill="none"
        stroke="#fcfcf7"
        strokeWidth={5.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={linePath}
        fill="none"
        stroke={lineColor}
        strokeWidth={2.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {plotted.map(({ pt, idx, cx, lY, lineLabelAbove }) => {
        if (lY == null) return null;
        const isActive = hoveredIdx === idx;
        const labelY = lineLabelAbove ? lY - 12 : lY + 18;
        return (
          <g key={`node-${pt.label}`}>
            <circle
              cx={cx}
              cy={lY}
              r={isActive ? 6.5 : 5}
              fill="#ffffff"
              stroke={lineColor}
              strokeWidth={2.5}
            />
            {pt.lineLabel && (
              <text
                x={cx}
                y={labelY}
                textAnchor="middle"
                fontSize="13"
                fontWeight="700"
                fill={lineColor}
                stroke="#fcfcf7"
                strokeWidth={4}
                paintOrder="stroke"
                className="font-mono"
              >
                {pt.lineLabel}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

export function BarLineComboChart({
  chart,
  onOpenRecordId,
}: BarLineComboChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const civicNav = useCivicNavigation();

  const layout = useMemo(() => computeBarLineComboLayout(chart), [chart]);
  const {
    width,
    height,
    padL,
    padT,
    padB,
    plotW,
    plotH,
    slotW,
    barW,
    useRightAxis,
    hasLine,
    lineColor,
    leftTicks,
    rightTicks,
    plotted,
    linePath,
  } = layout;

  const activePoint: ComparisonPoint | null =
    hoveredIdx != null ? chart.points[hoveredIdx] ?? null : null;

  const activatePoint = (pt: ComparisonPoint, idx: number) => {
    if (pt.destination && pt.destination.kind !== 'none') {
      civicNav?.navigateToDestination(pt.destination);
    } else if (pt.targetRecordId && onOpenRecordId) {
      onOpenRecordId(pt.targetRecordId);
    } else {
      setHoveredIdx((cur) => (cur === idx ? null : idx));
    }
  };

  return (
    <div className="mt-4">
      <div
        role="region"
        aria-label="Scrollable chart"
        tabIndex={0}
        className="w-full overflow-x-auto rounded-lg border border-[#edf1eb] bg-[#fcfcf7] p-2 sm:p-3"
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block h-auto w-full min-w-[43.75rem]"
          role="group"
          aria-label={`${chart.title} vertical bar and trend line chart`}
        >
          {leftTicks.map((tick) => (
            <g key={`ly-${tick.value}`}>
              <line
                x1={padL}
                y1={tick.y}
                x2={padL + plotW}
                y2={tick.y}
                stroke={tick.value === 0 ? '#bbcaba' : '#e5ebe2'}
                strokeDasharray={tick.value === 0 ? undefined : '4 4'}
              />
              <text
                x={padL - 10}
                y={tick.y + 4}
                textAnchor="end"
                fontSize="13"
                fill="var(--color-muted)"
                className="font-mono"
              >
                {tick.label}
              </text>
            </g>
          ))}

          {useRightAxis &&
            rightTicks.map((tick) => (
              <text
                key={`ry-${tick.value}`}
                x={padL + plotW + 10}
                y={tick.y + 4}
                textAnchor="start"
                fontSize="13"
                fill={lineColor}
                className="font-mono"
              >
                {tick.label}
              </text>
            ))}

          {plotted.map(({ pt, idx, cx, pX, pY, pH, sX, sY, sH, hasSecondary }) => {
            const isActive = hoveredIdx === idx;
            return (
              <g
                key={pt.label}
                role="button"
                tabIndex={0}
                aria-label={`${pt.label}: ${pt.primaryLabel}${pt.secondaryLabel ? `, ${pt.secondaryLabel}` : ''}${pt.lineLabel ? `, ${pt.lineLabel}` : ''}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(idx)}
                onBlur={() => setHoveredIdx(null)}
                onClick={() => activatePoint(pt, idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    activatePoint(pt, idx);
                  }
                }}
                style={{ transition: 'opacity 150ms ease', cursor: 'pointer' }}
              >
                <rect
                  x={cx - slotW * 0.46}
                  y={padT - 8}
                  width={slotW * 0.92}
                  height={plotH + padB}
                  rx={6}
                  fill={isActive ? '#edf3eb' : 'transparent'}
                  fillOpacity={isActive ? 0.55 : 0}
                />

                <rect
                  x={pX}
                  y={pY}
                  width={barW}
                  height={pH}
                  rx={3}
                  fill={isActive ? '#1b472c' : '#245c3a'}
                />
                <text
                  x={pX + barW / 2}
                  y={pY - 6}
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight="600"
                  fill="#245c3a"
                  className="font-mono"
                >
                  {extractShortBarValue(pt.primaryLabel)}
                </text>

                {hasSecondary && pt.secondaryLabel && (
                  <>
                    <rect
                      x={sX}
                      y={sY}
                      width={barW}
                      height={sH}
                      rx={3}
                      fill={isActive ? '#76480a' : '#995e0d'}
                    />
                    <text
                      x={sX + barW / 2}
                      y={sY - 6}
                      textAnchor="middle"
                      fontSize="13"
                      fontWeight="600"
                      fill="#824e09"
                      className="font-mono"
                    >
                      {extractShortBarValue(pt.secondaryLabel)}
                    </text>
                  </>
                )}

                <text
                  x={cx}
                  y={padT + plotH + 20}
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight="600"
                  fill={isActive ? '#245c3a' : '#1a211d'}
                >
                  {pt.label}
                </text>
                {pt.callout && (
                  <text
                    x={cx}
                    y={padT + plotH + 36}
                    textAnchor="middle"
                    fontSize="13"
                    fill="#56685d"
                    className="font-mono"
                  >
                    {pt.callout}
                  </text>
                )}
              </g>
            );
          })}

          {hasLine &&
            linePath &&
            renderBarLineTrendOverlay({
              linePath,
              lineColor,
              plotted,
              hoveredIdx,
            })}
        </svg>
      </div>

      {renderBarLineInspector(activePoint, lineColor)}
    </div>
  );
}
