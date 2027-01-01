import { getCanonicalDashboardSlug } from '../data/dashboardCatalog.ts';
import type { NextQuestionLink } from '../types/entities.ts';

const dashboard = (slug: string, question: string, hint: string, tab?: string): NextQuestionLink => ({
  question,
  hint,
  href: `#/dashboard/${slug}${tab ? `?tab=${tab}` : ''}`,
});

const policyArea = (slug: string, subject: string): NextQuestionLink => ({
  question: `Which bills on ${subject} are in Congress now?`,
  hint: 'Recent bills, the agencies involved, and reported lobbying.',
  href: `#/topic/${slug}`,
});

/**
 * One question per page, worded so that the first screen of that page answers it. Dashboards
 * share these, so a question can never promise something its page does not show.
 */
const QUESTIONS = {
  budget: dashboard('federal-budget', 'How much does the federal government collect, spend, and owe?', 'Yearly totals and the latest federal debt.'),
  leases: dashboard('awards-and-leases', 'Which buildings does the federal government lease?', 'Leased offices by state, with their size.', 'leases'),
  barred: dashboard('awards-and-leases', 'Who is barred from federal contracts and grants?', 'People and companies on the government’s exclusion list.', 'exclusions'),
  officeBudgets: dashboard('house-office-spending', 'What do House offices get to spend?', 'House office budgets and reports from congressional committees.'),
  farmSubsidies: dashboard('farm-subsidies-and-food-access', 'How much do crop insurance subsidies and SNAP food aid cost?', 'County crop insurance subsidies, state SNAP totals and county farm profiles.'),
  ruralHousing: dashboard('food-chain-and-rural-housing', 'Which rural apartments face expiring affordability limits?', 'USDA rural rental and farmworker housing exits alongside livestock concentration.'),
  lobbying: dashboard('lobbying-and-outside-spending', 'Who spends the most on lobbying?', 'Reported lobbying money, next to outside spending on elections.'),
  fundraising: dashboard('campaign-committees-and-groups', 'Which candidates raise money together?', 'Joint fundraising committees, leadership PACs, and political groups that file with the IRS.'),
  foreignAgents: dashboard('foreign-agent-registrations', 'Which foreign governments and companies have agents in the United States?', 'Registrations filed with the Justice Department.'),
  ownership: dashboard('company-ownership-and-boards', 'Which companies share a parent, an owner, or a board member?', 'Parent companies, major shareholders, and directors.'),
  secReports: dashboard('sec-corporate-reports', 'What do public companies report to the SEC?', 'Their newest reports, and each company’s last full year.'),
  secCases: dashboard('sec-enforcement-actions', 'Which companies and people does the SEC bring cases against?', 'Court cases, its own proceedings, and orders that stopped trading in a stock.'),
  bankruptcy: dashboard('bankruptcy-filings', 'Which companies filed for bankruptcy in federal court?', 'Company cases from an older court archive.'),
  trades: dashboard('official-financial-disclosures', 'What stock trades do lawmakers and senior officials report?', 'Trades reported in Congress and the executive branch.'),
  judgeGifts: dashboard('official-financial-disclosures', 'What gifts do federal judges report?', 'Gifts listed in judges’ yearly financial reports.', 'gifts'),
  formerOfficials: dashboard('former-officials-and-data-flags', 'Which lobbyists used to work for the government?', 'People who listed an earlier federal job in a lobbying filing.', 'former'),
  hearings: dashboard('hearings-and-witnesses', 'Who testifies before Congress, and for whom?', 'Committee hearings, witnesses, and the groups they spoke for.'),
  scorecards: dashboard('scorecards-and-votes', 'How do outside groups rate members of Congress?', 'Ratings from advocacy groups, compared with recorded votes.'),
  billChanges: dashboard('bill-version-changes', 'Which bills changed the most from one version to the next?', 'Sections added, changed, and removed.'),
  namedLaws: dashboard('popular-acts-and-us-code', 'Where does a well-known law sit in the U.S. Code?', 'Laws by their common name, with their title and section.'),
  orders: dashboard('executive-orders-and-statements', 'Which executive orders have presidents signed?', 'Orders with their date and president.', 'orders'),
  billStatements: dashboard('executive-orders-and-statements', 'Which bills has the White House commented on?', 'Statements the White House published on bills in Congress.', 'saps'),
  rules: dashboard('federal-rulemaking', 'Which new federal rules is the White House reviewing?', 'Rules under review now, and how long reviews take.'),
  gao: dashboard('gao-recommendations', 'Which agencies have the most open GAO recommendations?', 'Fixes the government’s watchdog asked for that are not finished.'),
  drugs: dashboard('medicare-medicaid-drugs', 'Which drugs cost Medicare and Medicaid the most?', 'Spending by drug, before rebates.'),
  doctorPayments: dashboard('clinician-industry-payments', 'What do drug and device makers pay doctors?', 'Payments that companies must report to the federal government.', 'payments'),
  agencyChanges: dashboard('agency-history', 'Which federal agencies were renamed, merged, or split?', 'Dated changes to agencies and their names.'),
  supremeCourt: dashboard('supreme-court-cases', 'How did the justices split on Supreme Court cases?', 'Decisions with their vote counts.'),
  agencyLawsuits: dashboard('agency-court-challenges', 'Which agency decisions are challenged in court?', 'Recent federal cases against agencies.'),
  subjects: dashboard('policy-topic-vocabularies', 'Which subject labels do Congress and agencies use?', 'The official lists used to sort bills, rules, and lobbying reports.'),
  recordChanges: dashboard('identifier-verification', 'Which organizations merged, split, or closed?', 'Recorded changes to organizations and their ID numbers.'),
  policyAreas: {
    question: 'Which policy areas have the most bills in Congress?',
    hint: 'Every subject that Congress uses to sort its bills.',
    href: '#/topics',
  },
  economyBills: policyArea('economics-and-public-finance', 'economics and public finance'),
  foreignBills: policyArea('international-affairs', 'international affairs'),
  technologyBills: policyArea('science-technology-communications', 'science, technology, and communications'),
  healthBills: policyArea('health', 'health'),
  agricultureBills: policyArea('agriculture-and-food', 'agriculture and food'),
  housingBills: policyArea('housing-and-community-development', 'housing and community development'),
} satisfies Record<string, NextQuestionLink>;

