import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useCivicNavigation } from '../../../context/CivicNavigationContext';
import type {
  ComparisonChartSection,
  ComparisonPoint,
} from '../../../types/visualizations';
import {
  computeBarLineComboLayout,
  extractShortBarValue,
} from '../../../utils/comparisonChartGeometry';
import { ChartFrame, handleChartItemKeyDown } from '../../ui/ChartFrame';

export interface BarLineComboChartProps {
  chart: ComparisonChartSection;
  onOpenRecordId?: (recordId: string) => void;
}

function renderBarLineInspector(params: {
  activePoint: ComparisonPoint | null;
  onOpenPoint?: (pt: ComparisonPoint) => void;
}) {
  const { activePoint, onOpenPoint } = params;
  if (!activePoint) return null;
  const canOpen =
    Boolean(activePoint.destination && activePoint.destination.kind !== 'none') ||
    Boolean(activePoint.targetRecordId);
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div className="min-w-0">
        <span className="font-sans font-semibold text-ink">{activePoint.label}</span>
        {activePoint.meta && (
          <span className="ml-2 font-sans text-xs text-ink-muted">{activePoint.meta}</span>
        )}
        {activePoint.note && (
          <div className="mt-0.5 font-sans text-xs text-ink-secondary">{activePoint.note}</div>
        )}
        {canOpen && onOpenPoint && (
          <button
            type="button"
            onClick={() => onOpenPoint(activePoint)}
            className="mt-1 inline-flex items-center gap-1 font-sans text-xs font-medium text-link hover:underline"
          >
            <span>Open record</span>
            <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tabular-nums">
        <span className="font-semibold text-link">{activePoint.primaryLabel}</span>
        {activePoint.secondaryLabel && (
          <span className="font-semibold text-info-ink">{activePoint.secondaryLabel}</span>
        )}
        {activePoint.lineLabel && (
          <span className="font-semibold text-err-ink">{activePoint.lineLabel}</span>
        )}
      </div>
    </div>
  );
}

function renderBarLineTrendOverlay(params: {
  linePath: string;
  lineColor: string;
  plotted: ReturnType<typeof computeBarLineComboLayout>['plotted'];
  selectedIdx: number | null;
}) {
  const { linePath, lineColor, plotted, selectedIdx } = params;
  return (
    <g className="pointer-events-none">
      <path
        d={linePath}
        fill="none"
        stroke="var(--color-paper)"
        strokeWidth={5.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={linePath}
        fill="none"
        stroke={lineColor}
        strokeWidth={2.5}
        strokeDasharray="6 3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {plotted.map(({ pt, idx, cx, lY, lineLabelY, showLineLabel }) => {
        if (lY == null) return null;
        const isActive = selectedIdx === idx;
        return (
          <g key={`node-${pt.label}-${idx}`}>
            <circle
              cx={cx}
              cy={lY}
              r={isActive ? 6 : 4.5}
              fill="var(--color-card)"
              stroke={lineColor}
              strokeWidth={2.5}
            />
            {showLineLabel && pt.lineLabel && lineLabelY != null && (
              <text
                x={cx}
                y={lineLabelY}
                textAnchor="middle"
                fontSize="12"
                fontWeight="700"
                fill={lineColor}
                stroke="var(--color-paper)"
                strokeWidth={4}
                paintOrder="stroke"
                className="font-mono"
                data-line-label={pt.label}
              >
                {extractShortBarValue(pt.lineLabel)}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

function renderBarLineAxes(layout: ReturnType<typeof computeBarLineComboLayout>) {
  const { padL, plotW, useRightAxis, leftTicks, rightTicks, lineColor } = layout;
  return (
    <>
      {leftTicks.map((tick) => (
        <g key={`ly-${tick.label}`}>
          <line
            x1={padL}
            y1={tick.y}
            x2={padL + plotW}
            y2={tick.y}
            stroke={tick.value === 0 ? 'var(--color-chart-axis)' : 'var(--color-chart-grid)'}
            strokeDasharray={tick.value === 0 ? undefined : '4 4'}
          />
          <text
            x={padL - 10}
            y={tick.y + 4}
            textAnchor="end"
            fontSize="12"
            fill="var(--color-ink-muted)"
            className="font-mono"
          >
            {tick.label}
          </text>
        </g>
      ))}
      {useRightAxis &&
        rightTicks.map((tick) => (
          <text
            key={`ry-${tick.label}`}
            x={padL + plotW + 10}
            y={tick.y + 4}
            textAnchor="start"
            fontSize="12"
            fill={lineColor}
            className="font-mono"
          >
            {tick.label}
          </text>
        ))}
    </>
  );
}

function HatchPatterns({ primaryId, secondaryId }: { primaryId: string; secondaryId: string }) {
  return (
    <defs>
      <pattern id={primaryId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" fill="var(--color-chart-1)" fillOpacity="0.28" />
        <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-chart-1)" strokeWidth="2.5" />
      </pattern>
      <pattern id={secondaryId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" fill="var(--color-chart-2)" fillOpacity="0.28" />
        <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-chart-2)" strokeWidth="2.5" />
      </pattern>
    </defs>
  );
}

function buildBarLineTableRows(chart: ComparisonChartSection) {
  const clean = (raw: string | undefined) =>
    (raw ?? '—').replace(/\s*(?:spending|revenue|deficit|surplus)$/i, '').trim() || '—';
  return chart.points.map((pt) => ({
    label: pt.label,
    values: [
      clean(pt.primaryLabel),
      ...(chart.secondarySeriesName ? [clean(pt.secondaryLabel)] : []),
      ...(chart.lineSeriesName ? [clean(pt.lineLabel)] : []),
    ],
  }));
}

function BarLineLabels({
  plotted,
  barW,
  padT,
  plotH,
  safeIdx,
}: {
  plotted: ReturnType<typeof computeBarLineComboLayout>['plotted'];
  barW: number;
  padT: number;
  plotH: number;
  safeIdx: number | null;
}) {
  return (
    <g aria-hidden="true" className="pointer-events-none">
      {plotted.map(
        ({
          pt, idx, cx, pX, pY, sX, sY, hasSecondary,
          showPrimaryLabel, showSecondaryLabel, showXLabel, showCallout, shortXLabel, cleanCallout,
        }) => {
          const isActive = safeIdx === idx;
          return (
            <g key={`lbl-${pt.label}-${idx}`}>
              {showPrimaryLabel && (
                <text x={pX + barW / 2} y={pY - 7} textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--color-chart-1)" className="font-mono">
                  {extractShortBarValue(pt.primaryLabel)}
                </text>
              )}
              {hasSecondary && pt.secondaryLabel && showSecondaryLabel && (
                <text x={sX + barW / 2} y={sY - 7} textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--color-chart-2)" className="font-mono">
                  {extractShortBarValue(pt.secondaryLabel)}
                </text>
              )}
              {showXLabel && (
                <text x={cx} y={padT + plotH + 20} textAnchor="middle" fontSize="12" fontWeight="600" fill={isActive ? 'var(--color-link)' : 'var(--color-ink)'} className="font-mono" data-axis-label="x">
                  {shortXLabel}
                </text>
              )}
              {showCallout && cleanCallout && (
                <text x={cx} y={padT + plotH + 38} textAnchor="middle" fontSize="12" fill="var(--color-ink-muted)" className="font-mono">
                  {cleanCallout}
                </text>
              )}
            </g>
          );
        }
      )}
    </g>
  );
}

export function BarLineComboChart({
  chart,
  onOpenRecordId,
}: BarLineComboChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<SVGGElement | null>>([]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const patternPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const hatchPrimaryId = `${patternPrefix}-hatch-1`;
  const hatchSecondaryId = `${patternPrefix}-hatch-2`;
  const civicNav = useCivicNavigation();

  const layout = useMemo(() => computeBarLineComboLayout(chart), [chart]);
  const fitsWithoutScroll = chart.points.length <= 6;

  // On narrow screens, initialize wide time-series charts scrolled right so the latest years appear first.
  useEffect(() => {
    if (fitsWithoutScroll) return;
    const region = svgRef.current?.closest('[role="region"]');
    if (region instanceof HTMLElement && region.scrollWidth > region.clientWidth) {
      region.scrollLeft = region.scrollWidth;
    }
  }, [fitsWithoutScroll, chart.id, chart.points.length]);
  const {
    width,
    height,
    padT,
    padB,
    plotH,
    slotW,
    barW,
    hasLine,
    lineColor,
    plotted,
    linePath,
  } = layout;

  const safeIdx =
    selectedIdx !== null && selectedIdx < chart.points.length ? selectedIdx : null;
  const activePoint: ComparisonPoint | null =
    safeIdx !== null ? chart.points[safeIdx] ?? null : null;

  const togglePoint = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const openPointRecord = (pt: ComparisonPoint) => {
    if (pt.destination && pt.destination.kind !== 'none') {
      civicNav?.navigateToDestination(pt.destination);
    } else if (pt.targetRecordId && onOpenRecordId) {
      onOpenRecordId(pt.targetRecordId);
    }
  };

  const tableHeaders = [
    'Period',
    chart.primarySeriesName,
    ...(chart.secondarySeriesName ? [chart.secondarySeriesName] : []),
    ...(chart.lineSeriesName ? [chart.lineSeriesName] : []),
  ];
  const tableRows = buildBarLineTableRows(chart);

  return (
    <ChartFrame
      ariaLabel={`${chart.title} chart`}
      chartVariant={chart.variant ?? 'bar-line-combo'}
      scrollBox={!fitsWithoutScroll}
      inspector={renderBarLineInspector({
        activePoint,
        onOpenPoint: openPointRecord,
      })}
      inspectorOpen={activePoint !== null}
      onCloseInspector={() => setSelectedIdx(null)}
      tableHeaders={tableHeaders}
      tableRows={tableRows}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className={fitsWithoutScroll ? 'block h-auto w-full' : 'block h-auto w-full min-w-160'}
        role="group"
        aria-label={`${chart.title} vertical bar and trend line chart`}
      >
        <HatchPatterns primaryId={hatchPrimaryId} secondaryId={hatchSecondaryId} />
        {renderBarLineAxes(layout)}

        {plotted.map(
          ({
            pt,
            idx,
            cx,
            pX,
            pY,
            pH,
            sX,
            sY,
            sH,
            hasSecondary,
          }) => {
            const isActive = safeIdx === idx;
            return (
              <g
                key={`${pt.label}-${idx}`}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                role="button"
                tabIndex={0}
                data-chart-item-idx={idx}
                aria-pressed={isActive}
                aria-label={`${pt.label}: ${pt.primaryLabel}${pt.secondaryLabel ? `, ${pt.secondaryLabel}` : ''}${pt.lineLabel ? `, ${pt.lineLabel}` : ''}`}
                onClick={() => togglePoint(idx)}
                onKeyDown={(e) =>
                  handleChartItemKeyDown({
                    e,
                    idx,
                    count: plotted.length,
                    itemRefs,
                    onSelect: setSelectedIdx,
                    onToggle: togglePoint,
                  })
                }
                className="cursor-pointer focus:outline-none"
              >
                <rect
                  x={cx - slotW * 0.46}
                  y={padT - 8}
                  width={slotW * 0.92}
                  height={plotH + padB}
                  rx={6}
                  fill={isActive ? 'var(--color-subtle)' : 'transparent'}
                  stroke={isActive ? 'var(--color-accent)' : 'transparent'}
                  strokeWidth={isActive ? 1.5 : 0}
                />

                <rect
                  x={pX}
                  y={pY}
                  width={barW}
                  height={pH}
                  rx={3}
                  fill={
                    pt.isAlternateSource
                      ? `url(#${hatchPrimaryId})`
                      : isActive
                        ? 'var(--color-accent-hover)'
                        : 'var(--color-chart-1)'
                  }
                  stroke={pt.isAlternateSource ? 'var(--color-chart-1)' : undefined}
                  strokeWidth={pt.isAlternateSource ? 1.5 : undefined}
                  strokeDasharray={pt.isAlternateSource ? '4 2' : undefined}
                  data-bar-alternate={pt.isAlternateSource ? 'true' : undefined}
                />

                {hasSecondary && pt.secondaryLabel && (
                  <rect
                    x={sX}
                    y={sY}
                    width={barW}
                    height={sH}
                    rx={3}
                    fill={pt.isAlternateSource ? `url(#${hatchSecondaryId})` : 'var(--color-chart-2)'}
                    stroke={pt.isAlternateSource ? 'var(--color-chart-2)' : undefined}
                    strokeWidth={pt.isAlternateSource ? 1.5 : undefined}
                    strokeDasharray={pt.isAlternateSource ? '4 2' : undefined}
                  />
                )}
              </g>
            );
          }
        )}

        <BarLineLabels plotted={plotted} barW={barW} padT={padT} plotH={plotH} safeIdx={safeIdx} />

        {hasLine &&
          linePath &&
          renderBarLineTrendOverlay({
            linePath,
            lineColor,
            plotted,
            selectedIdx: safeIdx,
          })}
      </svg>
    </ChartFrame>
  );
}

