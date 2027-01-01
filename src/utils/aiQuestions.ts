import { getCanonicalDashboardSlug, getDashboardCatalogEntry } from '../data/dashboardCatalog.ts';
import { getRecordTypeLabel } from '../data/recordTypeLabels.ts';
import type { AskAiStarter } from '../types/askAi.ts';
import type { LiveArchetypeDossier, TopicBriefingPayload } from '../types/entities.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import { AI_EXAMPLE_QUESTIONS } from './aiPromptBuilder.ts';
import { truncateText } from './civicPrimitives.ts';
import { commentStarterOfTopic } from './commentQuestions.ts';
import { shortRecordLabel } from './recordNextQuestions.ts';

const QUESTIONS_SHOWN = 3;
const MOST_TITLE = 160;

/** The label is the question. `detail` tells the AI app which tables to use, or which limit to respect. */
const ask = (label: string, detail = ''): AskAiStarter => ({ label, question: `${label} ${detail}`.trim() });

/** For pages about no subject in particular. */
export const GENERAL_AI_QUESTIONS: readonly AskAiStarter[] = AI_EXAMPLE_QUESTIONS.map(({ question }) => ask(question));

const ONE_COMPANY = ask(
  'What do public records say about one company, such as Eli Lilly?',
  'Check lobbying reports, federal awards, foreign agent registrations and hearings. Group what you find by source.'
);
const AWARDS_AND_LOBBYING = ask(
  'Which companies receive the most federal money, and how much do they report spending on lobbying?',
  'Take the 10 largest in "usaspending-recipients". Don’t add a parent company to its parts. Match names with care, and say which ones you could not match.'
);
const GAO_PATTERNS = ask(
  'What problems do government auditors keep finding across agencies?',
  'Read the open recommendations in "gao-recommendations", group them by kind of problem, and give examples.'
);
const OPEN_ADVICE = ask(
  'Which agencies have the most open GAO recommendations, and how old are they?',
  'Use "gao-recommendations" and filter on "listed_open".'
);
const RULES_WITH_MOST_COMMENTS = ask(
  'Which proposed rules drew the most public comments this year, and what did people ask for?',
  'Take the three with the most comments. For each, say who commented and which reasons come up again and again.'
);
const FORMER_OFFICIALS = ask(
  'Which government offices do lobbyists most often say they used to work for?',
  'Use "covered_position" in "lobbying-activity-lobbyists" for the newest full year. Count each lobbyist once per office, and group different spellings.'
);
const LOBBYING_ON_AI = ask(
  'How has lobbying on artificial intelligence grown since 2015?',
  'Count the lobbying reports for each year whose activity descriptions mention it. The newest year may be incomplete.'
);
const HEARING_VIEWS = ask(
  'What have witnesses told Congress about artificial intelligence, and where do they disagree?',
  'Search "hearing-transcripts". It doesn’t have every hearing.'
);
const RATINGS = ask(
  'Which lawmakers get high marks from advocacy groups that usually disagree?',
  'Use the scorecard tables. Groups use different scales, so compare each lawmaker’s place within one scorecard, not the raw scores.'
);
const JUSTICES_TOGETHER = ask(
  'Which Supreme Court justices vote together most often, and which least?',
  'Use "scdb-justice-votes" for the last five terms it covers.'
);
const DRUG_COSTS = ask(
  'Which drugs does Medicare Part D spend the most on, and how much is that per patient?',
  'Use the newest year. The amounts are before rebates.'
);
const AID_BY_COUNTRY = ask(
  'Which countries received the most U.S. aid, and how has that changed over 10 years?',
  'Use "foreign-assistance-observations". It measures the same aid in several ways, so use one: disbursements by fiscal year, in current dollars. Leave out totals for whole regions.'
);
/** About's three. The last one follows a company across sources, as the example on Home does. */
export const ABOUT_AI_QUESTIONS: readonly AskAiStarter[] = [...GENERAL_AI_QUESTIONS.slice(0, 2), ONE_COMPANY];

/** Home's three. The first two need records from more than one source, which is what the site is for. */
export const HOME_AI_QUESTIONS: readonly AskAiStarter[] = [AWARDS_AND_LOBBYING, RULES_WITH_MOST_COMMENTS, AID_BY_COUNTRY];

