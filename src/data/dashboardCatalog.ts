export type DashboardGroupId =
  | 'budget-and-spending'
  | 'elections-and-lobbying'
  | 'companies-and-ownership'
  | 'ethics-and-disclosures'
  | 'congress-and-laws'
  | 'agencies-rules-and-health'
  | 'courts-and-reference';

export interface DashboardGroupDefinition {
  id: DashboardGroupId;
  title: string;
  shortTitle: string;
  summary: string;
  dashboardSlugs: readonly string[];
}

export interface DashboardCatalogEntry {
  slug: string;
  groupId: DashboardGroupId;
  title: string;
  cardSummary: string;
  primaryLegacyId: string;
  legacyIds: readonly string[];
  relatedSlugs: readonly string[];
  searchKeywords: readonly string[];
  featured?: boolean;
  /** Optional default tab query when splitting a legacy dataset before Part 2 merges them. */
  defaultTab?: string;
}

export const DASHBOARD_GROUPS: readonly DashboardGroupDefinition[] = [
  {
    id: 'budget-and-spending',
    title: 'Budget & spending',
    shortTitle: 'Budget & spending',
    summary: 'How the federal government raises money, borrows, awards contracts, leases space, and funds House offices.',
    dashboardSlugs: ['federal-budget', 'awards-and-leases', 'house-office-spending'],
  },
  {
    id: 'elections-and-lobbying',
    title: 'Elections & lobbying',
    shortTitle: 'Elections & lobbying',
    summary: 'Who lobbies Congress, funds outside election ads, registers political committees, or acts for foreign principals.',
    dashboardSlugs: ['lobbying-and-outside-spending', 'campaign-committees-and-groups', 'foreign-agent-registrations'],
  },
  {
    id: 'companies-and-ownership',
    title: 'Companies & ownership',
    shortTitle: 'Companies & ownership',
    summary: 'Parent-subsidiary trees, board seats, SEC corporate reports, and bankruptcy court filings.',
    dashboardSlugs: ['company-ownership-and-boards', 'sec-corporate-reports', 'bankruptcy-filings'],
  },
  {
    id: 'ethics-and-disclosures',
    title: 'Ethics & disclosures',
    shortTitle: 'Ethics & disclosures',
    summary: 'Financial disclosures across all three branches, former federal officials, and source record disagreements.',
    dashboardSlugs: ['official-financial-disclosures', 'former-officials-and-data-flags'],
  },
  {
    id: 'congress-and-laws',
    title: 'Congress & laws',
    shortTitle: 'Congress & laws',
    summary: 'Hearings, witnesses, advocacy scorecards, bill text revisions, named statutes, and White House statements.',
    dashboardSlugs: [
      'hearings-and-witnesses',
      'scorecards-and-votes',
      'bill-version-changes',
      'popular-acts-and-us-code',
      'executive-orders-and-statements',
    ],
  },
  {
    id: 'agencies-rules-and-health',
    title: 'Agencies, rules & health care',
    shortTitle: 'Agencies & health',
    summary: 'Federal rulemaking, FCC filings, GAO audits, Medicare and Medicaid drug spending, clinician payments, and agency history.',
    dashboardSlugs: [
      'federal-rulemaking',
      'fcc-filings',
      'gao-recommendations',
      'medicare-medicaid-drugs',
      'clinician-industry-payments',
      'agency-history',
    ],
  },
  {
    id: 'courts-and-reference',
    title: 'Courts & reference',
    shortTitle: 'Courts & reference',
    summary: 'Supreme Court rulings, court challenges to agency rules, official policy vocabularies, and identifier checks.',
    dashboardSlugs: [
      'supreme-court-cases',
      'agency-court-challenges',
      'policy-topic-vocabularies',
      'identifier-verification',
    ],
  },
];

