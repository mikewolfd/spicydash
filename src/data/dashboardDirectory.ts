import type {
  DdkTableRef,
  InsightDashboard,
  InsightPillar,
} from '../types/civic.ts';

interface DirectorySeed {
  id: string;
  taskId: string;
  pillar: InsightPillar;
  servingTable: string;
  kicker: string;
  accentClass: string;
  title: string;
  cardSummary: string;
  tables: string[];
  searchKeywords: string[];
}

function makeDirectoryEntry(seed: DirectorySeed): InsightDashboard {
  const ddkTables: DdkTableRef[] = seed.tables.map((tableName) => ({
    tableName,
    plainRole: seed.cardSummary,
    filterHint: 'LIMIT 100',
  }));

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
    ddkTables,
    searchKeywords: seed.searchKeywords,
    dataSource: 'directory',
  };
}

/**
 * Clean, number-free directory metadata for all 30 dashboards.
 * Renders immediately on cold paint while live Parquet and graph figures hydrate.
 */
export const DASHBOARD_DIRECTORY_30: InsightDashboard[] = [
  makeDirectoryEntry({
    id: 'insight-budget',
    taskId: 'T11',
    pillar: 'fiscal',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Fiscal · CBO + Treasury',
    accentClass: 'text-[#245c3a]',
    title: 'Federal budget, debt, and CBO history',
    cardSummary:
      'Historical federal outlays, revenues, deficits, daily Treasury debt, and published CBO cost estimates.',
    tables: [
      'cbo_historical_budget',
      'treasury_debt_observations',
      'cbo_cost_estimates',
    ],
    searchKeywords: [
      'budget',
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
    accentClass: 'text-[#9a6510]',
    title: 'Lobbying filings and FEC outside spending',
    cardSummary:
      'Quarterly Senate lobbying firm income and in-house expenses kept separate alongside FEC outside spending by cycle.',
    tables: [
      'lobbying_quarterly_profiles',
      'fec_outside_spending_profiles',
      'irs527_eains',
    ],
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
    accentClass: 'text-[#1d5c63]',
    title: 'Federal rulemaking and OIRA reviews',
    cardSummary:
      'Active and concluded White House OIRA regulatory reviews, outside stakeholder meetings, and agency timelines.',
    tables: ['oira_reviews', 'oira_meetings', 'agency_lifecycle_stats'],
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
    accentClass: 'text-[#8c3b23]',
    title: 'Medicare and Medicaid drug spending and hospitals',
    cardSummary:
      'CMS Part D and Medicaid prescription spending before rebates, Medicare Part B biologics, and hospital cost reports.',
    tables: [
      'cms_part_d_drug_spending',
      'cms_medicaid_drug_spending',
      'hospital_cost_reports',
    ],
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
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-revolving-door',
    taskId: 'T15',
    pillar: 'ethics',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Ethics · Witness Matches + Financial Disclosures',
    accentClass: 'text-[#1a211d]',
    title: 'Witness appearances and financial disclosures',
    cardSummary:
      'Congressional witness appearances matched to lobbying disclosures alongside House, Senate, and judicial financial filings.',
    tables: [
      'spicyentities.witness-appearance-decisions',
      'senate_disclosure_transactions',
      'court_financial_disclosures',
    ],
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
    accentClass: 'text-[#245c3a]',
    title: 'Advocacy scorecards and congressional votes',
    cardSummary:
      'Published advocacy group ratings cross-checked against member identities and recorded congressional actions.',
    tables: [
      'scorecard_member_ratings',
      'scorecard_member_links',
      'scorecard_action_comparisons',
    ],
    searchKeywords: [
      'scorecards',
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
    accentClass: 'text-[#245c3a]',
    title: 'Federal assistance awards and GSA leases',
    cardSummary:
      'Net federal assistance obligations in the available USAspending extract alongside active GSA building leases by state.',
    tables: ['usaspending_transactions', 'gsa_iolp_leases', 'sam_entities'],
    searchKeywords: [
      'awards',
      'contracts',
      'usaspending',
      'sam',
      'gsa',
      'leases',
      'assistance',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-agency-lineage',
    taskId: 'P3-03',
    pillar: 'reference',
    servingTable: 'S07 agency_lineage_metrics',
    kicker: 'Reference · Agency Registry',
    accentClass: 'text-[#245c3a]',
    title: 'Federal agency history and reorganizations',
    cardSummary:
      'Tracked federal agencies, historical aliases, identifier bridges, and dated succession events.',
    tables: ['agency-registry-organizations', 'agency_stats'],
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
    accentClass: 'text-[#245c3a]',
    title: 'House allowances and committee reports',
    cardSummary:
      'House allowance summary pages, committee activity reports and financial disclosure filings.',
    tables: ['house_allowance_summary_pages', 'house_activity_reports', 'house_disclosure_filings'],
    searchKeywords: [
      'mra',
      'house disbursements',
      'senate spending',
      'office budget',
      'payroll',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-foreign-footprint',
    taskId: 'P3-05',
    pillar: 'ethics',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Ethics · DOJ FARA',
    accentClass: 'text-[#245c3a]',
    title: 'Foreign agent registrations',
    cardSummary:
      'DOJ FARA foreign principal registrations by country, noting rows without a reported termination date.',
    tables: ['fara_foreign_principals'],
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
    kicker: 'Money · Entity Graph + PACs',
    accentClass: 'text-[#8c5a10]',
    title: 'Corporate parent and committee links',
    cardSummary:
      'Subsidiaries grouped under parent corporations alongside connected PAC sponsorships and hearing testimony.',
    tables: ['projected_relationships', 'org_committee_links'],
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
    accentClass: 'text-[#8c5a10]',
    title: 'SEC 10% ownership and corporate boards',
    cardSummary:
      'Reported 10% beneficial owners, board director seats, and executive officer links across public records.',
    tables: ['projected_relationships', 'sec_filings', 'irs990_officers'],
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
    kicker: 'Money · IRS 527 + IRS 990 + FEC',
    accentClass: 'text-[#8c5a10]',
    title: 'Political organization filings',
    cardSummary:
      'IRS Section 527 notices, election authority links to FEC committees, and Form 990 nonprofit filings.',
    tables: ['irs527_eains', 'irs990_grants', 'irs990_filings'],
    searchKeywords: [
      'irs 527',
      'irs 990',
      'grants',
      'ein',
      'nonprofit',
      'political organizations',
      'fec',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-jfc-coalitions',
    taskId: 'P3-10',
    pillar: 'money',
    servingTable: 'S04 graph_edges_by_subject',
    kicker: 'Money · FEC Committees',
    accentClass: 'text-[#8c5a10]',
    title: 'Joint fundraising and leadership PACs',
    cardSummary:
      'Candidate campaign committees, joint fundraising participants, and lawmaker-sponsored leadership PAC links.',
    tables: ['projected_relationships', 'fec_committees', 'fec_account_transfers'],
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
    accentClass: 'text-[#8c5a10]',
    title: 'FEC enforcement and lobbying conviction filings',
    cardSummary:
      'FEC legal matters and LD-203 lobbying conviction disclosure rows grouped by filing.',
    tables: ['fec_legal_matters', 'lobbying_conviction_disclosures'],
    searchKeywords: [
      'fec legal',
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
    kicker: 'Ethics · Entity Graph',
    accentClass: 'text-[#8c3b23]',
    title: 'Relationship data flags and former officials',
    cardSummary:
      'Relationship records carrying source-data conflict flags alongside former federal official role links.',
    tables: ['projected_relationships', 'person_identity_decisions'],
    searchKeywords: [
      'conflict flag',
      'former official',
      'revolving door',
      'entity graph',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-three-branch-trading',
    taskId: 'P3-14',
    pillar: 'ethics',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Ethics · House + Senate + OGE',
    accentClass: 'text-[#8c3b23]',
    title: 'Official financial disclosure transactions',
    cardSummary:
      'Reported stock and asset transactions across Senate, House, executive branch, and judicial disclosures.',
    tables: [
      'senate_disclosure_transactions',
      'executive_disclosure_transactions',
      'court_financial_disclosure_investments',
    ],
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
    accentClass: 'text-[#8c3b23]',
    title: 'Judicial disclosures and travel',
    cardSummary:
      'Federal judge financial disclosure filings, reported investments, and privately funded travel records.',
    tables: [
      'court_financial_disclosures',
      'court_financial_disclosure_investments',
    ],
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
    accentClass: 'text-[#245c3a]',
    title: 'Changes between bill versions',
    cardSummary:
      'Section-level additions, removals, and modifications between sequential congressional bill versions.',
    tables: ['section_diffs', 'financial_changes'],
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
    accentClass: 'text-[#245c3a]',
    title: 'Congressional hearings and witness appearances',
    cardSummary:
      'Committee hearing transcripts, organizational witness appearances, and matched lobbyist disclosures.',
    tables: [
      'spicyentities.witness-appearance-decisions',
      'congressional-tech.witnesses',
      'projected_relationships',
    ],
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
    accentClass: 'text-[#245c3a]',
    title: 'Popular Acts index and U.S. Code references',
    cardSummary:
      'Popular Act names mapped to U.S. Code titles, sections, Public Laws, and see-also cross-references.',
    tables: ['table3_records', 'uscode_edition_sections'],
    searchKeywords: [
      'popular acts',
      'statutes',
      'us code',
      'clean water act',
      'table 3',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-exec-leg-friction',
    taskId: 'P3-20',
    pillar: 'legislation',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Legislation · Federal Register + White House SAP',
    accentClass: 'text-[#245c3a]',
    title: 'Executive orders and White House bill statements',
    cardSummary:
      'Published executive orders sorted by signing date alongside presidential Statements of Administration Policy.',
    tables: [
      'executive_order_observations',
      'administration_policy_statements',
      'nominations',
    ],
    searchKeywords: [
      'executive orders',
      'white house',
      'sap',
      'bill statements',
      'nominations',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-loper-bright-risk',
    taskId: 'P3-22',
    pillar: 'rulemaking',
    servingTable: 'S08 living_law_index',
    kicker: 'Rulemaking · eCFR + Court Dockets',
    accentClass: 'text-[#1d5c63]',
    title: 'Agency and court records',
    cardSummary:
      'Rule targets, Code of Federal Regulations sections, and selected federal administrative court dockets.',
    tables: ['rule_targets', 'cfr_sections', 'court_dockets'],
    searchKeywords: [
      'cfr',
      'ecfr',
      'agency rules',
      'court dockets',
      'administrative law',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-telecom-independent',
    taskId: 'P3-23',
    pillar: 'rulemaking',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Rulemaking · FCC ECFS + Federal Register',
    accentClass: 'text-[#1d5c63]',
    title: 'FCC proceedings and independent agency filings',
    cardSummary:
      'FCC Electronic Comment Filing System proceedings and filings alongside independent agency Federal Register notices.',
    tables: ['fcc_proceedings', 'fcc_filings', 'federal_register_documents'],
    searchKeywords: [
      'fcc',
      'ecfs',
      'broadband',
      'telecom',
      'independent agencies',
      'ferc',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-gao-oversight',
    taskId: 'P3-24',
    pillar: 'rulemaking',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Rulemaking · GAO',
    accentClass: 'text-[#1d5c63]',
    title: 'GAO audits and open recommendations',
    cardSummary:
      'Open GAO recommendations by agency and report alongside the published GAO report and bid-protest catalog.',
    tables: ['gao_recommendations', 'gao_reports', 'gao_decisions'],
    searchKeywords: [
      'gao',
      'audits',
      'recommendations',
      'oversight',
      'bid protests',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-provider-integrity',
    taskId: 'P3-26',
    pillar: 'healthcare',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Healthcare · CMS Open Payments + HCRIS + SAM',
    accentClass: 'text-[#8c3b23]',
    title: 'Open Payments summaries and hospital cost reports',
    cardSummary:
      'CMS Open Payments summary rows, hospital cost report cohorts, and SAM.gov exclusion records.',
    tables: [
      'cms_open_payments_summaries',
      'hospital_cost_reports',
      'sam_exclusion_observations',
    ],
    searchKeywords: [
      'open payments',
      'hospitals',
      'cost reports',
      'sam exclusions',
      'cms',
    ],
  }),
  makeDirectoryEntry({
    id: 'insight-judiciary-precedent',
    taskId: 'P3-27',
    pillar: 'courts',
    servingTable: 'S11 macro_insight_panels',
    kicker: 'Courts · SCDB + CourtListener',
    accentClass: 'text-[#4f467a]',
    title: 'Supreme Court cases and votes',
    cardSummary:
      'Supreme Court Database cases and justice votes paired with federal court dockets and opinion citations.',
    tables: ['scdb_cases', 'scdb_justice_votes', 'court_dockets'],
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
    accentClass: 'text-[#4f467a]',
    title: 'Bankruptcy dockets',
    cardSummary:
      'Federal bankruptcy court dockets from the indexed CourtListener snapshot alongside SEC company filings.',
    tables: ['courtlistener_bankruptcy_dockets', 'sec_reported_facts'],
    searchKeywords: ['bankruptcy', 'dockets', 'chapter 11', 'courts', 'sec'],
  }),
  makeDirectoryEntry({
    id: 'insight-topic-atlas',
    taskId: 'P3-29',
    pillar: 'reference',
    servingTable: 'S05 vocabulary_bridge',
    kicker: 'Reference · RefSpec Policy Vocabularies',
    accentClass: 'text-[#4f467a]',
    title: 'Federal policy topic vocabularies',
    cardSummary:
      'Official legislative, regulatory, and policy subject schemes linked across government classification systems.',
    tables: ['bill_subjects', 'lobbying_activities'],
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
    kicker: 'Reference · Entity Registry + RefSpec',
    accentClass: 'text-[#4f467a]',
    title: 'Entity matching and identifier verification',
    cardSummary:
      'Cross-registry identifier grammars, entity redirects, lifecycle events, and witness matching decisions.',
    tables: ['person_identity_decisions', 'org_committee_links'],
    searchKeywords: [
      'entity matching',
      'identifiers',
      'audit',
      'redirects',
      'verification',
    ],
  }),
];

export const DASHBOARD_DIRECTORY_BY_ID: ReadonlyMap<string, InsightDashboard> =
  new Map(DASHBOARD_DIRECTORY_30.map((entry) => [entry.id, entry]));

export function getStableDashboardTitle(
  id: string | undefined,
  fallbackTitle: string
): string {
  if (id) {
    const entry = DASHBOARD_DIRECTORY_BY_ID.get(id);
    if (entry) return entry.title;
  }
  return fallbackTitle;
}

export function getStableDashboardKicker(
  id: string | undefined,
  fallbackKicker: string
): string {
  if (id) {
    const entry = DASHBOARD_DIRECTORY_BY_ID.get(id);
    if (entry) return entry.kicker;
  }
  return fallbackKicker;
}