const PAYMENTS_TO_DOCTORS = ask(
  'What do drug and device makers pay doctors for, and which companies pay the most?',
  'Use "cms-open-payments-summaries". It holds totals, so don’t add a total to its parts. Don’t name single doctors.'
);
const SPENDING_GROWTH = ask(
  'Which parts of federal spending are projected to grow the most over the next 10 years?',
  'Use the newest projections in "cbo-spending-detail", and say when they were made. Compare in dollars and in percent.'
);
const INTEREST_COSTS = ask(
  'How much of federal spending goes to interest on the debt, now and in 10 years?',
  'Use the newest projections in "cbo-ten-year-budget", and say when they were made.'
);
const ORDERS_THIS_YEAR = ask(
  'What subjects do this year’s executive orders cover, and which older orders do they undo?',
  'Use "executive-order-observations", and count each order number once.'
);
const VETO_THREATS = ask(
  'Which bills did the White House threaten to veto, and what happened to them?',
  'Use the statements on bills for this Congress and the one before, and look up where each bill stands.'
);
const FOREIGN_CLIENTS = ask(
  'Which countries’ governments and companies have the most registered agents in the United States now?',
  'Use the foreign agent tables, and leave out registrations and clients that have ended.'
);
const SUED_AGENCIES = ask(
  'Which federal agencies are sued most often in the cases here, and over what?',
  'Use "court-dockets". It is a selection of cases, not every lawsuit, and one case can appear more than once.'
);
const BILLS_THAT_CHANGED = ask(
  'What was added to or cut from the biggest bills of the past two years along the way?',
  'Use the tables that compare bill versions. Take the three with the most changed sections.'
);
const CHANGED_LAWS = ask(
  'Which parts of the U.S. Code do new laws change the most?',
  'Use "law-code-sections" with "laws", and say which years they cover.'
);
const SUBJECTS_ON_THE_RISE = ask(
  'Which subjects does Congress write more bills about now than 10 years ago?',
  'Compare the policy areas of bills in Congresses of the same age, because the current one is not over.'
);
const LEASES = ask(
  'In which cities does the federal government lease the most office space?',
  'Use "gsa-iolp-leases", and give the total area and the number of leases.'
);
const WAITING_RULES = ask(
  'Which federal rules have waited longest for White House approval?',
  'Use "oira-reviews" for those that are not finished, and say what each rule would do.'
);
const TOP_WITNESSES = ask(
  'Which organizations sent the most witnesses to Congress lately, and on what subjects?',
  'Use the witnesses in "committee-meetings" from the past two years, and group different spellings of one name.'
);
const GROUPS_AND_DONORS = ask(
  'Which political groups that report to the IRS raised the most, and from which organizations?',
  'Use the "irs527" tables. Name organizations that gave, not private people.'
);
const CANDIDATE_MONEY = ask(
  'Which candidates for Congress raised the most this election cycle?',
  'Use "fec-financial-profiles". Count each candidate once, and give the party, the state and the date the figures run to.'
);
const APPLE_RESULTS = ask(
  'How have Apple’s sales and profit changed since 2023?',
  'Use "sec-reported-facts", take full fiscal years only, and use the latest report where a figure was restated.'
);
const FCC_FILERS = ask(
  'Which companies and groups file the most with the FCC, and on which matters?',
  'Use "fcc-filings". Nearly all of its filings are from August 24, 2026 or later. Don’t name private people.'
);
const REPEATED_SEC_CASES = ask(
  'Which companies has the SEC brought the most cases against?',
  'Use "sec-enforcement-actions". Count file numbers for its own proceedings, because one case can have several releases. Group different spellings of a name. Being named is not proof of wrongdoing.'
);
const RETAIL_BANKRUPTCIES = ask(
  'Which well-known store chains went to bankruptcy court between 2015 and 2022?',
  'Use "courtlistener-bankruptcy-dockets", a copy from September 19, 2022. Search it for names, and link a store’s separate cases to one company. Leave out private people.'
);
const STOCK_TRADES = ask(
  'Which stocks do members of the House report trading the most?',
  'Use "house-disclosure-transactions". Amounts are ranges, so count trades instead of adding up dollars.'
);
const JUDGES_TRAVEL = ask(
  'Who paid for the most trips by federal judges?',
  'Use "court-financial-disclosure-reimbursements". Software read these from scans, so group different spellings and say which years they cover.'
);
const NAME_CHANGES_BY_ORDER = ask(
  'Which executive orders created, renamed or closed a federal office?',
  'Search the text of "executive-order-observations", which starts in December 1993.'
);
const BUSIEST_RULE_WRITERS = ask(
  'Which agencies publish the most final rules, and how has that changed since 2000?',
  'Use "federal-register-documents". One rule can name more than one agency.'
);

