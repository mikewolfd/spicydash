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

  const width = 700;
  const height = 296;
  const padL = 52;
  const padR = useRightAxis ? 52 : 20;
  const padT = 28;
  const padB = 56;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const n = Math.max(chart.points.length, 1);
  const slotW = plotW / n;
  const barW = Math.min(34, Math.max(16, slotW * 0.27));
  const barGap = 5;

  const yForLeft = (v: number) =>
    padT + plotH - (Math.max(0, v) / leftAxisMax) * plotH;
  const yForLine = (v: number) =>
    padT + plotH - (Math.max(0, v) / (useRightAxis ? rightAxisMax : leftAxisMax)) * plotH;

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
      lY != null && (useRightAxis ? lY > padT + 20 : lY - 14 > barTopAtCenter + 14);

    return { pt, idx, cx, pX, pY, pH, sX, sY, sH, lY, hasSecondary, lineLabelAbove };
  });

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
    leftTicks: rawLeftTicks.map((value) => ({
      value,
      y: yForLeft(value),
      label: formatComparisonAxisTick(value, chart.unit),
    })),
    rightTicks: rawRightTicks.map((value) => ({
      value,
      y: yForLine(value),
      label: formatComparisonAxisTick(value, chart.lineUnit ?? 'percent'),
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
    const barColor = isOver ? '#b84434' : isNear ? '#995e0d' : '#245c3a';
    const statusColorClass = isOver
      ? 'text-[#b84434]'
      : isNear
        ? 'text-[#824e09]'
        : 'text-[#245c3a]';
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
