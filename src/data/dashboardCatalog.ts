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
  /** True for staged dashboards whose upstream tables may not yet be published in the current release. */
  optional?: boolean;
  coverageNote?: { label: string; scopeText: string; kind: 'stale' | 'partial' | 'scope' | 'warning' };
  /** Independent starting points for a dashboard with more than one subject. */
  sections?: readonly { title: string; description: string; tab: string }[];
}

export const DASHBOARD_GROUPS: readonly DashboardGroupDefinition[] = [
  {
    id: 'budget-and-spending',
    title: 'Budget & spending',
    shortTitle: 'Budget & spending',
    summary: 'How the federal government raises money, borrows, awards grants, leases space, helps pay crop insurance premiums and grocery bills, and funds congressional offices.',
    dashboardSlugs: ['federal-budget', 'awards-and-leases', 'house-office-spending', 'farm-subsidies-and-food-access'],
  },
  {
    id: 'elections-and-lobbying',
    title: 'Elections & lobbying',
    shortTitle: 'Elections & lobbying',
    summary: 'Who lobbies Congress, funds outside election ads, registers political committees, or acts for foreign clients.',
    dashboardSlugs: ['lobbying-and-outside-spending', 'campaign-committees-and-groups', 'foreign-agent-registrations'],
  },
  {
    id: 'companies-and-ownership',
    title: 'Companies & ownership',
    shortTitle: 'Companies & ownership',
    summary: 'Parent-subsidiary trees, board seats, SEC reports and cases, bankruptcies, health care facilities, rural housing and livestock concentration.',
    dashboardSlugs: ['company-ownership-and-boards', 'sec-corporate-reports', 'sec-enforcement-actions', 'bankruptcy-filings', 'healthcare-provider-ownership', 'food-chain-and-rural-housing'],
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
    shortTitle: 'Agencies, rules & health care',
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

export const DASHBOARD_CATALOG: readonly DashboardCatalogEntry[] = [
  // 1. Budget & spending (4)
  {
    slug: 'federal-budget',
    groupId: 'budget-and-spending',
    title: 'Federal budget, deficit and debt',
    cardSummary: 'How much does the federal government collect, spend and borrow each year?',
    primaryLegacyId: 'insight-budget',
    legacyIds: ['insight-budget'],
    relatedSlugs: ['awards-and-leases', 'house-office-spending', 'gao-recommendations'],
    searchKeywords: ['budget', 'deficit', 'debt', 'cbo', 'treasury', 'spending', 'revenues', 'outlays'],
    featured: true,
  },
  {
    slug: 'awards-and-leases',
    coverageNote: { kind: 'partial', label: 'Awards Tab: 7 of 112 Agencies', scopeText: 'The individual awards tab covers 7 of 112 federal agencies in FY2025 and FY2026. Recipient totals cover the whole government.' },
    groupId: 'budget-and-spending',
    title: 'Federal awards, barred companies and leased buildings',
    cardSummary: 'Who is awarded the most federal money, who is barred from federal work, and which buildings does the government lease?',
    primaryLegacyId: 'insight-contracting-atlas',
    legacyIds: ['insight-contracting-atlas'],
    relatedSlugs: ['federal-budget', 'company-ownership-and-boards', 'gao-recommendations'],
    searchKeywords: ['contracts', 'grants', 'awards', 'usaspending', 'sam', 'exclusions', 'gsa', 'leases'],
  },
  {
    slug: 'house-office-spending',
    groupId: 'budget-and-spending',
    title: 'House office budgets and Senate spending',
    cardSummary: 'How much can each House office spend, and where does the Senate’s money go?',
    primaryLegacyId: 'insight-office-spending',
    legacyIds: ['insight-office-spending'],
    relatedSlugs: ['federal-budget', 'hearings-and-witnesses', 'scorecards-and-votes'],
    searchKeywords: ['house', 'senate', 'mra', 'office spending', 'disbursements', 'allowances', 'committee reports'],
  },
  {
    slug: 'farm-subsidies-and-food-access',
    groupId: 'budget-and-spending',
    title: 'Federal crop insurance and food aid',
    cardSummary: 'How much does USDA pay toward crop insurance in each county? How much SNAP food aid goes to each state each month?',
    coverageNote: {
      kind: 'warning', label: 'Farm coverage is limited to federal crop insurance',
      scopeText: 'This page excludes Farm Service Agency (FSA) Title I payments for Agriculture Risk Coverage (ARC) and Price Loss Coverage (PLC), Title II conservation payments and ad hoc disaster aid.',
    },
    sections: [
      { title: 'Crop insurance by county', tab: 'subsidies', description: 'Federal subsidies pay part of a producer’s premium. Insurers pay claims for covered crop losses. Treat 2025–2026 as preliminary unless USDA marks the crop year settled.' },
      { title: 'Food aid by state', tab: 'snap', description: 'The Supplemental Nutrition Assistance Program (SNAP) helps households buy groceries. State monthly totals cannot tell you how much a county received.' },
    ],
    primaryLegacyId: 'insight-usda-farm-food',
    legacyIds: ['insight-usda-farm-food'],
    relatedSlugs: ['food-chain-and-rural-housing', 'federal-budget', 'awards-and-leases'],
    searchKeywords: ['usda', 'premium subsidies', 'crop insurance', 'rma', 'snap', 'food stamps', 'food aid', 'fns', 'fna', 'census of agriculture'],
    optional: true,
  },
  // 2. Elections & lobbying (3)
  {
    slug: 'lobbying-and-outside-spending',
    groupId: 'elections-and-lobbying',
    title: 'Lobbying, outside election spending and FEC cases',
    cardSummary: 'Who spends the most on lobbying and on outside election ads, and which cases reached the Federal Election Commission?',
    primaryLegacyId: 'insight-money-influence',
    legacyIds: ['insight-money-influence', 'insight-fec-fara-enforcement'],
    relatedSlugs: ['campaign-committees-and-groups', 'foreign-agent-registrations', 'federal-rulemaking'],
    searchKeywords: ['lobbying', 'outside spending', 'super pac', 'fec', 'enforcement', 'legal matters', 'convictions'],
    featured: true,
  },
  {
    slug: 'campaign-committees-and-groups',
    groupId: 'elections-and-lobbying',
    title: 'Campaign committees, PACs, and other political groups',
    cardSummary: 'Which candidates raised the most this election cycle, who raises money together, and which political groups report to the IRS?',
    primaryLegacyId: 'insight-campaign-fundraisers',
    legacyIds: ['insight-campaign-fundraisers', 'insight-jfc-coalitions', 'insight-nonprofit-grant-flow'],
    relatedSlugs: ['lobbying-and-outside-spending', 'company-ownership-and-boards', 'official-financial-disclosures'],
    searchKeywords: ['fundraising', 'candidates', 'campaign money', 'pac', 'committee', 'joint fundraising', 'jfc', 'irs', 'political group', 'contributions'],
  },
  {
    slug: 'foreign-agent-registrations',
    groupId: 'elections-and-lobbying',
    title: 'Foreign agents registered with the Justice Department',
    cardSummary: 'Which foreign governments and companies have hired registered agents in the United States?',
    primaryLegacyId: 'insight-foreign-footprint',
    legacyIds: ['insight-foreign-footprint'],
    relatedSlugs: ['lobbying-and-outside-spending', 'executive-orders-and-statements', 'former-officials-and-data-flags'],
    searchKeywords: ['fara', 'foreign agent', 'foreign principals', 'doj', 'foreign lobbying'],
  },
  // 3. Companies & ownership (6)
  {
    slug: 'company-ownership-and-boards',
    groupId: 'companies-and-ownership',
    title: 'Company ownership, boards, and connected PACs',
    cardSummary: 'Which companies own others, share directors or sponsor political committees?',
    primaryLegacyId: 'insight-corporate-shadow-footprint',
    legacyIds: ['insight-corporate-shadow-footprint', 'insight-ownership-interlocks'],
    relatedSlugs: ['sec-corporate-reports', 'awards-and-leases', 'campaign-committees-and-groups'],
    searchKeywords: ['parent company', 'subsidiary', 'board', 'director', 'interlock', 'connected pac', 'shareholder'],
  },
  {
    slug: 'sec-corporate-reports',
    groupId: 'companies-and-ownership',
    title: 'Company reports to the SEC and insider trades',
    cardSummary: 'Which reports and corrections did companies file with the SEC, and which insiders bought or sold shares?',
    primaryLegacyId: 'insight-corporate-distress',
    legacyIds: ['insight-corporate-distress'],
    relatedSlugs: ['sec-enforcement-actions', 'company-ownership-and-boards', 'official-financial-disclosures'],
    searchKeywords: ['sec', 'edgar', '10-k', '10-q', 'corporate reports', 'financial facts', 'issuer', 'insider trades', 'insider trading', 'form 4', 'executive stock sales'],
  },
  {
    slug: 'sec-enforcement-actions',
    groupId: 'companies-and-ownership',
    title: 'SEC cases and trading suspensions',
    cardSummary: 'Which companies and people has the Securities and Exchange Commission taken to court, brought its own case against, or suspended from trading since 1995?',
    primaryLegacyId: 'insight-sec-enforcement',
    legacyIds: ['insight-sec-enforcement'],
    relatedSlugs: ['sec-corporate-reports', 'company-ownership-and-boards', 'agency-court-challenges'],
    searchKeywords: ['sec enforcement', 'sec cases', 'securities fraud', 'litigation release', 'administrative proceeding', 'trading suspension', 'complaint', 'sec lawsuit'],
  },
  {
    slug: 'bankruptcy-filings',
    coverageNote: { kind: 'stale', label: '2022 Snapshot', scopeText: 'The court archive ends in September 2022.' },
    groupId: 'companies-and-ownership',
    title: 'Bankruptcy court cases, 1986 to 2022',
    cardSummary: 'How many bankruptcy cases did federal courts list as of September 2022, and which companies filed?',
    primaryLegacyId: 'insight-corporate-distress',
    legacyIds: ['insight-corporate-distress'],
    relatedSlugs: ['sec-corporate-reports', 'supreme-court-cases', 'company-ownership-and-boards'],
    searchKeywords: ['bankruptcy', 'chapter 11', 'chapter 7', 'dockets', 'courts', 'insolvency'],
  },
  {
    slug: 'healthcare-provider-ownership',
    groupId: 'companies-and-ownership',
    title: 'Healthcare facility sales and ownership',
    cardSummary: 'Who owns or manages Medicare and Medicaid facilities, and which facilities changed hands?',
    primaryLegacyId: 'insight-provider-ownership',
    legacyIds: ['insight-provider-ownership'],
    relatedSlugs: ['clinician-industry-payments', 'medicare-medicaid-drugs', 'company-ownership-and-boards'],
    searchKeywords: ['healthcare', 'hospital', 'ownership', 'nursing home', 'facility sales', 'CMS', 'Medicare', 'Medicaid'],
  },
  {
    slug: 'food-chain-and-rural-housing',
    groupId: 'companies-and-ownership',
    title: 'Rural affordable housing · Livestock concentration',
    cardSummary: 'When do rural rental loans end? In a separate view, how concentrated is livestock production by county?',
    sections: [
      { title: 'Rural housing preservation', tab: 'housing-exits', description: 'Find projected loan exits for Section 515 rural rentals and Section 514 farmworker housing. Rent limits may continue after payoff.' },
      { title: 'Livestock concentration', tab: 'livestock', description: 'See the share of animals on large farms by county and species. The 2022 census supports estimates for some withheld counts. It cannot identify permitted facilities.' },
    ],
    primaryLegacyId: 'insight-usda-food-housing',
    legacyIds: ['insight-usda-food-housing'],
    relatedSlugs: ['farm-subsidies-and-food-access', 'company-ownership-and-boards', 'awards-and-leases'],
    searchKeywords: ['usda', 'rural housing', 'section 515', 'section 514', 'farmworker housing', 'livestock concentration', 'rural development'],
    optional: true,
  },
  // 4. Ethics & disclosures (2)
  {
    slug: 'official-financial-disclosures',
    groupId: 'ethics-and-disclosures',
    title: 'Officials’ stock trades, gifts and paid travel',
    cardSummary: 'Which stocks do lawmakers and officials report trading, and who pays for judges’ travel?',
    primaryLegacyId: 'insight-three-branch-trading',
    legacyIds: ['insight-three-branch-trading', 'insight-judicial-recusal'],
    relatedSlugs: ['former-officials-and-data-flags', 'supreme-court-cases', 'sec-corporate-reports'],
    searchKeywords: ['financial disclosures', 'stock trades', 'senate', 'house', 'judges', 'gifts', 'travel', 'ethics'],
  },
  {
    slug: 'former-officials-and-data-flags',
    groupId: 'ethics-and-disclosures',
    title: 'Former officials in lobbying, and records that disagree',
    cardSummary: 'Where did lobbyists work in government before, and which public records disagree?',
    primaryLegacyId: 'insight-revolving-door',
    legacyIds: ['insight-pre-flagged-conflicts', 'insight-revolving-door'],
    relatedSlugs: ['official-financial-disclosures', 'hearings-and-witnesses', 'identifier-verification'],
    searchKeywords: ['revolving door', 'former officials', 'conflicts', 'disagreements', 'ethics'],
  },
  // 5. Congress & laws (5)
  {
    slug: 'hearings-and-witnesses',
    groupId: 'congress-and-laws',
    title: 'Congressional hearings and who testified',
    cardSummary: 'Who testifies before Congress, and for which organizations?',
    primaryLegacyId: 'insight-hearing-intelligence',
    legacyIds: ['insight-hearing-intelligence'],
    relatedSlugs: ['former-officials-and-data-flags', 'bill-version-changes', 'scorecards-and-votes'],
    searchKeywords: ['hearings', 'witnesses', 'testimony', 'transcripts', 'committees', 'videos'],
  },
  {
    slug: 'scorecards-and-votes',
    groupId: 'congress-and-laws',
    title: 'How advocacy groups score lawmakers',
    cardSummary: 'How do the League of Conservation Voters and Heritage Action rate the same lawmakers?',
    primaryLegacyId: 'insight-scorecards',
    legacyIds: ['insight-scorecards'],
    relatedSlugs: ['bill-version-changes', 'hearings-and-witnesses', 'lobbying-and-outside-spending'],
    searchKeywords: ['scorecards', 'ratings', 'votes', 'lawmakers', 'congress'],
  },
  {
    slug: 'bill-version-changes',
    groupId: 'congress-and-laws',
    title: 'How bills change between versions',
    cardSummary: 'Which bills changed the most between one version and the next?',
    primaryLegacyId: 'insight-bill-diffs',
    legacyIds: ['insight-bill-diffs'],
    relatedSlugs: ['popular-acts-and-us-code', 'executive-orders-and-statements', 'hearings-and-witnesses'],
    searchKeywords: ['bill diffs', 'bill changes', 'revisions', 'amendments', 'legislation'],
  },
  {
    slug: 'popular-acts-and-us-code',
    groupId: 'congress-and-laws',
    title: 'Find a law by its common name',
    cardSummary: 'Where in the U.S. Code is a law you know by name?',
    primaryLegacyId: 'insight-popular-act-churn',
    legacyIds: ['insight-popular-act-churn'],
    relatedSlugs: ['bill-version-changes', 'agency-court-challenges', 'supreme-court-cases'],
    searchKeywords: ['popular acts', 'us code', 'statutes', 'public laws', 'named laws'],
  },
  {
    slug: 'executive-orders-and-statements',
    groupId: 'congress-and-laws',
    title: 'Executive orders and White House bill statements',
    cardSummary: 'Which president signed how many orders, and which bills does the White House support or oppose?',
    primaryLegacyId: 'insight-exec-leg-friction',
    legacyIds: ['insight-exec-leg-friction'],
    relatedSlugs: ['federal-rulemaking', 'bill-version-changes', 'agency-court-challenges'],
    searchKeywords: ['executive orders', 'white house', 'sap', 'veto', 'administration policy'],
  },
  // 6. Agencies, rules & health care (6)
  {
    slug: 'federal-rulemaking',
    groupId: 'agencies-rules-and-health',
    title: 'Federal rules under White House review',
    cardSummary: 'How often do proposals become final rules, and which reviews have been waiting the longest?',
    primaryLegacyId: 'insight-rulemaking',
    legacyIds: ['insight-rulemaking'],
    relatedSlugs: ['agency-court-challenges', 'executive-orders-and-statements', 'fcc-filings'],
    searchKeywords: ['rulemaking', 'regulations', 'reviews', 'meetings', 'federal register', 'epa'],
  },
  {
    slug: 'fcc-filings',
    groupId: 'agencies-rules-and-health',
    title: 'Comments and filings at the FCC',
    cardSummary: 'Which phone, internet and broadcast cases draw the most comments?',
    primaryLegacyId: 'insight-telecom-independent',
    legacyIds: ['insight-telecom-independent'],
    relatedSlugs: ['federal-rulemaking', 'lobbying-and-outside-spending', 'agency-court-challenges'],
    searchKeywords: ['fcc', 'telecom', 'broadband', 'spectrum', 'proceedings', 'ecfs'],
  },
  {
    slug: 'gao-recommendations',
    groupId: 'agencies-rules-and-health',
    title: 'Recommendations from the government’s watchdog (GAO)',
    cardSummary: 'How long have Congress and federal agencies had to act on open GAO recommendations?',
    primaryLegacyId: 'insight-gao-oversight',
    legacyIds: ['insight-gao-oversight'],
    relatedSlugs: ['federal-budget', 'awards-and-leases', 'federal-rulemaking'],
    searchKeywords: ['gao', 'audits', 'recommendations', 'oversight', 'watchdog'],
  },
  {
    slug: 'medicare-medicaid-drugs',
    coverageNote: { kind: 'scope', label: 'Gross Pre-Rebate', scopeText: 'Drug spending figures exclude rebates. Hospital cost reports are a 2010–2011 archive snapshot.' },
    groupId: 'agencies-rules-and-health',
    title: 'Medicare and Medicaid drug spending',
    cardSummary: 'Which drugs account for the most Medicare and Medicaid spending before rebates?',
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
    cardSummary: 'How much do drug and device makers pay clinicians, and how does that compare per active clinician?',
    primaryLegacyId: 'insight-provider-integrity',
    legacyIds: ['insight-provider-integrity'],
    relatedSlugs: ['medicare-medicaid-drugs', 'company-ownership-and-boards', 'lobbying-and-outside-spending'],
    searchKeywords: ['open payments', 'doctors', 'clinicians', 'providers', 'pharma payments', 'cms'],
  },
  {
    slug: 'agency-history',
    groupId: 'agencies-rules-and-health',
    title: 'How federal agencies were renamed and merged',
    cardSummary: 'Which federal agencies were renamed, split or merged, and when?',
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
    cardSummary: 'How often does the Supreme Court split 6–3, how did each justice vote, and how often does it change its own earlier decisions?',
    primaryLegacyId: 'insight-judiciary-precedent',
    legacyIds: ['insight-judiciary-precedent'],
    relatedSlugs: ['agency-court-challenges', 'official-financial-disclosures', 'popular-acts-and-us-code'],
    searchKeywords: ['supreme court', 'cases', 'opinions', 'votes', 'precedent', 'justices'],
  },
  {
    slug: 'agency-court-challenges',
    groupId: 'courts-and-reference',
    title: 'Court challenges to federal agencies',
    cardSummary: 'Which federal agency decisions are being challenged in court?',
    primaryLegacyId: 'insight-loper-bright-risk',
    legacyIds: ['insight-loper-bright-risk'],
    relatedSlugs: ['supreme-court-cases', 'federal-rulemaking', 'popular-acts-and-us-code'],
    searchKeywords: ['court challenges', 'administrative law', 'apa', 'cfr', 'loper bright', 'regulations'],
  },
  {
    slug: 'policy-topic-vocabularies',
    groupId: 'courts-and-reference',
    title: 'Official subject lists behind bills and rules',
    cardSummary: 'What do Congress and agencies officially call the subject you are looking for?',
    primaryLegacyId: 'insight-topic-atlas',
    legacyIds: ['insight-topic-atlas'],
    relatedSlugs: ['bill-version-changes', 'identifier-verification', 'federal-rulemaking'],
    searchKeywords: ['vocabularies', 'crs', 'subjects', 'taxonomy', 'schemes', 'policy terms'],
  },
  {
    slug: 'identifier-verification',
    groupId: 'courts-and-reference',
    title: 'Organizations that closed, merged or changed names',
    cardSummary: 'Which organizations in public records closed, merged or changed names?',
    primaryLegacyId: 'insight-catalog-integrity',
    legacyIds: ['insight-catalog-integrity'],
    relatedSlugs: ['policy-topic-vocabularies', 'agency-history', 'company-ownership-and-boards'],
    searchKeywords: ['identifiers', 'matching', 'renames', 'mergers', 'verification', 'quality'],
  },
];

export const DASHBOARD_GROUP_BY_ID: ReadonlyMap<DashboardGroupId, DashboardGroupDefinition> =
  new Map(DASHBOARD_GROUPS.map((group) => [group.id, group]));

export const DASHBOARD_CATALOG_BY_SLUG: ReadonlyMap<string, DashboardCatalogEntry> =
  new Map(DASHBOARD_CATALOG.map((entry) => [entry.slug, entry]));

export const DASHBOARD_CATALOG_BY_LEGACY_ID: ReadonlyMap<string, DashboardCatalogEntry> = (() => {
  const map = new Map<string, DashboardCatalogEntry>();
  for (const entry of DASHBOARD_CATALOG) {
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
  return DASHBOARD_CATALOG.filter((entry) => entry.groupId === groupId);
}

/** True only when every dashboard backed by `sourceId` is marked `optional: true`. */
export function isOptionalSourceInsight(sourceId: string): boolean {
  const entries = DASHBOARD_CATALOG.filter((e) => e.primaryLegacyId === sourceId || e.legacyIds.includes(sourceId));
  return entries.length > 0 && entries.every((e) => e.optional === true);
}
