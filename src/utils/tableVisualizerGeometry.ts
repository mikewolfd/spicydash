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
  const height = 438;
  const padL = 72;
  const padR = 48;
  const padT = 48;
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

  const rawPoints = points.map((pt, index) => {
    const xPct = projectLogPercent(pt.xValue, xd.min, xd.max);
    const yPct = projectLogPercent(pt.yValue, yd.min, yd.max);
    const cx = padL + (xPct / 100) * plotW;
    const cy = padT + ((100 - yPct) / 100) * plotH;
    const r = bubbleRadius(pt.sizeValue, maxS);
    return { index, pt, cx, cy, r };
  });

  // Prioritize the largest bubbles (top 5 by total value) and top-left high-cost outlier so
  // flagship drugs (e.g. Eliquis, Ozempic, Jardiance, and the top-left outlier) always get clear labels.
  const topBySizeIds = new Set(
    [...rawPoints]
      .sort((a, b) => b.pt.sizeValue - a.pt.sizeValue)
      .slice(0, 5)
      .map((item) => item.pt.id)
  );
  const topLeftOutlier = [...rawPoints].sort(
    (a, b) => b.pt.yValue - a.pt.yValue || a.pt.xValue - b.pt.xValue
  )[0];
  const priorityIds = new Set(topBySizeIds);
  if (topLeftOutlier) priorityIds.add(topLeftOutlier.pt.id);

  const placementOrder = [...rawPoints].sort((a, b) => {
    const aPri = priorityIds.has(a.pt.id) ? 1 : 0;
    const bPri = priorityIds.has(b.pt.id) ? 1 : 0;
    if (aPri !== bPri) return bPri - aPri;
    return b.pt.sizeValue - a.pt.sizeValue || a.index - b.index;
  });

  // Deterministic multi-ring smart label placement with leader lines so clustered top-15 points stay legible.
  const placedLabels: { x: number; y: number; w: number; h: number }[] = [];
  const plottedByIndex = new Array<PlottedBubblePoint>(rawPoints.length);

  for (const item of placementOrder) {
    const shortBrand = item.pt.label.split(' (')[0];
    const estW = Math.min(130, shortBrand.length * 7.2 + 10);
    const estH = 16;

    const candidates = [
      { dx: item.r + 9, dy: 4, anchor: 'start' as const, needsLeader: false },
      { dx: 0, dy: -(item.r + 10), anchor: 'middle' as const, needsLeader: false },
      { dx: -(item.r + 9), dy: 4, anchor: 'end' as const, needsLeader: false },
      { dx: 0, dy: item.r + 16, anchor: 'middle' as const, needsLeader: false },
      { dx: item.r + 18, dy: -(item.r + 12), anchor: 'start' as const, needsLeader: true },
      { dx: item.r + 18, dy: item.r + 16, anchor: 'start' as const, needsLeader: true },
      { dx: -(item.r + 18), dy: -(item.r + 12), anchor: 'end' as const, needsLeader: true },
      { dx: -(item.r + 18), dy: item.r + 16, anchor: 'end' as const, needsLeader: true },
      { dx: item.r + 32, dy: -26, anchor: 'start' as const, needsLeader: true },
      { dx: item.r + 32, dy: 30, anchor: 'start' as const, needsLeader: true },
      { dx: -(item.r + 32), dy: -26, anchor: 'end' as const, needsLeader: true },
      { dx: -(item.r + 32), dy: 30, anchor: 'end' as const, needsLeader: true },
      { dx: item.r + 44, dy: 4, anchor: 'start' as const, needsLeader: true },
      { dx: -(item.r + 44), dy: 4, anchor: 'end' as const, needsLeader: true },
      { dx: 0, dy: -(item.r + 28), anchor: 'middle' as const, needsLeader: true },
      { dx: 0, dy: item.r + 34, anchor: 'middle' as const, needsLeader: true },
    ];

    const boxFor = (c: (typeof candidates)[number]) => {
      const lx = item.cx + c.dx;
      const ly = item.cy + c.dy;
      const left =
        c.anchor === 'start'
          ? lx
          : c.anchor === 'end'
            ? lx - estW
            : lx - estW / 2;
      return { left, right: left + estW, top: ly - estH, bottom: ly + 2 };
    };

    const fitsBounds = (b: { left: number; right: number; top: number; bottom: number }) =>
      b.left >= padL + 2 &&
      b.right <= width - 6 &&
      b.top >= padT - 6 &&
      b.bottom <= padT + plotH - 2;

    const hitsLabel = (b: { left: number; right: number; top: number; bottom: number }, pad: number) =>
      placedLabels.some(
        (pl) =>
          !(
            b.right < pl.x - pad ||
            b.left > pl.x + pl.w + pad ||
            b.bottom < pl.y - pad ||
            b.top > pl.y + pl.h + pad
          )
      );

    const hitsBubble = (b: { left: number; right: number; top: number; bottom: number }, margin: number) =>
      rawPoints.some((other) => {
        if (other.pt.id === item.pt.id) return false;
        const closestX = Math.max(b.left, Math.min(other.cx, b.right));
        const closestY = Math.max(b.top, Math.min(other.cy, b.bottom));
        const dist = Math.hypot(other.cx - closestX, other.cy - closestY);
        return dist < other.r + margin;
      });

    let chosen = candidates[0];
    let chosenBox = { x: item.cx, y: item.cy, w: estW, h: estH };
    let showLabel = false;

    for (const c of candidates) {
      const b = boxFor(c);
      if (fitsBounds(b) && !hitsBubble(b, 5) && !hitsLabel(b, 5)) {
        chosen = c;
        chosenBox = { x: b.left, y: b.top, w: estW, h: estH };
        showLabel = true;
        break;
      }
    }

    // Priority bubbles (top 5 by total value + top-left outlier) fall back to a non-overlapping
    // leader-line slot rather than silently losing their label.
    if (!showLabel && priorityIds.has(item.pt.id)) {
      for (const c of candidates) {
        const b = boxFor(c);
        if (fitsBounds(b) && !hitsBubble(b, 0) && !hitsLabel(b, 3)) {
          chosen = c;
          chosenBox = { x: b.left, y: b.top, w: estW, h: estH };
          showLabel = true;
          break;
        }
      }
    }

    if (showLabel) {
      placedLabels.push(chosenBox);
    }

    plottedByIndex[item.index] = {
      pt: item.pt,
      cx: item.cx,
      cy: item.cy,
      r: item.r,
      shortBrand,
      labelX: item.cx + chosen.dx,
      labelY: item.cy + chosen.dy,
      labelAnchor: chosen.anchor,
      needsLeader: chosen.needsLeader,
      showLabel,
    };
  }
  const plotted = plottedByIndex;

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
