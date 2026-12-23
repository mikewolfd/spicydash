import type { InsightDashboard } from '../../types/entities.ts';
import type { ComparisonChartSection, KeyStat, RankedBarItem, TableVisualConfig } from '../../types/visualizations.ts';
import { formatUsdCompact } from '../../utils/formatters.ts';

/**
 * A headline figure with a stable name. Merged dashboards select figures by this
 * key, never by position or by the wording of the label.
 */
export interface KeyedStat extends KeyStat {
  key: string;
}

interface FigureInput {
  key: string;
  label: string;
  value: number;
  plainNote: string;
  /** Internal source reference for exports. Never rendered as reader text. */
  stafferNote: string;
  scopeNote?: string;
  periodLabel?: string;
  asOfDate?: string;
  targetSectionId?: string;
}

export function countStat(input: FigureInput): KeyedStat {
  const { value, ...rest } = input;
  return {
    ...rest,
    value: value.toLocaleString('en-US'),
    numericValue: value,
    unitKind: 'count',
  };
}

export function usdStat(input: FigureInput): KeyedStat {
  const { value, ...rest } = input;
  return { ...rest, value: formatUsdCompact(value), numericValue: value, unitKind: 'usd' };
}

export function percentStat(input: FigureInput): KeyedStat {
  const { value, ...rest } = input;
  return { ...rest, value: `${Math.round(value)}%`, numericValue: value, unitKind: 'percent' };
}

/** Finds figures by key, in the order asked for. Keys the dashboard lacks are skipped. */
export function pickStats(part: InsightDashboard | undefined, keys: string[]): KeyStat[] {
  const byKey = new Map(
    (part?.stats ?? []).map((stat) => [(stat as Partial<KeyedStat>).key ?? '', stat])
  );
  return keys.flatMap((key) => byKey.get(key) ?? []);
}

/** Share of a whole, in percent. An empty whole has no share. */
export function shareOf(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

/**
 * A dollar chart whose values are not whole dollars, with what one unit is worth, so that its
 * axis is labelled from the data and not from a guess about the size of the numbers.
 */
export function scaledUsdChart(
  chart: ComparisonChartSection,
  usdPerUnit: number
): ComparisonChartSection & { usdPerUnit: number } {
  return { ...chart, usdPerUnit };
}

/** Bars for a table that is itself a ranking, so the page can show it as a chart. */
export function rankedBars(
  legendLabel: string,
  items: Omit<RankedBarItem, 'color'>[],
  { color = 'var(--color-chart-1)', fullBar }: { color?: string; fullBar?: number } = {}
): TableVisualConfig {
  return {
    kind: 'ranked-bar',
    legend: [{ label: legendLabel, color }],
    items: items.map((item) => ({ ...item, color })),
    ...(fullBar ? { fullBar } : {}),
  };
}
