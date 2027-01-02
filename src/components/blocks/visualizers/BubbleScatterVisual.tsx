import { useMemo, useRef, useState } from 'react';
import { useIsPhone } from '../../../hooks/useMediaQuery';
import type { BubblePoint } from '../../../types/visualizations';
import { bubbleRadius, computeBubbleScatterLayout } from '../../../utils/tableVisualizerGeometry';
import { CivicLink } from '../../CivicLink';
import { ChartFrame, handleChartItemKeyDown } from '../../ui/ChartFrame';

export interface BubbleScatterVisualProps {
  title?: string;
  xAxisLabel: string;
  yAxisLabel: string;
  sizeNote: string;
  xUnit: 'count' | 'usd';
  yUnit: 'usd' | 'count';
  quadrantLabels?: { topLeft: string; bottomRight: string };
  legend: { key: string; label: string; color: string }[];
  points: BubblePoint[];
  /** Suppresses the nested table toggle when rendered inside DataTableBlock (which owns the single Table toggle). */
  hideDataTable?: boolean;
}

/** Axis titles carry a scale note, such as "(log scale)", that does not belong beside one value. */
function axisName(axisLabel: string): string {
  return axisLabel.replace(/\s*\((?:log|linear) scale\)\s*$/i, '');
}

/** 1:1 nested concentric size key matching the exact bubble radii on the plot. */
function BubbleSizeKey({ points, maxSize }: { points: BubblePoint[]; maxSize: number }) {
  const bySize = [...points].sort((a, b) => b.sizeValue - a.sizeValue);
  const examples = bySize.length > 1 ? [bySize[0], bySize[bySize.length - 1]] : bySize;
  const maxR = Math.max(...examples.map((p) => bubbleRadius(p.sizeValue, maxSize)), 4);
  const pad = 6;
  const svgW = Math.ceil(maxR * 2) + pad * 2;
  const svgH = Math.ceil(maxR * 2) + pad * 2;
  const cx = svgW / 2;
  const bottomY = svgH - pad;
  return (
    <span className="inline-flex flex-wrap items-center gap-2.5" data-bubble-size-key="true">
      <span>Size key (1:1 scale):</span>
      <svg
        width={svgW}
        height={svgH}
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="shrink-0 overflow-visible"
        aria-hidden="true"
      >
        {examples.map((p) => {
          const r = bubbleRadius(p.sizeValue, maxSize);
          return (
            <circle
              key={p.id}
              cx={cx}
              cy={bottomY - r}
              r={r}
              fill="none"
              stroke="var(--color-chart-axis)"
              strokeWidth="1.5"
            />
          );
        })}
      </svg>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-sans tabular-nums text-ink-secondary">
        {examples.map((p, idx) => (
          <span key={p.id}>
            {idx === 0 ? 'Outer' : 'Inner'}: {p.sizeLabel}
          </span>
        ))}
      </span>
    </span>
  );
}

function renderBubbleDetailBar(
  activePoint: BubblePoint | null,
  xAxisLabel: string,
  yAxisLabel: string
) {
  if (!activePoint) return null;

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
              />
            </span>
          )}
        </div>
        <div className="mt-0.5 text-ink-muted">
          {activePoint.detail ?? activePoint.groupLabel}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs shrink-0">
        <span className="font-mono tabular-nums font-semibold text-link">
          {activePoint.sizeLabel}
        </span>
        <span className="text-ink-secondary">
          {axisName(xAxisLabel)}:{' '}
          <span className="font-mono tabular-nums">{activePoint.xLabel}</span>
        </span>
        <span className="text-ink-secondary">
          {axisName(yAxisLabel)}:{' '}
          <span className="font-mono tabular-nums font-semibold text-warn-ink">
            {activePoint.yLabel}
          </span>
        </span>
      </div>
    </div>
  );
}

