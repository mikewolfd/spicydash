/** What a case of the data gate is made of, and the readers of source values that cases share. */
import type { InsightDashboard, LiveArchetypeDossier } from '../src/types/entities.ts';
import type { GraphEdgeRecord } from '../src/types/graph.ts';
import type { EntityArchetypeId } from '../src/types/navigation.ts';
import type { KeyStat } from '../src/types/visualizations.ts';
import type { Shown, Truth } from './dataTruth.ts';
import type { SourceCatalogName, SourceRow } from './sourceTables.ts';

/** The server's answers, one per page however many cases use it. */
export interface SiteView {
  record(archetype: EntityArchetypeId, key: string): Promise<LiveArchetypeDossier | null>;
  /** The first 100 connections of one kind in the list on a record's page, current ones first. */
  connections(archetype: EntityArchetypeId, key: string, role: string): Promise<GraphEdgeRecord[] | null>;
  dashboard(slug: string): Promise<InsightDashboard>;
  /** Every dashboard of the combined list, and those that failed to build. */
  allDashboards(): Promise<string[]>;
  billSummary(key: string): Promise<string>;
  topicFigure(slug: string, label: RegExp): Promise<Shown | null>;
  recordTableTotal(slug: string, tab?: string): Promise<Shown | null>;
}

/** The source, read without the server's helpers. */
export interface SourceView {
  asOf?(): Promise<string>;
  hasTable?(table: string, catalog?: SourceCatalogName): Promise<boolean>;
  rows(table: string, columns: string[], catalog?: SourceCatalogName): Promise<SourceRow[]>;
  /** For tables too long to keep: only the rows that `keep` accepts. */
  select(table: string, columns: string[], keep: (row: SourceRow) => boolean, catalog?: SourceCatalogName): Promise<SourceRow[]>;
}

export interface TruthCase {
  /** A record type, or a dashboard slug. */
  covers: string;
  what: string;
  shown(site: SiteView): Promise<Shown | null>;
  truth(source: SourceView): Promise<Truth>;
}

export const asText = (v: unknown): string => (v == null ? '' : String(v).trim());
export const day = (v: unknown): string => (v instanceof Date ? v.toISOString() : asText(v)).slice(0, 10);
export const distinct = (values: string[]): number => new Set(values.filter(Boolean)).size;

/** A list column in lower case; the files store plain values or `{ element }` items. */
export const listed = (v: unknown): string[] =>
  (Array.isArray(v) ? v : []).map((item: unknown) =>
    asText(item && typeof item === 'object' && 'element' in item ? item.element : item).toLowerCase()
  );

/** A date as the site prints it ("Dec 21, 2026" or "2026-12-21"), as YYYY-MM-DD; other text stays as it is. */
export function printedDay(shown: string): string {
  const time = Date.parse(`${shown} UTC`);
  return Number.isNaN(time) ? shown : new Date(time).toISOString().slice(0, 10);
}

export const latest = (days: string[]): string => days.filter(Boolean).sort().at(-1) ?? '';

export function figure(stats: KeyStat[] | undefined, label: string | RegExp): Shown | null {
  const stat = stats?.find((s) => (typeof label === 'string' ? s.label === label : label.test(s.label)));
  return stat ? { kind: 'figure', text: stat.value, numericValue: stat.numericValue } : null;
}

/** The newest year in which each of the four quarters has at least half as many reports as the busiest one. */
export function latestFullYear(rows: SourceRow[]): number {
  const quarters = new Map<number, Map<string, number>>();
  for (const r of rows) {
    const ofYear = quarters.get(Number(r.filing_year)) ?? new Map<string, number>();
    ofYear.set(asText(r.filing_period), (ofYear.get(asText(r.filing_period)) ?? 0) + 1);
    quarters.set(Number(r.filing_year), ofYear);
  }
  const full = [...quarters].filter(([, counts]) => {
    const busiest = Math.max(...counts.values());
    return [...counts.values()].filter((n) => n * 2 >= busiest).length === 4;
  });
  return Math.max(...full.map(([year]) => year));
}

/** Counted without keeping the rows, so a table can outgrow the limit on kept ones. */
export const rowTotal = (table: string, column: string, catalog?: SourceCatalogName) => async (source: SourceView) => {
  let total = 0;
  await source.select(table, [column], () => {
    total++;
    return false;
  }, catalog);
  return total;
};

export const rowsWhere = (table: string, column: string, value: string) => async (source: SourceView) =>
  (await source.rows(table, [column])).filter((r) => asText(r[column]) === value).length;
