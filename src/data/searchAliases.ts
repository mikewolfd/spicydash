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
  {
    alias: 'epa',
    sourceNote: 'Official acronym for the U.S. Environmental Protection Agency (epa.gov).',
    targets: [
      {
        query: 'Environmental Protection Agency',
        preferredTitle: 'Environmental Protection Agency',
        archetype: 'federal-agency',
        sourceNote: 'Federal Register agency directory.',
      },
    ],
  },
  {
    alias: 'fda',
    sourceNote: 'Official acronym for the U.S. Food and Drug Administration (fda.gov).',
    targets: [
      {
        query: 'Food and Drug Administration',
        preferredTitle: 'Food and Drug Administration',
        archetype: 'federal-agency',
        sourceNote: 'Federal Register agency directory.',
      },
    ],
  },
  {
    alias: 'fec',
    sourceNote: 'Official acronym for the Federal Election Commission (fec.gov).',
    targets: [
      {
        query: 'Federal Election Commission',
        preferredTitle: 'Federal Election Commission',
        archetype: 'federal-agency',
        sourceNote: 'Federal Register agency directory.',
      },
    ],
  },
  {
    alias: 'gao',
    sourceNote: 'Official acronym for the U.S. Government Accountability Office (gao.gov).',
    targets: [
      {
        query: 'Government Accountability Office',
        preferredTitle: 'Government Accountability Office',
        archetype: 'federal-agency',
        sourceNote: 'Federal Register agency directory.',
      },
    ],
  },
  {
    alias: 'sec',
    sourceNote: 'Official acronym for the U.S. Securities and Exchange Commission (sec.gov).',
    targets: [
      {
        query: 'Securities and Exchange Commission',
        preferredTitle: 'Securities and Exchange Commission',
        archetype: 'federal-agency',
        sourceNote: 'Federal Register agency directory.',
      },
    ],
  },
  {
    alias: 'cbo',
    sourceNote: 'Official acronym for the Congressional Budget Office (cbo.gov).',
    targets: [
      {
        query: 'Congressional Budget Office',
        preferredTitle: 'Congressional Budget Office',
        archetype: 'federal-agency',
        sourceNote: 'Federal Register agency directory.',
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
];
