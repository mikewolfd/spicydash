import type { DdkTableRef, InsightDashboard } from '../types/civic.ts';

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
    if (!this.inputs.has(tableName)) this.add(tableName, 'Row count from the release manifest');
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
  counts: [string, number, string][]): Pick<InsightDashboard, 'stats' | 'comparisonChart'> {
  const stats = counts.map(([label, count, note]) => ({
    label, value: count.toLocaleString('en-US'), plainNote: note, stafferNote: sourceTable,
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