type QuestionId = keyof typeof QUESTIONS;

/** What a reader of each dashboard is likely to ask next. A test checks that no dashboard is missing. */
const NEXT_QUESTIONS_BY_DASHBOARD: Readonly<Record<string, readonly QuestionId[]>> = {
  'federal-budget': ['gao', 'officeBudgets', 'economyBills'],
  'awards-and-leases': ['budget', 'gao', 'ownership'],
  'house-office-spending': ['hearings', 'budget', 'policyAreas'],
  'farm-subsidies-and-food-access': ['ruralHousing', 'budget', 'agricultureBills'],
  'lobbying-and-outside-spending': ['fundraising', 'foreignAgents', 'formerOfficials'],
  'campaign-committees-and-groups': ['lobbying', 'ownership', 'scorecards'],
  'foreign-agent-registrations': ['lobbying', 'formerOfficials', 'foreignBills'],
  'company-ownership-and-boards': ['secReports', 'bankruptcy', 'lobbying'],
  'sec-corporate-reports': ['secCases', 'ownership', 'trades'],
  'sec-enforcement-actions': ['secReports', 'ownership', 'agencyLawsuits'],
  'bankruptcy-filings': ['secReports', 'secCases', 'ownership'],
  'food-chain-and-rural-housing': ['farmSubsidies', 'ownership', 'housingBills'],
  'official-financial-disclosures': ['formerOfficials', 'scorecards', 'supremeCourt'],
  'former-officials-and-data-flags': ['hearings', 'trades', 'lobbying'],
  'hearings-and-witnesses': ['billChanges', 'formerOfficials', 'officeBudgets'],
  'scorecards-and-votes': ['billChanges', 'lobbying', 'policyAreas'],
  'bill-version-changes': ['namedLaws', 'billStatements', 'policyAreas'],
  'popular-acts-and-us-code': ['billChanges', 'agencyLawsuits', 'supremeCourt'],
  'executive-orders-and-statements': ['rules', 'agencyLawsuits', 'billChanges'],
  'federal-rulemaking': ['agencyLawsuits', 'orders', 'gao'],
  'fcc-filings': ['rules', 'gao', 'technologyBills'],
  'gao-recommendations': ['rules', 'agencyChanges', 'leases'],
  'medicare-medicaid-drugs': ['doctorPayments', 'healthBills', 'rules'],
  'healthcare-provider-ownership': ['doctorPayments', 'barred', 'healthBills'],
  'clinician-industry-payments': ['drugs', 'healthBills', 'barred'],
  'agency-history': ['rules', 'gao', 'orders'],
  'supreme-court-cases': ['agencyLawsuits', 'judgeGifts', 'namedLaws'],
  'agency-court-challenges': ['supremeCourt', 'rules', 'orders'],
  'policy-topic-vocabularies': ['policyAreas', 'namedLaws', 'recordChanges'],
  'identifier-verification': ['agencyChanges', 'subjects', 'ownership'],
};

/** Three follow-up questions for a dashboard, by its address or an older name; none for an unknown one. */
export function getDashboardNextQuestions(slug: string): NextQuestionLink[] {
  const ids = NEXT_QUESTIONS_BY_DASHBOARD[getCanonicalDashboardSlug(slug)] ?? [];
  return ids.map((id) => QUESTIONS[id]);
}
