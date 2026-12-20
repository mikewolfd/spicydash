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
  sourceNote: string;
}

export interface SearchAliasEntry {
  alias: string;
  sourceNote: string;
  targets: SearchAliasTarget[];
  missingNote?: string;
}

export const VERIFIED_SEARCH_EXAMPLES: readonly string[] = [
  'EPA',
  'Clean Water Act',
  'H.R. 1',
  'Medicare',
];

export const SEARCH_ALIASES: readonly SearchAliasEntry[] = [
  {
    alias: 'aoc',
    sourceNote: 'Commonly used initials for both Rep. Alexandria Ocasio-Cortez and the Architect of the Capitol.',
    targets: [
      {
        query: 'Alexandria Ocasio-Cortez',
        preferredTitle: 'Alexandria Ocasio-Cortez',
        archetype: 'member-of-congress',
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
    alias: 'obamacare',
    sourceNote: 'Widely used common name for the Patient Protection and Affordable Care Act (Pub. L. 111-148).',
    targets: [
      {
        query: '111-hr-3590',
        preferredTitle: 'Affordable Care Act',
        archetype: 'bill-diff',
        entityKey: '111-hr-3590',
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
        sourceNote: 'Federal Register agency 103 (DOD).',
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
        sourceNote: 'Federal Register agency 103 (DOD).',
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
        sourceNote: 'Federal Register agency 476 (DOS).',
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
        sourceNote: 'Federal Register agency 268 (DOJ).',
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
        sourceNote: 'Federal Register agency 268 (DOJ).',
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
        sourceNote: 'Federal Register agency 227 (DHS).',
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
        sourceNote: 'Federal Register agency 497 (TREAS).',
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
        sourceNote: 'Federal Register agency 188 (FRS).',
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
        sourceNote: 'Federal Register agency 538 (EOP).',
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
        sourceNote: 'Federal Register agency 465 (USSS).',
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
        sourceNote: 'Federal Register agency 501 (USCBP).',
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
        sourceNote: 'Supreme Court Database decision overriding Chevron deference.',
      },
    ],
  },
  {
    alias: 'roe v wade',
    sourceNote: 'Landmark 1973 U.S. Supreme Court decision (410 U.S. 113).',
    missingNote:
      'Roe v. Wade (410 U.S. 113, 1973) is not included in the currently indexed Supreme Court Database slice. Browse recent Supreme Court cases or try "Loper Bright".',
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
    missingNote:
      'Roe v. Wade (410 U.S. 113, 1973) is not included in the currently indexed Supreme Court Database slice. Browse recent Supreme Court cases or try "Loper Bright".',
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
    sourceNote: 'Policy subject mapped to the curated Environment and clean water topic collection.',
    targets: [
      {
        query: 'Environment and clean water',
        preferredTitle: 'Environment and clean water',
        topicId: 'topic-environment',
        sourceNote: 'Curated topic lens covering climate, emissions, EPA rulemaking, and environmental ratings.',
      },
    ],
  },
  {
    alias: 'global warming',
    sourceNote: 'Policy subject mapped to the curated Environment and clean water topic collection.',
    targets: [
      {
        query: 'Environment and clean water',
        preferredTitle: 'Environment and clean water',
        topicId: 'topic-environment',
        sourceNote: 'Curated topic lens covering climate, emissions, and EPA rulemaking.',
      },
    ],
  },
  {
    alias: 'drug prices',
    sourceNote: 'Policy subject mapped to Health care and Medicare Part D drug spending records.',
    targets: [
      {
        query: 'Health care',
        preferredTitle: 'Health care',
        topicId: 'topic-healthcare',
        insightId: 'insight-healthcare',
        sourceNote: 'Curated topic lens covering Medicare/Medicaid drug spending and hospital data.',
      },
    ],
  },
  {
    alias: 'federal budget',
    sourceNote: 'Maps directly to the Congressional Budget Office (CBO) federal budget dashboard.',
    targets: [
      {
        query: 'Federal budget and spending',
        preferredTitle: 'Federal budget, debt, and CBO history',
        insightId: 'insight-budget',
        topicId: 'topic-budget',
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
        preferredTitle: 'Lobbying filings and FEC outside spending',
        insightId: 'insight-money-influence',
        sourceNote: 'Senate LDA filings and FEC outside spending.',
      },
    ],
  },
];

export const INTENT_MODIFIERS: readonly { word: string; insightId: string; actionLabel: string }[] = [
  { word: 'contracts', insightId: 'insight-contracting-atlas', actionLabel: 'View federal awards and contracts' },
  { word: 'contract', insightId: 'insight-contracting-atlas', actionLabel: 'View federal awards and contracts' },
  { word: 'awards', insightId: 'insight-contracting-atlas', actionLabel: 'View federal awards and contracts' },
  { word: 'grants', insightId: 'insight-contracting-atlas', actionLabel: 'View federal awards and grants' },
  { word: 'lobbying', insightId: 'insight-money-influence', actionLabel: 'View lobbying filings' },
  { word: 'donations', insightId: 'insight-money-influence', actionLabel: 'View campaign contributions' },
  { word: 'rules', insightId: 'insight-rulemaking', actionLabel: 'View federal rulemaking' },
  { word: 'regulations', insightId: 'insight-rulemaking', actionLabel: 'View federal rulemaking' },
  { word: 'hearings', insightId: 'insight-hearing-intelligence', actionLabel: 'View congressional hearings' },
  { word: 'votes', insightId: 'insight-scorecards', actionLabel: 'View congressional votes and scorecards' },
  { word: 'disclosures', insightId: 'insight-three-branch-trading', actionLabel: 'View financial disclosures' },
  { word: 'filings', insightId: 'insight-money-influence', actionLabel: 'View public filings' },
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
