import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useCivicNavigation } from '../../context/CivicNavigationContext';
import {
  ComparisonChartSection,
  ComparisonPoint,
} from '../../types/civic';
import { computeDumbbellSpan, computeNiceAxisMax, projectLinearPercent } from '../../utils/chartMath';
import { CivicLink } from '../CivicLink';

interface ComparisonChartBlockProps {
  chart: ComparisonChartSection;
  onOpenRecordId?: (recordId: string) => void;
  onOpenCatalogTable?: (tableName: string) => void;
  onFilterSelect?: (filterValue: string) => void;
}

function formatAxisTick(
  val: number,
  unit: ComparisonChartSection['unit'] | 'usd' | 'percent' | 'days'
): string {
  if (unit === 'usd') {
    if (val === 0) return '$0';
    return `$${Number.isInteger(val) ? val.toFixed(0) : val.toFixed(1)}T`;
  }
  if (unit === 'percent') return `${Number.isInteger(val) ? val : val.toFixed(1)}%`;
  if (unit === 'days') return `${Math.round(val)}d`;
  return `${Math.round(val)}`;
}

function shortBarValue(label: string): string {
  const firstToken = label.trim().split(/\s+/)[0];
  return firstToken || label;
}

// ---------------------------------------------------------------------------
// 1. VERTICAL BAR + TREND LINE COMBO CHART (e.g., Outlays + Revenue + Deficit Line)
// ---------------------------------------------------------------------------
function BarLineComboChart({
  chart,
  onOpenRecordId,
}: {
  chart: ComparisonChartSection;
  onOpenRecordId?: (recordId: string) => void;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const civicNav = useCivicNavigation();

  const lineColor = chart.lineSeriesColor ?? '#b84434';
  const useRightAxis = chart.lineAxis === 'right';
  const hasLine = chart.points.some((p) => p.lineValue != null);

  const rawBarMax = Math.max(
    ...chart.points.flatMap((p) => [
      Math.abs(p.primaryValue),
      p.secondaryValue != null ? Math.abs(p.secondaryValue) : 0,
      !useRightAxis && p.lineValue != null ? Math.abs(p.lineValue) : 0,
    ]),
    1
  );
  const leftAxisMax = computeNiceAxisMax(rawBarMax);
  const leftTicks = [leftAxisMax, leftAxisMax * 0.75, leftAxisMax * 0.5, leftAxisMax * 0.25, 0];

  const rawRightMax = useRightAxis
    ? Math.max(...chart.points.map((p) => Math.abs(p.lineValue ?? 0)), 1)
    : leftAxisMax;
  const rightAxisMax = useRightAxis ? computeNiceAxisMax(rawRightMax) : leftAxisMax;
  const rightTicks = [rightAxisMax, rightAxisMax * 0.5, 0];

  const W = 700;
  const H = 296;
  const padL = 52;
  const padR = useRightAxis ? 52 : 20;
  const padT = 28;
  const padB = 56;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const n = Math.max(chart.points.length, 1);
  const slotW = plotW / n;
  const barW = Math.min(34, Math.max(16, slotW * 0.27));
  const barGap = 5;

  const yForLeft = (v: number) => padT + plotH - (Math.max(0, v) / leftAxisMax) * plotH;
  const yForLine = (v: number) =>
    padT + plotH - (Math.max(0, v) / (useRightAxis ? rightAxisMax : leftAxisMax)) * plotH;

  const plotted = chart.points.map((pt, idx) => {
    const cx = padL + slotW * (idx + 0.5);
    const hasSecondary = pt.secondaryValue != null;
    const pX = hasSecondary ? cx - barW - barGap / 2 : cx - barW / 2;
    const sX = cx + barGap / 2;
    const pY = yForLeft(Math.abs(pt.primaryValue));
    const pH = Math.max(0, padT + plotH - pY);
    const sY = hasSecondary ? yForLeft(Math.abs(pt.secondaryValue!)) : padT + plotH;
    const sH = hasSecondary ? Math.max(0, padT + plotH - sY) : 0;
    const lY = pt.lineValue != null ? yForLine(Math.abs(pt.lineValue)) : null;

    // Place line callout below the dot when dot is near bars above it, or above if well clear
    const barTopAtCenter = Math.min(pY, hasSecondary ? sY : pY);
    const lineLabelAbove =
      lY != null && (useRightAxis ? lY > padT + 20 : lY - 14 > barTopAtCenter + 14);

    return { pt, idx, cx, pX, pY, pH, sX, sY, sH, lY, hasSecondary, lineLabelAbove };
  });

  const linePath = plotted
    .filter((d) => d.lY != null)
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${d.cx.toFixed(1)} ${d.lY!.toFixed(1)}`)
    .join(' ');

  const activePoint: ComparisonPoint | null =
    hoveredIdx != null ? chart.points[hoveredIdx] ?? null : null;

  return (
    <div className="mt-4">
      <div role="region" aria-label="Scrollable chart" tabIndex={0} className="w-full overflow-x-auto rounded-lg border border-[#edf1eb] bg-[#fcfcf7] p-2 sm:p-3">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full min-w-[43.75rem]"
          role="group"
          aria-label={`${chart.title} vertical bar and trend line chart`}
        >
          {/* Horizontal gridlines + Left Y-axis ticks */}
          {leftTicks.map((tickVal) => {
            const y = yForLeft(tickVal);
            return (
              <g key={`ly-${tickVal}`}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke={tickVal === 0 ? '#bbcaba' : '#e5ebe2'}
                  strokeDasharray={tickVal === 0 ? undefined : '4 4'}
                />
                <text
                  x={padL - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="13"
                  fill="var(--color-muted)"
                  className="font-mono"
                >
                  {formatAxisTick(tickVal, chart.unit)}
                </text>
              </g>
            );
          })}

          {/* Optional Right Y-axis ticks when line uses a separate unit */}
          {useRightAxis &&
            rightTicks.map((tickVal) => {
              const y = yForLine(tickVal);
              return (
                <text
                  key={`ry-${tickVal}`}
                  x={padL + plotW + 10}
                  y={y + 4}
                  textAnchor="start"
                  fontSize="13"
                  fill={lineColor}
                  className="font-mono"
                >
                  {formatAxisTick(tickVal, chart.lineUnit ?? 'percent')}
                </text>
              );
            })}

          {/* Interactive Year Columns + Grouped Bars */}
          {plotted.map(({ pt, idx, cx, pX, pY, pH, sX, sY, sH, hasSecondary }) => {
            const isActive = hoveredIdx === idx;
            const isDimmed = hoveredIdx != null && !isActive;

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
                onClick={() => {
                  if (pt.destination && pt.destination.kind !== 'none') {
                    civicNav?.navigateToDestination(pt.destination);
                  } else if (pt.targetRecordId && onOpenRecordId) {
                    onOpenRecordId(pt.targetRecordId);
                  } else {
                    setHoveredIdx((cur) => (cur === idx ? null : idx));
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (pt.destination && pt.destination.kind !== 'none') {
                      civicNav?.navigateToDestination(pt.destination);
                    } else if (pt.targetRecordId && onOpenRecordId) {
                      onOpenRecordId(pt.targetRecordId);
                    } else {
                      setHoveredIdx((cur) => (cur === idx ? null : idx));
                    }
                  }
                }}
                style={{
                  transition: 'opacity 150ms ease',
                  cursor: 'pointer',
                }}
              >
                {/* Invisible full-column hover target */}
                <rect
                  x={cx - slotW * 0.46}
                  y={padT - 8}
                  width={slotW * 0.92}
                  height={plotH + padB}
                  rx={6}
                  fill={isActive ? '#edf3eb' : 'transparent'}
                  fillOpacity={isActive ? 0.55 : 0}
                />

                {/* Primary Bar (Outlays) */}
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
                  {shortBarValue(pt.primaryLabel)}
                </text>

                {/* Secondary Bar (Revenue / Forecast) */}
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
                      {shortBarValue(pt.secondaryLabel)}
                    </text>
                  </>
                )}

                {/* X-axis Fiscal Year Label */}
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

          {/* Overlaid Trend Line + Nodes (drawn above bars so changes over time pop immediately) */}
          {hasLine && linePath && (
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
          )}
        </svg>
      </div>

      {/* Hover / focus detail strip (fixed min-height so zero layout shift) */}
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
                  {chart.lineSeriesName ? `${activePoint.lineLabel}` : activePoint.lineLabel}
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
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. BENCHMARK BAR CHART (Single bar per row vs. ONE shared vertical threshold line)
// ---------------------------------------------------------------------------
function BenchmarkBarChart({
  chart,
  onOpenRecordId,
}: {
  chart: ComparisonChartSection;
  onOpenRecordId?: (recordId: string) => void;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const benchmark = chart.benchmarkValue ?? chart.points[0]?.secondaryValue ?? 90;
  const rawMax = Math.max(
    benchmark * 1.18,
    ...chart.points.map((p) => Math.abs(p.primaryValue))
  );
  const axisMax = computeNiceAxisMax(rawMax);
  const benchmarkPct = projectLinearPercent(benchmark, 0, axisMax);
  const ticks = [0, Math.round(axisMax * 0.5), axisMax];
  const activePoint = hoveredIdx != null ? chart.points[hoveredIdx] ?? null : null;

  return (
    <div className="mt-4">
      {/* Axis header showing shared benchmark line callout */}
      <div className="hidden sm:grid sm:grid-cols-[200px_1fr_132px] items-end gap-4 pb-2 border-b border-[#dfe5dc] text-xs font-mono text-muted">
        <span className="font-sans font-semibold">Agency</span>
        <div className="relative h-8">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute bottom-0 -translate-x-1/2 tabular-nums"
              style={{ left: `${projectLinearPercent(t, 0, axisMax)}%` }}
            >
              {t}d
            </span>
          ))}
          <span
            className="absolute top-0 -translate-x-1/2 font-sans text-xs font-semibold text-[#b84434] whitespace-nowrap"
            style={{ left: `${benchmarkPct}%` }}
          >
            {benchmark}d reference
          </span>
        </div>
        <span className="text-right font-sans font-semibold">Avg. days</span>
      </div>

      <div className="divide-y divide-[#edf1eb]">
        {chart.points.map((pt, idx) => {
          const widthPct = projectLinearPercent(pt.primaryValue, 0, axisMax);
          const delta = Math.round(pt.primaryValue - benchmark);
          const isOver = pt.primaryValue > benchmark;
          const isNear = !isOver && pt.primaryValue >= benchmark * 0.78;
          const barColor = isOver ? '#b84434' : isNear ? '#995e0d' : '#245c3a';
          const statusColor = isOver
            ? 'text-[#b84434]'
            : isNear
              ? 'text-[#824e09]'
              : 'text-[#245c3a]';
          const deltaText =
            delta > 0 ? `+${delta}d over` : delta === 0 ? 'At benchmark' : `${Math.abs(delta)}d under`;
          const isActive = hoveredIdx === idx;
          const isDimmed = hoveredIdx != null && !isActive;

          return (
            <div
              key={pt.label}
              tabIndex={0}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(idx)}
              onBlur={() => setHoveredIdx(null)}
              aria-label={`${pt.label}: ${pt.primaryLabel}, ${deltaText} (${benchmark}-day benchmark)`}
              className={`grid grid-cols-1 sm:grid-cols-[200px_1fr_132px] items-center gap-2 sm:gap-4 py-3 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? '' : 'focus-within:bg-sage-tint'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-[#1a211d] truncate">
                  <CivicLink
                    text={pt.label}
                    destination={pt.destination}
                    targetRecordId={pt.targetRecordId}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    <span className="truncate">{pt.label}</span>
                    {pt.targetRecordId && (
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                  </CivicLink>
                </div>
                {pt.meta && (
                  <div className="text-xs text-[#56685d] truncate">{pt.meta}</div>
                )}
              </div>

              {/* Single benchmark track with ONE vertical dashed reference line */}
              <div className="relative h-6 flex items-center">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${widthPct}%`, backgroundColor: barColor }}
                  />
                </div>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 border-l-2 border-dashed border-[#b84434]/75"
                  style={{ left: `${benchmarkPct}%` }}
                />
              </div>

              <div className="flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0 font-mono text-xs tabular-nums whitespace-nowrap">
                <span className="font-semibold text-[#1a211d]">{pt.primaryLabel}</span>
                <span className={`text-xs font-medium ${statusColor}`}>{deltaText}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Hover detail footer */}
      <div className="mt-3 min-h-[46px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40]">
        {activePoint ? (
          <div>
            <span className="font-semibold text-[#1a211d]">{activePoint.label}</span>
            {activePoint.meta && (
              <span className="ml-2 text-[#56685d]">· {activePoint.meta}</span>
            )}
            {activePoint.note && (
              <div className="mt-0.5 text-[#4f6055]">{activePoint.note}</div>
            )}
          </div>
        ) : (
          <span className="text-muted">
            Dashed vertical line marks the {benchmark}-day Executive Order 12866 review benchmark. Hover any agency for full volume and major-rule context.
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. STACKED COMPOSITION BAR (Total bar length = primary + secondary, split proportionally)
// ---------------------------------------------------------------------------
function StackedCompositionChart({
  chart,
  onOpenRecordId,
}: {
  chart: ComparisonChartSection;
  onOpenRecordId?: (recordId: string) => void;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxTotal = Math.max(
    ...chart.points.map((p) => Math.abs(p.primaryValue) + Math.abs(p.secondaryValue ?? 0)),
    1
  );
  const activePoint = hoveredIdx != null ? chart.points[hoveredIdx] ?? null : null;

  return (
    <div className="mt-4 space-y-3.5">
      {chart.points.map((pt, idx) => {
        const pVal = Math.abs(pt.primaryValue);
        const sVal = Math.abs(pt.secondaryValue ?? 0);
        const total = pVal + sVal;
        const barWidthPct = Math.max(0, (total / maxTotal) * 100);
        const pShare = total > 0 ? Math.round((pVal / total) * 100) : 100;
        const sShare = Math.max(0, 100 - pShare);
        const isActive = hoveredIdx === idx;
        const isDimmed = hoveredIdx != null && !isActive;

        return (
          <div
            key={pt.label}
            tabIndex={0}
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
            onFocus={() => setHoveredIdx(idx)}
            onBlur={() => setHoveredIdx(null)}
            aria-label={`${pt.label}: ${pt.callout ?? ''} (${pt.primaryLabel}${pt.secondaryLabel ? `, ${pt.secondaryLabel}` : ''})`}
            className={`rounded-md py-0.5 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
              isDimmed ? '' : 'focus-within:bg-sage-tint'
            }`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs sm:text-sm">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                <CivicLink
                  text={pt.label}
                  destination={pt.destination}
                  targetRecordId={pt.targetRecordId}
                  className="inline-flex items-center gap-1 font-semibold"
                >
                  <span>{pt.label}</span>
                  {pt.targetRecordId && (
                    <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                </CivicLink>
                {pt.meta && (
                  <span className="text-xs font-normal text-[#56685d]">· {pt.meta}</span>
                )}
              </div>

              <div className="flex flex-wrap items-baseline gap-2.5 font-mono text-xs tabular-nums">
                <span className="text-[#245c3a]">{pt.primaryLabel}</span>
                {pt.secondaryLabel && (
                  <span className="text-[#824e09]">{pt.secondaryLabel}</span>
                )}
                {pt.callout && (
                  <span className="font-semibold text-[#1a211d]">{pt.callout}</span>
                )}
              </div>
            </div>

            <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-[#edf1eb]">
              <div
                className="flex h-full overflow-hidden rounded-full"
                style={{ width: `${barWidthPct}%` }}
              >
                {pShare > 0 && (
                  <div
                    className="h-full bg-[#245c3a]"
                    style={{ width: `${pShare}%` }}
                  />
                )}
                {sShare > 0 && (
                  <div
                    className="h-full bg-[#995e0d]"
                    style={{ width: `${sShare}%` }}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })}

      {/* Hover detail footer */}
      <div className="mt-4 min-h-[46px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40]">
        {activePoint ? (
          <div>
            <span className="font-semibold text-[#1a211d]">{activePoint.label}</span>
            {activePoint.meta && (
              <span className="ml-1.5 text-[#56685d]">· {activePoint.meta}</span>
            )}
            {activePoint.note && (
              <div className="mt-0.5 text-[#4f6055]">{activePoint.note}</div>
            )}
          </div>
        ) : (
          <span className="text-muted">
            Bar length shows combined total while segments show the exact share of each funding channel. Hover any row for full context.
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. POLARIZATION DUMBBELL (Shared 0%-100% scale with connecting gap line)
// ---------------------------------------------------------------------------
function PolarizationDumbbellChart({
  chart,
}: {
  chart: ComparisonChartSection;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const ticks = [0, 25, 50, 75, 100];
  const activePoint = hoveredIdx != null ? chart.points[hoveredIdx] ?? null : null;

  return (
    <div className="mt-4">
      <div className="hidden sm:grid sm:grid-cols-[232px_1fr_118px] items-center gap-4 pb-2 border-b border-[#dfe5dc] text-xs font-mono text-muted">
        <span className="font-sans font-semibold">Chamber & Party Caucus</span>
        <div className="relative h-4">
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
        <span className="text-right font-sans font-semibold">Scores & Gap</span>
      </div>

      <div className="divide-y divide-[#edf1eb]">
        {chart.points.map((pt, idx) => {
          const pVal = pt.primaryValue;
          const sVal = pt.secondaryValue ?? pVal;
          const span = computeDumbbellSpan([pVal, sVal]);
          const leftPct = projectLinearPercent(span.min, 0, 100);
          const rightPct = projectLinearPercent(span.max, 0, 100);
          const isActive = hoveredIdx === idx;
          const isDimmed = hoveredIdx != null && !isActive;

          return (
            <div
              key={pt.label}
              tabIndex={0}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(idx)}
              onBlur={() => setHoveredIdx(null)}
              aria-label={`${pt.label}: ${pt.primaryLabel} vs ${pt.secondaryLabel ?? ''}, ${span.spread}-point gap`}
              className={`grid grid-cols-1 sm:grid-cols-[232px_1fr_118px] items-center gap-2 sm:gap-4 py-3.5 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? '' : 'focus-within:bg-sage-tint'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-[#1a211d] leading-snug">
                  <CivicLink
                    text={pt.label}
                    destination={pt.destination}
                    targetRecordId={pt.targetRecordId}
                    className="font-semibold"
                  />
                </div>
                {pt.meta && (
                  <div className="text-xs text-[#56685d]">{pt.meta}</div>
                )}
              </div>

              <div className="relative h-6 flex items-center">
                {ticks.map((t) => (
                  <span
                    key={t}
                    className={`pointer-events-none absolute top-1 bottom-1 w-px ${
                      t === 50 ? 'bg-[#cfd8cc]' : 'bg-[#edf1eb]'
                    }`}
                    style={{ left: `${t}%` }}
                  />
                ))}
                <div className="h-1 w-full rounded-full bg-[#edf1eb]" />
                <div
                  className="absolute h-1.5 rounded-full bg-input-border"
                  style={{
                    left: `${leftPct}%`,
                    width: `${Math.max(0, rightPct - leftPct)}%`,
                  }}
                />
                {/* Primary dot (LCV) */}
                <span
                  title={pt.primaryLabel}
                  className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 top-1/2 rounded-full border-2 border-white bg-[#245c3a] shadow-xs"
                  style={{ left: `${projectLinearPercent(pVal, 0, 100)}%` }}
                />
                {/* Secondary dot (Heritage) */}
                {pt.secondaryValue != null && (
                  <span
                    title={pt.secondaryLabel}
                    className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 top-1/2 rounded-full border-2 border-white bg-[#995e0d] shadow-xs"
                    style={{ left: `${projectLinearPercent(sVal, 0, 100)}%` }}
                  />
                )}
              </div>

              <div className="flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0 font-mono text-xs tabular-nums whitespace-nowrap">
                <div>
                  <span className="font-semibold text-[#245c3a]">{Math.round(pVal)}%</span>
                  <span className="mx-1 text-input-border">/</span>
                  <span className="font-semibold text-[#824e09]">{Math.round(sVal)}%</span>
                </div>
                <span className="text-xs text-muted">{span.spread}-pt gap</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Hover detail footer */}
      <div className="mt-3 min-h-[44px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40]">
        {activePoint ? (
          <div>
            <span className="font-semibold text-[#1a211d]">{activePoint.label}:</span>{' '}
            <span className="font-mono text-[#245c3a] font-semibold">
              {activePoint.primaryLabel}
            </span>
            {activePoint.secondaryLabel && (
              <>
                <span className="mx-1.5 text-input-border">vs.</span>
                <span className="font-mono text-[#824e09] font-semibold">
                  {activePoint.secondaryLabel}
                </span>
              </>
            )}
            {activePoint.note && (
              <span className="ml-2 text-[#4f6055]">{activePoint.note}</span>
            )}
          </div>
        ) : (
          <span className="text-muted">
            The line shows the difference in percentage points between the two group averages.
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// MAIN BLOCK DISPATCHER
// ---------------------------------------------------------------------------
export function ComparisonChartBlock({
  chart,
  onOpenRecordId,
  onOpenCatalogTable,
  onFilterSelect,
}: ComparisonChartBlockProps) {
  const maxVal = Math.max(
    ...chart.points.flatMap((p) => [
      Math.abs(p.primaryValue),
      p.secondaryValue != null ? Math.abs(p.secondaryValue) : 0,
    ]),
    1
  );

  const lineColor = chart.lineSeriesColor ?? '#b84434';
  const isDumbbell = chart.variant === 'polarization-dumbbell';
  const isBenchmark = chart.variant === 'benchmark-bar';
  const isCombo =
    chart.variant === 'bar-line-combo' || chart.variant === 'vertical-grouped';

  return (
    <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
        <div>
          <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
            {chart.title}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">{chart.subtitle}</p>
        </div>
        {chart.sourceTable && onOpenCatalogTable && (
          <button
            type="button"
            onClick={() => onOpenCatalogTable(chart.sourceTable!)}
            className="text-xs font-medium text-[#245c3a] hover:underline cursor-pointer whitespace-nowrap self-start"
          >
            Source data →
          </button>
        )}
      </div>

      {/* Legend tailored to chart geometry */}
      <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[#4f6055]">
        {isBenchmark ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#b84434]" aria-hidden="true" />
              <span>Exceeds benchmark</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#995e0d]" aria-hidden="true" />
              <span>Near benchmark</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#245c3a]" aria-hidden="true" />
              <span>Below benchmark</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-3 w-0 border-l-2 border-dashed border-[#b84434]"
                aria-hidden="true"
              />
              <span>{chart.benchmarkLabel ?? chart.secondarySeriesName ?? '90-day benchmark'}</span>
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-2.5 w-2.5 ${isDumbbell ? 'rounded-full' : 'rounded-xs'} bg-[#245c3a]`}
                aria-hidden="true"
              />
              <span>{chart.primarySeriesName}</span>
            </span>
            {chart.secondarySeriesName && (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`h-2.5 w-2.5 ${isDumbbell ? 'rounded-full' : 'rounded-xs'} bg-[#995e0d]`}
                  aria-hidden="true"
                />
                <span>{chart.secondarySeriesName}</span>
              </span>
            )}
            {chart.lineSeriesName && (
              <span className="inline-flex items-center gap-1.5">
                <span className="relative inline-flex items-center" aria-hidden="true">
                  <span
                    className="block h-0.5 w-4 rounded-full"
                    style={{ backgroundColor: lineColor }}
                  />
                  <span
                    className="absolute left-1/2 -translate-x-1/2 h-2 w-2 rounded-full border-[1.5px] bg-white"
                    style={{ borderColor: lineColor }}
                  />
                </span>
                <span>{chart.lineSeriesName}</span>
              </span>
            )}
          </>
        )}
      </div>

      {isCombo ? (
        <BarLineComboChart chart={chart} onOpenRecordId={onOpenRecordId} />
      ) : isBenchmark ? (
        <BenchmarkBarChart chart={chart} onOpenRecordId={onOpenRecordId} />
      ) : chart.variant === 'stacked-composition' ? (
        <StackedCompositionChart chart={chart} onOpenRecordId={onOpenRecordId} />
      ) : isDumbbell ? (
        <PolarizationDumbbellChart chart={chart} />
      ) : (
        <div className="mt-4 space-y-4">
          {chart.points.map((pt, index) => {
            const pWidth = projectLinearPercent(Math.abs(pt.primaryValue), 0, maxVal);
            const sWidth = pt.secondaryValue == null
              ? null : projectLinearPercent(Math.abs(pt.secondaryValue), 0, maxVal);
            return (
              <div key={`${pt.label}-${index}`} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs sm:text-sm">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                      <CivicLink
                        text={pt.label}
                        destination={pt.destination}
                        targetRecordId={pt.targetRecordId}
                        className="inline-flex items-center gap-1 font-semibold"
                      >
                        <span>{pt.label}</span>
                        {pt.targetRecordId && (
                          <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                      </CivicLink>
                      {pt.meta && (
                        <span className="text-xs font-normal text-[#56685d]">· {pt.meta}</span>
                      )}
                      {onFilterSelect && (
                        <button
                          type="button"
                          onClick={() => onFilterSelect(pt.label)}
                          className="text-xs font-medium text-[#245c3a] hover:underline cursor-pointer"
                        >
                          Filter table
                        </button>
                      )}
                    </div>
                  <div className="flex items-baseline gap-3 font-mono text-xs tabular-nums">
                    <span className="font-semibold text-[#245c3a]">{pt.primaryLabel}</span>
                    {pt.secondaryLabel && (
                      <span className="font-semibold text-[#824e09]">{pt.secondaryLabel}</span>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                    <div
                      className="h-full rounded-full bg-[#245c3a]"
                      style={{ width: `${pWidth}%` }}
                    />
                  </div>
                  {sWidth != null && (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                      <div
                        className="h-full rounded-full bg-[#995e0d]"
                        style={{ width: `${sWidth}%` }}
                      />
                    </div>
                  )}
                </div>

                {pt.note && <div className="text-xs text-muted">{pt.note}</div>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