function renderBubbleGridAndAxes(params: {
  height: number;
  padL: number;
  padT: number;
  plotW: number;
  plotH: number;
  xAxisLabel: string;
  yAxisLabel: string;
  quadrantLabels?: { topLeft: string; bottomRight: string };
  visibleXTicks: { value: number; label: string; x: number }[];
  yTicks: { value: number; label: string; y: number }[];
}) {
  const {
    height,
    padL,
    padT,
    plotW,
    plotH,
    xAxisLabel,
    yAxisLabel,
    quadrantLabels,
    visibleXTicks,
    yTicks,
  } = params;
  return (
    <>
      {quadrantLabels && (
        <>
          <text
            x={padL}
            y={padT - 14}
            fontSize="12"
            fill="var(--color-ink-muted)"
            className="font-sans"
          >
            {`Upper left: ${quadrantLabels.topLeft.charAt(0).toLowerCase()}${quadrantLabels.topLeft.slice(1)}`}
          </text>
          <text
            x={padL + plotW}
            y={padT + plotH + 42}
            textAnchor="end"
            fontSize="12"
            fill="var(--color-ink-muted)"
            className="font-sans"
          >
            {`Lower right: ${quadrantLabels.bottomRight.charAt(0).toLowerCase()}${quadrantLabels.bottomRight.slice(1)}`}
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
      {visibleXTicks.map((t) => (
        <g key={`x-${t.value}`}>
          <line x1={t.x} y1={padT} x2={t.x} y2={padT + plotH} stroke="var(--color-chart-grid)" />
          <text
            x={t.x}
            y={padT + plotH + 18}
            textAnchor="middle"
            fontSize="12"
            fill="var(--color-ink-muted)"
            className="font-mono"
            data-axis-label="x"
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
      <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="var(--color-chart-axis)" />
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
    </>
  );
}

export function BubbleScatterVisual({
  title,
  xAxisLabel,
  yAxisLabel,
  sizeNote,
  xUnit,
  yUnit,
  quadrantLabels,
  legend,
  points,
  hideDataTable = false,
}: BubbleScatterVisualProps) {
  const isPhone = useIsPhone();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<SVGGElement | null>>([]);

  const layout = useMemo(
    () => computeBubbleScatterLayout(points, xUnit, yUnit),
    [points, xUnit, yUnit]
  );
  const { width, height, padL, padT, plotW, plotH, xTicks, yTicks, plotted } = layout;

  const maxSize = Math.max(...points.map((p) => p.sizeValue), 0);

  const visibleXTicks = useMemo(() => {
    const kept: typeof xTicks = [];
    for (const tick of xTicks) {
      if (kept.length === 0 || Math.abs(tick.x - kept[kept.length - 1].x) >= 52) {
        kept.push(tick);
      }
    }
    return kept;
  }, [xTicks]);

  const safeIdx =
    selectedIdx !== null && selectedIdx < plotted.length ? selectedIdx : null;
  const activePoint = safeIdx !== null ? plotted[safeIdx]?.pt ?? null : null;

  const toggleIdx = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const tableHeaders = hideDataTable ? undefined : ['Item', 'Group', xAxisLabel, yAxisLabel, 'Total'];
  const tableRows = hideDataTable
    ? undefined
    : points.map((p) => ({
        label: p.label,
        values: [p.groupLabel, p.xLabel, p.yLabel, p.sizeLabel],
      }));

  if (isPhone) {
    const ranked = [...points].sort((a, b) => b.sizeValue - a.sizeValue);
    return (
      <div className="mt-4 space-y-2.5" data-bubble-mobile-list="true">
        <p className="text-xs text-ink-secondary">{sizeNote}. Ranked largest to smallest for phone readability.</p>
        <ul className="divide-y divide-line-subtle rounded-lg border border-line bg-card">
          {ranked.map((pt) => {
            const pct = maxSize > 0 ? Math.max(4, Math.round((pt.sizeValue / maxSize) * 100)) : 4;
            return (
              <li key={pt.id} className="px-3 py-2.5 space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="min-w-0 flex-1 font-semibold text-ink">
                    <CivicLink text={pt.label} destination={pt.destination} />
                  </span>
                  <span className="shrink-0 font-sans tabular-nums font-semibold text-ink whitespace-nowrap">
                    {pt.sizeLabel}
                  </span>
                </div>
                <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="block h-1.5 w-full" aria-hidden="true">
                  <rect width="100" height="6" rx="2" fill="var(--color-subtle)" />
                  <rect width={pct} height="6" rx="2" fill={pt.color} />
                </svg>
                <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-xs text-ink-secondary font-sans tabular-nums">
                  <span>{axisName(xAxisLabel)}: {pt.xLabel}</span>
                  <span>{axisName(yAxisLabel)}: {pt.yLabel}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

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
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
          <span>{sizeNote}</span>
          <BubbleSizeKey points={points} maxSize={maxSize} />
        </span>
      </div>

      <ChartFrame
        ariaLabel={
          title
            ? `${title} — bubble scatter plot`
            : `Bubble scatter plot comparing ${xAxisLabel} and ${yAxisLabel}`
        }
        chartVariant="bubble-scatter"
        inspector={renderBubbleDetailBar(activePoint, xAxisLabel, yAxisLabel)}
        inspectorOpen={activePoint !== null}
        onCloseInspector={() => setSelectedIdx(null)}
        tableHeaders={tableHeaders}
        tableRows={tableRows}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full block min-w-160"
          role="group"
          aria-label={
            title
              ? `${title} — bubble scatter plot`
              : `Bubble scatter plot comparing ${xAxisLabel} and ${yAxisLabel}`
          }
        >
          {renderBubbleGridAndAxes({
            height,
            padL,
            padT,
            plotW,
            plotH,
            xAxisLabel,
            yAxisLabel,
            quadrantLabels,
            visibleXTicks,
            yTicks,
          })}

          {plotted.map(({ pt, cx, cy, r }, idx) => {
            const isActive = safeIdx === idx;
            return (
              <g
                key={pt.id}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                role="button"
                tabIndex={0}
                data-chart-item-idx={idx}
                aria-pressed={isActive}
                className="cursor-pointer focus:outline-none"
                aria-label={`${pt.label}${pt.sublabel ? `, ${pt.sublabel}` : ''}. ${axisName(xAxisLabel)}: ${pt.xLabel}. ${axisName(yAxisLabel)}: ${pt.yLabel}. Total: ${pt.sizeLabel}`}
                onClick={() => toggleIdx(idx)}
                onKeyDown={(e) =>
                  handleChartItemKeyDown({
                    e,
                    idx,
                    count: plotted.length,
                    itemRefs,
                    onSelect: setSelectedIdx,
                    onToggle: toggleIdx,
                  })
                }
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={Math.max(22, r + 6)}
                  fill="transparent"
                />
                <circle
                  cx={cx}
                  cy={cy}
                  data-bubble={pt.id}
                  r={r}
                  fill={pt.color}
                  fillOpacity={isActive ? 0.9 : 0.72}
                  stroke={isActive ? 'var(--color-ink)' : pt.color}
                  strokeWidth={isActive ? 2 : 1.5}
                />
              </g>
            );
          })}

          <g aria-hidden="true" className="pointer-events-none">
            {plotted.map(({ pt, cx, cy, shortBrand, labelX, labelY, labelAnchor, needsLeader, showLabel }, idx) => {
              if (!showLabel) return null;
              const isActive = safeIdx === idx;
              return (
                <g key={`label-${pt.id}`}>
                  {needsLeader && (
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
                </g>
              );
            })}
          </g>
        </svg>
      </ChartFrame>
    </div>
  );
}

