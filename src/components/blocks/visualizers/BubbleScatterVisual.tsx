import { useMemo, useState } from 'react';
import type { BubblePoint } from '../../../types/visualizations';
import { computeBubbleScatterLayout } from '../../../utils/tableVisualizerGeometry';
import { CivicLink } from '../../CivicLink';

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
  return (
    <div className="mt-3 min-h-[54px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2.5 text-xs text-[#3a4a40] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      {activePoint ? (
        <>
          <div>
            <div className="font-semibold text-[#1a211d]">
              <CivicLink
                text={activePoint.label}
                destination={activePoint.destination}
                className="font-semibold"
              />
              {activePoint.sublabel && (
                <span className="ml-1.5 font-normal text-[#4f6055]">
                  ·{' '}
                  <CivicLink
                    text={activePoint.sublabel}
                    destination={activePoint.sublabelDestination}
                    colKey="manufacturer"
                  />
                </span>
              )}
            </div>
            <div className="mt-0.5 text-[#56685d]">
              {activePoint.detail ?? activePoint.groupLabel}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums whitespace-nowrap shrink-0">
            <span className="font-semibold text-[#245c3a]">
              {activePoint.sizeLabel} total
            </span>
            <span className="text-[#4f6055]">{activePoint.xLabel} patients</span>
            <span className="font-semibold text-[#824e09]">{activePoint.yLabel}</span>
          </div>
        </>
      ) : (
        <div className="text-muted">
          Hover or click any bubble to inspect manufacturer, total public spending, patient count, and average annual cost per patient.
        </div>
      )}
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
  const [activeId, setActiveId] = useState<string | null>(null);

  const layout = useMemo(
    () => computeBubbleScatterLayout(points, xUnit, yUnit),
    [points, xUnit, yUnit]
  );
  const { width, height, padL, padT, plotW, plotH, xTicks, yTicks, plotted } = layout;

  const activePoint = points.find((p) => p.id === activeId) ?? null;

  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#4f6055]">
        <div className="flex flex-wrap items-center gap-4">
          {legend.map((l) => (
            <span key={l.key} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: l.color }}
                aria-hidden="true"
              />
              <span>{l.label}</span>
            </span>
          ))}
        </div>
        <span className="font-mono text-xs text-muted">{sizeNote}</span>
      </div>

      <div
        role="region"
        aria-label="Scrollable chart"
        tabIndex={0}
        className="w-full overflow-x-auto rounded-lg border border-[#edf1eb] bg-[#fcfcf7] p-2"
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full block min-w-[43.75rem]"
          role="group"
          aria-label={`Bubble scatter plot comparing ${xAxisLabel} and ${yAxisLabel}`}
        >
          <line
            x1={padL + plotW / 2}
            y1={padT}
            x2={padL + plotW / 2}
            y2={padT + plotH}
            stroke="#e3e9e0"
            strokeDasharray="4 4"
          />
          <line
            x1={padL}
            y1={padT + plotH / 2}
            x2={padL + plotW}
            y2={padT + plotH / 2}
            stroke="#e3e9e0"
            strokeDasharray="4 4"
          />

          {quadrantLabels && (
            <>
              <text
                x={padL + 8}
                y={padT - 8}
                fontSize="13"
                fill="var(--color-muted)"
                className="font-sans"
              >
                {quadrantLabels.topLeft}
              </text>
              <text
                x={padL + plotW - 4}
                y={padT - 8}
                textAnchor="end"
                fontSize="13"
                fill="var(--color-muted)"
                className="font-sans"
              >
                {quadrantLabels.bottomRight}
              </text>
            </>
          )}

          {yTicks.map((t) => (
            <g key={`y-${t.value}`}>
              <line x1={padL} y1={t.y} x2={padL + plotW} y2={t.y} stroke="#eef2ec" />
              <text
                x={padL - 10}
                y={t.y + 4}
                textAnchor="end"
                fontSize="13"
                fill="var(--color-muted)"
                className="font-mono"
              >
                {t.label}
              </text>
            </g>
          ))}

          {xTicks.map((t) => (
            <g key={`x-${t.value}`}>
              <line x1={t.x} y1={padT} x2={t.x} y2={padT + plotH} stroke="#eef2ec" />
              <text
                x={t.x}
                y={padT + plotH + 18}
                textAnchor="middle"
                fontSize="13"
                fill="var(--color-muted)"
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
            stroke="#bbcaba"
          />
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#bbcaba" />

          <text
            x={padL + plotW / 2}
            y={height - 10}
            textAnchor="middle"
            fontSize="13"
            fontWeight="600"
            fill="#4f6055"
          >
            {xAxisLabel}
          </text>
          <text
            x={16}
            y={padT + plotH / 2}
            textAnchor="middle"
            fontSize="13"
            fontWeight="600"
            fill="#4f6055"
            transform={`rotate(-90 16 ${padT + plotH / 2})`}
          >
            {yAxisLabel}
          </text>

          {plotted.map(({ pt, cx, cy, r, shortBrand, labelX, labelY, labelAnchor, needsLeader }) => {
            const isActive = activeId === pt.id;
            return (
              <g
                key={pt.id}
                role="button"
                tabIndex={0}
                aria-label={`${pt.label} by ${pt.sublabel ?? 'manufacturer'}: ${pt.xLabel} patients, ${pt.yLabel} per patient, ${pt.sizeLabel} total`}
                onMouseEnter={() => setActiveId(pt.id)}
                onMouseLeave={() => setActiveId(null)}
                onFocus={() => setActiveId(pt.id)}
                onBlur={() => setActiveId(null)}
                onClick={() => setActiveId((cur) => (cur === pt.id ? null : pt.id))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveId((cur) => (cur === pt.id ? null : pt.id));
                  }
                }}
                style={{ transition: 'opacity 150ms ease', cursor: 'pointer' }}
              >
                {needsLeader && (
                  <line
                    x1={cx}
                    y1={cy}
                    x2={labelX}
                    y2={labelY - 4}
                    stroke="#9eb0a2"
                    strokeWidth="1"
                    strokeDasharray="2 2"
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isActive ? r + 2.5 : r}
                  fill={pt.color}
                  fillOpacity={isActive ? 0.9 : 0.72}
                  stroke={isActive ? '#1a211d' : pt.color}
                  strokeWidth={isActive ? 2 : 1.5}
                />
                <text
                  x={labelX}
                  y={labelY}
                  textAnchor={labelAnchor}
                  fontSize="13"
                  fontWeight={isActive ? '700' : '600'}
                  fill="#1a211d"
                >
                  {shortBrand}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {renderBubbleDetailBar(activePoint)}
    </div>
  );
}