const FACILITY_OWNERS = ask(
  'Which facilities changed owners?',
  'Use CMS sales filings. Keep possible identity matches separate.'
);
const CROP_INSURANCE_LOSSES = ask(
  'Which counties had the largest crop insurance premium subsidies in the last settled year?',
  'Use "usda-rma-county-year-summary". Use years marked settled. If the flag is missing, use years through 2024. Exclude county code 999. Count only acreage policies for insured acres. Never sum monthly losses across causes or months.'
);
const SNAP_AND_STORES = ask(
  'How much SNAP aid did each state report last month, and how many stores can accept SNAP now?',
  'Use "usda-fns-snap-state-monthly" and "usda-fns-snap-retailers". Keep monthly state benefits separate from the authorized store count, which gives no redemption dollars. Identify territories with separate block grants.'
);
const RURAL_HOUSING_EXITS = ask(
  'Which for-profit rural rental properties could leave USDA loan programs by 2035 without additional housing tax credits?',
  'Use "usda-rd-mfh-program-exits" and "usda-rd-mfh-active-projects" with is_unstacked_profit_motivated_expiring = true. Keep tenant details private below 11 households. Check use restrictions and Section 521 rental assistance before inferring a rent change.'
);
const LIVESTOCK_BOUNDS = ask(
  'Where is large-tier livestock production most concentrated, and how many counties are withheld for privacy?',
  'Use "usda-coa-livestock-concentration" with "usda-coa-suppression-ledger". Keep withheld (D) values blank. Report ranges and state withholding rates. Separate annual broiler sales from census-day inventory for other species, including turkeys. Census farm sizes cannot identify permitted facilities.'
);

/**
 * Questions for each dashboard that its own first screen doesn't answer. Each one was matched
 * against the tables and limits in src/data/sources/. Tables behind company ownership, agency
 * mergers and changed names are not in the list the AI app reads, so those dashboards ask about
 * related records instead. A test checks that no dashboard is missing.
 */
