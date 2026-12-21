import type { InsightPillar } from '../types/navigation.ts';
import type { InsightDashboard } from '../types/entities.ts';
import {
  DASHBOARD_CATALOG_26,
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

interface DirectorySeed {
  id: string;
  taskId: string;
  pillar: InsightPillar;
  servingTable: string;
  kicker: string;
  accentClass: string;
  title: string;
  cardSummary: string;
  searchKeywords: string[];
}

function makeDirectoryEntry(seed: DirectorySeed): InsightDashboard {
  return {
    id: seed.id,
    taskId: seed.taskId,
    pillar: seed.pillar,
    servingTable: seed.servingTable,
    kicker: seed.kicker,
    accentClass: seed.accentClass,
    title: seed.title,
    cardHeadline: '',
    cardSummary: seed.cardSummary,
    cardStats: [],
    updatedDate: '',
    plainSummary: '',
    whyItMatters: '',
    takeaways: [],
    stafferBrief: '',
    stats: [],
    comparisonChart: {
      id: `${seed.id}-chart`,
      title: seed.title,
      subtitle: seed.cardSummary,
      primarySeriesName: 'Value',
      unit: 'count',
      points: [],
    },
    tables: [],
    relatedRecordIds: [],
    ddkTables: [],
    searchKeywords: seed.searchKeywords,
    dataSource: 'directory',
  };
}

/**
 * Shared dashboard metadata. Only verified inputs may populate source tables and figures.
 * Renders immediately on cold paint while live Parquet and graph figures hydrate.
 */
export const DASHBOARD_DIRECTORY_30: InsightDashboard[] = [
  makeDirectoryEntry({
    id: 'insight-budget',
    taskId: 'T11',
    pillar: 'fiscal',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Fiscal · CBO + Treasury',
    accentClass: 'text-ink-secondary',
    title: 'Federal budget, debt, and CBO history',
    cardSummary:
      'Historical federal outlays, revenues, deficits, daily Treasury debt, and published CBO cost estimates.',
    searchKeywords: [
      'budget',
      'social security',
      'deficit',
      'debt',
      'cbo',
      'treasury',
      'spending',
      'revenues',
      'outlays',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-money-influence',
    taskId: 'T12',
    pillar: 'money',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Money · Senate LDA + FEC + IRS 527',
    accentClass: 'text-ink-secondary',
    title: 'Lobbying filings and FEC outside spending',
    cardSummary:
      'Quarterly Senate lobbying firm income and in-house expenses kept separate alongside FEC outside spending by cycle.',
    searchKeywords: [
      'money',
      'lobbying',
      'fec',
      'pac',
      '527',
      'outside spending',
      'donors',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-rulemaking',
    taskId: 'T13',
    pillar: 'rulemaking',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Rulemaking · OIRA + Federal Register',
    accentClass: 'text-ink-secondary',
    title: 'Federal rulemaking and OIRA reviews',
    cardSummary:
      'Active and concluded White House OIRA regulatory reviews, outside stakeholder meetings, and agency timelines.',
    searchKeywords: [
      'rulemaking',
      'oira',
      'regulations',
      'comments',
      'federal register',
      'epa',
      'ferc',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-healthcare',
    taskId: 'T14',
    pillar: 'healthcare',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Healthcare · CMS + Hospitals + SAM',
    accentClass: 'text-ink-secondary',
    title: 'Medicare and Medicaid drug spending and hospitals',
    cardSummary:
      'CMS Part D and Medicaid prescription spending before rebates, Medicare Part B biologics, and hospital cost reports.',
    searchKeywords: [
      'healthcare',
      'drugs',
      'medicare',
      'medicaid',
      'hospital',
      'cms',
      'eliquis',
      'ozempic',
      'humira',
      'keytruda',
      'jardiance',
      'xarelto',
      'pharma',
      'prescription',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-revolving-door',
    taskId: 'T15',
    pillar: 'ethics',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Ethics · Witness Matches + Financial Disclosures',
    accentClass: 'text-ink-secondary',
    title: 'Witness appearances and financial disclosures',
    cardSummary:
      'Congressional witness appearances matched to lobbying disclosures alongside House, Senate, and judicial financial filings.',
    searchKeywords: [
      'revolving door',
      'ethics',
      'witnesses',
      'stock trades',
      'disclosures',
      'stock act',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-scorecards',
    taskId: 'T16',
    pillar: 'legislation',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Legislation · Advocacy Scorecards + Congress',
    accentClass: 'text-ink-secondary',
    title: 'Advocacy scorecards and congressional votes',
    cardSummary:
      'Published advocacy group ratings cross-checked against member identities and recorded congressional actions.',
    searchKeywords: [
      'scorecards',
      'lcv',
      'heritage action',
      'league of conservation voters',
      'votes',
      'ratings',
      'congress',
      'advocacy',
      'lawmakers',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-contracting-atlas',
    taskId: 'P3-02',
    pillar: 'fiscal',
    servingTable: 'S03 corporate_parent_rollups',
    kicker: 'Fiscal · USAspending + GSA',
    accentClass: 'text-ink-secondary',
    title: 'Federal awards, exclusions, and GSA leases',
    cardSummary:
      'Searchable USAspending assistance awards, SAM.gov debarments and solicitations, and GSA leased federal offices.',
    searchKeywords: [
      'awards',
      'contracts',
      'grants',
      'usaspending',
      'gsa',
      'leases',
      'assistance',
      'sam',
      'exclusions',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-agency-lineage',
    taskId: 'P3-03',
    pillar: 'reference',
    servingTable: 'S07 agency_lineage_metrics',
    kicker: 'Reference · Agency Registry',
    accentClass: 'text-ink-secondary',
    title: 'Federal agency history and reorganizations',
    cardSummary:
      'Tracked federal agencies, historical aliases, identifier bridges, and dated succession events.',
    searchKeywords: [
      'agency',
      'lineage',
      'reorganization',
      'successors',
      'aliases',
      'history',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-office-spending',
    taskId: 'P3-04',
    pillar: 'fiscal',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Fiscal · House Clerk',
    accentClass: 'text-ink-secondary',
    title: 'House allowances and committee reports',
    cardSummary:
      'House allowance summary pages, committee activity reports and financial disclosure filings.',
    searchKeywords: [
      'mra',
      'house disbursements',
      'office budget',
      'committee activity reports',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-foreign-footprint',
    taskId: 'P3-05',
    pillar: 'ethics',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Ethics · DOJ FARA',
    accentClass: 'text-ink-secondary',
    title: 'Foreign agent registrations',
    cardSummary:
      'DOJ FARA foreign principal registrations by country, noting rows without a reported termination date.',
    searchKeywords: [
      'fara',
      'foreign agents',
      'foreign principals',
      'foreign lobbying',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-corporate-shadow-footprint',
    taskId: 'P3-07',
    pillar: 'money',
    servingTable: 'S03 corporate_parent_rollups',
    kicker: 'Money · Linked Records + PACs',
    accentClass: 'text-ink-secondary',
    title: 'Corporate parent and committee links',
    cardSummary:
      'Compare recorded parent company links with political committee sponsorships.',
    searchKeywords: [
      'ultimate parent',
      'subsidiaries',
      'corporate family',
      'connected pac',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-ownership-interlocks',
    taskId: 'P3-08',
    pillar: 'money',
    servingTable: 'S04 graph_edges_by_subject',
    kicker: 'Money · SEC + Corporate Governance',
    accentClass: 'text-ink-secondary',
    title: 'SEC 10% ownership and corporate boards',
    cardSummary:
      'Reported 10% beneficial owners, board director seats, and executive officer links across public records.',
    searchKeywords: [
      'ownership',
      'ten percent owner',
      'board',
      'directors',
      'sec',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-nonprofit-grant-flow',
    taskId: 'P3-09',
    pillar: 'money',
    servingTable: 'S04 graph_edges_by_subject',
    kicker: 'Money · IRS Form 8872',
    accentClass: 'text-ink-secondary',
    title: 'Political organization filings (IRS 527)',
    cardSummary:
      'Searchable IRS Section 527 political organization registrations, Form 8872 reports, contributions, and expenditures.',
    searchKeywords: [
      'irs 527',
      'irs form 8872',
      'campaign expenditures',
      'ein',
      'nonprofit',
      'political organizations',
      'contributions',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-jfc-coalitions',
    taskId: 'P3-10',
    pillar: 'money',
    servingTable: 'S04 graph_edges_by_subject',
    kicker: 'Money · FEC Committees',
    accentClass: 'text-ink-secondary',
    title: 'Joint fundraising and leadership PACs',
    cardSummary:
      'Candidate campaign committees, joint fundraising participants, and lawmaker-sponsored leadership PAC links.',
    searchKeywords: [
      'jfc',
      'joint fundraising',
      'leadership pac',
      'coalitions',
      'fec',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-fec-fara-enforcement',
    taskId: 'P3-11',
    pillar: 'money',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Money · FEC + Senate LDA',
    accentClass: 'text-ink-secondary',
    title: 'FEC legal matters and lobbying disclosures',
    cardSummary:
      'FEC legal matters and LD-203 lobbying conviction disclosure rows grouped by filing.',
    searchKeywords: [
      'fec legal',
      'administrative fines',
      'civil penalties',
      'enforcement',
      'mur',
      'convictions',
      'ld-203',
      'compliance',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-pre-flagged-conflicts',
    taskId: 'P3-13',
    pillar: 'ethics',
    servingTable: 'S06 conflict_triangles',
    kicker: 'Ethics · Linked Records',
    accentClass: 'text-ink-secondary',
    title: 'Former officials and source disagreements',
    cardSummary:
      'Searchable source-data discrepancy flags separated cleanly from former federal officials registered in public filings.',
    searchKeywords: [
      'conflict flag',
      'former official',
      'revolving door',
      'linked public records',
      'conflicts',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-three-branch-trading',
    taskId: 'P3-14',
    pillar: 'ethics',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Ethics · House + Senate + OGE',
    accentClass: 'text-ink-secondary',
    title: 'Official financial disclosure transactions',
    cardSummary:
      'Compare Senate and executive transactions, House filing counts and judicial gift disclosures.',
    searchKeywords: [
      'stock trades',
      'financial disclosures',
      'senate efd',
      'oge',
      'stock act',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-judicial-recusal',
    taskId: 'P3-15',
    pillar: 'ethics',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Ethics · CourtListener',
    accentClass: 'text-ink-secondary',
    title: 'Judicial disclosures and travel',
    cardSummary:
      'Explore judges’ reimbursement entries, filing years, reported purposes and funding sources.',
    searchKeywords: [
      'judicial',
      'judges',
      'disclosures',
      'travel',
      'courtlistener',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-bill-diffs',
    taskId: 'P3-17',
    pillar: 'legislation',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Legislation · Congress.gov',
    accentClass: 'text-ink-secondary',
    title: 'Changes between bill versions',
    cardSummary:
      'Section-level additions, removals, and modifications between sequential congressional bill versions.',
    searchKeywords: [
      'bill diffs',
      'bill versions',
      'amendments',
      'legislation',
      'congress',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-hearing-intelligence',
    taskId: 'P3-18',
    pillar: 'legislation',
    servingTable: 'S09 hearing_witness_intel',
    kicker: 'Legislation · Congressional Hearings',
    accentClass: 'text-ink-secondary',
    title: 'Congressional hearings and witness appearances',
    cardSummary:
      'Committee hearing transcripts, organizational witness appearances, and matched lobbyist disclosures.',
    searchKeywords: [
      'hearings',
      'witnesses',
      'testimony',
      'committees',
      'congress',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-popular-act-churn',
    taskId: 'P3-19',
    pillar: 'legislation',
    servingTable: 'S08 living_law_index',
    kicker: 'Legislation · U.S. Code Popular Names',
    accentClass: 'text-ink-secondary',
    title: 'Popular Acts index and U.S. Code references',
    cardSummary:
      'Popular Act names mapped to U.S. Code titles, sections, Public Laws, and see-also cross-references.',
    searchKeywords: [
      'popular acts',
      'statutes',
      'us code',
      'clean water act',
      'popular names',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-exec-leg-friction',
    taskId: 'P3-20',
    pillar: 'legislation',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Legislation · Federal Register + White House SAP',
    accentClass: 'text-ink-secondary',
    title: 'Executive orders and White House bill statements',
    cardSummary:
      'Published executive orders sorted by signing date alongside presidential Statements of Administration Policy.',
    searchKeywords: [
      'executive orders',
      'white house',
      'sap',
      'bill statements',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-loper-bright-risk',
    taskId: 'P3-22',
    pillar: 'rulemaking',
    servingTable: 'S08 living_law_index',
    kicker: 'Rulemaking · eCFR + Court Dockets',
    accentClass: 'text-ink-secondary',
    title: 'Agency regulations and administrative court challenges',
    cardSummary:
      'Searchable APA lawsuits challenging federal agencies alongside Code of Federal Regulations (CFR) citation intensity.',
    searchKeywords: [
      'cfr',
      'ecfr',
      'agency rules',
      'court dockets',
      'administrative law',
      'loper bright',
      'apa',
      'chevron',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-telecom-independent',
    taskId: 'P3-23',
    pillar: 'rulemaking',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Rulemaking · FCC ECFS + Federal Register',
    accentClass: 'text-ink-secondary',
    title: 'FCC filings and proceedings',
    cardSummary:
      'Find FCC submissions by proceeding and see which bureaus receive the most filings.',
    searchKeywords: [
      'fcc',
      'ecfs',
      'broadband',
      'telecom',
      'independent agencies',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-gao-oversight',
    taskId: 'P3-24',
    pillar: 'rulemaking',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Rulemaking · GAO',
    accentClass: 'text-ink-secondary',
    title: 'GAO audits and open recommendations',
    cardSummary:
      'Open Government Accountability Office recommendations by agency and report, including priority items.',
    searchKeywords: [
      'gao',
      'audits',
      'recommendations',
      'oversight',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-provider-integrity',
    taskId: 'P3-26',
    pillar: 'healthcare',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Healthcare · CMS Open Payments',
    accentClass: 'text-ink-secondary',
    title: 'Industry payments to clinicians',
    cardSummary:
      'Compare general and research payments to physicians and non-physician practitioners in CMS Open Payments.',
    searchKeywords: [
      'open payments',
      'physicians',
      'practitioners',
      'research payments',
      'cms',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-judiciary-precedent',
    taskId: 'P3-27',
    pillar: 'courts',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Courts · SCDB + CourtListener',
    accentClass: 'text-ink-secondary',
    title: 'Supreme Court cases and votes',
    cardSummary:
      'Compare Supreme Court decisions by chief justice, review vote splits and see which decisions altered precedent.',
    searchKeywords: [
      'supreme court',
      'scdb',
      'justices',
      'votes',
      'courts',
      'precedent',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-corporate-distress',
    taskId: 'P3-28',
    pillar: 'courts',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Courts · CourtListener Bankruptcy + SEC',
    accentClass: 'text-ink-secondary',
    title: 'Bankruptcy filings and SEC corporate reports',
    cardSummary:
      'Searchable named federal bankruptcy dockets (2022 archive snapshot) alongside live SEC issuer filings and reported financial facts.',
    searchKeywords: ['bankruptcy', 'dockets', 'chapter 11', 'courts', 'sec', 'edgar', '10-k'],
  }),
  makeDirectoryEntry({
    id: 'insight-topic-atlas',
    taskId: 'P3-29',
    pillar: 'reference',
    servingTable: 'S05 vocabulary_bridge',
    kicker: 'Reference · Policy vocabularies',
    accentClass: 'text-ink-secondary',
    title: 'Federal policy topic vocabularies',
    cardSummary:
      'Official legislative, regulatory, and policy subject schemes linked across government classification systems.',
    searchKeywords: [
      'topics',
      'vocabularies',
      'crs',
      'subjects',
      'refspec',
      'taxonomy',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-catalog-integrity',
    taskId: 'P3-30',
    pillar: 'reference',
    servingTable: 'S10 catalog_quality_audit',
    kicker: 'Reference · Public identifiers',
    accentClass: 'text-ink-secondary',
    title: 'Entity matching and identifier verification',
    cardSummary:
      'Look up changes in organization names and identifiers, including splits, mergers and corrections.',
    searchKeywords: [
      'entity matching',
      'identifiers',
      'audit',
      'redirects',
      'verification',
    ],
  }),
];

export {
  DASHBOARD_CATALOG_26,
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
  new Map(DASHBOARD_DIRECTORY_30.map((entry) => [entry.id, entry]));

export const DASHBOARD_DIRECTORY_26: InsightDashboard[] = DASHBOARD_CATALOG_26.map(
  (entry) => {
    const seed = DASHBOARD_DIRECTORY_BY_ID.get(entry.primaryLegacyId);
    const group = DASHBOARD_GROUP_BY_ID.get(entry.groupId);
    return {
      ...(seed ??
        makeDirectoryEntry({
          id: entry.slug,
          taskId: 'IA26',
          pillar: 'reference',
          servingTable: 'S11 macro_insight_panels',
          kicker: group?.title ?? 'Dashboard',
          accentClass: 'text-ink-secondary',
          title: entry.title,
          cardSummary: entry.cardSummary,
          searchKeywords: [...entry.searchKeywords],
        })),
      id: entry.slug,
      title: entry.title,
      cardSummary: entry.cardSummary,
      kicker: group?.title ?? seed?.kicker ?? 'Dashboard',
      searchKeywords: [...entry.searchKeywords],
      comparisonChart: {
        ...(seed?.comparisonChart ?? {
          primarySeriesName: 'Value',
          unit: 'count',
          points: [],
        }),
        id: `${entry.slug}-chart`,
        title: entry.title,
        subtitle: entry.cardSummary,
      },
      dataSource: 'directory',
    };
  }
);

export const DASHBOARD_DIRECTORY_BY_SLUG: ReadonlyMap<string, InsightDashboard> =
  new Map(DASHBOARD_DIRECTORY_26.map((entry) => [entry.id, entry]));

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
    const entry = DASHBOARD_DIRECTORY_BY_ID.get(id);
    if (entry) return entry.title;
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
