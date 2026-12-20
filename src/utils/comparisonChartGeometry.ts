import type {
  ComparisonChartSection,
  ComparisonPoint,
} from '../types/visualizations';
import { computeNiceAxisMax, projectLinearPercent } from './chartMath';

export function formatComparisonAxisTick(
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

export function extractShortBarValue(label: string): string {
  const firstToken = label.trim().split(/\s+/)[0];
  return firstToken || label;
}

interface LabelBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function estimateTextBox(cx: number, baselineY: number, text: string): LabelBox {
  const charW = 7.4;
  const w = Math.max(22, text.length * charW);
  const h = 14;
  return {
    x1: cx - w / 2,
    y1: baselineY - h + 2,
    x2: cx + w / 2,
    y2: baselineY + 2,
  };
}

function boxesOverlap(a: LabelBox, b: LabelBox, gap = 6): boolean {
  return !(
    a.x2 + gap <= b.x1 ||
    b.x2 + gap <= a.x1 ||
    a.y2 + gap <= b.y1 ||
    b.y2 + gap <= a.y1
  );
}

function deduplicateTicks(ticks: AxisTickCoord[]): AxisTickCoord[] {
  const seen = new Set<string>();
  const result: AxisTickCoord[] = [];
  for (const tick of ticks) {
    if (seen.has(tick.label)) continue;
    seen.add(tick.label);
    result.push(tick);
  }
  return result;
}

export interface PlottedBarLinePoint {
  pt: ComparisonPoint;
  idx: number;
  cx: number;
  pX: number;
  pY: number;
  pH: number;
  sX: number;
  sY: number;
  sH: number;
  lY: number | null;
  hasSecondary: boolean;
  lineLabelAbove: boolean;
  lineLabelY: number | null;
  showPrimaryLabel: boolean;
  showSecondaryLabel: boolean;
  showLineLabel: boolean;
  showXLabel: boolean;
  showCallout: boolean;
  shortXLabel: string;
  cleanCallout: string | null;
}

export interface AxisTickCoord {
  value: number;
  y: number;
  label: string;
}

export interface BarLineComboLayout {
  width: number;
  height: number;
  padL: number;
  padR: number;
  padT: number;
  padB: number;
  plotW: number;
  plotH: number;
  slotW: number;
  barW: number;
  useRightAxis: boolean;
  hasLine: boolean;
  lineColor: string;
  leftAxisMax: number;
  rightAxisMax: number;
  leftTicks: AxisTickCoord[];
  rightTicks: AxisTickCoord[];
  plotted: PlottedBarLinePoint[];
  linePath: string;
}

export function computeBarLineComboLayout(
  chart: ComparisonChartSection
): BarLineComboLayout {
  const lineColor = chart.lineSeriesColor ?? 'var(--color-chart-4)';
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
  const rawLeftTicks = [
    leftAxisMax,
    leftAxisMax * 0.75,
    leftAxisMax * 0.5,
    leftAxisMax * 0.25,
    0,
  ];

  const rawRightMax = useRightAxis
    ? Math.max(...chart.points.map((p) => Math.abs(p.lineValue ?? 0)), 1)
    : leftAxisMax;
  const rightAxisMax = useRightAxis ? computeNiceAxisMax(rawRightMax) : leftAxisMax;
  const rawRightTicks = [rightAxisMax, rightAxisMax * 0.5, 0];

  const width = 840;
  const height = 328;
  const padL = 60;
  const padR = useRightAxis ? 60 : 28;
  const padT = 42;
  const padB = 60;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const n = Math.max(chart.points.length, 1);
  const slotW = plotW / n;
  const barW = Math.min(36, Math.max(18, slotW * 0.28));
  const barGap = 8;

  const yForLeft = (v: number) =>
    padT + plotH - (Math.max(0, v) / leftAxisMax) * plotH;
  const yForLine = (v: number) =>
    padT + plotH - (Math.max(0, v) / (useRightAxis ? rightAxisMax : leftAxisMax)) * plotH;

  const placedBoxes: LabelBox[] = [];

  const plotted: PlottedBarLinePoint[] = chart.points.map((pt, idx) => {
    const cx = padL + slotW * (idx + 0.5);
    const hasSecondary = pt.secondaryValue != null;
    const pX = hasSecondary ? cx - barW - barGap / 2 : cx - barW / 2;
    const sX = cx + barGap / 2;
    const pY = yForLeft(Math.abs(pt.primaryValue));
    const pH = Math.max(0, padT + plotH - pY);
    const sY = hasSecondary ? yForLeft(Math.abs(pt.secondaryValue!)) : padT + plotH;
    const sH = hasSecondary ? Math.max(0, padT + plotH - sY) : 0;
    const lY = pt.lineValue != null ? yForLine(Math.abs(pt.lineValue)) : null;

    const barTopAtCenter = Math.min(pY, hasSecondary ? sY : pY);
    const lineLabelAbove =
      lY != null && (useRightAxis ? lY > padT + 26 : lY - 16 > barTopAtCenter + 18);
    const lineLabelY =
      lY != null
        ? Math.min(padT + plotH - 10, Math.max(padT + 14, lineLabelAbove ? lY - 14 : lY + 20))
        : null;

    const rawCallout = pt.callout?.trim() || '';
    const cleanCallout =
      rawCallout && rawCallout.toLowerCase() !== pt.label.trim().toLowerCase()
        ? rawCallout
        : null;

    const shortXLabel =
      pt.label.length > 14 && slotW < 105 ? `${pt.label.slice(0, 12).trimEnd()}…` : pt.label;

    return {
      pt,
      idx,
      cx,
      pX,
      pY,
      pH,
      sX,
      sY,
      sH,
      lY,
      hasSecondary,
      lineLabelAbove,
      lineLabelY,
      showPrimaryLabel: false,
      showSecondaryLabel: false,
      showLineLabel: false,
      showXLabel: false,
      showCallout: false,
      shortXLabel,
      cleanCallout,
    };
  });

  const barRects: LabelBox[] = [];
  const nodeBoxes: LabelBox[] = [];
  for (const item of plotted) {
    if (item.pH > 0) {
      barRects.push({ x1: item.pX, y1: item.pY, x2: item.pX + barW, y2: item.pY + item.pH });
    }
    if (item.hasSecondary && item.sH > 0) {
      barRects.push({ x1: item.sX, y1: item.sY, x2: item.sX + barW, y2: item.sY + item.sH });
    }
    if (item.lY != null) {
      nodeBoxes.push({ x1: item.cx - 6, y1: item.lY - 6, x2: item.cx + 6, y2: item.lY + 6 });
    }
  }

  const isInsidePlotBounds = (box: LabelBox) =>
    box.x1 >= padL - 12 && box.x2 <= width - padR + 12 && box.y1 >= 6 && box.y2 <= padT + plotH - 4;

  const isClearOfShapes = (box: LabelBox, gap = 4) =>
    !barRects.some((b) => boxesOverlap(b, box, gap)) &&
    !nodeBoxes.some((n) => boxesOverlap(n, box, gap));

  // Priority 1: Place primary bar labels above bars
  for (const item of plotted) {
    const label = extractShortBarValue(item.pt.primaryLabel);
    const box = estimateTextBox(item.pX + barW / 2, item.pY - 7, label);
    if (
      isInsidePlotBounds(box) &&
      !nodeBoxes.some((n) => boxesOverlap(n, box, 4)) &&
      !placedBoxes.some((b) => boxesOverlap(b, box, 6))
    ) {
      item.showPrimaryLabel = true;
      placedBoxes.push(box);
    }
  }

  // Priority 2: Place secondary bar labels above bars
  for (const item of plotted) {
    if (!item.hasSecondary || !item.pt.secondaryLabel) continue;
    const label = extractShortBarValue(item.pt.secondaryLabel);
    const box = estimateTextBox(item.sX + barW / 2, item.sY - 7, label);
    if (
      isInsidePlotBounds(box) &&
      !nodeBoxes.some((n) => boxesOverlap(n, box, 4)) &&
      !placedBoxes.some((b) => boxesOverlap(b, box, 6))
    ) {
      item.showSecondaryLabel = true;
      placedBoxes.push(box);
    }
  }

  // Priority 3: Place trend-line labels only where clear of bars, nodes, bounds, and placed labels
  for (const item of plotted) {
    if (item.lY == null || !item.pt.lineLabel) continue;
    const candidateYs = item.lineLabelAbove
      ? [item.lY - 14, item.lY + 20, item.lY - 26]
      : [item.lY + 20, item.lY - 14, item.lY + 32];
    for (const candidateY of candidateYs) {
      if (candidateY < padT - 18 || candidateY > padT + plotH - 6) continue;
      const box = estimateTextBox(item.cx, candidateY, item.pt.lineLabel);
      if (
        isInsidePlotBounds(box) &&
        isClearOfShapes(box, 3) &&
        !placedBoxes.some((b) => boxesOverlap(b, box, 6))
      ) {
        item.lineLabelY = candidateY;
        item.lineLabelAbove = candidateY < item.lY;
        item.showLineLabel = true;
        placedBoxes.push(box);
        break;
      }
    }
  }

  // Priority 4: Place X-axis labels & callouts without horizontal collision
  const placedXBoxes: LabelBox[] = [];
  const placedCalloutBoxes: LabelBox[] = [];
  for (const item of plotted) {
    const xBox = estimateTextBox(item.cx, padT + plotH + 20, item.shortXLabel);
    if (!placedXBoxes.some((b) => boxesOverlap(b, xBox, 8))) {
      item.showXLabel = true;
      placedXBoxes.push(xBox);
    }
    if (item.cleanCallout) {
      const cBox = estimateTextBox(item.cx, padT + plotH + 38, item.cleanCallout);
      if (!placedCalloutBoxes.some((b) => boxesOverlap(b, cBox, 8))) {
        item.showCallout = true;
        placedCalloutBoxes.push(cBox);
      }
    }
  }

  const linePath = plotted
    .filter((d) => d.lY != null)
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${d.cx.toFixed(1)} ${d.lY!.toFixed(1)}`)
    .join(' ');

  return {
    width,
    height,
    padL,
    padR,
    padT,
    padB,
    plotW,
    plotH,
    slotW,
    barW,
    useRightAxis,
    hasLine,
    lineColor,
    leftAxisMax,
    rightAxisMax,
    leftTicks: deduplicateTicks(
      rawLeftTicks.map((value) => ({
        value,
        y: yForLeft(value),
        label: formatComparisonAxisTick(value, chart.unit),
      }))
    ),
    rightTicks: deduplicateTicks(
      rawRightTicks.map((value) => ({
        value,
        y: yForLine(value),
        label: formatComparisonAxisTick(value, chart.lineUnit ?? 'percent'),
      }))
    ),
    plotted,
    linePath,
  };
}

export interface BenchmarkBarRowLayout {
  pt: ComparisonPoint;
  idx: number;
  widthPct: number;
  delta: number;
  barColor: string;
  statusColorClass: string;
  deltaText: string;
}

export interface BenchmarkBarLayout {
  benchmark: number;
  axisMax: number;
  benchmarkPct: number;
  ticks: { value: number; pct: number }[];
  rows: BenchmarkBarRowLayout[];
}

export function computeBenchmarkBarLayout(
  chart: ComparisonChartSection
): BenchmarkBarLayout {
  const benchmark = chart.benchmarkValue ?? chart.points[0]?.secondaryValue ?? 90;
  const rawMax = Math.max(
    benchmark * 1.18,
    ...chart.points.map((p) => Math.abs(p.primaryValue))
  );
  const axisMax = computeNiceAxisMax(rawMax);
  const benchmarkPct = projectLinearPercent(benchmark, 0, axisMax);
  const ticks = [0, Math.round(axisMax * 0.5), axisMax].map((value) => ({
    value,
    pct: projectLinearPercent(value, 0, axisMax),
  }));

  const rows: BenchmarkBarRowLayout[] = chart.points.map((pt, idx) => {
    const widthPct = projectLinearPercent(pt.primaryValue, 0, axisMax);
    const delta = Math.round(pt.primaryValue - benchmark);
    const isOver = pt.primaryValue > benchmark;
    const isNear = !isOver && pt.primaryValue >= benchmark * 0.78;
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
    const deltaText =
      delta > 0
        ? `+${delta}d over`
        : delta === 0
          ? 'At benchmark'
          : `${Math.abs(delta)}d under`;
    return { pt, idx, widthPct, delta, barColor, statusColorClass, deltaText };
  });

  return { benchmark, axisMax, benchmarkPct, ticks, rows };
}

export interface StackedCompositionRowLayout {
  pt: ComparisonPoint;
  idx: number;
  barWidthPct: number;
  pShare: number;
  sShare: number;
}

export function computeStackedCompositionLayout(
  points: ComparisonPoint[]
): StackedCompositionRowLayout[] {
  const maxTotal = Math.max(
    ...points.map((p) => Math.abs(p.primaryValue) + Math.abs(p.secondaryValue ?? 0)),
    1
  );

  return points.map((pt, idx) => {
    const pVal = Math.abs(pt.primaryValue);
    const sVal = Math.abs(pt.secondaryValue ?? 0);
    const total = pVal + sVal;
    const barWidthPct = Math.max(0, (total / maxTotal) * 100);
    const pShare = total > 0 ? Math.round((pVal / total) * 100) : 100;
    const sShare = Math.max(0, 100 - pShare);
    return { pt, idx, barWidthPct, pShare, sShare };
  });
}