const BY_DASHBOARD: Readonly<Record<string, readonly AskAiStarter[]>> = {
  'federal-budget': [SPENDING_GROWTH, INTEREST_COSTS, GAO_PATTERNS],
  'awards-and-leases': [AWARDS_AND_LOBBYING, LEASES, ONE_COMPANY],
  'house-office-spending': [SPENDING_GROWTH, STOCK_TRADES, TOP_WITNESSES],
  'farm-subsidies-and-food-access': [CROP_INSURANCE_LOSSES, SNAP_AND_STORES, SPENDING_GROWTH],
  'lobbying-and-outside-spending': [LOBBYING_ON_AI, FORMER_OFFICIALS, AWARDS_AND_LOBBYING],
  'campaign-committees-and-groups': [CANDIDATE_MONEY, GROUPS_AND_DONORS, RATINGS],
  'foreign-agent-registrations': [FOREIGN_CLIENTS, AID_BY_COUNTRY, FORMER_OFFICIALS],
  'company-ownership-and-boards': [ONE_COMPANY, AWARDS_AND_LOBBYING, RETAIL_BANKRUPTCIES],
  'sec-corporate-reports': [APPLE_RESULTS, ONE_COMPANY, AWARDS_AND_LOBBYING],
  'sec-enforcement-actions': [REPEATED_SEC_CASES, ONE_COMPANY, RETAIL_BANKRUPTCIES],
  'bankruptcy-filings': [RETAIL_BANKRUPTCIES, ONE_COMPANY, REPEATED_SEC_CASES],
  'food-chain-and-rural-housing': [RURAL_HOUSING_EXITS, LIVESTOCK_BOUNDS, ONE_COMPANY],
  'official-financial-disclosures': [STOCK_TRADES, JUDGES_TRAVEL, RATINGS],
  'former-officials-and-data-flags': [FORMER_OFFICIALS, LOBBYING_ON_AI, FOREIGN_CLIENTS],
  'hearings-and-witnesses': [HEARING_VIEWS, TOP_WITNESSES, BILLS_THAT_CHANGED],
  'scorecards-and-votes': [RATINGS, CANDIDATE_MONEY, SUBJECTS_ON_THE_RISE],
  'bill-version-changes': [BILLS_THAT_CHANGED, VETO_THREATS, SUBJECTS_ON_THE_RISE],
  'popular-acts-and-us-code': [CHANGED_LAWS, BILLS_THAT_CHANGED, SUED_AGENCIES],
  'executive-orders-and-statements': [ORDERS_THIS_YEAR, VETO_THREATS, NAME_CHANGES_BY_ORDER],
  'federal-rulemaking': [RULES_WITH_MOST_COMMENTS, WAITING_RULES, BUSIEST_RULE_WRITERS],
  'fcc-filings': [FCC_FILERS, RULES_WITH_MOST_COMMENTS, AWARDS_AND_LOBBYING],
  'gao-recommendations': [GAO_PATTERNS, OPEN_ADVICE, RULES_WITH_MOST_COMMENTS],
  'medicare-medicaid-drugs': [DRUG_COSTS, PAYMENTS_TO_DOCTORS, RULES_WITH_MOST_COMMENTS],
  'healthcare-provider-ownership': [
    FACILITY_OWNERS,
    ask('Who controls a facility through another company?', 'Trace direct owners and indirect owners separately.'),
    PAYMENTS_TO_DOCTORS,
  ],
  'clinician-industry-payments': [PAYMENTS_TO_DOCTORS, DRUG_COSTS, FACILITY_OWNERS],
  'agency-history': [NAME_CHANGES_BY_ORDER, BUSIEST_RULE_WRITERS, OPEN_ADVICE],
  'supreme-court-cases': [JUSTICES_TOGETHER, JUDGES_TRAVEL, SUED_AGENCIES],
  'agency-court-challenges': [SUED_AGENCIES, RULES_WITH_MOST_COMMENTS, JUSTICES_TOGETHER],
  'policy-topic-vocabularies': [SUBJECTS_ON_THE_RISE, RULES_WITH_MOST_COMMENTS, BUSIEST_RULE_WRITERS],
  'identifier-verification': [ONE_COMPANY, NAME_CHANGES_BY_ORDER, AWARDS_AND_LOBBYING],
};

/** Questions for a dashboard, by its address or an older name; the general ones for an unknown one. */
export function aiQuestionsOfDashboard(slug: string | undefined): readonly AskAiStarter[] {
  return (slug && BY_DASHBOARD[getCanonicalDashboardSlug(slug)]) || GENERAL_AI_QUESTIONS;
}

/** What asking adds, by category of dashboard. Each line also has to fit the pages of single records and sources. */
const INTRO_BY_GROUP: Readonly<Record<string, string>> = {
  'budget-and-spending': 'Compare years, agencies or places, or set federal money beside lobbying reports. Your AI app can work from the same records.',
  'elections-and-lobbying': 'Lobbying reports and election records can show who pays, who is paid and for what. Your AI app can read them together.',
  'companies-and-ownership': 'One company can turn up in contracts, lobbying reports, court cases and SEC filings. Your AI app can look in all of them at once.',
  'ethics-and-disclosures': 'Disclosures and lobbying reports can show who traded, who paid for a trip and who used to work where. Your AI app can read them together.',
  'congress-and-laws': 'Bills, hearings, votes and White House statements are kept in separate tables. Your AI app can follow one subject through all of them.',
  'agencies-rules-and-health': 'Rules, public comments, audits and health spending are kept in separate tables. Your AI app can bring them together.',
  'courts-and-reference': 'Your AI app can compare how justices voted, who takes federal agencies to court and which laws and rules are at issue.',
};

/** Reference lists, which are in the category of courts but not about them. */
const HAS_GENERAL_INTRO: ReadonlySet<string> = new Set(['policy-topic-vocabularies', 'identifier-verification']);

const AID_INTRO = 'Aid, foreign agents and lobbying are kept in separate tables. Your AI app can compare countries or years across them.';

/** Undefined for an unknown page, which then says what fits any page. */
export const aiIntroOfDashboard = (slug: string | undefined): string | undefined =>
  slug && !HAS_GENERAL_INTRO.has(getCanonicalDashboardSlug(slug))
    ? INTRO_BY_GROUP[getDashboardCatalogEntry(getCanonicalDashboardSlug(slug))?.groupId ?? '']
    : undefined;

