/** What a case of the data gate is made of, and the readers of source values that cases share. */
import type { InsightDashboard, LiveArchetypeDossier } from '../src/types/entities.ts';
import type { GraphEdgeRecord } from '../src/types/graph.ts';
import type { EntityArchetypeId } from '../src/types/navigation.ts';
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
