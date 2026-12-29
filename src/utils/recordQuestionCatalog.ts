import { fromDefinitions } from '../data/recordDefinitions.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import type { SelfSide } from './relationshipGrouping.ts';

/**
 * Hand-written questions, one per table or kind of link a profile can show.
 * A table that is not listed here gets no question: a heading turned into a
 * question ("What appears in federal regulations?") helps nobody.
 */
export interface TableQuestion {
  question: (name: string) => string;
  /** One row of the table, singular and plural. */
  rows: [string, string];
  newestFirst?: boolean;
  /** Overrides the row-count hint where counting rows says nothing useful. */
  hint?: string;
}

export const TABLE_QUESTIONS: Record<string, TableQuestion> = {
  // Agencies
  'agency-oira-rules': {
    question: (n) => `Which rules from ${n} has the White House reviewed?`,
    // One row per rule: a rule reviewed three times is listed once.
    rows: ['rule', 'rules'],
    newestFirst: true,
  },
  'agency-gao-recommendations': {
    question: (n) => `What has the GAO told ${n} to fix?`,
    rows: ['recommendation', 'recommendations'],
    newestFirst: true,
  },
  'agency-fcc-filings': {
    question: () => 'What has the public filed with the FCC lately?',
    rows: ['filing', 'filings'],
    newestFirst: true,
  },
  'agency-executive-orders': {
    question: (n) => `Which executive orders name ${n}?`,
    rows: ['order', 'orders'],
    newestFirst: true,
  },
  'agency-cfr-concepts': {
    question: (n) => `Which federal regulations and legal subjects involve ${n}?`,
    rows: ['entry', 'entries'],
  },
  'agency-budget-accounts': {
    question: (n) => `Which Treasury accounts belong to ${n}?`,
    rows: ['account', 'accounts'],
  },
  'agency-subagencies': {
    question: (n) => `Which offices and names are tied to ${n}?`,
    rows: ['agency or name', 'agencies and names'],
  },
  // Members of Congress
  'member-sponsored-bills': {
    question: (n) => `Which bills did ${n} sponsor?`,
    rows: ['bill', 'bills'],
    newestFirst: true,
  },
  'member-house-trades': {
    question: (n) => `What stock trades did ${n} report to the House?`,
    rows: ['reported trade', 'reported trades'],
    newestFirst: true,
  },
  'member-senate-trades': {
    question: (n) => `What stock trades did ${n} report to the Senate?`,
    rows: ['reported trade', 'reported trades'],
    newestFirst: true,
  },
  'member-scorecards': {
    question: (n) => `How do advocacy groups rate ${n}?`,
    rows: ['scorecard rating', 'scorecard ratings'],
    newestFirst: true,
  },
  'member-terms': {
    question: (n) => `When has ${n} served in Congress?`,
    rows: ['term', 'terms'],
    newestFirst: true,
  },
  'congressional-service': {
    question: (n) => `When has ${n} served in Congress?`,
    rows: ['term', 'terms'],
  },
  // Judges and court cases
  'judge-appointments': {
    question: (n) => `Which president appointed ${n}, and when?`,
    rows: ['appointment', 'appointments'],
    newestFirst: true,
  },
  'judge-reimbursements': {
    question: (n) => `Who paid for trips taken by ${n}?`,
    rows: ['trip', 'trips'],
  },
  'judge-gifts': {
    question: (n) => `What gifts did ${n} disclose?`,
    rows: ['gift', 'gifts'],
  },
  'judge-disclosures': {
    question: (n) => `For which years did ${n} file financial disclosures?`,
    rows: ['disclosure', 'disclosures'],
    newestFirst: true,
  },
  'bill-cost-estimates': {
    question: () => 'What would this bill cost?',
    rows: ['estimate', 'estimates'],
    newestFirst: true,
  },
  'committee-meetings': {
    question: (n) => `What has ${n} met about?`,
    rows: ['meeting', 'meetings'],
    newestFirst: true,
  },
  'member-campaign-money': {
    question: (n) => `How much campaign money has ${n} raised?`,
    rows: ['committee total', 'committee totals'],
  },
  'justice-votes': {
    question: (n) => `How did each justice vote in ${n}?`,
    rows: ['justice', 'justices'],
  },
  'same-term-cases': {
    question: () => 'What else did the Supreme Court decide that term?',
    rows: ['other case', 'other cases'],
  },
  // Money in politics and influence
  'pac-fec-finances': {
    question: (n) => `How much has ${n} raised and spent?`,
    rows: ['election cycle', 'election cycles'],
    newestFirst: true,
  },
  'pac-outside-spending': {
    question: (n) => `What has ${n} spent for or against candidates?`,
    rows: ['election cycle', 'election cycles'],
    newestFirst: true,
  },
  'irs527-reports': {
    question: (n) => `What has ${n} reported raising and spending?`,
    rows: ['report', 'reports'],
    newestFirst: true,
  },
  'irs527-contributions': {
    question: (n) => `Who gave money to ${n}?`,
    rows: ['contribution', 'contributions'],
  },
  'irs527-expenditures': {
    question: (n) => `What did ${n} spend money on?`,
    rows: ['payment', 'payments'],
  },
  'fara-registrations': {
    question: (n) => `Who has represented ${n} in the United States?`,
    rows: ['registration', 'registrations'],
  },
  'fara-clients': {
    question: (n) => `Which foreign clients has ${n} worked for?`,
    rows: ['registration', 'registrations'],
  },
  'laws-passed-together': {
    question: (n) => `What else did Congress pass along with ${n}?`,
    rows: ['named law', 'named laws'],
  },
  'fara-filings': {
    question: () => 'What has been filed with the Justice Department about this work?',
    rows: ['filing', 'filings'],
    newestFirst: true,
  },
  // Companies, hospitals and providers
  'corp-sec-filings': {
    question: (n) => `What has ${n} filed with the SEC?`,
    rows: ['filing', 'filings'],
  },
  'corp-insider-trades': {
    question: (n) => `Which insiders bought or sold shares of ${n}?`,
    rows: ['trade', 'trades'],
    newestFirst: true,
  },
  'corp-award-totals': {
    question: (n) => `How much in federal awards has gone to ${n}?`,
    rows: ['total', 'totals'],
    hint: 'See contracts, grants, loans and other assistance over 12 months.',
  },
  'corp-federal-awards': {
    question: (n) => `What are some of the federal awards to ${n}?`,
    rows: ['award', 'awards'],
  },
  'corp-oira-meetings': {
    // The source gives only a name, so this must not say the company itself met anyone.
    question: (n) => `Which White House rule-review meetings were requested under the name ${n}?`,
    rows: ['meeting', 'meetings'],
  },
  'hospital-measures': {
    question: (n) => `What did ${n} report to Medicare about its beds and finances?`,
    rows: ['reported measure', 'reported measures'],
  },
  'provider-medicare': {
    question: (n) => `How much has Medicare paid ${n}?`,
    rows: ['yearly record', 'yearly records'],
  },
  'provider-open-payments': {
    question: (n) => `How much have drug and device companies paid ${n}?`,
    rows: ['yearly payment total', 'yearly payment totals'],
  },
  // Laws, bills, rules and hearings
  'bill-version-diffs': {
    question: (n) => `How did ${n} change from one version to the next?`,
    rows: ['comparison', 'comparisons'],
  },
  'bill-section-changes': {
    question: (n) => `Which sections of ${n} changed?`,
    rows: ['section change', 'section changes'],
  },
  'bill-actions': {
    question: (n) => `What has happened to ${n} in Congress?`,
    rows: ['action', 'actions'],
    newestFirst: true,
  },
  'bill-subjects': {
    question: (n) => `What topics does ${n} cover?`,
    rows: ['topic', 'topics'],
  },
  'rule-oira-reviews': {
    question: (n) => `When did the White House review ${n}?`,
    rows: ['review', 'reviews'],
  },
  'rule-oira-meetings': {
    question: (n) => `Who met with White House reviewers about ${n}?`,
    rows: ['meeting', 'meetings'],
  },
  'hearing-witnesses': {
    question: () => 'Who testified at this hearing?',
    rows: ['witness', 'witnesses'],
  },
  'hearing-transcript-excerpt': {
    question: () => 'How did this hearing open?',
    rows: ['excerpt', 'excerpts'],
    hint: 'Read the opening of the official transcript.',
  },
  // Topics and drugs
  'part-d-drug-summary': {
    question: (n) => `What did Medicare Part D spend on ${n}?`,
    rows: ['record', 'records'],
    hint: 'See the reported spending, the year and the manufacturer.',
  },
  'topic-classifications': {
    question: (n) => `How do federal agencies define or classify “${n}”?`,
    rows: ['official classification', 'official classifications'],
  },
  'topic-recent-bills': {
    question: (n) => `Which recent bills are tagged “${n}”?`,
    rows: ['bill', 'bills'],
  },
  'topic-bills': {
    question: (n) => `How many bills on file in each Congress are tagged “${n}”?`,
    rows: ['Congress', 'Congresses'],
    newestFirst: true,
  },
  'topic-relations': {
    question: (n) => `Which official terms are related to “${n}”?`,
    rows: ['related term', 'related terms'],
  },
  // Places
  'district-elections': {
    question: (n) => `Who has run for federal office in ${n}?`,
    rows: ['general election result', 'general election results'],
    newestFirst: true,
  },
  'district-primary-elections': {
    question: (n) => `Who ran in federal primaries in ${n}?`,
    rows: ['primary result', 'primary results'],
    newestFirst: true,
  },
  'district-leases': {
    question: (n) => `Which buildings does the federal government lease in ${n}?`,
    rows: ['lease', 'leases'],
  },
  'district-demographics': {
    question: (n) => `What does the Census Bureau report about ${n}?`,
    rows: ['Census figure', 'Census figures'],
    hint: 'See estimates such as population.',
  },
  // Names
  'committee-names': {
    question: (n) => `What has ${n} been called over time?`,
    rows: ['name', 'names'],
  },
  'directory-names': {
    question: (n) => `What other names is ${n} recorded under?`,
    rows: ['name', 'names'],
  },
  'member-names': {
    question: (n) => `What other names is ${n} recorded under?`,
    rows: ['name', 'names'],
  },
};

