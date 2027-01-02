import type { BubblePoint } from '../types/visualizations';
import {
  computeBubbleRadius,
  computeLogDomain,
  projectLogPercent,
} from './chartMath';

/** Circle area is proportional to the value, measured from zero, so a tenth of the money is a tenth of the area. */
const MAX_BUBBLE_RADIUS = 27;

export function bubbleRadius(value: number, maxValue: number): number {
  return computeBubbleRadius(value, 0, maxValue, 0, MAX_BUBBLE_RADIUS);
}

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
  const width = 760;
  const height = 432;
  const padL = 72;
  const padR = 48;
  const padT = 42;
  const padB = 82;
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
    const r = bubbleRadius(pt.sizeValue, maxS);
    return { pt, cx, cy, r };
  });

  // Deterministic 12-way smart label placement with leader lines so clustered top-15 points stay legible.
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
      { dx: -(item.r + 18), dy: -(item.r + 14), anchor: 'end' as const, needsLeader: true },
      { dx: item.r + 18, dy: item.r + 18, anchor: 'start' as const, needsLeader: true },
      { dx: item.r + 18, dy: -(item.r + 14), anchor: 'start' as const, needsLeader: true },
      { dx: -(item.r + 18), dy: item.r + 18, anchor: 'end' as const, needsLeader: true },
      { dx: item.r + 30, dy: -26, anchor: 'start' as const, needsLeader: true },
      { dx: item.r + 30, dy: 30, anchor: 'start' as const, needsLeader: true },
      { dx: -(item.r + 30), dy: -26, anchor: 'end' as const, needsLeader: true },
      { dx: -(item.r + 30), dy: 30, anchor: 'end' as const, needsLeader: true },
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
