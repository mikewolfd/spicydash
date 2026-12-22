import type { CivicDestination } from '../../../types/navigation.ts';
import type {
  ChartExplorerFilter,
  ComparisonPoint,
} from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import type { ExtendedManifestView } from '../../core/parquetSlice.ts';
import type { DashboardSources } from '../../dashboardSources.ts';

export type ExtendedLiveInsightId =
  | 'insight-contracting-atlas'
  | 'insight-office-spending'
  | 'insight-foreign-footprint'
  | 'insight-nonprofit-grant-flow'
  | 'insight-fec-fara-enforcement'
  | 'insight-three-branch-trading'
  | 'insight-judicial-recusal'
  | 'insight-bill-diffs'
  | 'insight-exec-leg-friction'
  | 'insight-loper-bright-risk'
  | 'insight-telecom-independent'
  | 'insight-gao-oversight'
  | 'insight-provider-integrity'
  | 'insight-judiciary-precedent'
  | 'insight-corporate-distress';

export const EXTENDED_LIVE_INSIGHT_IDS = new Set<string>([
  'insight-contracting-atlas',
  'insight-office-spending',
  'insight-foreign-footprint',
  'insight-nonprofit-grant-flow',
  'insight-fec-fara-enforcement',
  'insight-three-branch-trading',
  'insight-judicial-recusal',
  'insight-bill-diffs',
  'insight-exec-leg-friction',
  'insight-loper-bright-risk',
  'insight-telecom-independent',
  'insight-gao-oversight',
  'insight-provider-integrity',
  'insight-judiciary-precedent',
  'insight-corporate-distress',
]);

export interface ExtendedTableSlice {
  rows: Record<string, unknown>[];
  totalRows: number;
  sampled: boolean;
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
    ceiling: number
  ) => Promise<ExtendedTableSlice>;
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

export function spanOf(values: Iterable<string>): string {
  let start = '';
  let end = '';
  for (const value of values) {
    if (value && (!start || value < start)) start = value;
    if (value > end) end = value;
  }
  return !start
    ? 'Dates unavailable'
    : start === end
      ? start
      : `${start} to ${end}`;
}

export function makeBars(
  entries: {
    label: string;
    value: number;
    valueLabel?: string;
    meta?: string;
    destination?: CivicDestination;
    explorerFilter?: ChartExplorerFilter;
  }[],
  limit = 7
): ComparisonPoint[] {
  return entries.slice(0, limit).map((e) => ({
    label: e.label,
    meta: e.meta,
    primaryValue: e.value,
    primaryLabel: e.valueLabel ?? e.value.toLocaleString('en-US'),
    destination: e.destination,
    explorerFilter: e.explorerFilter,
  }));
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