/** The same table answers a different question on a law page and on a U.S. Code section page. */
export function popularActQuestion(archetype: EntityArchetypeId): TableQuestion {
  return archetype === 'usc-section'
    ? { question: (n) => `Which named laws point to ${n}?`, rows: ['entry', 'entries'] }
    : { question: (n) => `Where does ${n} appear in the U.S. Code?`, rows: ['entry', 'entries'] };
}

export interface RoleQuestion {
  type: string;
  side: SelfSide;
  /** Ask only when the source says the role is held now. */
  currentOnly?: boolean;
  question: (name: string) => string;
}

/** Questions answered by the connections list, in the order worth asking. */
export const ROLE_QUESTIONS: RoleQuestion[] = [
  { type: 'committee_member', side: 'object', currentOnly: true, question: (n) => `Who serves on ${n} now?` },
  { type: 'committee_member', side: 'subject', currentOnly: true, question: (n) => `Which committees does ${n} serve on?` },
  { type: 'ultimate_parent', side: 'object', question: (n) => `Which companies list ${n} as their parent?` },
  { type: 'ultimate_parent', side: 'subject', question: (n) => `Who is the parent company of ${n}?` },
  { type: 'testified_representing', side: 'subject', question: (n) => `When did ${n} testify before Congress, and for whom?` },
  { type: 'appointed_to', side: 'subject', question: (n) => `Which federal posts was ${n} named to?` },
  { type: 'former_official_of', side: 'subject', question: (n) => `Where in government did ${n} work before lobbying?` },
  { type: 'former_official_of', side: 'object', question: (n) => `Which lobbyists report past work at ${n}?` },
  { type: 'judge_of', side: 'subject', question: (n) => `Which courts has ${n} served on?` },
  { type: 'appointed_by', side: 'object', question: (n) => `Which judges did ${n} appoint?` },
  { type: 'director_of', side: 'subject', question: (n) => `Which companies name ${n} as a board director?` },
  { type: 'director_of', side: 'object', question: (n) => `Who is named as a board director of ${n}?` },
  { type: 'ten_percent_owner_of', side: 'subject', question: (n) => `Which companies does ${n} report owning more than 10% of?` },
  { type: 'ten_percent_owner_of', side: 'object', question: (n) => `Who reports owning more than 10% of ${n}?` },
  { type: 'connected_organization', side: 'subject', question: (n) => `Which organizations do FEC filings connect to ${n}?` },
  { type: 'connected_organization', side: 'object', question: (n) => `Which political committees are connected to ${n}?` },
  { type: 'principal_campaign_committee', side: 'subject', question: (n) => `Which campaign committees are tied to ${n}?` },
  { type: 'principal_campaign_committee', side: 'object', question: (n) => `Which candidate is ${n} the main committee for?` },
  { type: 'leadership_pac_sponsor', side: 'object', question: (n) => `Who sponsors ${n}?` },
  { type: 'joint_fundraising_participant', side: 'object', question: (n) => `Who raises money through ${n}?` },
  { type: 'appointed_to', side: 'object', question: (n) => `Who has been named to posts at ${n}?` },
];

