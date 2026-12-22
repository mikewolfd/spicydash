import type {
  ComparisonChartSection,
  ComparisonPoint,
} from '../types/visualizations';
import { computeNiceAxisMax, formatCompactAxisNumber, projectLinearPercent } from './chartMath';

const USD_PER_TRILLION = 1e12;

/** A chart whose "usd" values are not whole dollars says how many dollars one unit is worth. */
type ScaledComparisonChart = ComparisonChartSection & { usdPerUnit?: number };

/**
 * Dollars per chart unit. Charts sent without a scale are in trillions, as the budget chart is,
 * unless a value is too large for that (no federal figure reaches 1,000 trillion) and must
 * already be in dollars.
 */
function resolveUsdPerUnit(chart: ScaledComparisonChart, largest: number): number {
  if (chart.usdPerUnit && chart.usdPerUnit > 0) return chart.usdPerUnit;
  return largest >= 1_000 ? 1 : USD_PER_TRILLION;
}

export function formatComparisonAxisTick(
  val: number,
  unit: ComparisonChartSection['unit'] | 'usd' | 'percent' | 'days',
  usdPerUnit = USD_PER_TRILLION
): string {
  if (unit === 'usd') return formatCompactAxisNumber(val * usdPerUnit, 'usd');
  if (unit === 'percent') return `${val.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
  if (unit === 'days') return `${Math.round(val).toLocaleString('en-US')}d`;
  return Math.round(val).toLocaleString('en-US');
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
  /** Height of the zero line. Bars below zero hang down from it. */
  zeroY: number;
  leftTicks: AxisTickCoord[];
  rightTicks: AxisTickCoord[];
  plotted: PlottedBarLinePoint[];
  linePath: string;
}

interface ValueAxis {
  min: number;
  max: number;
  /** Highest first. Always includes zero. */
  ticks: number[];
}

const TICK_STEPS = [1, 2, 2.5, 5, 10];

/** Round step for about `intervals` gaps; whole numbers only where a fraction has no meaning. */
function computeTickStep(range: number, intervals: number, wholeNumbers: boolean): number {
  const raw = range / intervals;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const candidates = TICK_STEPS.map((step) => step * magnitude);
  const step = candidates.find(
    (s) => s >= raw * 0.999999 && (!wholeNumbers || Number.isInteger(s))
  );
  return step ?? Math.max(1, Math.ceil(raw));
}

/** Axis from the data, starting at zero unless some values are below it. */
function computeValueAxis(values: number[], intervals: number, wholeNumbers: boolean): ValueAxis {
  const highest = Math.max(0, ...values);
  const lowest = Math.min(0, ...values);
  const step = computeTickStep(highest - lowest || 1, intervals, wholeNumbers);
  const above = Math.max(1, Math.ceil(highest / step - 1e-9));
  const below = Math.ceil(-lowest / step - 1e-9);
  const ticks: number[] = [];
  for (let i = above; i >= -below; i--) ticks.push(i === 0 ? 0 : Number((i * step).toPrecision(12)));
  return { min: ticks[ticks.length - 1], max: ticks[0], ticks };
}

/** Extends the axis downward so that its zero sits at the given share of the height. */
function alignZero(axis: ValueAxis, zeroShare: number): ValueAxis {
  return { ...axis, min: (-axis.max * zeroShare) / (1 - zeroShare) };
}

const zeroShareOf = (axis: ValueAxis): number => -axis.min / (axis.max - axis.min);

/** Left axis for the bars and right axis for the line, with one shared zero line. */
function computeAxes(chart: ComparisonChartSection, useRightAxis: boolean): { left: ValueAxis; right: ValueAxis } {
  const bars = chart.points.flatMap((p) => [p.primaryValue, p.secondaryValue ?? 0]);
  const line = chart.points.map((p) => p.lineValue ?? 0);
  const isWhole = (unit: string) => unit !== 'usd' && unit !== 'percent';

  const left = computeValueAxis(useRightAxis ? bars : [...bars, ...line], 4, isWhole(chart.unit));
  if (!useRightAxis) return { left, right: left };
  const right = computeValueAxis(line, 2, isWhole(chart.lineUnit ?? 'percent'));
  const zeroShare = Math.max(zeroShareOf(left), zeroShareOf(right));
  return { left: alignZero(left, zeroShare), right: alignZero(right, zeroShare) };
}

export function computeBarLineComboLayout(
  chart: ScaledComparisonChart
): BarLineComboLayout {
  const lineColor = chart.lineSeriesColor ?? 'var(--color-chart-4)';
  const useRightAxis = chart.lineAxis === 'right';
  const hasLine = chart.points.some((p) => p.lineValue != null);
  const { left, right } = computeAxes(chart, useRightAxis);
  const usdPerUnit = resolveUsdPerUnit(chart, Math.max(left.max, -left.min));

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

  const yOn = (axis: ValueAxis) => (v: number) => padT + ((axis.max - v) / (axis.max - axis.min)) * plotH;
  const yForLeft = yOn(left);
  const yForLine = yOn(right);
  const zeroY = yForLeft(0);
  /** Top and height of a bar drawn from the zero line, upward or downward. */
  const barSpan = (v: number) => ({ top: Math.min(zeroY, yForLeft(v)), height: Math.abs(yForLeft(v) - zeroY) });

  const placedBoxes: LabelBox[] = [];

  const plotted: PlottedBarLinePoint[] = chart.points.map((pt, idx) => {
    const cx = padL + slotW * (idx + 0.5);
    const hasSecondary = pt.secondaryValue != null;
    const pX = hasSecondary ? cx - barW - barGap / 2 : cx - barW / 2;
    const sX = cx + barGap / 2;
    const { top: pY, height: pH } = barSpan(pt.primaryValue);
    const { top: sY, height: sH } = barSpan(pt.secondaryValue ?? 0);
    const lY = pt.lineValue != null ? yForLine(pt.lineValue) : null;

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
    leftAxisMax: left.max,
    rightAxisMax: right.max,
    zeroY,
    leftTicks: left.ticks.map((value) => ({
      value,
      y: yForLeft(value),
      label: formatComparisonAxisTick(value, chart.unit, usdPerUnit),
    })),
    rightTicks: right.ticks.map((value) => ({
      value,
      y: yForLine(value),
      label: formatComparisonAxisTick(value, chart.lineUnit ?? 'percent', usdPerUnit),
    })),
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

/**
 * Bars compared with a stated benchmark. A chart without one is a mistake in its builder:
 * "over" and "under" mean nothing against a made-up number.
 */
export function computeBenchmarkBarLayout(
  chart: ComparisonChartSection
): BenchmarkBarLayout {
  const benchmark = chart.benchmarkValue ?? chart.points[0]?.secondaryValue;
  if (benchmark === undefined) throw new Error(`Benchmark chart "${chart.id}" has no benchmark value`);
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

/**
 * Rows of a stacked bar. A part cannot be below zero, so a negative part takes no width, and a
 * row whose parts add up to nothing has no shares.
 */
export function computeStackedCompositionLayout(
  points: ComparisonPoint[]
): StackedCompositionRowLayout[] {
  const parts = points.map((pt) => ({
    primary: Math.max(0, pt.primaryValue),
    secondary: Math.max(0, pt.secondaryValue ?? 0),
  }));
  const maxTotal = Math.max(...parts.map((p) => p.primary + p.secondary), 0) || 1;

  return points.map((pt, idx) => {
    const { primary, secondary } = parts[idx];
    const total = primary + secondary;
    const pShare = total > 0 ? Math.round((primary / total) * 100) : 0;
    return {
      pt,
      idx,
      barWidthPct: (total / maxTotal) * 100,
      pShare,
      sShare: total > 0 ? 100 - pShare : 0,
    };
  });
}