/** For sources without a dashboard of their own: the dashboard whose questions suit them best. */
const DASHBOARD_LIKE_SOURCE: Readonly<Record<string, string>> = {
  'federal-register': 'federal-rulemaking',
  'regulations-gov': 'federal-rulemaking',
  'federal-judges': 'supreme-court-cases',
  'roll-call-votes': 'scorecards-and-votes',
  'enacted-laws': 'popular-acts-and-us-code',
  nominations: 'executive-orders-and-statements',
  'crs-reports': 'bill-version-changes',
  'sam-registrations': 'awards-and-leases',
  'foreign-assistance': 'foreign-agent-registrations',
  'nonprofit-returns': 'campaign-committees-and-groups',
};

export const aiQuestionsOfSource = ({ id, dashboards }: { id: string; dashboards: readonly string[] }): readonly AskAiStarter[] =>
  aiQuestionsOfDashboard(dashboards[0] ?? DASHBOARD_LIKE_SOURCE[id]);

export const aiIntroOfSource = ({ id, dashboards }: { id: string; dashboards: readonly string[] }): string | undefined =>
  id === 'foreign-assistance' ? AID_INTRO : aiIntroOfDashboard(dashboards[0] ?? DASHBOARD_LIKE_SOURCE[id]);

const supremeCourtOn = (subject: string, issueArea: number): AskAiStarter =>
  ask(
    `How has the Supreme Court ruled on ${subject} since 2010, and how did the justices split?`,
    `Use "scdb-cases", where issue_area is ${issueArea} for these cases, with "scdb-justice-votes".`
  );
const openGrantsFor = (label: string, detail: string): AskAiStarter =>
  ask(label, `Use "grants-opportunity-observations", take each notice once, and leave out those past their closing date. ${detail}`);

/** For policy areas whose dashboards or records hold something that the topic page doesn't show. */
const BY_POLICY_AREA: Readonly<Record<string, AskAiStarter>> = {
  health: DRUG_COSTS,
  taxation: ask(
    'Which taxes bring in the most federal money, and how is that projected to change?',
    'Use the newest projections in "cbo-revenue-detail", and say when they were made. Show each kind of tax in dollars and as a share of all revenue.'
  ),
  'armed-forces-and-national-security': ask(
    'What have Defense Department officials told Congress since 2025?',
    'Search "hearing-transcripts", which doesn’t have every hearing. Group what they said by subject, and name the hearing each time.'
  ),
  'international-affairs': AID_BY_COUNTRY,
  'crime-and-law-enforcement': supremeCourtOn('criminal cases', 1),
  'foreign-trade-and-international-finance': ask(
    'Who lobbies on tariffs, and how has that changed since 2020?',
    'Use lobbying reports that list the tariff issue code, TAR. Count reports and clients for each year. The newest year may be incomplete.'
  ),
  education: openGrantsFor(
    'Which federal education grants are open now, and who can apply?',
    'Keep those in the education category.'
  ),
  congress: RATINGS,
  'environmental-protection': ask(
    'Which EPA decisions are being challenged in court, and by whom?',
    'Use "court-dockets". It is a selection of cases, not every lawsuit. Name states, companies and groups, not private people.'
  ),
  'science-technology-communications': LOBBYING_ON_AI,
  'economics-and-public-finance': SPENDING_GROWTH,
  'emergency-management': openGrantsFor(
    'Which federal grants help places prepare for or recover from disasters?',
    'Check the category for disaster relief, and search the titles too.'
  ),
  'social-welfare': ask(
    'How long are Social Security’s trust funds projected to last?',
    'Use "cbo-trust-fund" with the newest projections, and say when they were made.'
  ),
  'native-americans': openGrantsFor(
    'Which open federal grants can tribal governments apply for?',
    'Keep those that list tribal governments as eligible.'
  ),
  law: JUSTICES_TOGETHER,
  'civil-rights-and-liberties-minority-issues': supremeCourtOn('civil rights', 2),
};

type TopicFacts = Pick<TopicBriefingPayload, 'slug' | 'name' | 'rules' | 'reports' | 'lobbyingSummary' | 'movingBills'>;

