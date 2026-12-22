export function projectLinearPercent(
  value: number,
  minVal: number,
  maxVal: number
): number {
  if (!Number.isFinite(value) || !Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    return 0;
  }
  if (maxVal <= minVal) return 50;
  const pct = ((value - minVal) / (maxVal - minVal)) * 100;
  return Math.max(0, Math.min(100, pct));
}

export function projectLogPercent(
  value: number,
  minVal: number,
  maxVal: number
): number {
  const safeMin = Math.max(minVal, 1e-6);
  const safeMax = Math.max(maxVal, safeMin * 1.1);
  const safeVal = Math.max(value, safeMin);
  const logMin = Math.log10(safeMin);
  const logMax = Math.log10(safeMax);
  if (logMax <= logMin) return 50;
  const pct = ((Math.log10(safeVal) - logMin) / (logMax - logMin)) * 100;
  return Math.max(0, Math.min(100, pct));
}

/**
 * Bubble radius whose circle area is proportional to the value, measured from zero: a value five
 * times larger gets five times the area. The one exception is `minRadius`, the smallest circle a
 * reader can still see and tap, so very small values are drawn larger than their share.
 * `minVal` is not used: scaling from the smallest value would exaggerate differences.
 */
export function computeBubbleRadius(
  value: number,
  _minVal: number,
  maxVal: number,
  minRadius = 11,
  maxRadius = 28
): number {
  if (!Number.isFinite(value) || value <= 0 || !(maxVal > 0)) return minRadius;
  return Math.max(minRadius, maxRadius * Math.sqrt(Math.min(1, value / maxVal)));
}

const COMPACT_UNITS = [
  { size: 1, suffix: '', decimals: 1 },
  { size: 1e3, suffix: 'K', decimals: 1 },
  { size: 1e6, suffix: 'M', decimals: 1 },
  { size: 1e9, suffix: 'B', decimals: 1 },
  { size: 1e12, suffix: 'T', decimals: 1 },
] as const;

/** Short axis label. The amount is rounded before its unit is chosen, so 999,999 is "1M", not "1000K". */
export function formatCompactAxisNumber(
  value: number,
  unit: 'usd' | 'count'
): string {
  if (!Number.isFinite(value)) return '';
  const abs = Math.abs(value);
  const prefix = `${value < 0 ? '-' : ''}${unit === 'usd' ? '$' : ''}`;
  if (abs > 0 && abs < 1) return `${prefix}${Number(abs.toPrecision(2))}`;

  const scaled = ({ size, decimals }: (typeof COMPACT_UNITS)[number]) =>
    Number((abs / size).toFixed(size === 1 && unit === 'count' ? 0 : decimals));
  const step = COMPACT_UNITS.find((u) => scaled(u) < 1000) ?? COMPACT_UNITS[COMPACT_UNITS.length - 1];
  return `${prefix}${scaled(step).toLocaleString('en-US')}${step.suffix}`;
}

export interface LogDomainResult {
  min: number;
  max: number;
  ticks: { value: number; label: string }[];
}

export function computeLogDomain(
  values: number[],
  unit: 'usd' | 'count'
): LogDomainResult {
  const positives = values.filter((v) => Number.isFinite(v) && v > 0);
  if (positives.length === 0) {
    return {
      min: 10,
      max: 1000,
      ticks: [
        { value: 10, label: formatCompactAxisNumber(10, unit) },
        { value: 100, label: formatCompactAxisNumber(100, unit) },
        { value: 1000, label: formatCompactAxisNumber(1000, unit) },
      ],
    };
  }

  const rawMin = Math.min(...positives);
  const rawMax = Math.max(...positives);

  // Pad domain slightly in log space so bubbles never clip against axis frame
  const paddedMin = rawMin * 0.65;
  const paddedMax = rawMax * 1.55;

  const minPow = Math.floor(Math.log10(Math.max(paddedMin, 1)));
  const maxPow = Math.ceil(Math.log10(Math.max(paddedMax, 10)));

  const candidates: number[] = [];
  for (let p = minPow; p <= maxPow; p++) {
    const base = Math.pow(10, p);
    for (const mult of [1, 2, 5]) {
      const c = base * mult;
      if (c >= paddedMin * 0.95 && c <= paddedMax * 1.05) {
        candidates.push(c);
      }
    }
  }

  // Keep 3 to 5 well-spaced ticks
  const selected: number[] = [];
  if (candidates.length <= 5) {
    selected.push(...candidates);
  } else {
    const step = (candidates.length - 1) / 3;
    for (let i = 0; i < 4; i++) {
      selected.push(candidates[Math.round(i * step)]);
    }
  }

  const uniqueTicks = [...new Set(selected)].sort((a, b) => a - b);

  return {
    min: paddedMin,
    max: paddedMax,
    ticks: uniqueTicks.map((v) => ({
      value: v,
      label: formatCompactAxisNumber(v, unit),
    })),
  };
}

export function computeDumbbellSpan(values: number[]): {
  min: number;
  max: number;
  spread: number;
} {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return { min: 0, max: 0, spread: 0 };
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  return { min, max, spread: Math.round(max - min) };
}

/**
 * Computes a clean rounded upper bound for linear chart axes (e.g., 7.02 -> 8, 91 -> 100).
 */
export function computeNiceAxisMax(rawMax: number): number {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return 10;
  if (rawMax <= 10) return Math.ceil(rawMax / 2) * 2;
  if (rawMax <= 50) return Math.ceil(rawMax / 10) * 10;
  if (rawMax <= 200) return Math.ceil(rawMax / 25) * 25;
  const pow = Math.pow(10, Math.floor(Math.log10(rawMax)) - 1);
  return Math.ceil(rawMax / (pow * 2)) * (pow * 2);
}

/**
 * Computes formatted year-over-year percent change (returns null if prior value <= 0).
 */
export function computeYoYPercent(
  current: number,
  previous: number
): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) {
    return null;
  }
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

/**
 * Computes left offset and width (in % of a centered 0-midpoint track) for signed values.
 * Negative values grow left from 50%; positive values grow right from 50%; zero has no bar.
 * Other values get at least 4% so that they stay visible.
 */
export function computeDivergingBarMetrics(
  value: number,
  maxAbs: number
): { leftPct: number; widthPct: number; isNegative: boolean } {
  if (!Number.isFinite(value) || !Number.isFinite(maxAbs) || maxAbs <= 0 || value === 0) {
    return { leftPct: 50, widthPct: 0, isNegative: false };
  }
  const halfSpan = Math.min(50, Math.max(4, (Math.abs(value) / maxAbs) * 50));
  if (value < 0) {
    return {
      leftPct: 50 - halfSpan,
      widthPct: halfSpan,
      isNegative: true,
    };
  }
  return {
    leftPct: 50,
    widthPct: halfSpan,
    isNegative: false,
  };
}
