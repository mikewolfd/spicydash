export interface PolicyCrosswalk {
  /** Senate lobbying issue codes (see the published lda-general-issue-codes list). */
  ldaCodes: string[];
  dashboardSlugs: string[];
  /**
   * The office whose rule reviews best show this topic, by the code used in the
   * White House review records. `within` names the parent when the office's own
   * name does not say which agency it belongs to; `label` replaces a published
   * name that does not read as an office at all.
   */
  leadReviewOffice?: { code: string; within?: string; label?: string };
}

/**
 * Maps each official CRS policy area to lobbying issue codes and dashboards.
 * `topicSubjects.ts` maps the same areas to rules and GAO reports. The policy area
 * definitions published by the Library of Congress decide what belongs where. A topic
 * with an empty list says so on its page.
 */
export const CRS_POLICY_CROSSWALK: Record<string, PolicyCrosswalk> = {
  health: {
    ldaCodes: ['HCR', 'MMM', 'PHA', 'MED', 'ALC'],
    leadReviewOffice: { code: 'CMS' },
    dashboardSlugs: ['medicare-medicaid-drugs', 'clinician-industry-payments', 'healthcare-provider-ownership', 'federal-rulemaking'],
  },
  taxation: {
    ldaCodes: ['TAX'],
    leadReviewOffice: { code: 'IRS' },
    dashboardSlugs: ['federal-budget', 'lobbying-and-outside-spending'],
  },
  'armed-forces-and-national-security': {
    ldaCodes: ['DEF', 'VET', 'HOM', 'INT'],
    leadReviewOffice: { code: 'VA' },
    dashboardSlugs: ['awards-and-leases', 'federal-budget'],
  },
  'international-affairs': {
    ldaCodes: ['FOR'],
    leadReviewOffice: { code: 'STATE' },
    dashboardSlugs: ['foreign-agent-registrations', 'executive-orders-and-statements'],
  },
  'government-operations-and-politics': {
    ldaCodes: ['GOV', 'POS'],
    leadReviewOffice: { code: 'OPM' },
    dashboardSlugs: ['federal-rulemaking', 'gao-recommendations', 'agency-history'],
  },
  'crime-and-law-enforcement': {
    ldaCodes: ['LAW', 'FIR'],
    leadReviewOffice: { code: 'DEA' },
    dashboardSlugs: ['supreme-court-cases', 'agency-court-challenges'],
  },
  'public-lands-and-natural-resources': {
    ldaCodes: ['NAT', 'RES', 'MAR'],
    leadReviewOffice: { code: 'BLM' },
    dashboardSlugs: ['federal-rulemaking', 'agency-court-challenges'],
  },
  'foreign-trade-and-international-finance': {
    ldaCodes: ['TRD', 'TAR'],
    leadReviewOffice: { code: 'BIS' },
    dashboardSlugs: ['foreign-agent-registrations', 'lobbying-and-outside-spending'],
  },
  education: {
    ldaCodes: ['EDU'],
    leadReviewOffice: { code: 'OPE', within: 'the Education Department' },
    dashboardSlugs: ['awards-and-leases', 'gao-recommendations'],
  },
  congress: {
    ldaCodes: ['GOV'],
    dashboardSlugs: ['hearings-and-witnesses', 'house-office-spending', 'scorecards-and-votes'],
  },
  'transportation-and-public-works': {
    ldaCodes: ['TRA', 'AVI', 'ROD', 'RRR', 'TRU', 'MAR', 'TOU'],
    leadReviewOffice: { code: 'FAA' },
    dashboardSlugs: ['awards-and-leases', 'federal-rulemaking'],
  },
  'finance-and-financial-sector': {
    ldaCodes: ['FIN', 'BAN', 'INS', 'BNK'],
    leadReviewOffice: { code: 'OCC' },
    dashboardSlugs: ['sec-corporate-reports', 'sec-enforcement-actions', 'company-ownership-and-boards'],
  },
  immigration: {
    ldaCodes: ['IMM'],
    leadReviewOffice: { code: 'USCIS', label: 'U.S. Citizenship and Immigration Services' },
    dashboardSlugs: ['federal-rulemaking', 'supreme-court-cases'],
  },
  commerce: {
    ldaCodes: ['SMB', 'MAN', 'CSP', 'CPT', 'ADV'],
    leadReviewOffice: { code: 'SBA' },
    dashboardSlugs: ['company-ownership-and-boards', 'sec-corporate-reports'],
  },
  energy: {
    ldaCodes: ['ENG', 'FUE', 'UTI'],
    leadReviewOffice: { code: 'EE', label: 'the Energy Department’s efficiency and renewable energy office' },
    dashboardSlugs: ['federal-rulemaking', 'lobbying-and-outside-spending', 'agency-court-challenges'],
  },
  'labor-and-employment': {
    ldaCodes: ['LBR', 'UNM', 'RET'],
    leadReviewOffice: { code: 'OSHA' },
    dashboardSlugs: ['federal-rulemaking', 'gao-recommendations'],
  },
  'agriculture-and-food': {
    ldaCodes: ['AGR', 'FOO'],
    leadReviewOffice: { code: 'FNS' },
    dashboardSlugs: ['farm-subsidies-and-food-access', 'food-chain-and-rural-housing', 'federal-rulemaking', 'awards-and-leases'],
  },
  'environmental-protection': {
    ldaCodes: ['ENV', 'CAW', 'WAS'],
    leadReviewOffice: { code: 'OAR', within: 'the Environmental Protection Agency' },
    dashboardSlugs: ['federal-rulemaking', 'agency-court-challenges', 'scorecards-and-votes'],
  },
  'science-technology-communications': {
    ldaCodes: ['TEC', 'COM', 'CPI', 'SCI', 'AER'],
    leadReviewOffice: { code: 'FCC' },
    dashboardSlugs: ['fcc-filings', 'federal-rulemaking'],
  },
  'economics-and-public-finance': {
    ldaCodes: ['BUD', 'ECN'],
    dashboardSlugs: ['federal-budget', 'house-office-spending', 'gao-recommendations'],
  },
  'emergency-management': {
    ldaCodes: ['DIS'],
    leadReviewOffice: { code: 'FEMA' },
    dashboardSlugs: ['awards-and-leases', 'gao-recommendations'],
  },
  'housing-and-community-development': {
    ldaCodes: ['HOU', 'URB'],
    leadReviewOffice: { code: 'OH', within: 'the Department of Housing and Urban Development' },
    dashboardSlugs: ['food-chain-and-rural-housing', 'awards-and-leases', 'federal-budget'],
  },
  'social-welfare': {
    ldaCodes: ['WEL', 'RET'],
    leadReviewOffice: { code: 'SSA' },
    dashboardSlugs: ['federal-budget', 'medicare-medicaid-drugs'],
  },
  'native-americans': {
    ldaCodes: ['IND'],
    leadReviewOffice: { code: 'BIA' },
    dashboardSlugs: ['awards-and-leases', 'federal-rulemaking'],
  },
  law: {
    ldaCodes: ['LAW', 'TOR', 'CON'],
    dashboardSlugs: ['supreme-court-cases', 'agency-court-challenges'],
  },
  'civil-rights-and-liberties-minority-issues': {
    ldaCodes: ['CIV'],
    leadReviewOffice: { code: 'EEOC' },
    dashboardSlugs: ['supreme-court-cases', 'scorecards-and-votes'],
  },
  'water-resources-development': {
    ldaCodes: ['CAW', 'NAT'],
    leadReviewOffice: { code: 'COE' },
    dashboardSlugs: ['federal-rulemaking', 'awards-and-leases'],
  },
  families: {
    ldaCodes: ['FAM'],
    leadReviewOffice: { code: 'ACF' },
    dashboardSlugs: ['federal-budget', 'bill-version-changes'],
  },
  'sports-and-recreation': {
    ldaCodes: ['SPO'],
    leadReviewOffice: { code: 'NPS' },
    dashboardSlugs: ['bill-version-changes'],
  },
  'arts-culture-religion': {
    ldaCodes: ['ART', 'REL'],
    leadReviewOffice: { code: 'NEA' },
    dashboardSlugs: ['bill-version-changes'],
  },
  animals: {
    ldaCodes: ['ANI'],
    leadReviewOffice: { code: 'APHIS' },
    dashboardSlugs: ['federal-rulemaking', 'bill-version-changes'],
  },
  'social-sciences-and-history': {
    ldaCodes: [],
    leadReviewOffice: { code: 'NARA' },
    dashboardSlugs: ['bill-version-changes'],
  },
};
