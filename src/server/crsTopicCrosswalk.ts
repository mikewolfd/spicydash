export interface PolicyCrosswalk {
  /** Agency short codes as published in the Federal Register agency list. */
  agencyCodes: string[];
  /** Agencies that have no short code there, by their published identifier. */
  agencyIris?: string[];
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
  /** Offices whose reviews always belong to this topic. */
  dedicatedRuleCodes?: string[];
  /** Words that put another matched agency's review in this topic, by rule title. */
  ruleKeywords?: RegExp;
}

/**
 * White House review records use a few codes that differ from the Federal
 * Register agency list. Exact code pairs only.
 */
export const REVIEW_CODES_BY_AGENCY_CODE: Readonly<Record<string, readonly string[]>> = {
  USTR: ['TRADEREP'],
};

const IMMIGRATION_RULE_WORDS =
  /\b(immigra\w*|visas?|asylum|refugees?|citizenship|naturaliz\w*|aliens?|deport\w*|parole process\w*|daca|h-1b|h-2a|h-2b|eb-5|green card|nonimmigrants?|inadmissib\w*)\b/i;

/**
 * Maps each official CRS policy area to agencies, lobbying issue codes and
 * dashboards. The policy area definitions published by the Library of Congress
 * decide what belongs where. A topic with an empty list says so on its page.
 */