export const DASHBOARD_CATALOG_26: readonly DashboardCatalogEntry[] = [
  // 1. Budget & spending (3)
  {
    slug: 'federal-budget',
    groupId: 'budget-and-spending',
    title: 'Federal budget, debt, and CBO history',
    cardSummary: 'See how much the federal government collects, spends, and borrows over time alongside CBO cost estimates.',
    primaryLegacyId: 'insight-budget',
    legacyIds: ['insight-budget'],
    relatedSlugs: ['awards-and-leases', 'house-office-spending', 'gao-recommendations'],
    searchKeywords: ['budget', 'deficit', 'debt', 'cbo', 'treasury', 'spending', 'revenues', 'outlays'],
    featured: true,
  },
  {
    slug: 'awards-and-leases',
    groupId: 'budget-and-spending',
    title: 'Federal awards, exclusions, and GSA leases',
    cardSummary: 'Track federal contracts and grants, barred vendors, and government-leased office buildings.',
    primaryLegacyId: 'insight-contracting-atlas',
    legacyIds: ['insight-contracting-atlas'],
    relatedSlugs: ['federal-budget', 'company-ownership-and-boards', 'gao-recommendations'],
    searchKeywords: ['contracts', 'grants', 'awards', 'usaspending', 'sam', 'exclusions', 'gsa', 'leases'],
  },
  {
    slug: 'house-office-spending',
    groupId: 'budget-and-spending',
    title: 'House allowances and committee reports',
    cardSummary: 'Check how U.S. House offices spend their operating allowances and what committees report doing.',
    primaryLegacyId: 'insight-office-spending',
    legacyIds: ['insight-office-spending'],
    relatedSlugs: ['federal-budget', 'hearings-and-witnesses', 'scorecards-and-votes'],
    searchKeywords: ['house', 'mra', 'office spending', 'disbursements', 'allowances', 'committee reports'],
  },
  // 2. Elections & lobbying (3)
  {
    slug: 'lobbying-and-outside-spending',
    groupId: 'elections-and-lobbying',
    title: 'Lobbying, outside spending, and FEC legal matters',
    cardSummary: 'Follow which industries spend the most to lobby Congress, fund outside election ads, or face FEC enforcement.',
    primaryLegacyId: 'insight-money-influence',
    legacyIds: ['insight-money-influence', 'insight-fec-fara-enforcement'],
    relatedSlugs: ['campaign-committees-and-groups', 'foreign-agent-registrations', 'federal-rulemaking'],
    searchKeywords: ['lobbying', 'outside spending', 'super pac', 'fec', 'enforcement', 'legal matters', 'convictions'],
    featured: true,
  },
  {
    slug: 'campaign-committees-and-groups',
    groupId: 'elections-and-lobbying',
    title: 'Campaign committees, PACs, and IRS political groups',
    cardSummary: 'Explore joint fundraising coalitions, campaign committees, and tax-exempt political organizations.',
    primaryLegacyId: 'insight-jfc-coalitions',
    legacyIds: ['insight-jfc-coalitions', 'insight-nonprofit-grant-flow'],
    relatedSlugs: ['lobbying-and-outside-spending', 'company-ownership-and-boards', 'official-financial-disclosures'],
    searchKeywords: ['pac', 'committee', 'joint fundraising', 'jfc', 'irs', 'political group', 'contributions'],
  },
  {
    slug: 'foreign-agent-registrations',
    groupId: 'elections-and-lobbying',
    title: 'Foreign agent registrations (DOJ FARA)',
    cardSummary: 'See which foreign governments and entities have registered representatives or disclosures in Washington.',
    primaryLegacyId: 'insight-foreign-footprint',
    legacyIds: ['insight-foreign-footprint'],
    relatedSlugs: ['lobbying-and-outside-spending', 'executive-orders-and-statements', 'former-officials-and-data-flags'],
    searchKeywords: ['fara', 'foreign agent', 'foreign principals', 'doj', 'foreign lobbying'],
  },
  // 3. Companies & ownership (3)
  {
    slug: 'company-ownership-and-boards',
    groupId: 'companies-and-ownership',
    title: 'Company ownership, boards, and connected PACs',
    cardSummary: 'Map parent companies, subsidiaries, major shareholders, shared board members, and corporate PACs.',
    primaryLegacyId: 'insight-corporate-shadow-footprint',
    legacyIds: ['insight-corporate-shadow-footprint', 'insight-ownership-interlocks'],
    relatedSlugs: ['sec-corporate-reports', 'awards-and-leases', 'campaign-committees-and-groups'],
    searchKeywords: ['parent company', 'subsidiary', 'board', 'director', 'interlock', 'connected pac', 'shareholder'],
  },
  {
    slug: 'sec-corporate-reports',
    groupId: 'companies-and-ownership',
    title: 'SEC corporate reports and financial facts',
    cardSummary: 'Browse public company SEC filings and reported balance-sheet and revenue figures.',
    primaryLegacyId: 'insight-corporate-distress',
    legacyIds: ['insight-corporate-distress'],
    relatedSlugs: ['bankruptcy-filings', 'company-ownership-and-boards', 'official-financial-disclosures'],
    searchKeywords: ['sec', 'edgar', '10-k', '10-q', 'corporate reports', 'financial facts', 'issuer'],
    defaultTab: 'sec',
  },
  {
    slug: 'bankruptcy-filings',
    groupId: 'companies-and-ownership',
    title: 'Bankruptcy court filings (2022 snapshot)',
    cardSummary: 'Search named federal bankruptcy court dockets from the 2022 archive snapshot.',
    primaryLegacyId: 'insight-corporate-distress',
    legacyIds: ['insight-corporate-distress'],
    relatedSlugs: ['sec-corporate-reports', 'supreme-court-cases', 'company-ownership-and-boards'],
    searchKeywords: ['bankruptcy', 'chapter 11', 'chapter 7', 'dockets', 'courts', 'insolvency'],
    defaultTab: 'bankruptcy',
  },
  // 4. Ethics & disclosures (2)
  {
    slug: 'official-financial-disclosures',
    groupId: 'ethics-and-disclosures',
    title: 'Official financial disclosures (all 3 branches)',
    cardSummary: 'Review reported stock trades in Congress and the executive branch plus judicial travel and gift disclosures.',
    primaryLegacyId: 'insight-three-branch-trading',
    legacyIds: ['insight-three-branch-trading', 'insight-judicial-recusal'],
    relatedSlugs: ['former-officials-and-data-flags', 'supreme-court-cases', 'sec-corporate-reports'],
    searchKeywords: ['financial disclosures', 'stock trades', 'senate', 'house', 'judges', 'gifts', 'travel', 'ethics'],
  },
  {
    slug: 'former-officials-and-data-flags',
    groupId: 'ethics-and-disclosures',
    title: 'Former federal officials and source disagreements',
    cardSummary: 'Track officials who moved between government and outside organizations alongside conflicting source records.',
    primaryLegacyId: 'insight-revolving-door',
    legacyIds: ['insight-pre-flagged-conflicts', 'insight-revolving-door'],
    relatedSlugs: ['official-financial-disclosures', 'hearings-and-witnesses', 'identifier-verification'],
    searchKeywords: ['revolving door', 'former officials', 'conflicts', 'disagreements', 'ethics'],
    featured: true,
  },
  // 5. Congress & laws (5)
  {
    slug: 'hearings-and-witnesses',
    groupId: 'congress-and-laws',
    title: 'Congressional hearings and witness appearances',
    cardSummary: 'Find who testified before Congress, which organizations they represented, and recorded committee hearings.',
    primaryLegacyId: 'insight-hearing-intelligence',
    legacyIds: ['insight-hearing-intelligence'],
    relatedSlugs: ['former-officials-and-data-flags', 'bill-version-changes', 'scorecards-and-votes'],
    searchKeywords: ['hearings', 'witnesses', 'testimony', 'transcripts', 'committees', 'videos'],
  },
  {
    slug: 'scorecards-and-votes',
    groupId: 'congress-and-laws',
    title: 'Advocacy scorecards and congressional votes',
    cardSummary: 'Compare how outside advocacy groups rate lawmakers alongside their recorded votes and actions.',
    primaryLegacyId: 'insight-scorecards',
    legacyIds: ['insight-scorecards'],
    relatedSlugs: ['bill-version-changes', 'hearings-and-witnesses', 'lobbying-and-outside-spending'],
    searchKeywords: ['scorecards', 'ratings', 'votes', 'lawmakers', 'congress'],
    featured: true,
  },
  {
    slug: 'bill-version-changes',
    groupId: 'congress-and-laws',
    title: 'Changes between bill versions',
    cardSummary: 'Spot which bills changed the most between introduction, committee markup, and later versions.',
    primaryLegacyId: 'insight-bill-diffs',
    legacyIds: ['insight-bill-diffs'],
    relatedSlugs: ['popular-acts-and-us-code', 'executive-orders-and-statements', 'hearings-and-witnesses'],
    searchKeywords: ['bill diffs', 'bill changes', 'revisions', 'amendments', 'legislation'],
  },
  {
    slug: 'popular-acts-and-us-code',
    groupId: 'congress-and-laws',
    title: 'Popular Acts index and U.S. Code references',
    cardSummary: 'Trace named laws from the Popular Name Tool into U.S. Code titles, sections, and public laws.',
    primaryLegacyId: 'insight-popular-act-churn',
    legacyIds: ['insight-popular-act-churn'],
    relatedSlugs: ['bill-version-changes', 'agency-court-challenges', 'supreme-court-cases'],
    searchKeywords: ['popular acts', 'us code', 'statutes', 'public laws', 'named laws'],
  },
  {
    slug: 'executive-orders-and-statements',
    groupId: 'congress-and-laws',
    title: 'Executive orders and White House bill statements',
    cardSummary: 'See where the White House supported or threatened to veto bills alongside issued executive orders.',
    primaryLegacyId: 'insight-exec-leg-friction',
    legacyIds: ['insight-exec-leg-friction'],
    relatedSlugs: ['federal-rulemaking', 'bill-version-changes', 'agency-court-challenges'],
    searchKeywords: ['executive orders', 'white house', 'sap', 'veto', 'administration policy'],
  },
  // 6. Agencies, rules & health care (6)
  {
    slug: 'federal-rulemaking',
    groupId: 'agencies-rules-and-health',
    title: 'Federal rulemaking and reviews',
    cardSummary: 'Track federal rules under White House review, outside stakeholder meetings, and review timelines.',
    primaryLegacyId: 'insight-rulemaking',
    legacyIds: ['insight-rulemaking'],
    relatedSlugs: ['agency-court-challenges', 'executive-orders-and-statements', 'fcc-filings'],
    searchKeywords: ['rulemaking', 'regulations', 'reviews', 'meetings', 'federal register', 'epa'],
    featured: true,
  },
  {
    slug: 'fcc-filings',
    groupId: 'agencies-rules-and-health',
    title: 'FCC filings and proceedings',
    cardSummary: 'Explore telecom, broadband, and broadcast filings submitted across FCC bureaus and dockets.',
    primaryLegacyId: 'insight-telecom-independent',
    legacyIds: ['insight-telecom-independent'],
    relatedSlugs: ['federal-rulemaking', 'lobbying-and-outside-spending', 'agency-court-challenges'],
    searchKeywords: ['fcc', 'telecom', 'broadband', 'spectrum', 'proceedings', 'ecfs'],
  },
  {
    slug: 'gao-recommendations',
    groupId: 'agencies-rules-and-health',
    title: 'GAO audits and open recommendations',
    cardSummary: 'Check which federal agencies have the most open watchdog audits and priority recommendations.',
    primaryLegacyId: 'insight-gao-oversight',
    legacyIds: ['insight-gao-oversight'],
    relatedSlugs: ['federal-budget', 'awards-and-leases', 'federal-rulemaking'],
    searchKeywords: ['gao', 'audits', 'recommendations', 'oversight', 'watchdog'],
  },
  {
    slug: 'medicare-medicaid-drugs',
    groupId: 'agencies-rules-and-health',
    title: 'Medicare and Medicaid drug spending and hospitals',
    cardSummary: 'Compare top prescription drug spending across Medicare and Medicaid alongside hospital cost reports.',
    primaryLegacyId: 'insight-healthcare',
    legacyIds: ['insight-healthcare'],
    relatedSlugs: ['clinician-industry-payments', 'federal-rulemaking', 'lobbying-and-outside-spending'],
    searchKeywords: ['medicare', 'medicaid', 'drugs', 'prescription', 'hospitals', 'health care', 'cms'],
    featured: true,
  },
  {
    slug: 'clinician-industry-payments',
    groupId: 'agencies-rules-and-health',
    title: 'Industry payments to clinicians',
    cardSummary: 'Look up general and research payments from drug and device makers to doctors and teaching hospitals.',
    primaryLegacyId: 'insight-provider-integrity',
    legacyIds: ['insight-provider-integrity'],
    relatedSlugs: ['medicare-medicaid-drugs', 'company-ownership-and-boards', 'lobbying-and-outside-spending'],
    searchKeywords: ['open payments', 'doctors', 'clinicians', 'providers', 'pharma payments', 'cms'],
  },
  {
    slug: 'agency-history',
    groupId: 'agencies-rules-and-health',
    title: 'Federal agency history and reorganizations',
    cardSummary: 'Trace when federal agencies were created, renamed, split, merged, or moved to new departments.',
    primaryLegacyId: 'insight-agency-lineage',
    legacyIds: ['insight-agency-lineage'],
    relatedSlugs: ['federal-rulemaking', 'identifier-verification', 'gao-recommendations'],
    searchKeywords: ['agency history', 'reorganizations', 'mergers', 'predecessor', 'successor', 'lineage'],
  },
  // 7. Courts & reference (4)
  {
    slug: 'supreme-court-cases',
    groupId: 'courts-and-reference',
    title: 'Supreme Court cases and votes',
    cardSummary: 'Explore landmark Supreme Court decisions, vote splits, chief justice eras, and overturned precedents.',
    primaryLegacyId: 'insight-judiciary-precedent',
    legacyIds: ['insight-judiciary-precedent'],
    relatedSlugs: ['agency-court-challenges', 'official-financial-disclosures', 'popular-acts-and-us-code'],
    searchKeywords: ['supreme court', 'cases', 'opinions', 'votes', 'precedent', 'justices'],
  },
  {
    slug: 'agency-court-challenges',
    groupId: 'courts-and-reference',
    title: 'Agency regulations and administrative court challenges',
    cardSummary: 'See which federal rules and agencies face the heaviest administrative court dockets and code citations.',
    primaryLegacyId: 'insight-loper-bright-risk',
    legacyIds: ['insight-loper-bright-risk'],
    relatedSlugs: ['supreme-court-cases', 'federal-rulemaking', 'popular-acts-and-us-code'],
    searchKeywords: ['court challenges', 'administrative law', 'apa', 'cfr', 'loper bright', 'regulations'],
  },
  {
    slug: 'policy-topic-vocabularies',
    groupId: 'courts-and-reference',
    title: 'Federal policy topic vocabularies',
    cardSummary: 'Browse the 30 official subject schemes that link bills, rules, lobbying codes, and GAO reports.',
    primaryLegacyId: 'insight-topic-atlas',
    legacyIds: ['insight-topic-atlas'],
    relatedSlugs: ['bill-version-changes', 'identifier-verification', 'federal-rulemaking'],
    searchKeywords: ['vocabularies', 'crs', 'subjects', 'taxonomy', 'schemes', 'policy terms'],
  },
  {
    slug: 'identifier-verification',
    groupId: 'courts-and-reference',
    title: 'Entity matching and identifier verification',
    cardSummary: 'Verify organization name changes, merges, splits, and updated public record identifiers.',
    primaryLegacyId: 'insight-catalog-integrity',
    legacyIds: ['insight-catalog-integrity'],
    relatedSlugs: ['policy-topic-vocabularies', 'agency-history', 'company-ownership-and-boards'],
    searchKeywords: ['identifiers', 'matching', 'renames', 'mergers', 'verification', 'quality'],
  },
];

