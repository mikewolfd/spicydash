import type { CoverageState } from '../../../types/coverage.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import type { ComparisonPoint } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asString as str,
  formatIsoDate,
  formatUtcShortDate,
} from '../../../utils/civicPrimitives.ts';
import type { ExtendedManifestView } from '../../core/parquetSlice.ts';
import type { DashboardSources } from '../../dashboardSources.ts';

const EXTENDED_IDS = [
  'insight-contracting-atlas',
  'insight-office-spending',
  'insight-foreign-footprint',
  'insight-campaign-fundraisers',
  'insight-nonprofit-grant-flow',
  'insight-fec-fara-enforcement',
  'insight-three-branch-trading',
  'insight-judicial-recusal',
  'insight-bill-diffs',
  'insight-exec-leg-friction',
  'insight-loper-bright-risk',
  'insight-telecom-independent',
  'insight-gao-oversight',
  'insight-provider-ownership',
  'insight-provider-integrity',
  'insight-judiciary-precedent',
  'insight-corporate-distress',
  'insight-sec-enforcement',
  'insight-usda-farm-food',
  'insight-usda-food-housing',
] as const;

export type ExtendedLiveInsightId = (typeof EXTENDED_IDS)[number];

/** Typed as strings so that callers can test any ID against it. */
export const EXTENDED_LIVE_INSIGHT_IDS: ReadonlySet<string> = new Set<string>(EXTENDED_IDS);

export interface ExtendedTableSlice {
  rows: Record<string, unknown>[];
  totalRows: number;
  sampled: boolean;
  coverage?: CoverageState;
}

export interface ExtendedInsightContext {
  base: InsightDashboard;
  manifest: ExtendedManifestView;
  sources: DashboardSources;
  releaseId: string;
  updatedDate: string;
  count: (table: string) => { totalRows: number };
  read: (
    table: string,
    columns: string[],
    ceiling: number,
    preview?: { allowSampled: true; sampleReason: string }
  ) => Promise<ExtendedTableSlice & { coverage: CoverageState }>;
}

export type ExtendedInsightBuilder = (
  ctx: ExtendedInsightContext
) => Promise<InsightDashboard>;

export function formatVersionDates(from: string, to: string): string {
  if (from && to) return `${from} to ${to}`;
  if (from) return `First version only · ${from}`;
  if (to) return `Second version only · ${to}`;
  return 'Undated';
}

export function formatDateOrFallback(v: unknown, fallback = 'Undated'): string {
  const iso = formatIsoDate(v);
  if (iso) return iso;
  const s = v === null || v === undefined ? '' : String(v).trim();
  return s ? s.slice(0, 16) : fallback;
}

function dateBounds(values: Iterable<string>): { start: string; end: string } {
  let start = '';
  let end = '';
  for (const value of values) {
    if (value && (!start || value < start)) start = value;
    if (value > end) end = value;
  }
  return { start, end };
}

export function spanOf(values: Iterable<string>): string {
  const { start, end } = dateBounds(values);
  if (!start) return 'Dates not reported';
  return start === end ? start : `${start} to ${end}`;
}

/** A span of ISO dates in reader form, such as "Jan 03, 2023 to Dec 17, 2025". */
export function readableSpan(values: Iterable<string>): string {
  const { start, end } = dateBounds(values);
  if (!start) return 'dates not reported';
  const [from, to] = [formatUtcShortDate(start, start), formatUtcShortDate(end, end)];
  return from === to ? from : `${from} to ${to}`;
}

/** The years of a span of ISO dates, such as "2023 to 2025", for headlines. */
export function yearSpan(values: Iterable<string>): string {
  const { start, end } = dateBounds(values);
  if (!start) return 'dates not reported';
  const [from, to] = [start.slice(0, 4), end.slice(0, 4)];
  return from === to ? from : `${from} to ${to}`;
}

export function makeBars(
  entries: {
    label: string;
    value: number;
    valueLabel?: string;
    meta?: string;
    destination?: CivicDestination;
    tableFilter?: ComparisonPoint['tableFilter'];
  }[],
  limit = 7
): ComparisonPoint[] {
  return entries.slice(0, limit).map((e) => ({
    label: e.label,
    meta: e.meta,
    primaryValue: e.value,
    primaryLabel: e.valueLabel ?? e.value.toLocaleString('en-US'),
    destination: e.destination,
    ...(e.tableFilter ? { tableFilter: e.tableFilter } : {}),
  }));
}

/** Counts names without regard to capital letters, each under its most common spelling. */
export function topNames(names: string[]): { key: string; count: number }[] {
  const spellings = new Map<string, string>();
  for (const { key } of topCounts(names.map((name) => ({ name })), 'name')) {
    const id = key.toLowerCase();
    if (!spellings.has(id)) spellings.set(id, key);
  }
  return topCounts(names.map((name) => ({ name: spellings.get(name.toLowerCase()) })), 'name');
}

export function topCounts(
  rows: Record<string, unknown>[],
  field: string,
  fallback = 'Unspecified'
): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const key = str(r[field], fallback);
    if (!key || key === 'null' || key === 'undefined') continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, 'en-US'));
}
