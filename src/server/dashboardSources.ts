import type { DdkTableRef } from '../types/navigation.ts';
import type { InsightDashboard } from '../types/entities.ts';

// A new list is created for each dashboard build, including cache hits on individual files.
export class DashboardSources {
  private inputs = new Map<string, DdkTableRef>();

  // Reserve in declaration order before asynchronous file reads begin.
  reserve(tableName: string) {
    if (!this.inputs.has(tableName)) this.add(tableName, '');
  }

  add(tableName: string, plainRole: string) {
    this.inputs.set(tableName, { tableName, plainRole, filterHint: '' });
  }

  count(tableName: string, counts: Record<string, number>) {
    const value = counts[tableName];
    if (value == null) throw new Error('Missing catalog count for ' + tableName);
    if (!this.inputs.has(tableName)) this.add(tableName, 'Total row count for this source table');
    return value;
  }

  describe(insight: InsightDashboard): DdkTableRef[] {
    if (insight.dataSource !== 'live') throw new Error('No verified results for ' + insight.id);
    return Array.from(this.inputs.values());
  }
}

export function sourceTables(tables: Record<string, string>): DdkTableRef[] {
  return Object.entries(tables).map(([tableName, plainRole]) => ({ tableName, plainRole, filterHint: '' }));
}

export function measuredCounts(title: string, description: string, sourceTable: string,
  counts: [label: string, count: number, note: string, table?: string][]): Pick<InsightDashboard, 'stats' | 'comparisonChart'> {
  const stats = counts.map(([label, count, note, table = sourceTable]) => ({
    label,
    value: count.toLocaleString('en-US'),
    numericValue: count,
    unitKind: 'count' as const,
    plainNote: note,
    stafferNote: table,
  }));
  return {
    stats,
    comparisonChart: {
      id: sourceTable, title, subtitle: description, primarySeriesName: 'Records',
      variant: 'horizontal', sourceTable, unit: 'count',
      points: counts.map(([label, primaryValue], i) => ({ label, primaryValue, primaryLabel: stats[i].value })),
    },
  };
}

export function distinctKeys<T>(rows: T[], key: (row: T) => string | null | undefined) {
  return new Set(rows.map(row => key(row)?.trim()).filter(Boolean)).size;
}

interface WitnessLink {
  decision?: string | null;
  witness_key_current?: string | null;
  witness_key?: string | null;
  lda_lobbyist_id?: string | null;
  external_native_id?: string | null;
}

export const appearanceKey = (row: WitnessLink) => row.witness_key_current?.trim() || row.witness_key?.trim();
export const lobbyistKey = (row: WitnessLink) => row.lda_lobbyist_id?.trim() || row.external_native_id?.trim();

export function witnessMeasures<T extends WitnessLink>(rows: T[]) {
  const accepted = rows.filter(row => /^accept(ed)?$/i.test(row.decision?.trim() ?? ''));
  return {
    accepted,
    distinctWitnessCount: distinctKeys(accepted, appearanceKey),
    distinctLobbyistCount: distinctKeys(accepted, lobbyistKey),
  };
}

// Keep the summary in the API identical to the measures a reader can inspect and export.
export function withCardFigures(view: InsightDashboard): InsightDashboard {
  if (!view.stats.length || !view.comparisonChart.points.length) {
    throw new Error('Missing dashboard measures for ' + view.id);
  }
  const cardStats = view.stats.slice(0, 3).map(({ label, value }) => ({ label, value }));
  return { ...view, cardStats };
}

export function reportedYes(value: unknown) {
  return value === true || String(value).trim().toLowerCase() === 'yes';
}

export function optionalSortValue(key: string, value: unknown): Record<string, number> {
  if (value == null || !String(value).trim() || !Number.isFinite(Number(value))) return {};
  return { [key]: Number(value) };
}
