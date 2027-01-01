import { getCanonicalDashboardSlug } from '../data/dashboardCatalog.ts';
import type { KeyStat } from '../types/visualizations.ts';
import { formatReadableDate } from './homepageFormatting.ts';
import { readerProse, spellOutMoney } from './readerText.ts';
export { buildProfileAtAGlance } from './profileAtAGlance.ts';

/** Proper nouns that open section headings. Acronyms are recognized by their capitals. */
const PROPER_FIRST_WORDS = new Set([
  'American', 'Census', 'Congress', 'Federal', 'Form', 'House', 'Medicaid', 'Medicare', 'Senate',
  'Supreme', 'Treasury', 'White',
]);

/**
 * Turns a section heading into a button label: "Rulemaking reviews" -> "View rulemaking reviews".
 * Only the first word loses its capital, and only when it is not an acronym or a known proper
 * noun, because any later capital belongs to a name ("Medicare payments to Pfizer").
 */
export function formatActionHeadingLabel(prefix: string, heading: string): string {
  const [first = '', ...rest] = heading.trim().split(/\s+/);
  const bare = first.replace(/^[("'“]+|[)"'”.,;:]+$/g, '');
  const keepsCapital = PROPER_FIRST_WORDS.has(bare) || /\p{Lu}.*\p{Lu}|^\p{Lu}\./u.test(first);
  return [prefix, keepsCapital ? first : first.toLowerCase(), ...rest].filter(Boolean).join(' ').trim();
}

function isUsableValue(raw: string | undefined | null): boolean {
  const val = String(raw ?? '').trim();
  if (!val) return false;
  if (/^(?:n\/a|not (?:covered|reported)|none found|couldn’t load|listed|undated|unknown|-|—|0(?:\.0+)?%?)$/i.test(val)) {
    return false;
  }
  return true;
}

/** A figure to state: found by its key, complete, and with a value that says something. */
function findFigure(stats: KeyStat[], key: string): KeyStat | null {
  const stat = stats.find((s) => s.key === key);
  if (!stat || !isUsableValue(stat.value)) return null;
  if (stat.coverage && stat.coverage.state !== 'complete') return null;
  return stat;
}

interface DashboardSummaryArgs {
  id?: string;
  title: string;
  stats: KeyStat[];
  /** The finding shown above this paragraph. Figures it already states are left out here. */
  headline?: string;
  fallbackSummary?: string;
}

/** True when the finding above already gives this exact figure. */
function isStatedIn(headline: string, value: string): boolean {
  const spelled = spellOutMoney(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w$.,])${spelled}(?![\\w%]|[.,]\\d)`).test(spellOutMoney(headline));
}

/** What a finding means and what it leaves out, with the figures that help to read it. */
interface DashboardMeaning {
  /** True whatever the figures are, so it needs no data. */
  text: string;
  /** Sentences built from the page's own figures. One without its figures is left out. */
  facts?: (figure: (key: string) => KeyStat | null) => Array<string | null>;
}

/** A sentence about one figure, or nothing when the page does not have it. */
function about(stat: KeyStat | null, say: (value: string, stat: KeyStat) => string): string | null {
  return stat ? say(stat.value, stat) : null;
}

/** The paragraph under each dashboard's finding, by address. */
export const DASHBOARD_MEANINGS: Readonly<Record<string, DashboardMeaning>> = {
  'federal-budget': {
    text: 'When the government spends more than it collects, it borrows the difference, and each year’s gap adds to the debt.',
    facts: (figure) => [
      about(figure('net-interest'), (value, stat) => `Interest on that debt cost ${value}${stat.periodLabel ? ` in ${stat.periodLabel.replace(/^FY /, 'fiscal year ')}` : ''}.`),
      about(figure('gross-debt'), (value, stat) => `The debt was ${value}${stat.asOfDate ? ` on ${formatReadableDate(stat.asOfDate)}` : ''}, counting money the government owes to itself.`),
    ],
  },
  'awards-and-leases': {
    text: 'An award is a promise to pay, not a payment. Much federal money, such as Medicaid, goes to state agencies first, so they lead this list.',
    facts: (figure) => [
      about(figure('all-awards'), (value) => `All recipients together were awarded ${value} in contracts, grants, loans and other aid.`),
    ],
  },
  'house-office-spending': {
    text: 'The budget is a yearly limit for staff, travel, mail and rent, not what each office spent. Amounts are not adjusted for inflation.',
    facts: (figure) => [
      about(figure('total-allowance'), (value, stat) => `All House offices together have ${value}${stat.periodLabel ? ` for ${stat.periodLabel}` : ''}.`),
    ],
  },
  'farm-subsidies-and-food-access': {
    text: 'Crop insurance subsidies pay part of farmers’ premiums, while SNAP helps households buy groceries at authorized stores. Insured acres count only acreage policies, and withheld farm figures marked (D) are never replaced with zero.',
    facts: (figure) => [
      about(figure('snap-retailers'), (value) => `USDA lists ${value} active food retailers authorized to accept SNAP.`),
    ],
  },
  'lobbying-and-outside-spending': {
    text: 'Lobbying means paying people to press lawmakers and officials for a decision. Outside spending pays for election messages that a candidate’s own campaign does not run.',
    facts: (figure) => [
      about(figure('lobbying-firm-income'), (value) => `Lobbying firms separately reported ${value} in client income. Some of it is the same money, so do not add the two.`),
      about(figure('outside-spending'), (value, stat) => `Outside groups reported spending ${value}${stat.periodLabel ? ` in the ${stat.periodLabel}` : ''}.`),
    ],
  },
  'campaign-committees-and-groups': {
    text: 'Money pays for ads and staff, but the candidate who raises the most does not always win. A joint fundraising committee lets several candidates or party groups raise money with one check and split it. Because the records often name only one of them, other candidates may be undercounted.',
  },
  'foreign-agent-registrations': {
    text: 'U.S. law requires people who do political or publicity work for a foreign government, party or company to register with the Justice Department. The count covers every registration since the records began, so it is not a ranking of who is active today.',
    facts: (figure) => [
      about(figure('without-end-date'), (value) => `${value} registrations have no end date on file, which does not prove they are still active.`),
    ],
  },
  'company-ownership-and-boards': {
    text: 'Only companies that appear in federal records are counted, such as those that registered for contracts and named a parent. A company’s own list of subsidiaries can be much longer.',
  },
  'sec-corporate-reports': {
    text: 'Public companies must report their finances and major events to the Securities and Exchange Commission (SEC). We include yearly, quarterly and major-event reports, and the trades that company insiders report in their own company’s shares. SEC.gov has every report.',
  },
  'sec-enforcement-actions': {
    text: 'The Securities and Exchange Commission (SEC) enforces the rules for stocks and other investments. It can sue in federal court, decide a case itself, or stop trading in a stock for a short time. It cannot send anyone to prison.',
  },
  'healthcare-provider-ownership': {
    text: 'A company can control a facility through another owner or manage it without owning it. A missing match cannot rule out an owner or an exclusion.',
  },
  'food-chain-and-rural-housing': {
    text: 'When a USDA rural rental loan matures, affordability limits can end unless the property has stacked tax credits or nonprofit ownership. Tenant details stay withheld under 11 households, and livestock figures appear beside USDA privacy-suppression bounds.',
    facts: (figure) => [
      about(figure('unstacked-profit-exits'), (value) => `${value} expiring units are profit-motivated without stacked tax credits.`),
    ],
  },
  'bankruptcy-filings': {
    text: 'About 99 in 100 of these cases were filed from 1986 to September 2022. The records come from a court archive copied on September 19, 2022, and have not been updated since, so they cannot show recent trends.',
    facts: (figure) => [
      about(figure('bankruptcy-open'), (value) => `${value} cases had no closing date. Some were still open, and for others the date may be missing.`),
    ],
  },
  'official-financial-disclosures': {
    text: 'Officials must report trades by their spouse and dependent children too, so a reported trade is not always the official’s own. Reporting a trade is required and is not a sign of wrongdoing.',
  },
  'former-officials-and-data-flags': {
    text: 'Lobbyists must list certain government jobs they held in the past 20 years, including many congressional staff jobs. Listing one is not a sign of wrongdoing.',
    facts: (figure) => [
      about(figure('disagreements'), (value) => `This page also lists ${value} records that conflict with another public record.`),
    ],
  },
  'hearings-and-witnesses': {
    text: 'Congress calls witnesses to question them before it writes laws or checks on agencies. These records are a selection, not every hearing, so an organization may have testified more often than shown.',
  },
  'scorecards-and-votes': {
    text: 'Advocacy groups score lawmakers on votes that the group picks, so a high score means agreement with that group. Two similar scores do not show that lawmakers vote together.',
  },
  'bill-version-changes': {
    text: 'A bill can be rewritten between two votes. Section counts show where to look, not how important each change is.',
  },
  'popular-acts-and-us-code': {
    text: 'Most people know a law by a name, such as the Clean Air Act, but the text sits in numbered parts of the U.S. Code. Use this page to get from the name to the text. One law can have several entries.',
  },
  'executive-orders-and-statements': {
    text: 'An executive order tells federal agencies what to do without a new law. Presidents serve different lengths of time, so a higher count does not mean a faster pace.',
    facts: (figure) => [
      about(figure('latest-order'), (value, stat) => `The latest order here was signed on ${stat.asOfDate ? formatReadableDate(stat.asOfDate) : value}.`),
    ],
  },
  'federal-rulemaking': {
    text: 'The White House checks many important rules before agencies can publish them. A long review can mean that a rule is complex, disputed or on hold.',
    facts: (figure) => [
      about(figure('proposal-to-final-median'), (value) => `An estimated half of proposals at least three years old reached a final rule within ${value}.`),
    ],
  },
  'fcc-filings': {
    text: 'The Federal Communications Commission (FCC) takes public comments on its own website, so they do not appear with comments on other federal rules. Mass comment campaigns can raise the count for one case.',
  },
  'gao-recommendations': {
    text: 'The Government Accountability Office (GAO) asks agencies to fix problems and flags matters that may require Congress to change the law. We compare the ages of these open items separately.',
    facts: (figure) => [about(figure('priority'), (value) => `GAO marks ${value} of the open ones as a priority.`)],
  },
  'medicare-medicaid-drugs': {
    text: 'The Centers for Medicare & Medicaid Services (CMS) reports gross spending before rebates. Medicaid has statutory rebates. Medicare Part D has discounts and other payments called direct and indirect remuneration (DIR). This data does not show rebates by drug, so net costs are unknown.',
    facts: (figure) => [
      about(figure('part-b-total'), (value, stat) => `Drugs given in clinics are counted separately and cost ${value}${stat.periodLabel ? ` in ${stat.periodLabel}` : ''}.`),
    ],
  },
  'clinician-industry-payments': {
    text: 'Companies must report meals, travel, speaking fees and other payments to doctors and other clinicians. A payment does not show that a clinician’s care was affected. Payments to teaching hospitals are not included.',
    facts: (figure) => [
      about(figure('research-amount'), (value, stat) => `Research payments came to another ${value}${stat.periodLabel ? ` in ${stat.periodLabel}` : ''}.`),
    ],
  },
  'agency-history': {
    text: 'When an agency is renamed, split or merged, its older rules and reports stay under the old name. Use this page to follow an agency across names. It is not a full history of agency changes.',
  },
  'supreme-court-cases': {
    text: 'In a 6–3 decision, six justices agreed on the result and three did not. A precedent is an earlier decision that courts are expected to follow, and the Court rarely changes one.',
    facts: (figure) => [about(figure('justice-votes'), (value) => `The records also hold ${value} votes by individual justices.`)],
  },
  'agency-court-challenges': {
    text: 'People and companies can ask a court to overturn a federal agency’s decision. These cases are a selection, not every one filed.',
    facts: (figure) => [
      about(figure('fr-citations'), (value) => `The chart is not about these cases. It ranks the subjects of federal rules by ${value} citations in the Federal Register.`),
    ],
  },
  'policy-topic-vocabularies': {
    text: 'Each list names subjects in its own way, so the same subject can have several official names. Check them when a search for one name misses records.',
  },
  'identifier-verification': {
    text: 'Organizations close, merge and change names. This page shows those changes, so that older records are matched to the right organization.',
  },
};

/**
 * The paragraph under a dashboard's finding: what the finding means, then the figures needed to
 * read it. It never lists what else the page holds, because the sections below show that.
 */
export function buildDashboardAtAGlance(args: DashboardSummaryArgs): string {
  const { stats } = args;
  const headline = args.headline?.trim() ?? '';
  const meaning = DASHBOARD_MEANINGS[getCanonicalDashboardSlug(args.id ?? '')];
  if (!meaning) {
    const text = args.fallbackSummary?.trim().replace(/\.$/, '') || `${args.title} from federal public records`;
    return `${text}.`;
  }
  const figure = (key: string): KeyStat | null => {
    const stat = findFigure(stats, key);
    return stat && !isStatedIn(headline, stat.value) ? stat : null;
  };
  return readerProse([meaning.text, ...(meaning.facts?.(figure) ?? [])].filter(Boolean).join(' '));
}