/** For a topic: only what its own records can answer, and first who commented on its rules. */
export function aiQuestionsOfTopic({ slug, name, rules, reports, lobbyingSummary, movingBills }: TopicFacts): AskAiStarter[] {
  const questions: AskAiStarter[] = [];
  if (rules) questions.push(commentStarterOfTopic(name));
  const ofArea = BY_POLICY_AREA[slug];
  if (ofArea) questions.push(ofArea);
  if (lobbyingSummary) {
    const codes = lobbyingSummary.issueCodes.join(', ');
    questions.push(
      ask(
        `Who lobbies the most on “${name}”, and which bills do they name?`,
        `Use lobbying reports from the past 12 months that list ${lobbyingSummary.issueCodes.length === 1 ? 'the issue code' : 'any of the issue codes'} ${codes}. A report’s full amount counts for every issue it lists, so rank clients by number of reports, and read the activity descriptions for bills.`
      )
    );
  }
  if (reports) {
    questions.push(
      ask(
        `What problems have government auditors found in “${name}”, and which are still not fixed?`,
        'Use "gao-reports" and "gao-recommendations". Group the open recommendations by kind of problem.'
      )
    );
  }
  if (movingBills.length > 0) {
    questions.push(
      ask(
        `What would the newest “${name}” bills that got past committee change?`,
        'Take the bills from the past two years that got past committee, say where each one stands, and sum up what it would do.'
      )
    );
  }
  return questions.slice(0, QUESTIONS_SHOWN);
}

/** The dashboard that says most about each type of record. */
const DASHBOARD_OF_RECORD: Partial<Record<EntityArchetypeId, string>> = {
  'member-of-congress': 'scorecards-and-votes',
  'federal-judge': 'supreme-court-cases',
  'executive-official': 'former-officials-and-data-flags',
  'lobbyist-witness': 'hearings-and-witnesses',
  'corporate-insider': 'company-ownership-and-boards',
  'healthcare-provider': 'clinician-industry-payments',
  'corporate-family': 'company-ownership-and-boards',
  'nonprofit-527': 'campaign-committees-and-groups',
  'pac-committee': 'campaign-committees-and-groups',
  'hospital-research': 'medicare-medicaid-drugs',
  'federal-agency': 'gao-recommendations',
  'foreign-principal': 'foreign-agent-registrations',
  'congressional-committee': 'hearings-and-witnesses',
  'popular-act': 'popular-acts-and-us-code',
  'bill-diff': 'bill-version-changes',
  'federal-rule': 'federal-rulemaking',
  'executive-order': 'executive-orders-and-statements',
  'court-case': 'supreme-court-cases',
  court: 'supreme-court-cases',
  'hearing-video': 'hearings-and-witnesses',
  'place-district': 'awards-and-leases',
  'gao-report': 'gao-recommendations',
  'gao-decision': 'gao-recommendations',
  'roll-call-vote': 'scorecards-and-votes',
  'agency-lawsuit': 'agency-court-challenges',
  'fcc-proceeding': 'fcc-filings',
  'usc-section': 'popular-acts-and-us-code',
  'cfr-part': 'federal-rulemaking',
  docket: 'federal-rulemaking',
  nomination: 'executive-orders-and-statements',
  'crs-report': 'bill-version-changes',
  amendment: 'bill-version-changes',
  country: 'foreign-agent-registrations',
};

/** Where the questions of that dashboard are about another subject than the record is. */
const QUESTIONS_OF_RECORD: Partial<Record<EntityArchetypeId, readonly AskAiStarter[]>> = {
  'lobbyist-witness': [FORMER_OFFICIALS, TOP_WITNESSES, AWARDS_AND_LOBBYING],
  'congressional-committee': [TOP_WITNESSES, BILLS_THAT_CHANGED, SUBJECTS_ON_THE_RISE],
  'hearing-video': [TOP_WITNESSES, BILLS_THAT_CHANGED, SUBJECTS_ON_THE_RISE],
  'hospital-research': [TOP_WITNESSES, AWARDS_AND_LOBBYING, GROUPS_AND_DONORS],
  'healthcare-provider': [PAYMENTS_TO_DOCTORS, DRUG_COSTS, FACILITY_OWNERS],
};

