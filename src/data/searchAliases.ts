/**
 * Reviewed neutral search aliases, intent modifiers, and typo vocabulary
 * (CL-UX-1 Amendments 1, 2, 3, and 5). Every alias carries a verifiable source note.
 */
import type { EntityArchetypeId } from '../types/navigation.ts';

export interface SearchAliasTarget {
  query: string;
  preferredTitle: string;
  archetype?: EntityArchetypeId;
  entityKey?: string;
  topicId?: string;
  insightId?: string;
  /** Public law number of an enacted bill, used to link it with the named law. */
  publicLaw?: string;
  sourceNote: string;
}

export interface SearchAliasEntry {
  alias: string;
  sourceNote: string;
  targets: SearchAliasTarget[];
  /** Never set: a search always looks the record up instead of declaring it missing. */
  missingNote?: undefined;
}

export const VERIFIED_SEARCH_EXAMPLES: readonly string[] = [
  'EPA',
  'Clean Water Act',
  'H.R. 1',
  'Medicare',
];

export const SEARCH_ALIASES: readonly SearchAliasEntry[] = [
  {
    alias: 'medicare',
    sourceNote: 'Federal health insurance program administered by the Centers for Medicare & Medicaid Services (CMS).',
    targets: [
      {
        query: 'Centers for Medicare & Medicaid Services',
        preferredTitle: 'Centers for Medicare & Medicaid Services',
        archetype: 'federal-agency',
        sourceNote: 'Federal agency administering Medicare and Medicaid.',
      },
      {
        query: 'medicare',
        preferredTitle: 'Medicare and Medicaid drug spending and hospitals',
        insightId: 'medicare-medicaid-drugs',
        sourceNote: 'Medicare & Medicaid drug spending dashboard.',
      },
    ],
  },
  {
    alias: 'chamber of commerce',
    sourceNote: 'Common short name for the U.S. Chamber of Commerce.',
    targets: [
      {
        query: 'Chamber of Commerce of the United States of America',
        preferredTitle: 'Chamber of Commerce of the United States of America',
        archetype: 'corporate-family',
        sourceNote: 'National U.S. Chamber of Commerce.',
      },
    ],
  },
  {
    alias: 'aoc',
    sourceNote: 'Commonly used initials for both Rep. Alexandria Ocasio-Cortez and the Architect of the Capitol.',
    targets: [
      {
        query: 'Alexandria Ocasio-Cortez',
        preferredTitle: 'Alexandria Ocasio-Cortez',
        archetype: 'member-of-congress',
        entityKey: 'O000172',
        sourceNote: 'Publicly used initials for the U.S. Representative from New York.',
      },
      {
        query: 'Architect of the Capitol',
        preferredTitle: 'Architect of the Capitol',
        archetype: 'federal-agency',
        sourceNote: 'Official federal agency abbreviation listed on aoc.gov.',
      },
    ],
  },
  {
    alias: 'ama',
    sourceNote: 'AMA is the short name that the American Medical Association uses for itself.',
    targets: [
      {
        query: 'American Medical Association',
        preferredTitle: 'American Medical Association',
        archetype: 'corporate-family',
        entityKey: 'org:86d8d1a8e286c7e5',
        sourceNote: 'Known as the AMA.',
      },
    ],
  },
  {
    alias: 'nra',
    sourceNote: 'NRA is used by both the National Rifle Association and the National Restaurant Association.',
    targets: [
      {
        query: 'National Rifle Association of America',
        preferredTitle: 'National Rifle Association of America',
        archetype: 'corporate-family',
        entityKey: 'org:16d9ca0fadde0b18',
        sourceNote: 'Known as the NRA.',
      },
      {
        query: 'National Restaurant Association',
        preferredTitle: 'National Restaurant Association',
        archetype: 'corporate-family',
        entityKey: 'org:c57c8a0961e4a7f2',
        sourceNote: 'Also shortened to NRA.',
      },
    ],
  },
  {
    alias: 'obamacare',
    sourceNote: 'Widely used common name for the Patient Protection and Affordable Care Act (Pub. L. 111-148).',
    targets: [
      {
        query: '111-hr-3590',
        preferredTitle: 'Affordable Care Act',
        archetype: 'bill-diff',
        entityKey: '111-hr-3590',
        publicLaw: '111-148',
        sourceNote: 'Enacted as H.R. 3590 / Pub. L. 111-148 (111th Congress).',
      },
    ],
  },
  {
    alias: 'aca',
    sourceNote: 'Standard abbreviation for the Affordable Care Act (Pub. L. 111-148).',
    targets: [
      {
        query: '111-hr-3590',
        preferredTitle: 'Affordable Care Act',
        archetype: 'bill-diff',
        entityKey: '111-hr-3590',
        publicLaw: '111-148',
        sourceNote: 'Enacted as H.R. 3590 / Pub. L. 111-148 (111th Congress).',
      },
    ],
  },
  {
    alias: 'infrastructure bill',
    sourceNote: 'Commonly used name for the Infrastructure Investment and Jobs Act (Pub. L. 117-58).',
    targets: [
      {
        query: '117-hr-3684',
        preferredTitle: 'Infrastructure Investment and Jobs Act',
        archetype: 'bill-diff',
        entityKey: '117-hr-3684',
        publicLaw: '117-58',
        sourceNote: 'Enacted as H.R. 3684 / Pub. L. 117-58 (117th Congress).',
      },
    ],
  },
  {
    alias: 'bipartisan infrastructure law',
    sourceNote: 'Official short reference used by federal agencies for Pub. L. 117-58.',
    targets: [
      {
        query: '117-hr-3684',
        preferredTitle: 'Infrastructure Investment and Jobs Act',
        archetype: 'bill-diff',
        entityKey: '117-hr-3684',
        publicLaw: '117-58',
        sourceNote: 'Enacted as H.R. 3684 / Pub. L. 117-58 (117th Congress).',
      },
    ],
  },
  {
    alias: 'bil',
    sourceNote: 'Federal agency abbreviation for the Bipartisan Infrastructure Law (Pub. L. 117-58).',
    targets: [
      {
        query: '117-hr-3684',
        preferredTitle: 'Infrastructure Investment and Jobs Act',
        archetype: 'bill-diff',
        entityKey: '117-hr-3684',
        publicLaw: '117-58',
        sourceNote: 'Enacted as H.R. 3684 / Pub. L. 117-58 (117th Congress).',
      },
    ],
  },
  {
    alias: 'ira',
    sourceNote: 'Standard abbreviation for the Inflation Reduction Act of 2022 (Pub. L. 117-169).',
    targets: [
      {
        query: '117-hr-5376',
        preferredTitle: 'Inflation Reduction Act',
        archetype: 'bill-diff',
        entityKey: '117-hr-5376',
        publicLaw: '117-169',
        sourceNote: 'Enacted as H.R. 5376 / Pub. L. 117-169 (117th Congress).',
      },
    ],
  },
  {
    alias: 'cares act',
    sourceNote: 'Official short title of the Coronavirus Aid, Relief, and Economic Security Act (Pub. L. 116-136).',
    targets: [
      {
        query: '116-hr-748',
        preferredTitle: 'CARES Act',
        archetype: 'bill-diff',
        entityKey: '116-hr-748',
        publicLaw: '116-136',
        sourceNote: 'Enacted as H.R. 748 / Pub. L. 116-136 (116th Congress).',
      },
    ],
  },
  {
    alias: 'tarp',
    sourceNote: 'Troubled Asset Relief Program, authorized by the Emergency Economic Stabilization Act of 2008 (Pub. L. 110-343).',
    targets: [
      {
        query: 'Emergency Economic Stabilization Act of 2008',
        preferredTitle: 'Emergency Economic Stabilization Act of 2008',
        archetype: 'popular-act',
        sourceNote: 'U.S. Treasury program established by Pub. L. 110-343 (Div. A).',
      },
    ],
  },
  {
    alias: 'fisa',
    sourceNote: 'Most common statutory referent for FISA (Pub. L. 95-511), disambiguated from other statutes sharing the same initials.',
    targets: [
      {
        query: 'Foreign Intelligence Surveillance Act of 1978',
        preferredTitle: 'Foreign Intelligence Surveillance Act of 1978',
        archetype: 'popular-act',
        sourceNote: 'Enacted as Pub. L. 95-511; 50 U.S.C. ch. 36.',
      },
    ],
  },
  {
    alias: 'pentagon',
    sourceNote: 'Common name for the headquarters of the U.S. Department of Defense (defense.gov).',
    targets: [
      {
        query: 'Defense Department',
        preferredTitle: 'Defense Department',
        archetype: 'federal-agency',
        sourceNote: 'Listed in the Federal Register agency directory as DOD.',
      },
    ],
  },
  {
    alias: 'dod',
    sourceNote: 'Official abbreviation for the U.S. Department of Defense.',
    targets: [
      {
        query: 'Defense Department',
        preferredTitle: 'Defense Department',
        archetype: 'federal-agency',
        sourceNote: 'Listed in the Federal Register agency directory as DOD.',
      },
    ],
  },
  {
    alias: 'state department',
    sourceNote: 'Common name for the U.S. Department of State (state.gov).',
    targets: [
      {
        query: 'State Department',
        preferredTitle: 'State Department',
        archetype: 'federal-agency',
        sourceNote: 'Listed in the Federal Register agency directory as DOS.',
      },
    ],
  },
  {
    alias: 'justice department',
    sourceNote: 'Common name for the U.S. Department of Justice (justice.gov).',
    targets: [
      {
        query: 'Justice Department',
        preferredTitle: 'Justice Department',
        archetype: 'federal-agency',
        sourceNote: 'Listed in the Federal Register agency directory as DOJ.',
      },
    ],
  },
  {
    alias: 'doj',
    sourceNote: 'Official abbreviation for the U.S. Department of Justice.',
    targets: [
      {
        query: 'Justice Department',
        preferredTitle: 'Justice Department',
        archetype: 'federal-agency',
        sourceNote: 'Listed in the Federal Register agency directory as DOJ.',
      },
    ],
  },
  {
    alias: 'dhs',
    sourceNote: 'Official abbreviation for the U.S. Department of Homeland Security.',
    targets: [
      {
        query: 'Homeland Security Department',
        preferredTitle: 'Homeland Security Department',
        archetype: 'federal-agency',
        sourceNote: 'Listed in the Federal Register agency directory as DHS.',
      },
    ],
  },
  {
    alias: 'treasury',
    sourceNote: 'Common name for the U.S. Department of the Treasury (treasury.gov).',
    targets: [
      {
        query: 'Treasury Department',
        preferredTitle: 'Treasury Department',
        archetype: 'federal-agency',
        sourceNote: 'Listed in the Federal Register agency directory as TREAS.',
      },
    ],
  },
  {
    alias: 'the fed',
    sourceNote: 'Common name for the Federal Reserve System (federalreserve.gov).',
    targets: [
      {
        query: 'Federal Reserve System',
        preferredTitle: 'Federal Reserve System',
        archetype: 'federal-agency',
        sourceNote: 'Listed in the Federal Register agency directory as FRS.',
      },
    ],
  },
  {
    alias: 'white house',
    sourceNote: 'Executive Office of the President (whitehouse.gov).',
    targets: [
      {
        query: 'Executive Office of the President',
        preferredTitle: 'Executive Office of the President',
        archetype: 'federal-agency',
        sourceNote: 'Listed in the Federal Register agency directory as EOP.',
      },
    ],
  },
  {
    alias: 'secret service',
    sourceNote: 'U.S. Secret Service (secretservice.gov).',
    targets: [
      {
        query: 'Secret Service',
        preferredTitle: 'Secret Service',
        archetype: 'federal-agency',
        sourceNote: 'Listed in the Federal Register agency directory as USSS.',
      },
    ],
  },
  {
    alias: 'border patrol',
    sourceNote: 'U.S. Border Patrol operates within U.S. Customs and Border Protection (cbp.gov).',
    targets: [
      {
        query: 'U.S. Customs and Border Protection',
        preferredTitle: 'U.S. Customs and Border Protection',
        archetype: 'federal-agency',
        sourceNote: 'Listed in the Federal Register agency directory as USCBP.',
      },
    ],
  },
  {
    alias: 'loper bright',
    sourceNote: 'Short citation for Loper Bright Enterprises v. Raimondo (2024 Supreme Court decision).',
    targets: [
      {
        query: 'Loper Bright Enterprises v. Raimondo',
        preferredTitle: 'Loper Bright Enterprises v. Raimondo',
        archetype: 'court-case',
        sourceNote: '2024 decision that ended Chevron deference to agency readings of the law.',
      },
    ],
  },
  {
    alias: 'roe v wade',
    sourceNote: 'Landmark 1973 U.S. Supreme Court decision (410 U.S. 113).',
    targets: [
      {
        query: 'Roe v. Wade',
        preferredTitle: 'Roe v. Wade',
        archetype: 'court-case',
        sourceNote: 'Supreme Court Database lookup by case name.',
      },
    ],
  },
  {
    alias: 'roe vs wade',
    sourceNote: 'Landmark 1973 U.S. Supreme Court decision (410 U.S. 113).',
    targets: [
      {
        query: 'Roe v. Wade',
        preferredTitle: 'Roe v. Wade',
        archetype: 'court-case',
        sourceNote: 'Supreme Court Database lookup by case name.',
      },
    ],
  },
  {
    alias: 'climate change',
    sourceNote: 'Policy subject mapped to the Environmental Protection policy area.',
    targets: [
      {
        query: 'Environmental Protection',
        preferredTitle: 'Environmental Protection',
        topicId: 'environmental-protection',
        sourceNote: 'Official CRS policy area covering climate, emissions, EPA rulemaking, and legislation.',
      },
    ],
  },
  {
    alias: 'global warming',
    sourceNote: 'Policy subject mapped to the Environmental Protection policy area.',
    targets: [
      {
        query: 'Environmental Protection',
        preferredTitle: 'Environmental Protection',
        topicId: 'environmental-protection',
        sourceNote: 'Official CRS policy area covering climate, emissions, and EPA rulemaking.',
      },
    ],
  },
  {
    alias: 'drug prices',
    sourceNote: 'Policy subject mapped to the Health policy area and Medicare/Medicaid drug spending records.',
    targets: [
      {
        query: 'Health',
        preferredTitle: 'Health',
        topicId: 'health',
        insightId: 'medicare-medicaid-drugs',
        sourceNote: 'Official CRS policy area covering health legislation, drugs, and hospital records.',
      },
    ],
  },
  {
    alias: 'federal budget',
    sourceNote: 'Maps directly to the federal budget dashboard and Economics and Public Finance policy area.',
    targets: [
      {
        query: 'Economics and Public Finance',
        preferredTitle: 'Federal budget, deficit and debt',
        insightId: 'federal-budget',
        topicId: 'economics-and-public-finance',
        sourceNote: 'CBO historical outlays, revenues, deficits, and debt.',
      },
    ],
  },
  {
    alias: 'lobbying disclosures',
    sourceNote: 'Maps directly to the Lobbying Disclosure Act (LDA) and FEC outside spending dashboard.',
    targets: [
      {
        query: 'Lobbying filings and FEC outside spending',
        preferredTitle: 'Lobbying, outside election spending and FEC cases',
        insightId: 'lobbying-and-outside-spending',
        sourceNote: 'Senate LDA filings and FEC outside spending.',
      },
    ],
  },
  {
    alias: 'snap',
    sourceNote: 'Maps to the federal crop insurance and food aid dashboard and Agriculture and Food policy area.',
    targets: [
      {
        query: 'Agriculture and Food',
        preferredTitle: 'Federal crop insurance and food aid',
        insightId: 'farm-subsidies-and-food-access',
        topicId: 'agriculture-and-food',
        sourceNote: 'USDA monthly SNAP participation, benefits, and authorized food stores.',
      },
    ],
  },
  {
    alias: 'crop insurance',
    sourceNote: 'Maps to the USDA crop insurance subsidies and SNAP food aid dashboard.',
    targets: [
      {
        query: 'Agriculture and Food',
        preferredTitle: 'Federal crop insurance and food aid',
        insightId: 'farm-subsidies-and-food-access',
        topicId: 'agriculture-and-food',
        sourceNote: 'USDA Risk Management Agency county crop insurance subsidies and losses.',
      },
    ],
  },
  {
    alias: 'section 515',
    sourceNote: 'Maps to the rural housing preservation view.',
    targets: [
      {
        query: 'Housing and Community Development',
        preferredTitle: 'Rural affordable housing · Livestock concentration',
        insightId: 'food-chain-and-rural-housing',
        topicId: 'housing-and-community-development',
        sourceNote: 'USDA Rural Development Section 515 and 514 multifamily housing exit schedules.',
      },
    ],
  },
];

