import type { InsightPillar } from '../types/navigation.ts';
import type { InsightDashboard } from '../types/entities.ts';
import {
  DASHBOARD_CATALOG,
  DASHBOARD_CATALOG_BY_LEGACY_ID,
  DASHBOARD_CATALOG_BY_SLUG,
  DASHBOARD_GROUPS,
  DASHBOARD_GROUP_BY_ID,
  getCanonicalDashboardSlug,
  getDashboardCatalogEntry,
  getDashboardGroupForEntry,
  getDashboardsInGroup,
  resolveDashboardLegacyId,
  type DashboardCatalogEntry,
  type DashboardGroupDefinition,
  type DashboardGroupId,
} from './dashboardCatalog.ts';

/** The only facts the part builders need that the reader-facing catalog does not hold. */
interface DashboardPartSeed {
  id: string;
  pillar: InsightPillar;
  kicker: string;
  /** Set when a dashboard has two parts, so a notice can say which one is missing. */
  partTitle?: string;
}

const DASHBOARD_PART_SEEDS: readonly DashboardPartSeed[] = [
  { id: 'insight-budget', pillar: 'fiscal', kicker: 'Fiscal · CBO + Treasury' },
  { id: 'insight-money-influence', pillar: 'money', kicker: 'Money · Senate LDA + FEC + IRS 527', partTitle: 'Lobbying filings and FEC outside spending' },
  { id: 'insight-rulemaking', pillar: 'rulemaking', kicker: 'Rulemaking · OIRA + Federal Register' },
  { id: 'insight-healthcare', pillar: 'healthcare', kicker: 'Healthcare · CMS + Hospitals + SAM' },
  { id: 'insight-revolving-door', pillar: 'ethics', kicker: 'Ethics · Witness Matches + Financial Disclosures', partTitle: 'Witness appearances and financial disclosures' },
  { id: 'insight-scorecards', pillar: 'legislation', kicker: 'Legislation · Advocacy Scorecards + Congress' },
  { id: 'insight-contracting-atlas', pillar: 'fiscal', kicker: 'Fiscal · USAspending + GSA' },
  { id: 'insight-agency-lineage', pillar: 'reference', kicker: 'Reference · Agency Registry' },
  { id: 'insight-office-spending', pillar: 'fiscal', kicker: 'Fiscal · House Clerk' },
  { id: 'insight-foreign-footprint', pillar: 'ethics', kicker: 'Ethics · DOJ FARA' },
  { id: 'insight-corporate-shadow-footprint', pillar: 'money', kicker: 'Money · Company Records + PACs', partTitle: 'Corporate parent and committee links' },
  { id: 'insight-ownership-interlocks', pillar: 'money', kicker: 'Money · SEC + Corporate Governance', partTitle: 'SEC 10% ownership and corporate boards' },
  { id: 'insight-nonprofit-grant-flow', pillar: 'money', kicker: 'Money · IRS Form 8872', partTitle: 'Political organization filings (IRS 527)' },
  { id: 'insight-campaign-fundraisers', pillar: 'money', kicker: 'Money · FEC Candidates', partTitle: 'Campaign money by candidate' },
  { id: 'insight-jfc-coalitions', pillar: 'money', kicker: 'Money · FEC Committees', partTitle: 'Joint fundraising and leadership PACs' },
  { id: 'insight-fec-fara-enforcement', pillar: 'money', kicker: 'Money · FEC + Senate LDA', partTitle: 'FEC legal matters and lobbying disclosures' },
  { id: 'insight-pre-flagged-conflicts', pillar: 'ethics', kicker: 'Ethics · Lobbying Filings', partTitle: 'Former officials and source disagreements' },
  { id: 'insight-three-branch-trading', pillar: 'ethics', kicker: 'Ethics · House + Senate + OGE', partTitle: 'Official financial disclosure transactions' },
  { id: 'insight-judicial-recusal', pillar: 'ethics', kicker: 'Ethics · CourtListener', partTitle: 'Judicial disclosures and travel' },
  { id: 'insight-bill-diffs', pillar: 'legislation', kicker: 'Legislation · Congress.gov' },
  { id: 'insight-hearing-intelligence', pillar: 'legislation', kicker: 'Legislation · Congressional Hearings' },
  { id: 'insight-popular-act-churn', pillar: 'legislation', kicker: 'Legislation · U.S. Code Popular Names' },
  { id: 'insight-exec-leg-friction', pillar: 'legislation', kicker: 'Legislation · Federal Register + White House SAP' },
  { id: 'insight-loper-bright-risk', pillar: 'rulemaking', kicker: 'Rulemaking · eCFR + Court Dockets' },
  { id: 'insight-telecom-independent', pillar: 'rulemaking', kicker: 'Rulemaking · FCC ECFS + Federal Register' },
  { id: 'insight-gao-oversight', pillar: 'rulemaking', kicker: 'Rulemaking · GAO' },
  { id: 'insight-provider-ownership', pillar: 'healthcare', kicker: 'Medicare and Medicaid · Provider enrollment records' },
  { id: 'insight-provider-integrity', pillar: 'healthcare', kicker: 'Healthcare · CMS Open Payments' },
  { id: 'insight-judiciary-precedent', pillar: 'courts', kicker: 'Courts · SCDB + CourtListener' },
  { id: 'insight-corporate-distress', pillar: 'courts', kicker: 'Courts · CourtListener Bankruptcy + SEC' },
  { id: 'insight-sec-enforcement', pillar: 'courts', kicker: 'Courts · SEC enforcement releases' },
  { id: 'insight-topic-atlas', pillar: 'reference', kicker: 'Reference · Policy vocabularies' },
  { id: 'insight-catalog-integrity', pillar: 'reference', kicker: 'Reference · Public identifiers' },
  { id: 'insight-usda-farm-food', pillar: 'fiscal', kicker: 'USDA · Crop insurance and SNAP' },
  { id: 'insight-usda-food-housing', pillar: 'money', kicker: 'USDA · Rural Development and Census of Agriculture' },
];