const INTRO_OF_RECORD: Partial<Record<EntityArchetypeId, string>> = {
  'lobbyist-witness': 'Lobbying reports and hearing records name thousands of people and the organizations they spoke for. Your AI app can read them together.',
  'hospital-research': 'Universities, hospitals and research centers turn up in hearings, awards and lobbying reports. Your AI app can look in all of them at once.',
  country: AID_INTRO,
  'place-district': 'Your AI app can compare places by federal leases, awards and more.',
};

/** For the list of one type of record. */
export const aiQuestionsOfRecordType = (archetype: EntityArchetypeId): readonly AskAiStarter[] =>
  QUESTIONS_OF_RECORD[archetype] ?? aiQuestionsOfDashboard(DASHBOARD_OF_RECORD[archetype]);

export const aiIntroOfRecordType = (archetype: EntityArchetypeId): string | undefined =>
  INTRO_OF_RECORD[archetype] ?? aiIntroOfDashboard(DASHBOARD_OF_RECORD[archetype]);

type RecordFacts = { name: string; short: string };

/** `name` finds the record in the tables; `short` is how the button says it. */
const OWN_QUESTIONS: Partial<Record<EntityArchetypeId, (record: RecordFacts) => AskAiStarter>> = {
  'federal-agency': ({ name, short }) => ({
    label: `What have government auditors told ${short} to fix, and what is still open?`,
    question: `What have government auditors told ${name} to fix, and what is still open? Use "gao-recommendations", and group the open ones by kind of problem.`,
  }),
  'member-of-congress': ({ name, short }) => ({
    label: `What does ${short} work on most in Congress?`,
    question: `What does ${name} work on most in Congress? Group the bills they sponsored by subject, and say which ones became law.`,
  }),
  'corporate-family': ({ name, short }) => ({
    label: `Where does ${short} show up in public records?`,
    question: `Where does ${name} show up in public records? Check lobbying reports, federal awards and hearings. Say which spellings of the name you searched for, and group what you find by source.`,
  }),
  'bill-diff': ({ name, short }) => ({
    label: `Who lobbied on ${short}?`,
    question: `Who lobbied on ${name}? Search the activity descriptions in lobbying reports for its number and its name, and only in the years of its Congress. Reports rarely say which side a client took.`,
  }),
  'congressional-committee': ({ name, short }) => ({
    label: `What has ${short} held hearings on?`,
    question: `What has ${name} held hearings on over the past two years? Use "committee-meetings" and "hearing-transcripts", group them by subject, and name the organizations that testified.`,
  }),
  'pac-committee': ({ name, short }) => ({
    label: `How has the money of ${short} changed over the years?`,
    question: `How has the money of ${name} changed over the years? Use "fec-financial-profiles", and give what it raised and spent in each election cycle.`,
  }),
  'court-case': ({ name, short }) => ({
    label: `How did the justices split in later cases on the same subject as ${short}?`,
    question: `How did the justices split in later cases on the same subject as ${name}? Find its issue_area in "scdb-cases", and compare the cases of the next five terms.`,
  }),
  'hospital-research': ({ name, short }) => ({
    label: `Where does ${short} show up in public records?`,
    question: `Where does ${name} show up in public records? Check federal awards, lobbying reports, grants and hearings. Say which spellings of the name you searched for, and group what you find by source.`,
  }),
  country: ({ name, short }) => ({
    label: `How has U.S. aid to ${short} changed over 10 years?`,
    question: `How has U.S. aid to ${name} changed over 10 years? Use "foreign-assistance-observations". It measures the same aid in several ways, so use one: disbursements by fiscal year, in current dollars.`,
  }),
};

export const aiIntroOfRecord = ({ archetype }: LiveArchetypeDossier): string | undefined => aiIntroOfRecordType(archetype);

/** For one record: a question about it where the tables can answer one, then questions about its kind. */
export function aiQuestionsOfRecord(dossier: LiveArchetypeDossier): AskAiStarter[] {
  const { archetype, key, title } = dossier;
  // A list of records that share a name is not a record to ask about.
  const own = key.startsWith('name:') ? undefined : OWN_QUESTIONS[archetype]?.({
    name: `the ${getRecordTypeLabel(archetype, 1)} “${truncateText(title, MOST_TITLE, '…')}”${/^urn:|^org:/.test(key) || key === title ? '' : ` (${key})`}`,
    short: shortRecordLabel(dossier),
  });
  return [...(own ? [own] : []), ...aiQuestionsOfRecordType(archetype)].slice(0, QUESTIONS_SHOWN);
}