export interface IntentModifier {
  word: string;
  /** Where the word leads. Left out when the site holds no such records, so no shortcut is offered. */
  destination?: { insightId: string; tab?: string; actionLabel: string };
  /** True for words such as "filings" that fit the records of many dashboards. */
  generic?: boolean;
}

// The recipients table can be searched by name. The table of single awards holds only a part of them.
const AWARD_RECIPIENTS = {
  insightId: 'awards-and-leases',
  tab: 'recipients',
  actionLabel: 'View federal award totals by recipient',
};
const RULEMAKING = { insightId: 'federal-rulemaking', actionLabel: 'View federal rulemaking' };

export const INTENT_MODIFIERS: readonly IntentModifier[] = [
  // Single award records on this site are grants and other assistance, not contracts.
  { word: 'contracts' },
  { word: 'contract' },
  { word: 'awards', destination: AWARD_RECIPIENTS },
  { word: 'grants', destination: AWARD_RECIPIENTS },
  {
    word: 'lobbying',
    destination: { insightId: 'lobbying-and-outside-spending', actionLabel: 'View lobbying filings' },
  },
  {
    word: 'donations',
    destination: {
      insightId: 'campaign-committees-and-groups',
      tab: 'contributions',
      actionLabel: 'View contributions to 527 political groups',
    },
  },
  { word: 'rules', destination: RULEMAKING },
  { word: 'regulations', destination: RULEMAKING },
  {
    word: 'hearings',
    destination: { insightId: 'hearings-and-witnesses', actionLabel: 'View congressional hearings' },
  },
  {
    word: 'votes',
    destination: { insightId: 'scorecards-and-votes', actionLabel: 'View congressional votes and scorecards' },
  },
  {
    word: 'disclosures',
    destination: { insightId: 'official-financial-disclosures', actionLabel: 'View financial disclosures' },
  },
  {
    word: 'filings',
    generic: true,
    destination: { insightId: 'lobbying-and-outside-spending', actionLabel: 'View lobbying filings' },
  },
];

export const TYPO_VOCABULARY: readonly string[] = [
  'Medicare',
  'Medicaid',
  'Environment',
  'Infrastructure',
  'Pfizer',
  'Budget',
  'Lobbying',
  'Healthcare',
  'Energy',
  'Congress',
  'Climate',
  'Boeing',
  'Pelosi',
  'Grassley',
  'Schumer',
  'McConnell',
  'Ocasio-Cortez',
  'Executive Order',
  'Clean Water Act',
  'Affordable Care Act',
  'Freedom of Information Act',
  'Eli Lilly',
  'Immigration',
  'Defense',
  'Taxes',
  'Deficit',
  'Securities',
  'Elections',
  'Regulations',
  'Patents',
  'Housing',
  'Transportation',
  'Agriculture',
  'Health',
  'Government',
  'Pentagon',
  'Education',
  'Treasury',
  'Commerce',
  'Justice',
  'Veterans',
  'Social Security',
  'Banking',
  'Aviation',
  'Nuclear',
  'Homeland',
  'Privacy',
  'Cybersecurity',
  'Broadband',
  'Judiciary',
  'Supreme Court',
  'Senate',
  'Tariff',
  'Labor',
  'Postal',
  'Census',
];
