import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  BubblePoint,
  CoverageCardItem,
  DumbbellItem,
  RankedBarItem,
  RangeBarItem,
  StackedSplitItem,
  TableVisualConfig,
  ThresholdBarItem,
} from '../../types/civic';
import {
  computeBubbleRadius,
  computeDumbbellSpan,
  computeLogDomain,
  computeNiceAxisMax,
  projectLinearPercent,
  projectLogPercent,
} from '../../utils/chartMath';
import { CivicLink } from '../CivicLink';

interface TableVisualizerProps {
  visual: TableVisualConfig;
  onOpenRecordId?: (recordId: string) => void;
}

// ---------------------------------------------------------------------------
// 1. RANKED HORIZONTAL BAR VISUAL
// ---------------------------------------------------------------------------
function RankedBarVisual({
  legend,
  items,
  onOpenRecordId,
}: {
  legend?: { label: string; color: string }[];
  items: RankedBarItem[];
  onOpenRecordId?: (recordId: string) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const maxVal = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  const activeItem = items.find((i) => i.id === activeId) ?? null;

  return (
    <div className="mt-4">
      {legend && legend.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-[#4f6055]">
          {legend.map((l) => (
            <span key={l.label} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: l.color }}
                aria-hidden="true"
              />
              <span>{l.label}</span>
            </span>
          ))}
        </div>
      )}

      <div className="space-y-3.5">
        {items.map((item) => {
          const widthPct = Math.max(4, (Math.abs(item.value) / maxVal) * 100);
          const isActive = activeId === item.id;
          const isDimmed = activeId != null && !isActive;

          return (
            <div
              key={item.id}
              tabIndex={0}
              onMouseEnter={() => setActiveId(item.id)}
              onMouseLeave={() => setActiveId(null)}
              onFocus={() => setActiveId(item.id)}
              onBlur={() => setActiveId(null)}
              aria-label={`${item.label}: ${item.valueLabel}${item.sublabel ? `, ${item.sublabel}` : ''}`}
              className={`rounded-md py-1 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? 'opacity-60' : 'opacity-100'
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs sm:text-sm">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                  <CivicLink
                    text={item.label}
                    destination={item.destination}
                    targetRecordId={item.targetRecordId}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    <span>{item.label}</span>
                    {item.targetRecordId && (
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                  </CivicLink>
                  {item.sublabel && (
                    <span className="text-xs text-[#56685d]">
                      · {item.sublabel}
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-2.5 font-mono text-xs tabular-nums shrink-0">
                  {item.meta && (
                    <span className="text-[#6c7d72]">{item.meta}</span>
                  )}
                  <span className="font-semibold text-[#1a211d]">
                    {item.valueLabel}
                  </span>
                </div>
              </div>

              <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                <div
                  className="h-full rounded-full transition-opacity duration-150"
                  style={{
                    width: `${widthPct}%`,
                    backgroundColor: item.color ?? '#245c3a',
                  }}
                />
              </div>

            </div>
          );
        })}
      </div>

      {activeItem && activeItem.detail && (
        <div className="mt-4 rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2.5 text-xs text-[#3a4a40]">
          <span className="font-semibold text-[#1a211d]">{activeItem.label}:</span>{' '}
          <span>{activeItem.detail}</span>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. STACKED SPLIT HORIZONTAL BAR (e.g., Super PAC Oppose vs. Support)
// ---------------------------------------------------------------------------
function StackedSplitVisual({
  primarySeriesName,
  secondarySeriesName,
  primaryColor,
  secondaryColor,
  items,
  onOpenRecordId,
}: {
  primarySeriesName: string;
  secondarySeriesName: string;
  primaryColor: string;
  secondaryColor: string;
  items: StackedSplitItem[];
  onOpenRecordId?: (recordId: string) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const maxTotal = Math.max(...items.map((i) => i.totalValue), 1);
  const activeItem = items.find((i) => i.id === activeId) ?? null;

  return (
    <div className="mt-4">
      <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-[#4f6055]">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-xs"
            style={{ backgroundColor: primaryColor }}
            aria-hidden="true"
          />
          <span>{primarySeriesName}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-xs"
            style={{ backgroundColor: secondaryColor }}
            aria-hidden="true"
          />
          <span>{secondarySeriesName}</span>
        </span>
      </div>

      <div className="space-y-4">
        {items.map((item) => {
          const totalWidthPct = Math.max(8, (item.totalValue / maxTotal) * 100);
          const isActive = activeId === item.id;
          const isDimmed = activeId != null && !isActive;

          return (
            <div
              key={item.id}
              tabIndex={0}
              onMouseEnter={() => setActiveId(item.id)}
              onMouseLeave={() => setActiveId(null)}
              onFocus={() => setActiveId(item.id)}
              onBlur={() => setActiveId(null)}
              aria-label={`${item.label}: ${item.totalLabel} total. ${item.primaryText}, ${item.secondaryText}`}
              className={`rounded-md py-0.5 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? 'opacity-60' : 'opacity-100'
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs sm:text-sm">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                  <CivicLink
                    text={item.label}
                    destination={item.destination}
                    targetRecordId={item.targetRecordId}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    <span>{item.label}</span>
                    {item.targetRecordId && (
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                  </CivicLink>
                  {item.sublabel && (
                    <span className="text-xs text-[#56685d]">
                      · {item.sublabel}
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-2.5 font-mono text-xs tabular-nums shrink-0">
                  <span className="text-[#6c7d72]">
                    {item.primaryPct >= item.secondaryPct
                      ? `${item.primaryPct}% oppose`
                      : `${item.secondaryPct}% support`}
                  </span>
                  <span className="font-semibold text-[#1a211d]">
                    {item.totalLabel}
                  </span>
                </div>
              </div>

              <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                <div
                  className="flex h-full overflow-hidden rounded-full"
                  style={{ width: `${totalWidthPct}%` }}
                >
                  {item.primaryPct > 0 && (
                    <div
                      className="h-full"
                      style={{
                        width: `${item.primaryPct}%`,
                        backgroundColor: primaryColor,
                      }}
                    />
                  )}
                  {item.secondaryPct > 0 && (
                    <div
                      className="h-full"
                      style={{
                        width: `${item.secondaryPct}%`,
                        backgroundColor: secondaryColor,
                      }}
                    />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Hover detail footer */}
      <div className="mt-4 min-h-[44px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40] flex flex-wrap items-center justify-between gap-2">
        {activeItem ? (
          <>
            <div>
              <span className="font-semibold text-[#1a211d]">
                {activeItem.label}
              </span>
              {activeItem.detail && (
                <span className="ml-2 text-[#4f6055]">{activeItem.detail}</span>
              )}
            </div>
            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span style={{ color: primaryColor }} className="font-semibold">
                {activeItem.primaryText}
              </span>
              <span style={{ color: secondaryColor }} className="font-semibold">
                {activeItem.secondaryText}
              </span>
            </div>
          </>
        ) : (
          <span className="text-[#6c7d72]">
            Hover or focus any spender bar to inspect exact oppose vs. support ad totals and top targeted race.
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. 2D BUBBLE SCATTER PLOT (Patients vs. Avg Annual Cost, size = Total Spend)
// ---------------------------------------------------------------------------
function BubbleScatterVisual({
  xAxisLabel,
  yAxisLabel,
  sizeNote,
  xUnit,
  yUnit,
  quadrantLabels,
  legend,
  points,
}: {
  xAxisLabel: string;
  yAxisLabel: string;
  sizeNote: string;
  xUnit: 'count' | 'usd';
  yUnit: 'usd' | 'count';
  quadrantLabels?: { topLeft: string; bottomRight: string };
  legend: { key: string; label: string; color: string }[];
  points: BubblePoint[];
}) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const W = 680;
  const H = 320;
  const padL = 68;
  const padR = 32;
  const padT = 26;
  const padB = 50;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const { xDomain, yDomain, plotted } = useMemo(() => {
    const xd = computeLogDomain(
      points.map((p) => p.xValue),
      xUnit
    );
    const yd = computeLogDomain(
      points.map((p) => p.yValue),
      yUnit
    );
    const sizes = points.map((p) => p.sizeValue);
    const minS = Math.min(...sizes, 0);
    const maxS = Math.max(...sizes, 1);

    const rawPoints = points.map((pt) => {
      const xPct = projectLogPercent(pt.xValue, xd.min, xd.max);
      const yPct = projectLogPercent(pt.yValue, yd.min, yd.max);
      const cx = padL + (xPct / 100) * plotW;
      const cy = padT + ((100 - yPct) / 100) * plotH;
      const r = computeBubbleRadius(pt.sizeValue, minS, maxS, 11, 27);
      return { pt, cx, cy, r };
    });

    // Deterministic 8-way smart label placement with leader lines when offset
    const placedLabels: { x: number; y: number; w: number; h: number }[] = [];
    const withLabels = rawPoints.map((item) => {
      const shortBrand = item.pt.label.split(' (')[0];
      const estW = Math.min(130, shortBrand.length * 7.2 + 10);
      const estH = 15;

      const candidates = [
        { dx: item.r + 9, dy: 4, anchor: 'start' as const, needsLeader: false },
        { dx: 0, dy: -(item.r + 10), anchor: 'middle' as const, needsLeader: false },
        { dx: -(item.r + 9), dy: 4, anchor: 'end' as const, needsLeader: false },
        { dx: 0, dy: item.r + 16, anchor: 'middle' as const, needsLeader: false },
        { dx: -(item.r + 16), dy: -(item.r + 14), anchor: 'end' as const, needsLeader: true },
        { dx: item.r + 16, dy: item.r + 18, anchor: 'start' as const, needsLeader: true },
        { dx: item.r + 16, dy: -(item.r + 14), anchor: 'start' as const, needsLeader: true },
        { dx: -(item.r + 16), dy: item.r + 18, anchor: 'end' as const, needsLeader: true },
      ];

      let chosen = candidates[0];
      let chosenBox = { x: item.cx, y: item.cy, w: estW, h: estH };

      for (const c of candidates) {
        const lx = item.cx + c.dx;
        const ly = item.cy + c.dy;
        const left =
          c.anchor === 'start'
            ? lx
            : c.anchor === 'end'
              ? lx - estW
              : lx - estW / 2;
        const right = left + estW;
        const top = ly - estH;
        const bottom = ly + 2;

        const inBounds =
          left >= padL + 2 && right <= W - 6 && top >= padT + 4 && bottom <= padT + plotH - 4;
        const overlapsBubble = rawPoints.some((other) => {
          if (other.pt.id === item.pt.id) return false;
          const closestX = Math.max(left, Math.min(other.cx, right));
          const closestY = Math.max(top, Math.min(other.cy, bottom));
          const dist = Math.hypot(other.cx - closestX, other.cy - closestY);
          return dist < other.r + 6;
        });
        const overlapsLabel = placedLabels.some(
          (pl) =>
            !(
              right < pl.x - 6 ||
              left > pl.x + pl.w + 6 ||
              bottom < pl.y - 4 ||
              top > pl.y + pl.h + 4
            )
        );

        if (inBounds && !overlapsBubble && !overlapsLabel) {
          chosen = c;
          chosenBox = { x: left, y: top, w: estW, h: estH };
          break;
        }
      }

      placedLabels.push(chosenBox);

      return {
        ...item,
        shortBrand,
        labelX: item.cx + chosen.dx,
        labelY: item.cy + chosen.dy,
        labelAnchor: chosen.anchor,
        needsLeader: chosen.needsLeader,
      };
    });

    return { xDomain: xd, yDomain: yd, plotted: withLabels };
  }, [points, xUnit, yUnit, plotW, plotH]);

  const activePoint = points.find((p) => p.id === activeId) ?? null;

  return (
    <div className="mt-4">
      {/* Legend + bubble size note */}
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
        <span className="font-mono text-[11px] text-[#6c7d72]">{sizeNote}</span>
      </div>

      <div className="w-full overflow-hidden rounded-lg border border-[#edf1eb] bg-[#fcfcf7] p-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full block"
          role="img"
          aria-label={`Bubble scatter plot comparing ${xAxisLabel} and ${yAxisLabel}`}
        >
          {/* Subtle quadrant reference lines */}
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

          {/* Quadrant context labels positioned in open corners */}
          {quadrantLabels && (
            <>
              <text
                x={padL + 8}
                y={padT - 8}
                fontSize="10"
                fill="#7a8c80"
                className="font-sans"
              >
                {quadrantLabels.topLeft}
              </text>
              <text
                x={padL + plotW - 4}
                y={padT - 8}
                textAnchor="end"
                fontSize="10"
                fill="#7a8c80"
                className="font-sans"
              >
                {quadrantLabels.bottomRight}
              </text>
            </>
          )}

          {/* Y-axis ticks & gridlines */}
          {yDomain.ticks.map((t) => {
            const pct = projectLogPercent(t.value, yDomain.min, yDomain.max);
            const y = padT + ((100 - pct) / 100) * plotH;
            return (
              <g key={`y-${t.value}`}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke="#eef2ec"
                />
                <text
                  x={padL - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#6c7d72"
                  className="font-mono"
                >
                  {t.label}
                </text>
              </g>
            );
          })}

          {/* X-axis ticks & gridlines */}
          {xDomain.ticks.map((t) => {
            const pct = projectLogPercent(t.value, xDomain.min, xDomain.max);
            const x = padL + (pct / 100) * plotW;
            return (
              <g key={`x-${t.value}`}>
                <line
                  x1={x}
                  y1={padT}
                  x2={x}
                  y2={padT + plotH}
                  stroke="#eef2ec"
                />
                <text
                  x={x}
                  y={padT + plotH + 18}
                  textAnchor="middle"
                  fontSize="11"
                  fill="#6c7d72"
                  className="font-mono"
                >
                  {t.label}
                </text>
              </g>
            );
          })}

          {/* Axes frame */}
          <line
            x1={padL}
            y1={padT + plotH}
            x2={padL + plotW}
            y2={padT + plotH}
            stroke="#bbcaba"
          />
          <line
            x1={padL}
            y1={padT}
            x2={padL}
            y2={padT + plotH}
            stroke="#bbcaba"
          />

          {/* Axis Titles */}
          <text
            x={padL + plotW / 2}
            y={H - 10}
            textAnchor="middle"
            fontSize="11"
            fontWeight="600"
            fill="#4f6055"
          >
            {xAxisLabel}
          </text>
          <text
            x={16}
            y={padT + plotH / 2}
            textAnchor="middle"
            fontSize="11"
            fontWeight="600"
            fill="#4f6055"
            transform={`rotate(-90 16 ${padT + plotH / 2})`}
          >
            {yAxisLabel}
          </text>

          {/* Bubbles & inline labels */}
          {plotted.map(({ pt, cx, cy, r, shortBrand, labelX, labelY, labelAnchor, needsLeader }) => {
            const isActive = activeId === pt.id;
            const isDimmed = activeId != null && !isActive;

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
                style={{
                  opacity: isDimmed ? 0.35 : 1,
                  transition: 'opacity 150ms ease',
                  cursor: 'pointer',
                  outline: 'none',
                }}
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
                  fontSize="11.5"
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

      {/* Hover / Focus Detail Bar */}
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
              <span className="font-semibold text-[#9a6510]">
                {activePoint.yLabel}
              </span>
            </div>
          </>
        ) : (
          <div className="text-[#6c7d72]">
            Hover or click any bubble to inspect manufacturer, total public spending, patient count, and average annual cost per patient.
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. DUMBBELL / MULTI-DOT TRACK VISUAL (0% to 100% Crossover Scorecards)
// ---------------------------------------------------------------------------
function DumbbellVisual({
  min,
  max,
  unit,
  series,
  items,
  onOpenRecordId,
}: {
  min: number;
  max: number;
  unit: string;
  series: { key: string; label: string; color: string }[];
  items: DumbbellItem[];
  onOpenRecordId?: (recordId: string) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const seriesByKey = new Map(series.map((s) => [s.key, s]));
  const activeItem = items.find((i) => i.id === activeId) ?? null;
  const ticks = [0, 25, 50, 75, 100];

  return (
    <div className="mt-4">
      {/* Series Legend */}
      <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-[#4f6055]">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: s.color }}
              aria-hidden="true"
            />
            <span>{s.label}</span>
          </span>
        ))}
      </div>

      {/* Axis header */}
      <div className="hidden sm:grid sm:grid-cols-[200px_1fr_140px] items-center gap-4 pb-2 border-b border-[#dfe5dc] text-[11px] font-mono text-[#6c7d72]">
        <span className="font-sans font-semibold">Lawmaker</span>
        <div className="relative h-4">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute -translate-x-1/2 tabular-nums"
              style={{ left: `${t}%` }}
            >
              {t}
              {unit}
            </span>
          ))}
        </div>
        <span className="text-right font-sans font-semibold">
          LCV / Her / AFL
        </span>
      </div>

      <div className="divide-y divide-[#edf1eb]">
        {items.map((item) => {
          const span = computeDumbbellSpan(item.dots.map((d) => d.value));
          const leftPct = projectLinearPercent(span.min, min, max);
          const rightPct = projectLinearPercent(span.max, min, max);
          const isActive = activeId === item.id;
          const isDimmed = activeId != null && !isActive;

          const dotBySeries = new Map(item.dots.map((d) => [d.seriesKey, d]));

          return (
            <div
              key={item.id}
              tabIndex={0}
              onMouseEnter={() => setActiveId(item.id)}
              onMouseLeave={() => setActiveId(null)}
              onFocus={() => setActiveId(item.id)}
              onBlur={() => setActiveId(null)}
              aria-label={`${item.label} (${item.sublabel ?? ''}): ${item.dots.map((d) => `${seriesByKey.get(d.seriesKey)?.label ?? d.seriesKey} ${d.label}`).join(', ')}`}
              className={`grid grid-cols-1 sm:grid-cols-[200px_1fr_140px] items-center gap-2 sm:gap-4 py-3 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? 'opacity-55' : 'opacity-100'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-[#1a211d] truncate">
                  <CivicLink
                    text={item.label}
                    colKey="lawmaker"
                    destination={item.destination}
                    targetRecordId={item.targetRecordId}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    <span className="truncate">{item.label}</span>
                    {item.targetRecordId && (
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                  </CivicLink>
                </div>
                {item.sublabel && (
                  <div className="font-mono text-[11px] text-[#6c7d72]">
                    {item.sublabel}
                  </div>
                )}
              </div>

              {/* 0-100% dumbbell track */}
              <div className="relative h-6 flex items-center">
                {/* Vertical guide ticks */}
                {ticks.map((t) => (
                  <span
                    key={t}
                    className={`pointer-events-none absolute top-1 bottom-1 w-px ${
                      t === 50 ? 'bg-[#cfd8cc]' : 'bg-[#edf1eb]'
                    }`}
                    style={{ left: `${t}%` }}
                  />
                ))}
                {/* Base rail */}
                <div className="h-1 w-full rounded-full bg-[#edf1eb]" />
                {/* Connecting span line between min & max dot */}
                <div
                  className="absolute h-1.5 rounded-full bg-[#bbcaba]"
                  style={{
                    left: `${leftPct}%`,
                    width: `${Math.max(1, rightPct - leftPct)}%`,
                  }}
                />
                {/* Series dots */}
                {item.dots.map((d, dotIdx) => {
                  const pos = projectLinearPercent(d.value, min, max);
                  const sMeta = seriesByKey.get(d.seriesKey);
                  // Slight vertical jitter only when two dots share exact same value
                  const duplicateBefore = item.dots
                    .slice(0, dotIdx)
                    .some((prev) => Math.abs(prev.value - d.value) <= 2);
                  return (
                    <span
                      key={d.seriesKey}
                      title={`${sMeta?.label ?? d.seriesKey}: ${d.label}`}
                      className="absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-white shadow-xs transition-transform duration-150"
                      style={{
                        left: `${pos}%`,
                        top: duplicateBefore ? '2px' : '50%',
                        transform: duplicateBefore
                          ? 'translateX(-50%)'
                          : 'translate(-50%, -50%)',
                        backgroundColor: sMeta?.color ?? '#245c3a',
                      }}
                    />
                  );
                })}
              </div>

              {/* Compact tabular score triplet */}
              <div className="flex items-center justify-start sm:justify-end gap-1.5 font-mono text-xs tabular-nums whitespace-nowrap">
                {series.map((s, idx) => {
                  const dot = dotBySeries.get(s.key);
                  return (
                    <span key={s.key} className="inline-flex items-center">
                      {idx > 0 && (
                        <span className="mr-1.5 text-[#bbcaba]">/</span>
                      )}
                      <span
                        className="font-semibold"
                        style={{ color: dot ? s.color : '#8a9990' }}
                      >
                        {dot ? dot.label : 'N/A'}
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Hover detail footer */}
      <div className="mt-3 min-h-[44px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40] flex flex-wrap items-center justify-between gap-2">
        {activeItem ? (
          <>
            <div>
              <span className="font-semibold text-[#1a211d]">
                {activeItem.label}
              </span>
              {activeItem.spreadLabel && (
                <span className="ml-2 font-mono text-[#4f6055]">
                  ({activeItem.spreadLabel})
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
              {activeItem.dots.map((d) => {
                const s = seriesByKey.get(d.seriesKey);
                return (
                  <span
                    key={d.seriesKey}
                    className="font-semibold"
                    style={{ color: s?.color ?? '#1a211d' }}
                  >
                    {s?.label ?? d.seriesKey}: {d.label}
                  </span>
                );
              })}
            </div>
          </>
        ) : (
          <span className="text-[#6c7d72]">
            Hover or focus any lawmaker track to compare exact environmental, conservative, and labor ratings side by side.
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. LOG-SCALE DOLLAR RANGE BAR VISUAL (STOCK Act Bracket Trades)
// ---------------------------------------------------------------------------
function RangeBarVisual({
  minBound,
  maxBound,
  ticks,
  legend,
  items,
}: {
  minBound: number;
  maxBound: number;
  ticks: { value: number; label: string }[];
  legend: { key: string; label: string; color: string }[];
  items: RangeBarItem[];
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeItem = items.find((i) => i.id === activeId) ?? null;

  return (
    <div className="mt-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#4f6055]">
        <div className="flex flex-wrap items-center gap-4">
          {legend.map((l) => (
            <span key={l.key} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: l.color }}
                aria-hidden="true"
              />
              <span>{l.label}</span>
            </span>
          ))}
        </div>
        <span className="font-mono text-[11px] text-[#6c7d72]">
          Log dollar scale (disclosed range)
        </span>
      </div>

      {/* Log axis ticks */}
      <div className="hidden sm:grid sm:grid-cols-[220px_1fr_132px] items-center gap-4 pb-2 border-b border-[#dfe5dc] text-[11px] font-mono text-[#6c7d72]">
        <span className="font-sans font-semibold">Asset & Owner</span>
        <div className="relative h-4">
          {ticks.map((t) => {
            const pct = projectLogPercent(t.value, minBound, maxBound);
            return (
              <span
                key={t.value}
                className="absolute -translate-x-1/2 tabular-nums"
                style={{ left: `${pct}%` }}
              >
                {t.label}
              </span>
            );
          })}
        </div>
        <span className="text-right font-sans font-semibold">
          Reported Range
        </span>
      </div>

      <div className="divide-y divide-[#edf1eb]">
        {items.map((item) => {
          const leftPct = projectLogPercent(item.lowValue, minBound, maxBound);
          const rightPct = projectLogPercent(item.highValue, minBound, maxBound);
          const isActive = activeId === item.id;
          const isDimmed = activeId != null && !isActive;

          return (
            <div
              key={item.id}
              tabIndex={0}
              onMouseEnter={() => setActiveId(item.id)}
              onMouseLeave={() => setActiveId(null)}
              onFocus={() => setActiveId(item.id)}
              onBlur={() => setActiveId(null)}
              aria-label={`${item.label}: ${item.directionLabel}, ${item.rangeLabel}${item.dateLabel ? ` on ${item.dateLabel}` : ''}`}
              className={`grid grid-cols-1 sm:grid-cols-[220px_1fr_132px] items-center gap-2 sm:gap-4 py-3 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? 'opacity-55' : 'opacity-100'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-[#1a211d] truncate">
                  <CivicLink
                    text={item.label}
                    colKey="entity"
                    destination={item.destination}
                    className="font-semibold"
                  />
                </div>
                <div className="mt-0.5 text-[11px] text-[#56685d] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span
                    className="font-semibold whitespace-nowrap"
                    style={{ color: item.color }}
                  >
                    {item.directionLabel}
                  </span>
                  {item.sublabel && (
                    <span className="whitespace-nowrap">· {item.sublabel}</span>
                  )}
                  {item.dateLabel && (
                    <span className="font-mono text-[#6c7d72] whitespace-nowrap">
                      · {item.dateLabel}
                    </span>
                  )}
                </div>
              </div>

              {/* Range bar track */}
              <div className="relative h-6 flex items-center">
                {ticks.map((t) => {
                  const pct = projectLogPercent(t.value, minBound, maxBound);
                  return (
                    <span
                      key={t.value}
                      className="pointer-events-none absolute top-1 bottom-1 w-px bg-[#edf1eb]"
                      style={{ left: `${pct}%` }}
                    />
                  );
                })}
                <div className="h-1 w-full rounded-full bg-[#edf1eb]" />
                <div
                  className="absolute h-2.5 rounded-full"
                  style={{
                    left: `${leftPct}%`,
                    width: `${Math.max(4, rightPct - leftPct)}%`,
                    backgroundColor: item.color,
                  }}
                />
                <span
                  className="absolute h-3 w-1 rounded-xs"
                  style={{
                    left: `${leftPct}%`,
                    backgroundColor: item.color,
                  }}
                />
                <span
                  className="absolute h-3 w-1 rounded-xs -translate-x-full"
                  style={{
                    left: `${Math.max(leftPct + 4, rightPct)}%`,
                    backgroundColor: item.color,
                  }}
                />
              </div>

              <div className="font-mono text-[11px] sm:text-xs font-semibold tabular-nums text-[#1a211d] sm:text-right">
                {item.rangeLabel}
              </div>
            </div>
          );
        })}
      </div>

      {/* Hover detail footer */}
      <div className="mt-3 min-h-[42px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40]">
        {activeItem ? (
          <div>
            <span className="font-semibold text-[#1a211d]">
              {activeItem.label}
            </span>
            <span className="mx-1.5 text-[#bbcaba]">·</span>
            <span style={{ color: activeItem.color }} className="font-semibold">
              {activeItem.directionLabel}
            </span>
            <span className="mx-1.5 text-[#bbcaba]">·</span>
            <span className="font-mono tabular-nums">{activeItem.rangeLabel}</span>
            {activeItem.detail && (
              <span className="ml-2 text-[#56685d]">{activeItem.detail}</span>
            )}
          </div>
        ) : (
          <span className="text-[#6c7d72]">
            STOCK Act disclosures report dollar ranges rather than exact amounts. Hover or focus any trade bar for full filing context.
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. 2x2 COVERAGE METRIC GRID (Heterogeneous Cohorts with Mixed Units)
// ---------------------------------------------------------------------------
function CoverageGridVisual({
  items,
  onOpenRecordId,
}: {
  items: CoverageCardItem[];
  onOpenRecordId?: (recordId: string) => void;
}) {
  const accentMap: Record<NonNullable<CoverageCardItem['tone']>, string> = {
    forest: 'text-[#245c3a]',
    marigold: 'text-[#9a6510]',
    teal: 'text-[#2f6f8f]',
    crimson: 'text-[#b84434]',
  };

  return (
    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
      {items.map((item) => {
        const accent = accentMap[item.tone ?? 'forest'];
        return (
          <div
            key={item.id}
            className="rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] p-4 flex flex-col justify-between gap-3"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#1a211d]">
                  <CivicLink
                    text={item.title}
                    destination={item.destination}
                    targetRecordId={item.targetRecordId}
                    className="font-semibold"
                  />
                </h3>
                {item.targetRecordId && onOpenRecordId && (
                  <button
                    type="button"
                    onClick={() => onOpenRecordId(item.targetRecordId!)}
                    className="inline-flex items-center gap-0.5 text-xs font-medium text-[#245c3a] hover:underline cursor-pointer shrink-0"
                  >
                    <span>Open</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#4f6055]">
                {item.description}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-[#e5ebe2] pt-3">
              <div>
                <div className="text-[11px] text-[#6c7d72]">
                  {item.primaryLabel}
                </div>
                <div
                  className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${accent}`}
                >
                  {item.primaryMetric}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#6c7d72]">
                  {item.secondaryLabel}
                </div>
                <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#1a211d]">
                  {item.secondaryMetric}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. THRESHOLD QUEUE BAR VISUAL (e.g., Active OIRA Rules vs. 90-Day Benchmark)
// ---------------------------------------------------------------------------
function ThresholdBarsVisual({
  thresholdValue,
  thresholdLabel,
  unitLabel,
  items,
  onOpenRecordId,
}: {
  thresholdValue: number;
  thresholdLabel: string;
  unitLabel: string;
  items: ThresholdBarItem[];
  onOpenRecordId?: (recordId: string) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const rawMax = Math.max(
    thresholdValue * 1.25,
    ...items.map((i) => Math.abs(i.value))
  );
  const axisMax = computeNiceAxisMax(rawMax);
  const thresholdPct = projectLinearPercent(thresholdValue, 0, axisMax);
  const ticks = [0, Math.round(axisMax * 0.5), axisMax];
  const activeItem = items.find((i) => i.id === activeId) ?? null;

  return (
    <div className="mt-4">
      {/* Legend */}
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-[#4f6055]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#b84434]" aria-hidden="true" />
          <span>Past {thresholdValue}{unitLabel} limit</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#d99b1e]" aria-hidden="true" />
          <span>Approaching limit</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#245c3a]" aria-hidden="true" />
          <span>Within standard window</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-3 w-0 border-l-2 border-dashed border-[#b84434]"
            aria-hidden="true"
          />
          <span>{thresholdLabel}</span>
        </span>
      </div>

      {/* Axis header */}
      <div className="hidden sm:grid sm:grid-cols-[240px_1fr_140px] items-end gap-4 pb-2 border-b border-[#dfe5dc] text-[11px] font-mono text-[#6c7d72]">
        <span className="font-sans font-semibold">Active Rule & Agency</span>
        <div className="relative h-8">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute bottom-0 -translate-x-1/2 tabular-nums"
              style={{ left: `${projectLinearPercent(t, 0, axisMax)}%` }}
            >
              {t}
              {unitLabel}
            </span>
          ))}
          <span
            className="absolute top-0 -translate-x-1/2 font-sans text-[10px] font-semibold text-[#b84434] whitespace-nowrap"
            style={{ left: `${thresholdPct}%` }}
          >
            {thresholdValue}
            {unitLabel} limit
          </span>
        </div>
        <span className="text-right font-sans font-semibold">Hold & Meetings</span>
      </div>

      <div className="divide-y divide-[#edf1eb]">
        {items.map((item) => {
          const widthPct = Math.max(4, projectLinearPercent(item.value, 0, axisMax));
          const isOver = item.value > thresholdValue;
          const isNear = !isOver && item.value >= thresholdValue * 0.75;
          const barColor = isOver ? '#b84434' : isNear ? '#d99b1e' : '#245c3a';
          const statusColor = isOver
            ? 'text-[#b84434]'
            : isNear
              ? 'text-[#9a6510]'
              : 'text-[#245c3a]';
          const isActive = activeId === item.id;
          const isDimmed = activeId != null && !isActive;

          return (
            <div
              key={item.id}
              tabIndex={0}
              onMouseEnter={() => setActiveId(item.id)}
              onMouseLeave={() => setActiveId(null)}
              onFocus={() => setActiveId(item.id)}
              onBlur={() => setActiveId(null)}
              aria-label={`${item.label}: ${item.valueLabel}${item.meta ? `, ${item.meta}` : ''}`}
              className={`grid grid-cols-1 sm:grid-cols-[240px_1fr_140px] items-center gap-2 sm:gap-4 py-3 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245c3a] ${
                isDimmed ? 'opacity-55' : 'opacity-100'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-[#1a211d] truncate">
                  <CivicLink
                    text={item.label}
                    destination={item.destination}
                    targetRecordId={item.targetRecordId}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    <span className="truncate">{item.label}</span>
                    {item.targetRecordId && (
                      <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                  </CivicLink>
                </div>
                {item.sublabel && (
                  <div className="mt-0.5 text-[11px] text-[#56685d] truncate">
                    {item.sublabel}
                  </div>
                )}
              </div>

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
                  style={{ left: `${thresholdPct}%` }}
                />
              </div>

              <div className="flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 sm:gap-0 font-mono text-xs tabular-nums whitespace-nowrap">
                <span className={`font-semibold ${statusColor}`}>{item.valueLabel}</span>
                {item.meta && (
                  <span className="text-[11px] text-[#56685d]">{item.meta}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Hover detail footer */}
      <div className="mt-3 min-h-[44px] rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] px-3.5 py-2 text-xs text-[#3a4a40]">
        {activeItem ? (
          <div>
            <span className="font-semibold text-[#1a211d]">{activeItem.label}</span>
            {activeItem.detail && (
              <span className="ml-2 text-[#4f6055]">{activeItem.detail}</span>
            )}
          </div>
        ) : (
          <span className="text-[#6c7d72]">
            Hover or focus any active rulemaking bar to inspect RIN, White House submission date, and outside-party meeting activity.
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// DISPATCHER
// ---------------------------------------------------------------------------
export function TableVisualizer({
  visual,
  onOpenRecordId,
}: TableVisualizerProps) {
  switch (visual.kind) {
    case 'ranked-bar':
      return (
        <RankedBarVisual
          legend={visual.legend}
          items={visual.items}
          onOpenRecordId={onOpenRecordId}
        />
      );
    case 'stacked-split':
      return (
        <StackedSplitVisual
          primarySeriesName={visual.primarySeriesName}
          secondarySeriesName={visual.secondarySeriesName}
          primaryColor={visual.primaryColor}
          secondaryColor={visual.secondaryColor}
          items={visual.items}
          onOpenRecordId={onOpenRecordId}
        />
      );
    case 'bubble-scatter':
      return (
        <BubbleScatterVisual
          xAxisLabel={visual.xAxisLabel}
          yAxisLabel={visual.yAxisLabel}
          sizeNote={visual.sizeNote}
          xUnit={visual.xUnit}
          yUnit={visual.yUnit}
          quadrantLabels={visual.quadrantLabels}
          legend={visual.legend}
          points={visual.points}
        />
      );
    case 'dumbbell':
      return (
        <DumbbellVisual
          min={visual.min}
          max={visual.max}
          unit={visual.unit}
          series={visual.series}
          items={visual.items}
          onOpenRecordId={onOpenRecordId}
        />
      );
    case 'range-bar':
      return (
        <RangeBarVisual
          minBound={visual.minBound}
          maxBound={visual.maxBound}
          ticks={visual.ticks}
          legend={visual.legend}
          items={visual.items}
        />
      );
    case 'threshold-bars':
      return (
        <ThresholdBarsVisual
          thresholdValue={visual.thresholdValue}
          thresholdLabel={visual.thresholdLabel}
          unitLabel={visual.unitLabel}
          items={visual.items}
          onOpenRecordId={onOpenRecordId}
        />
      );
    case 'coverage-grid':
      return (
        <CoverageGridVisual
          items={visual.items}
          onOpenRecordId={onOpenRecordId}
        />
      );
  }
}