export interface GeneralQuestion {
  question: string;
  href: string;
  hint: string;
}

const RULEMAKING: GeneralQuestion = {
  question: 'Which federal rules has the White House reviewed lately?',
  href: '#/dashboard/federal-rulemaking',
  hint: 'Browse White House rule reviews and outside meetings.',
};
const COMPANY_TIES: GeneralQuestion = {
  question: 'Which companies share a parent company?',
  href: '#/dashboard/company-ownership-and-boards',
  hint: 'Browse parent companies, major shareholders and board seats.',
};
const HEARINGS: GeneralQuestion = {
  question: 'What have congressional committees held hearings on?',
  href: '#/dashboard/hearings-and-witnesses',
  hint: 'Browse hearing transcripts and witnesses.',
};
const NAMED_LAWS: GeneralQuestion = {
  question: 'Where do named laws appear in the U.S. Code?',
  href: '#/dashboard/popular-acts-and-us-code',
  hint: 'Browse named laws and their citations.',
};
export const SUPREME_COURT_VOTES: GeneralQuestion = {
  question: 'How did the Supreme Court justices split on its cases?',
  href: '#/dashboard/supreme-court-cases',
  hint: 'Browse decisions and vote splits.',
};
export const AGENCY_CHALLENGES: GeneralQuestion = {
  question: 'Which agency rules have been challenged in federal court?',
  href: '#/dashboard/agency-court-challenges',
  hint: 'Browse court cases that challenge federal agencies.',
};
const POLITICAL_GROUPS: GeneralQuestion = {
  question: 'Which political committees and groups are registered?',
  href: '#/dashboard/campaign-committees-and-groups',
  hint: 'Browse FEC committees and IRS political organizations.',
};