export const CRS_POLICY_CROSSWALK: Record<string, PolicyCrosswalk> = {
  health: {
    agencyCodes: ['HHS', 'CMS', 'FDA', 'CDC', 'NIH'],
    ldaCodes: ['HCR', 'MMM', 'PHA', 'MED', 'ALC'],
    leadReviewOffice: { code: 'CMS' },
    dashboardSlugs: ['medicare-medicaid-drugs', 'clinician-industry-payments', 'federal-rulemaking'],
  },
  taxation: {
    agencyCodes: ['TREAS', 'IRS'],
    ldaCodes: ['TAX'],
    leadReviewOffice: { code: 'IRS' },
    dashboardSlugs: ['federal-budget', 'lobbying-and-outside-spending'],
  },
  'armed-forces-and-national-security': {
    agencyCodes: ['DOD', 'DHS', 'VA', 'DOS'],
    ldaCodes: ['DEF', 'VET', 'HOM', 'INT'],
    leadReviewOffice: { code: 'VA' },
    dashboardSlugs: ['awards-and-leases', 'federal-budget'],
  },
  'international-affairs': {
    agencyCodes: ['DOS', 'USAID', 'DOD'],
    ldaCodes: ['FOR'],
    leadReviewOffice: { code: 'STATE' },
    dashboardSlugs: ['foreign-agent-registrations', 'executive-orders-and-statements'],
  },
  'government-operations-and-politics': {
    agencyCodes: ['OMB', 'OPM', 'GSA', 'NARA'],
    ldaCodes: ['GOV', 'POS'],
    leadReviewOffice: { code: 'OPM' },
    dashboardSlugs: ['federal-rulemaking', 'gao-recommendations', 'agency-history'],
  },
  'crime-and-law-enforcement': {
    agencyCodes: ['DOJ', 'FBI', 'DHS', 'ATF'],
    ldaCodes: ['LAW', 'FIR'],
    leadReviewOffice: { code: 'DEA' },
    dashboardSlugs: ['supreme-court-cases', 'agency-court-challenges'],
  },
  'public-lands-and-natural-resources': {
    agencyCodes: ['DOI', 'USDA', 'BLM', 'NPS'],
    ldaCodes: ['NAT', 'RES', 'MAR'],
    leadReviewOffice: { code: 'BLM' },
    dashboardSlugs: ['federal-rulemaking', 'agency-court-challenges'],
  },
  'foreign-trade-and-international-finance': {
    agencyCodes: ['DOC', 'USTR', 'TREAS'],
    ldaCodes: ['TRD', 'TAR'],
    leadReviewOffice: { code: 'BIS' },
    dashboardSlugs: ['foreign-agent-registrations', 'lobbying-and-outside-spending'],
  },
  education: {
    agencyCodes: ['ED'],
    ldaCodes: ['EDU'],
    leadReviewOffice: { code: 'OPE', within: 'the Education Department' },
    dashboardSlugs: ['awards-and-leases', 'gao-recommendations'],
  },
  congress: {
    agencyCodes: [],
    ldaCodes: ['GOV'],
    dashboardSlugs: ['hearings-and-witnesses', 'house-office-spending', 'scorecards-and-votes'],
  },
  'transportation-and-public-works': {
    agencyCodes: ['DOT', 'FAA', 'FHWA', 'FTA'],
    ldaCodes: ['TRA', 'AVI', 'ROD', 'RRR', 'TRU', 'MAR', 'TOU'],
    leadReviewOffice: { code: 'FAA' },
    dashboardSlugs: ['awards-and-leases', 'federal-rulemaking'],
  },
  'finance-and-financial-sector': {
    agencyCodes: ['TREAS', 'SEC', 'CFPB', 'FDIC', 'OCC'],
    ldaCodes: ['FIN', 'BAN', 'INS', 'BNK'],
    leadReviewOffice: { code: 'OCC' },
    dashboardSlugs: ['sec-corporate-reports', 'company-ownership-and-boards'],
  },
  immigration: {
    agencyCodes: ['DHS', 'DOJ', 'DOS'],
    dedicatedRuleCodes: ['USCIS', 'USICE', 'USCBP', 'EOIR', 'INS'],
    ruleKeywords: IMMIGRATION_RULE_WORDS,
    ldaCodes: ['IMM'],
    leadReviewOffice: { code: 'USCIS' },
    dashboardSlugs: ['federal-rulemaking', 'supreme-court-cases'],
  },
  commerce: {
    agencyCodes: ['DOC', 'FTC', 'SBA'],
    ldaCodes: ['SMB', 'MAN', 'CSP', 'CPT', 'ADV'],
    leadReviewOffice: { code: 'SBA' },
    dashboardSlugs: ['company-ownership-and-boards', 'sec-corporate-reports'],
  },
  energy: {
    agencyCodes: ['DOE', 'FERC', 'NRC', 'EPA', 'DOI'],
    ldaCodes: ['ENG', 'FUE', 'UTI'],
    leadReviewOffice: { code: 'EE', label: 'the Energy Department’s efficiency and renewable energy office' },
    dashboardSlugs: ['federal-rulemaking', 'lobbying-and-outside-spending', 'agency-court-challenges'],
  },
  'labor-and-employment': {
    agencyCodes: ['DOL', 'NLRB', 'EEOC'],
    ldaCodes: ['LBR', 'UNM', 'RET'],
    leadReviewOffice: { code: 'OSHA' },
    dashboardSlugs: ['federal-rulemaking', 'gao-recommendations'],
  },
  'agriculture-and-food': {
    agencyCodes: ['USDA', 'FDA'],
    ldaCodes: ['AGR', 'FOO'],
    leadReviewOffice: { code: 'FNS' },
    dashboardSlugs: ['federal-rulemaking', 'awards-and-leases'],
  },
  'environmental-protection': {
    agencyCodes: ['EPA', 'DOI', 'NOAA'],
    ldaCodes: ['ENV', 'CAW', 'WAS'],
    leadReviewOffice: { code: 'OAR', within: 'the Environmental Protection Agency' },
    dashboardSlugs: ['federal-rulemaking', 'agency-court-challenges', 'scorecards-and-votes'],
  },
  'science-technology-communications': {
    agencyCodes: ['FCC', 'NSF', 'NIST', 'NASA', 'NTIA'],
    ldaCodes: ['TEC', 'COM', 'CPI', 'SCI', 'AER'],
    leadReviewOffice: { code: 'FCC' },
    dashboardSlugs: ['fcc-filings', 'federal-rulemaking'],
  },
  'economics-and-public-finance': {
    agencyCodes: ['TREAS', 'OMB', 'IRS', 'GSA'],
    ldaCodes: ['BUD', 'ECN'],
    dashboardSlugs: ['federal-budget', 'house-office-spending', 'gao-recommendations'],
  },
  'emergency-management': {
    agencyCodes: ['DHS', 'FEMA'],
    ldaCodes: ['DIS'],
    leadReviewOffice: { code: 'FEMA' },
    dashboardSlugs: ['awards-and-leases', 'gao-recommendations'],
  },
  'housing-and-community-development': {
    agencyCodes: ['HUD'],
    ldaCodes: ['HOU', 'URB'],
    leadReviewOffice: { code: 'OH', within: 'the Department of Housing and Urban Development' },
    dashboardSlugs: ['awards-and-leases', 'federal-budget'],
  },
  'social-welfare': {
    agencyCodes: ['SSA', 'HHS'],
    ldaCodes: ['WEL', 'RET'],
    leadReviewOffice: { code: 'SSA' },
    dashboardSlugs: ['federal-budget', 'medicare-medicaid-drugs'],
  },
  'native-americans': {
    agencyCodes: ['DOI', 'BIA', 'IHS'],
    ldaCodes: ['IND'],
    leadReviewOffice: { code: 'BIA' },
    dashboardSlugs: ['awards-and-leases', 'federal-rulemaking'],
  },
  law: {
    agencyCodes: ['DOJ'],
    ldaCodes: ['LAW', 'TOR', 'CON'],
    dashboardSlugs: ['supreme-court-cases', 'agency-court-challenges'],
  },
  'civil-rights-and-liberties-minority-issues': {
    agencyCodes: ['DOJ', 'EEOC', 'HUD'],
    ldaCodes: ['CIV'],
    leadReviewOffice: { code: 'EEOC' },
    dashboardSlugs: ['supreme-court-cases', 'scorecards-and-votes'],
  },
  'water-resources-development': {
    agencyCodes: ['EPA', 'DOI', 'COE'],
    ldaCodes: ['CAW', 'NAT'],
    leadReviewOffice: { code: 'COE' },
    dashboardSlugs: ['federal-rulemaking', 'awards-and-leases'],
  },
  families: {
    agencyCodes: ['HHS'],
    ldaCodes: ['FAM'],
    leadReviewOffice: { code: 'ACF' },
    dashboardSlugs: ['federal-budget', 'bill-version-changes'],
  },
  'sports-and-recreation': {
    agencyCodes: ['DOI', 'NPS'],
    ldaCodes: ['SPO'],
    leadReviewOffice: { code: 'NPS' },
    dashboardSlugs: ['bill-version-changes'],
  },
  'arts-culture-religion': {
    agencyCodes: ['NEA'],
    agencyIris: [
      // National Endowment for the Humanities; Institute of Museum and Library Services
      'urn:ref:federal-register-agency:589',
      'urn:ref:federal-register-agency:591',
    ],
    ldaCodes: ['ART', 'REL'],
    leadReviewOffice: { code: 'NEA' },
    dashboardSlugs: ['bill-version-changes'],
  },
  animals: {
    agencyCodes: ['DOI', 'USDA', 'FWS'],
    ldaCodes: ['ANI'],
    leadReviewOffice: { code: 'APHIS' },
    dashboardSlugs: ['federal-rulemaking', 'bill-version-changes'],
  },
  'social-sciences-and-history': {
    agencyCodes: ['NARA'],
    ldaCodes: [],
    leadReviewOffice: { code: 'NARA' },
    dashboardSlugs: ['bill-version-changes'],
  },
};
