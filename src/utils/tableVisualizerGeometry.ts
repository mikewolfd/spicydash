import type { BubblePoint, ThresholdBarItem } from '../types/visualizations';
import {
  computeBubbleRadius,
  computeLogDomain,
  computeNiceAxisMax,
  projectLinearPercent,
  projectLogPercent,
} from './chartMath';

/** Circle area is proportional to the value, measured from zero, so a tenth of the money is a tenth of the area. */
const MAX_BUBBLE_RADIUS = 27;

export interface PlottedBubblePoint {
  pt: BubblePoint;
  cx: number;
  cy: number;
  r: number;
  shortBrand: string;
  labelX: number;
  labelY: number;
  labelAnchor: 'start' | 'middle' | 'end';
  needsLeader: boolean;
  showLabel: boolean;
}

export interface BubbleScatterLayout {
  width: number;
  height: number;
  padL: number;
  padR: number;
  padT: number;
  padB: number;
  plotW: number;
  plotH: number;
  xTicks: { value: number; label: string; x: number }[];
  yTicks: { value: number; label: string; y: number }[];
  plotted: PlottedBubblePoint[];
}

export function computeBubbleScatterLayout(
  points: BubblePoint[],
  xUnit: 'count' | 'usd',
  yUnit: 'usd' | 'count'
): BubbleScatterLayout {
  const width = 680;
  const height = 320;
  const padL = 68;
  const padR = 32;
  const padT = 26;
  const padB = 50;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xd = computeLogDomain(
    points.map((p) => p.xValue),
    xUnit
  );
  const yd = computeLogDomain(
    points.map((p) => p.yValue),
    yUnit
  );
  const sizes = points.map((p) => p.sizeValue);
  const maxS = Math.max(...sizes, 1);

  const rawPoints = points.map((pt) => {
    const xPct = projectLogPercent(pt.xValue, xd.min, xd.max);
    const yPct = projectLogPercent(pt.yValue, yd.min, yd.max);
    const cx = padL + (xPct / 100) * plotW;
    const cy = padT + ((100 - yPct) / 100) * plotH;
    const r = computeBubbleRadius(pt.sizeValue, 0, maxS, 0, MAX_BUBBLE_RADIUS);
    return { pt, cx, cy, r };
  });

  // Deterministic 8-way smart label placement with leader lines when offset
  const placedLabels: { x: number; y: number; w: number; h: number }[] = [];
  const plotted: PlottedBubblePoint[] = rawPoints.map((item) => {
    const shortBrand = item.pt.label.split(' (')[0];
    const estW = Math.min(130, shortBrand.length * 7.6 + 12);
    const estH = 16;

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
    let showLabel = false;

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
        left >= padL + 2 &&
        right <= width - 6 &&
        top >= padT + 4 &&
        bottom <= padT + plotH - 4;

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
            bottom < pl.y - 6 ||
            top > pl.y + pl.h + 6
          )
      );

      if (inBounds && !overlapsBubble && !overlapsLabel) {
        chosen = c;
        chosenBox = { x: left, y: top, w: estW, h: estH };
        showLabel = true;
        break;
      }
    }

    if (showLabel) {
      placedLabels.push(chosenBox);
    }

    return {
      ...item,
      shortBrand,
      labelX: item.cx + chosen.dx,
      labelY: item.cy + chosen.dy,
      labelAnchor: chosen.anchor,
      needsLeader: chosen.needsLeader,
      showLabel,
    };
  });

  const xTicks = xd.ticks.map((t) => ({
    value: t.value,
    label: t.label,
    x: padL + (projectLogPercent(t.value, xd.min, xd.max) / 100) * plotW,
  }));

  const yTicks = yd.ticks.map((t) => ({
    value: t.value,
    label: t.label,
    y: padT + ((100 - projectLogPercent(t.value, yd.min, yd.max)) / 100) * plotH,
  }));

  return {
    width,
    height,
    padL,
    padR,
    padT,
    padB,
    plotW,
    plotH,
    xTicks,
    yTicks,
    plotted,
  };
}

export interface ThresholdBarRowLayout {
  item: ThresholdBarItem;
  widthPct: number;
  barColor: string;
  statusColorClass: string;
}

export interface ThresholdBarsLayout {
  axisMax: number;
  thresholdPct: number;
  ticks: { value: number; pct: number }[];
  rows: ThresholdBarRowLayout[];
}

export function computeThresholdBarsLayout(
  items: ThresholdBarItem[],
  thresholdValue: number
): ThresholdBarsLayout {
  const rawMax = Math.max(
    thresholdValue * 1.25,
    ...items.map((i) => Math.abs(i.value))
  );
  const axisMax = computeNiceAxisMax(rawMax);
  const thresholdPct = projectLinearPercent(thresholdValue, 0, axisMax);
  const ticks = [0, Math.round(axisMax * 0.5), axisMax].map((value) => ({
    value,
    pct: projectLinearPercent(value, 0, axisMax),
  }));

  const rows: ThresholdBarRowLayout[] = items.map((item) => {
    const widthPct = Math.max(0, projectLinearPercent(item.value, 0, axisMax));
    const isOver = item.value > thresholdValue;
    const isNear = !isOver && item.value >= thresholdValue * 0.75;
    const barColor = isOver
      ? 'var(--color-chart-4)'
      : isNear
        ? 'var(--color-chart-2)'
        : 'var(--color-chart-1)';
    const statusColorClass = isOver
      ? 'text-err-ink'
      : isNear
        ? 'text-warn-ink'
        : 'text-link';
    return { item, widthPct, barColor, statusColorClass };
  });

  return { axisMax, thresholdPct, ticks, rows };
}
