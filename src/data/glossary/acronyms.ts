/** Acronyms and official short names that readers meet in the records. */
import type { GlossaryEntry } from '../../types/glossary.ts';

export const ACRONYM_TERMS: GlossaryEntry[] = [
  {
    term: '527',
    expansion: 'IRS Section 527 political organization',
    definition: 'A tax-exempt group formed mainly to influence elections or political campaigns; files disclosures with the IRS.',
    prosePattern: '\\b(?:Section|IRS) 527\\b|\\b527(?= (?:groups?|organizations?|political|filings?|filers?|committees?)\\b)',
  },
  {
    term: 'ACS',
    expansion: 'American Community Survey',
    definition: 'U.S. Census Bureau survey estimating local population, income, and housing details.',
  },
  {
    term: 'ADR',
    expansion: 'Alternative Dispute Resolution',
    definition: 'An FEC settlement program for resolving minor campaign-finance filing issues without formal penalties.',
  },
  {
    term: 'APA',
    expansion: 'Administrative Procedure Act',
    definition: 'The federal law setting rules agencies must follow when writing regulations and taking public comments.',
  },
  {
    term: 'CBO',
    expansion: 'Congressional Budget Office',
    definition: 'Nonpartisan agency that produces federal budget, deficit, and economic estimates.',
  },
  {
    term: 'CCN',
    expansion: 'CMS Certification Number',
    definition: 'A Medicare ID assigned to a specific hospital or healthcare facility.',
  },
  {
    term: 'CFR',
    expansion: 'Code of Federal Regulations',
    definition: 'The official organized collection of final rules issued by federal agencies (e.g., 40 CFR covers environment).',
    forms: ['Code of Federal Regulations'],
  },
  {
    term: 'CIK',
    expansion: 'Central Index Key',
    definition: 'A 10-digit ID the SEC assigns to every company and insider who files financial disclosures.',
  },
  {
    term: 'CMS',
    expansion: 'Centers for Medicare & Medicaid Services',
    definition: 'The federal agency that runs Medicare and Medicaid and publishes provider payment data.',
  },
  {
    term: 'CPI',
    expansion: 'Consumer Price Index',
    definition: 'A measure of how prices for everyday goods and services change over time (inflation).',
  },
  {
    term: 'CRS',
    expansion: 'Congressional Research Service',
    definition: 'Nonpartisan research arm of Congress that writes policy reports and bill summaries.',
  },
  {
    term: 'DHS',
    expansion: 'Department of Homeland Security',
    definition: 'Federal cabinet department overseeing border security, immigration, emergency response, and cybersecurity.',
  },
  {
    term: 'DOD',
    expansion: 'Department of Defense',
    definition: 'Federal cabinet department overseeing the U.S. armed forces and defense procurement.',
  },
  {
    term: 'DOE',
    expansion: 'Department of Energy',
    definition: 'Federal cabinet department overseeing national energy policy, research labs, and nuclear security.',
    prosePattern: '\\bDOE\\b(?!\\s+(?:v|vs|et al)\\b)(?!\\s+\\d)',
  },
  {
    term: 'DOI',
    expansion: 'Department of the Interior',
    definition: 'Federal cabinet department managing public lands, national parks, and natural resources.',
  },
  {
    term: 'DOJ',
    expansion: 'Department of Justice',
    definition: 'Federal cabinet department enforcing federal laws, prosecuting crimes, and administering antitrust review.',
  },
  {
    term: 'DOL',
    expansion: 'Department of Labor',
    definition: 'Federal cabinet department overseeing workplace safety, wages, and labor statistics.',
  },
  {
    term: 'ECFS',
    expansion: 'Electronic Comment Filing System',
    definition: 'The FCC’s online portal where the public submits comments on telecom and media rules.',
  },
  {
    term: 'EDGAR',
    expansion: 'Electronic Data Gathering, Analysis, and Retrieval',
    definition: 'The SEC’s filing database for public company and insider financial disclosures.',
  },
  {
    term: 'EIN',
    expansion: 'Employer Identification Number',
    definition: 'A 9-digit tax ID assigned by the IRS to businesses, nonprofits, and political organizations.',
  },
  {
    term: 'EO',
    expansion: 'Executive Order',
    definition: 'A written directive signed by the President directing federal agencies how to act under existing law.',
    forms: ['executive order'],
  },
  {
    term: 'EPA',
    expansion: 'Environmental Protection Agency',
    definition: 'Federal agency responsible for environmental protection, air and water rules, and pollution enforcement.',
  },
  {
    term: 'FAA',
    expansion: 'Federal Aviation Administration',
    definition: 'Agency within Transportation overseeing civil aviation and airline safety.',
  },
  {
    term: 'FARA',
    expansion: 'Foreign Agents Registration Act',
    definition: 'Law requiring people acting on behalf of foreign governments or entities in the U.S. to register with DOJ.',
    forms: ['Foreign Agents Registration Act'],
  },
  {
    term: 'FCC',
    expansion: 'Federal Communications Commission',
    definition: 'Agency regulating broadcasting, broadband, phone networks, and satellite communications.',
  },
  {
    term: 'FDA',
    expansion: 'Food and Drug Administration',
    definition: 'HHS agency regulating food safety, prescription drugs, vaccines, and medical devices.',
  },
  {
    term: 'FEC',
    expansion: 'Federal Election Commission',
    definition: 'Independent agency enforcing federal campaign-finance laws and publishing donation records.',
  },
  {
    term: 'FERC',
    expansion: 'Federal Energy Regulatory Commission',
    definition: 'Agency overseeing interstate electricity transmission, pipelines, and wholesale energy markets.',
  },
  {
    term: 'FJC',
    expansion: 'Federal Judicial Center',
    definition: 'Research and education agency of the federal courts; supplies judge biography records.',
  },
  {
    term: 'FR',
    expansion: 'Federal Register',
    definition: 'The daily official newspaper of the U.S. government publishing proposed rules, final rules, and notices.',
    forms: ['Federal Register'],
  },
  {
    term: 'FTC',
    expansion: 'Federal Trade Commission',
    definition: 'Agency enforcing federal antitrust and consumer-protection rules.',
  },
  {
    term: 'FY',
    expansion: 'Fiscal Year',
    definition: 'Federal budget year running from October 1 through September 30 (FY 2026 ended Sep 30, 2026).',
  },
  {
    term: 'GAO',
    expansion: 'Government Accountability Office',
    definition: 'Nonpartisan federal watchdog auditing agency spending, programs, and oversight recommendations.',
  },
  {
    term: 'GDP',
    expansion: 'Gross Domestic Product',
    definition: 'Total dollar value of goods and services produced in the United States.',
  },
  {
    term: 'GSA',
    expansion: 'General Services Administration',
    definition: 'Agency managing federal buildings, leases, and government-wide purchasing contracts.',
  },
  {
    term: 'HCPCS',
    expansion: 'Healthcare Common Procedure Coding System',
    definition: 'Standardized codes describing medical procedures, supplies, and services billed to Medicare.',
  },
  {
    term: 'HCRIS',
    expansion: 'Healthcare Cost Report Information System',
    definition: 'Annual financial and cost reports hospitals submit to Medicare.',
  },
  {
    term: 'HHS',
    expansion: 'Department of Health and Human Services',
    definition: 'Federal cabinet department overseeing Medicare, Medicaid, FDA, CDC, and NIH.',
  },
  {
    term: 'IRS',
    expansion: 'Internal Revenue Service',
    definition: 'Federal tax agency collecting revenue and publishing tax-exempt and 527 group filings.',
  },
  {
    term: 'LCV',
    expansion: 'League of Conservation Voters',
    definition: 'Advocacy group publishing an annual environmental voting scorecard for members of Congress.',
  },
  {
    term: 'LDA',
    expansion: 'Lobbying Disclosure Act',
    definition: 'Law requiring lobbyists to report who pays them, how much, and which agencies or bills they contact.',
    forms: ['Lobbying Disclosure Act'],
  },
  {
    term: 'MUR',
    expansion: 'Matter Under Review',
    definition: 'A case the FEC opens to review an alleged campaign-finance violation. It is not a finding that a law was broken.',
    forms: ['matter under review', 'matters under review'],
  },
  {
    term: 'NAICS',
    expansion: 'North American Industry Classification System',
    definition: 'Standard 2-to-6-digit codes categorizing businesses by industry.',
  },
  {
    term: 'NOAA',
    expansion: 'National Oceanic and Atmospheric Administration',
    definition: 'Agency covering weather, climate, fisheries, and coastal monitoring.',
  },
  {
    term: 'NPI',
    expansion: 'National Provider Identifier',
    definition: 'A unique 10-digit ID assigned to healthcare clinicians and organizations in the U.S.',
  },
  {
    term: 'NRC',
    expansion: 'Nuclear Regulatory Commission',
    definition: 'Independent agency licensing and overseeing civilian nuclear power plants and materials.',
  },
  {
    term: 'OFAC',
    expansion: 'Office of Foreign Assets Control',
    definition: 'Treasury office administering economic sanctions and restricted-party lists.',
  },
  {
    term: 'OGE',
    expansion: 'Office of Government Ethics',
    definition: 'Agency overseeing financial disclosures and ethics rules for executive-branch officials.',
  },
  {
    term: 'OIRA',
    expansion: 'Office of Information and Regulatory Affairs',
    definition: 'White House office inside OMB that reviews major agency rules before publication.',
    forms: ['Office of Information and Regulatory Affairs'],
  },
  {
    term: 'OMB',
    expansion: 'Office of Management and Budget',
    definition: 'White House office preparing the federal budget and supervising agency operations.',
  },
  {
    term: 'PAC',
    expansion: 'Political Action Committee',
    definition: 'An organization that raises and spends money to support or oppose political candidates.',
    forms: ['political action committee'],
  },
  {
    term: 'PLAW',
    expansion: 'Public Law',
    definition: 'Numbered official enacted statute (e.g., Public Law 111-148 is the Affordable Care Act).',
  },
  {
    term: 'RIN',
    expansion: 'Regulation Identifier Number',
    definition: 'An 8-character code (like 2060-AV09) tracking a federal rule from proposal to final action.',
    forms: ['regulation identifier number'],
  },
  {
    term: 'SAM.gov',
    expansion: 'System for Award Management',
    definition: 'Official federal registry where organizations register to receive federal contracts or grants (and check exclusions).',
  },
  {
    term: 'SCDB',
    expansion: 'Supreme Court Database',
    definition: 'Academic reference dataset coding U.S. Supreme Court decisions, votes, and legal issues.',
  },
  {
    term: 'SCOTUS',
    expansion: 'Supreme Court of the United States',
    definition: 'The highest federal court in the United States.',
  },
  {
    term: 'SEC',
    expansion: 'Securities and Exchange Commission',
    definition: 'Agency regulating U.S. stock markets and public company financial disclosures.',
    prosePattern: '\\bSEC\\b(?!\\.\\s*\\d)',
  },
  {
    term: 'STOCK Act',
    expansion: 'Stop Trading on Congressional Knowledge Act',
    definition: 'Law requiring members of Congress and senior officials to promptly disclose stock trades.',
  },
  {
    term: 'UEI',
    expansion: 'Unique Entity Identifier',
    definition: 'The 12-character federal ID that replaced DUNS numbers for contractors and grant recipients on SAM.gov.',
    forms: ['unique entity identifier'],
  },
  {
    term: 'MOU',
    expansion: 'Memorandum of Understanding',
    definition: 'A written agreement between agencies or organizations outlining how they will coordinate.',
  },
  {
    term: 'NIH',
    expansion: 'National Institutes of Health',
    definition: 'The primary U.S. federal agency for biomedical and public health research.',
  },
  {
    term: 'PFAS',
    expansion: 'Per- and polyfluoroalkyl substances',
    definition: 'Long-lasting synthetic chemicals regulated by the EPA in drinking water and industrial waste.',
  },
  {
    term: 'SAM',
    expansion: 'System for Award Management',
    definition: 'The official federal registry (SAM.gov) where government contractors and grant recipients register.',
  },
  {
    term: 'SAP',
    expansion: 'Statement of Administration Policy',
    definition: 'A formal White House statement explaining whether the president supports, opposes, or may veto a bill.',
    // SAP is also a software company that holds federal contracts.
    prosePattern: '\\bSAPs?\\b(?! (?:America|SE|National|Public|Labs|Concur|NS2)\\b)',
    forms: ['Statement of Administration Policy', 'Statements of Administration Policy'],
  },
  {
    term: 'USDA',
    expansion: 'U.S. Department of Agriculture',
    definition: 'Cabinet department covering farming, food safety, forestry, and nutrition programs.',
  },
  {
    term: 'SNAP',
    expansion: 'Supplemental Nutrition Assistance Program',
    definition: 'Federal food assistance helping low-income households buy groceries at authorized stores. Puerto Rico, American Samoa and the Northern Mariana Islands use separate NAP block grants.',
  },
  {
    term: 'DOT',
    expansion: 'Department of Transportation',
    definition: 'Federal cabinet department overseeing highways, aviation, railroads, transit, and pipelines.',
  },
  {
    term: 'FBI',
    expansion: 'Federal Bureau of Investigation',
    definition: 'Justice Department agency that investigates federal crimes and national security threats.',
  },
  {
    term: 'HUD',
    expansion: 'Department of Housing and Urban Development',
    definition: 'Federal cabinet department running housing assistance, mortgage insurance, and community development programs.',
  },
  {
    term: 'LD-203',
    expansion: 'Lobbying contribution report',
    definition: 'A report lobbyists file twice a year listing the political contributions they made.',
  },
  {
    term: 'SBA',
    expansion: 'Small Business Administration',
    definition: 'Federal agency that backs loans and offers support to small businesses.',
  },
  {
    term: 'VA',
    expansion: 'Department of Veterans Affairs',
    definition: 'Federal cabinet department providing health care, benefits, and burial services to veterans.',
    prosePattern: '\\bVA\\b(?!\\s+\\d{5})',
  },
];