export const DASHBOARD_GROUP_BY_ID: ReadonlyMap<DashboardGroupId, DashboardGroupDefinition> =
  new Map(DASHBOARD_GROUPS.map((group) => [group.id, group]));

export const DASHBOARD_CATALOG_BY_SLUG: ReadonlyMap<string, DashboardCatalogEntry> =
  new Map(DASHBOARD_CATALOG_26.map((entry) => [entry.slug, entry]));

export const DASHBOARD_CATALOG_BY_LEGACY_ID: ReadonlyMap<string, DashboardCatalogEntry> = (() => {
  const map = new Map<string, DashboardCatalogEntry>();
  for (const entry of DASHBOARD_CATALOG_26) {
    if (!map.has(entry.primaryLegacyId)) {
      map.set(entry.primaryLegacyId, entry);
    }
    for (const legacyId of entry.legacyIds) {
      if (!map.has(legacyId)) {
        map.set(legacyId, entry);
      }
    }
  }
  return map;
})();

export function getDashboardCatalogEntry(idOrSlug: string | undefined): DashboardCatalogEntry | undefined {
  if (!idOrSlug) return undefined;
  return DASHBOARD_CATALOG_BY_SLUG.get(idOrSlug) ?? DASHBOARD_CATALOG_BY_LEGACY_ID.get(idOrSlug);
}

export function resolveDashboardLegacyId(idOrSlug: string): string {
  const entry = DASHBOARD_CATALOG_BY_SLUG.get(idOrSlug);
  return entry ? entry.primaryLegacyId : idOrSlug;
}

export function getCanonicalDashboardSlug(idOrSlug: string): string {
  const entry = getDashboardCatalogEntry(idOrSlug);
  return entry ? entry.slug : idOrSlug;
}

export function getDashboardGroupForEntry(idOrSlug: string | undefined): DashboardGroupDefinition | undefined {
  const entry = getDashboardCatalogEntry(idOrSlug);
  return entry ? DASHBOARD_GROUP_BY_ID.get(entry.groupId) : undefined;
}

export function getDashboardsInGroup(groupId: DashboardGroupId): DashboardCatalogEntry[] {
  return DASHBOARD_CATALOG_26.filter((entry) => entry.groupId === groupId);
}
