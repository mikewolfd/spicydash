import type { SourceGuide } from '../types/sources.ts';
import { AGENCY_AND_COURT_SOURCES } from './sources/agencyAndCourtSources.ts';
import { CONGRESS_SOURCES } from './sources/congressSources.ts';
import { MONEY_SOURCES } from './sources/moneySources.ts';
import { USDA_SOURCES } from './sources/usdaSources.ts';

/** The day the hand-written limits were last compared with the data. */
export const SOURCE_LIMITS_REVIEWED = '2026-12-22';

/** The main public sources behind the site. Not every table in the catalog belongs to one. */
export const SOURCE_GUIDES: readonly SourceGuide[] = [
  ...CONGRESS_SOURCES,
  ...MONEY_SOURCES,
  ...AGENCY_AND_COURT_SOURCES,
  ...USDA_SOURCES,
];

const GUIDES_BY_ID: ReadonlyMap<string, SourceGuide> = new Map(
  SOURCE_GUIDES.map((guide) => [guide.id, guide])
);

const GUIDES_BY_TABLE: ReadonlyMap<string, SourceGuide> = new Map(
  SOURCE_GUIDES.flatMap((guide) =>
    [guide.records.table, ...guide.otherTables].map((table): [string, SourceGuide] => [table, guide])
  )
);

export function getSourceGuide(id: string): SourceGuide | undefined {
  return GUIDES_BY_ID.get(id);
}

/** The sources that name a dashboard as one they feed. */
export function findSourceGuidesForDashboard(slug: string): SourceGuide[] {
  return SOURCE_GUIDES.filter((guide) => guide.dashboards.includes(slug));
}

/** The source that a catalog table comes from, when it has a page. */
export function findSourceGuideForTable(tableName: string): SourceGuide | undefined {
  return GUIDES_BY_TABLE.get(tableName);
}