/**
 * Builds an empty dashboard shell. Card text and search words always come from the
 * catalog entry, and so does the title, except for one part of a two-part dashboard.
 */
function makeDirectoryEntry(
  id: string,
  entry: DashboardCatalogEntry,
  pillar: InsightPillar,
  kicker: string,
  title: string = entry.title
): InsightDashboard {
  return {
    id,
    pillar,
    kicker,
    accentClass: 'text-ink-secondary',
    title,
    cardHeadline: '',
    cardSummary: entry.cardSummary,
    cardStats: [],
    updatedDate: '',
    plainSummary: '',
    takeaways: [],
    stafferBrief: '',
    stats: [],
    comparisonChart: {
      id: `${id}-chart`,
      title,
      subtitle: entry.cardSummary,
      primarySeriesName: 'Value',
      unit: 'count',
      points: [],
    },
    tables: [],
    relatedRecordIds: [],
    ddkTables: [],
    searchKeywords: [...entry.searchKeywords],
    dataSource: 'directory',
  };
}

/** Server-side building blocks; several can feed one published dashboard. */
export const DASHBOARD_DIRECTORY: InsightDashboard[] = DASHBOARD_PART_SEEDS.map(
  ({ id, pillar, kicker, partTitle }) => {
    const entry = DASHBOARD_CATALOG_BY_LEGACY_ID.get(id);
    if (!entry) throw new Error(`Dashboard part ${id} belongs to no catalog entry`);
    return makeDirectoryEntry(id, entry, pillar, kicker, partTitle);
  }
);

export {
  DASHBOARD_CATALOG,
  DASHBOARD_CATALOG_BY_LEGACY_ID,
  DASHBOARD_CATALOG_BY_SLUG,
  DASHBOARD_GROUPS,
  DASHBOARD_GROUP_BY_ID,
  getCanonicalDashboardSlug,
  getDashboardCatalogEntry,
  getDashboardGroupForEntry,
  getDashboardsInGroup,
  resolveDashboardLegacyId,
  type DashboardCatalogEntry,
  type DashboardGroupDefinition,
  type DashboardGroupId,
};

export const CORE_INSIGHT_IDS = new Set([
  'insight-budget', 'insight-money-influence', 'insight-rulemaking',
  'insight-healthcare', 'insight-revolving-door', 'insight-scorecards',
]);

export const DASHBOARD_DIRECTORY_BY_ID: ReadonlyMap<string, InsightDashboard> =
  new Map(DASHBOARD_DIRECTORY.map((entry) => [entry.id, entry]));

/**
 * The published dashboards. Renders immediately on first paint while live
 * figures load.
 */
export const PUBLISHED_DASHBOARDS: InsightDashboard[] = DASHBOARD_CATALOG.map(
  (entry) => {
    const part = DASHBOARD_DIRECTORY_BY_ID.get(entry.primaryLegacyId);
    const group = DASHBOARD_GROUP_BY_ID.get(entry.groupId);
    return makeDirectoryEntry(
      entry.slug,
      entry,
      part?.pillar ?? 'reference',
      group?.title ?? part?.kicker ?? 'Dashboard'
    );
  }
);

export const DASHBOARD_DIRECTORY_BY_SLUG: ReadonlyMap<string, InsightDashboard> =
  new Map(PUBLISHED_DASHBOARDS.map((entry) => [entry.id, entry]));

/** A pending response confirms that the source files are still unpublished.
 * Only the initial directory entry needs to wait for a response. */
export function isDashboardLoaded(dashboard: InsightDashboard | null | undefined): boolean {
  return dashboard?.dataSource === 'live' || dashboard?.pending === true;
}

export function isKnownDashboardId(id: string | undefined): boolean {
  if (!id) return false;
  return DASHBOARD_CATALOG_BY_SLUG.has(id);
}

export function getStableDashboardTitle(
  id: string | undefined,
  fallbackTitle?: string
): string {
  if (id) {
    const canonical = getDashboardCatalogEntry(id);
    if (canonical) return canonical.title;
  }
  return fallbackTitle ?? 'Dashboard not found';
}

export function getStableDashboardKicker(
  id: string | undefined,
  fallbackKicker: string
): string {
  if (id) {
    const canonical = getDashboardCatalogEntry(id);
    if (canonical) {
      const group = DASHBOARD_GROUP_BY_ID.get(canonical.groupId);
      if (group) return group.title;
    }
    const resolved = resolveDashboardLegacyId(id);
    const entry = DASHBOARD_DIRECTORY_BY_ID.get(resolved);
    if (entry) return entry.kicker;
  }
  return fallbackKicker;
}