/**
 * Used when a profile has little of its own to ask about. These name no record,
 * because this code cannot check that a dashboard search for one finds anything.
 */
export const GENERAL_QUESTIONS: Record<EntityArchetypeId, GeneralQuestion> = {
  ...fromDefinitions(({ question }) => question),
  'federal-agency': RULEMAKING,
  'federal-rule': RULEMAKING,
  'member-of-congress': {
    question: 'How do advocacy groups rate members of Congress?',
    href: '#/dashboard/scorecards-and-votes',
    hint: 'Browse published scorecards.',
  },
  'federal-judge': {
    question: 'What trips and gifts have federal judges disclosed?',
    href: '#/dashboard/official-financial-disclosures?tab=reimbursements',
    hint: 'Browse judicial financial disclosures.',
  },
  'executive-official': {
    question: 'Which former officials now lobby the government?',
    href: '#/dashboard/former-officials-and-data-flags',
    hint: 'Browse past government work reported on lobbying filings.',
  },
  'lobbyist-witness': {
    question: 'Who has testified before Congress lately?',
    href: '#/dashboard/hearings-and-witnesses?tab=witnesses',
    hint: 'Browse witnesses and who they spoke for.',
  },
  'corporate-insider': {
    question: 'Who reports owning more than 10% of a company?',
    href: '#/dashboard/company-ownership-and-boards?tab=interlocks',
    hint: 'Browse major shareholders and board seats.',
  },
  'healthcare-provider': {
    question: 'How much do drug and device companies pay clinicians?',
    href: '#/dashboard/clinician-industry-payments?tab=payments',
    hint: 'Browse reported industry payments.',
  },
  'corporate-family': COMPANY_TIES,
  'nonprofit-527': {
    ...POLITICAL_GROUPS,
    href: '#/dashboard/campaign-committees-and-groups?tab=orgs',
  },
  'pac-committee': POLITICAL_GROUPS,
  'hospital-research': {
    question: 'What did hospitals report to Medicare about their costs?',
    href: '#/dashboard/medicare-medicaid-drugs?tab=hospitals',
    hint: 'Browse 2010 hospital cost reports.',
  },
  'foreign-principal': {
    question: 'Which foreign governments and companies hire U.S. agents?',
    href: '#/dashboard/foreign-agent-registrations',
    hint: 'Browse foreign agent registrations.',
  },
  'congressional-committee': HEARINGS,
  'hearing-video': HEARINGS,
  'popular-act': NAMED_LAWS,
  'bill-diff': {
    question: 'How have bills changed between versions?',
    href: '#/dashboard/bill-version-changes',
    hint: 'Browse additions and removals between bill versions.',
  },
  'executive-order': {
    question: 'Which executive orders have been signed lately?',
    href: '#/dashboard/executive-orders-and-statements',
    hint: 'Browse executive orders and White House bill statements.',
  },
  'court-case': SUPREME_COURT_VOTES,
  court: SUPREME_COURT_VOTES,
  'atlas-concept': {
    question: 'How do official federal subject lists fit together?',
    href: '#/dashboard/policy-topic-vocabularies',
    hint: 'Browse linked policy vocabularies.',
  },
  'place-district': {
    question: 'Where does the federal government lease offices?',
    href: '#/dashboard/awards-and-leases?tab=leases',
    hint: 'Browse federal leases across the country.',
  },
};
