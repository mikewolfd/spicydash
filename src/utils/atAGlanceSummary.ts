import { getCanonicalDashboardSlug } from '../data/dashboardCatalog.ts';
import type { InsightDashboard } from '../types/entities.ts';
import type { KeyStat } from '../types/visualizations.ts';
import { joinPhrases } from './dossierFacts.ts';
import { formatReadableDate } from './homepageFormatting.ts';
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

/** "4,569 rule reviews", "1 rule review", or null when there is no figure to state. */
export function formatCountNoun(
  rawValue: string | number | undefined | null,
  singular: string,
  pluralWord?: string
): string | null {
  if (rawValue === undefined || rawValue === null) return null;
  const text = typeof rawValue === 'number' ? rawValue.toLocaleString('en-US') : rawValue.trim();
  if (!isUsableValue(text)) return null;
  return `${text} ${text === '1' ? singular : (pluralWord ?? `${singular}s`)}`;
}

function isUsableValue(raw: string | undefined | null): boolean {
  const val = String(raw ?? '').trim();
  if (!val) return false;
  if (/^(?:n\/a|not (?:covered|available|loaded|reported)|none found yet|listed|undated|unavailable|unknown|-|—|0(?:\.0+)?%?)$/i.test(val)) {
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

/** A typed date for reading, or nothing when the source gives none. */
function statDate(iso?: string): string | null {
  return iso ? formatReadableDate(iso) : null;
}

interface DashboardSummaryArgs {
  id?: string;
  title: string;
  stats: KeyStat[];
  /** The finding shown above this paragraph. Figures it already states are left out here. */
  headline?: string;
  fallbackSummary?: string;
}

/** One figure of the "This page covers" sentence, named by the key its server builder gives it. */
interface SummaryFigure {
  key: string;
  phrase: (value: string, stat: KeyStat) => string | null;
}

interface DashboardSummary {
  /** What the page holds, true with or without figures. */
  lead: string;
  figures: SummaryFigure[];
  /** Whole sentences that follow the figures. */
  notes?: (stats: KeyStat[]) => Array<string | null>;
}

const count = (key: string, singular: string, plural?: string): SummaryFigure => ({
  key,
  phrase: (value) => formatCountNoun(value, singular, plural),
});

const inPeriod = (stat: KeyStat): string => (stat.periodLabel ? ` in ${stat.periodLabel}` : '');

const amount = (key: string, wording: string): SummaryFigure => ({
  key,
  phrase: (value, stat) => `${value} ${wording}${inPeriod(stat)}`,
});

const medianFigure = (key: string, wording: string): SummaryFigure => ({
  key,
  phrase: (value) => `a ${value.replace(/\s+days$/i, '-day')} ${wording}`,
});

/** True when the finding above already gives this exact figure. */
function isStatedIn(headline: string, value: string): boolean {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w$.,])${escaped}(?![\\w%]|[.,]\\d)`).test(headline);
}

/** In-house expenses and firm income count some of the same money. */
function lobbyingOverlapNote(stats: KeyStat[]): string | null {
  return findFigure(stats, 'lobbying-in-house') && findFigure(stats, 'lobbying-firm-income')
    ? 'In-house lobbying costs and firm income overlap, so do not add them.'
    : null;
}

function latestOrderNote(stats: KeyStat[]): string | null {
  const stat = findFigure(stats, 'latest-order');
  const date = statDate(stat?.asOfDate);
  return date ? `The latest order was signed on ${date}.` : null;
}

/** The debt comes from a daily source, so it carries its own date and its own sentence. */
function federalDebtNote(stats: KeyStat[]): string | null {
  const debt = findFigure(stats, 'gross-debt');
  if (!debt) return null;
  const date = statDate(debt.asOfDate);
  return `The federal debt, a separate daily figure, was ${debt.value}${date ? ` on ${date}` : ''}.`;
}

/** The supporting paragraph of each dashboard, by address. */
const DASHBOARD_SUMMARIES: Readonly<Record<string, DashboardSummary>> = {
  'federal-budget': {
    lead: 'What the federal government collects, spends, and owes.',
    figures: [
      amount('outlays', 'in federal spending'),
      amount('revenue', 'in federal revenue'),
      amount('net-interest', 'in interest on the debt'),
    ],
    notes: (stats) => [federalDebtNote(stats)],
  },
  'awards-and-leases': {
    lead: 'Who receives federal award money, who is barred from federal work, and which buildings the government leases.',
    figures: [
      {
        key: 'all-awards',
        phrase: (value, stat) =>
          `${value} in contracts, grants, loans and other aid from the whole federal government${stat.periodLabel ? ` over the ${stat.periodLabel.toLowerCase()}` : ''}`,
      },
      count('leases', 'building lease'),
    ],
  },
  'house-office-spending': {
    lead: 'What House offices may spend, how the Senate spends by account, and what congressional committees report doing.',
    figures: [
      {
        key: 'total-allowance',
        phrase: (value, stat) => `${value} in House office allowances${stat.periodLabel ? ` for ${stat.periodLabel}` : ''}`,
      },
      count('committee-reports', 'committee activity report'),
      count('house-disclosures', 'House financial disclosure'),
    ],
  },
  'lobbying-and-outside-spending': {
    lead: 'Who pays to lobby Congress, who pays for outside election spending, and which cases reach the Federal Election Commission.',
    figures: [
      amount('lobbying-in-house', 'that organizations spent on their own lobbying'),
      amount('lobbying-firm-income', 'paid to lobbying firms'),
      {
        key: 'outside-spending',
        phrase: (value, stat) => `${value} in outside election spending${stat.periodLabel ? ` (${stat.periodLabel})` : ''}`,
      },
      count('fec-matters', 'FEC legal matter'),
    ],
    notes: (stats) => [lobbyingOverlapNote(stats)],
  },
  'campaign-committees-and-groups': {
    lead: 'Campaign committees, candidates who raise money together, and political groups that file with the IRS.',
    figures: [
      count('joint-committees', 'joint fundraising committee'),
      count('leadership-pacs', 'leadership PAC'),
      {
        key: 'irs-organizations',
        phrase: (value, stat) =>
          `${formatCountNoun(value, 'political group')} that filed with the IRS${stat.periodLabel ? ` for ${stat.periodLabel}` : ''}`,
      },
    ],
  },
  'foreign-agent-registrations': {
    lead: 'Foreign governments, parties, and companies whose U.S. agents registered with the Justice Department.',
    figures: [
      count('principals', 'registration of a foreign client', 'registrations of foreign clients'),
      count('registrants', 'registered agent'),
      count('without-end-date', 'entry with no end date reported', 'entries with no end date reported'),
    ],
  },
  'company-ownership-and-boards': {
    lead: 'Parent companies and their subsidiaries, major shareholders, shared directors, and company-sponsored PACs.',
    figures: [
      count('subsidiaries', 'subsidiary linked to a parent company', 'subsidiaries linked to a parent company'),
      count('sponsored-pacs', 'political committee linked to a sponsor', 'political committees linked to a sponsor'),
      count('owners', 'investor that reported owning more than 10% of a company', 'investors that reported owning more than 10% of a company'),
    ],
  },
  'sec-corporate-reports': {
    lead: 'Reports that a small set of public companies filed with the SEC, and the figures in them.',
    figures: [count('sec-filings', 'SEC filing'), count('sec-facts', 'reported figure')],
  },
  'bankruptcy-filings': {
    lead: 'Federal bankruptcy cases from an older court archive.',
    figures: [
      {
        key: 'bankruptcy-dockets',
        phrase: (value, stat) => {
          const copied = statDate(stat.asOfDate);
          return `${formatCountNoun(value, 'archived case')}${copied ? ` copied on ${copied}` : ''}`;
        },
      },
      count('bankruptcy-open', 'case without a closing date', 'cases without a closing date'),
    ],
  },
  'official-financial-disclosures': {
    lead: 'Stock trades that lawmakers and senior officials reported, with travel and gifts that federal judges reported.',
    figures: [
      count('senate-trades', 'Senate trade'),
      count('house-trades', 'House trade'),
      count('executive-trades', 'executive branch trade'),
      count('judge-reimbursements', 'trip or meal paid for a judge', 'trips or meals paid for judges'),
      count('judge-gifts', 'gift to a judge', 'gifts to judges'),
    ],
  },
  'former-officials-and-data-flags': {
    lead: 'Lobbyists who used to work for the federal government, and records on which public sources disagree.',
    figures: [
      count('former-officials', 'former official'),
      count('disagreements', 'record where sources disagree', 'records where sources disagree'),
    ],
  },
  'hearings-and-witnesses': {
    lead: 'Congressional hearings, the witnesses who testified, and the witnesses who are registered lobbyists.',
    figures: [
      count('witnesses', 'person who testified', 'people who testified'),
      count('witness-appearances', 'appearance by a registered lobbyist', 'appearances by registered lobbyists'),
      count('videos', 'hearing video'),
    ],
  },
  'scorecards-and-votes': {
    lead: 'How advocacy groups rate members of Congress, next to the votes behind the ratings.',
    figures: [
      count('members-in-both', 'member rated by both groups', 'members rated by both groups'),
      count('roll-calls', 'recorded vote'),
    ],
  },
  'bill-version-changes': {
    lead: 'What changed in a bill from one version to the next, with White House statements on bills.',
    figures: [
      count('comparisons', 'version comparison'),
      count('policy-statements', 'White House statement on a bill', 'White House statements on bills'),
    ],
  },
  'popular-acts-and-us-code': {
    lead: 'Federal laws by their common names, and where each one sits in the U.S. Code.',
    figures: [
      count('entries', 'name in the index', 'names in the index'),
      count('cited-entries', 'entry with a U.S. Code section', 'entries with a U.S. Code section'),
    ],
  },
  'executive-orders-and-statements': {
    lead: 'Orders that presidents signed, and statements the White House published on bills in Congress.',
    figures: [
      count('orders', 'executive order'),
      count('policy-statements', 'White House statement on a bill', 'White House statements on bills'),
    ],
    notes: (stats) => [latestOrderNote(stats)],
  },
  'federal-rulemaking': {
    lead: 'Federal rules under White House review, meetings about them, and how long rules take.',
    figures: [
      count('pending-reviews', 'review under way', 'reviews under way'),
      medianFigure('review-median', 'median for finished reviews'),
      medianFigure('proposal-to-final-median', 'median from proposal to final rule'),
      count('meetings', 'completed meeting with outside groups', 'completed meetings with outside groups'),
    ],
  },
  'fcc-filings': {
    lead: 'Comments and other filings that people and companies sent to the Federal Communications Commission.',
    figures: [count('fcc-filings', 'filing'), count('proceedings', 'proceeding')],
  },
  'gao-recommendations': {
    lead: 'Fixes that the Government Accountability Office asked agencies to make, and which are still open.',
    figures: [
      count('open', 'open recommendation'),
      count('priority', 'priority recommendation'),
      count('reports', 'report'),
    ],
  },
  'medicare-medicaid-drugs': {
    lead: 'What Medicare and Medicaid spend on drugs, before rebates, and what hospitals report about their costs.',
    figures: [
      amount('part-d-total', 'for pharmacy drugs in Medicare'),
      amount('top-drugs-combined', 'for the costliest drugs in Medicare and Medicaid combined'),
      amount('part-b-total', 'for drugs given in clinics'),
    ],
  },
  'clinician-industry-payments': {
    lead: 'What drug and device companies paid doctors and other clinicians.',
    figures: [
      amount('general-amount', 'in payments that are not for research'),
      amount('research-amount', 'in research payments'),
      count('general-count', 'general payment'),
      count('research-count', 'research payment'),
    ],
  },
  'agency-history': {
    lead: 'How federal agencies were renamed, split, and merged over time.',
    figures: [
      count('agencies', 'agency record'),
      count('aliases', 'other name'),
      count('reorganizations', 'reorganization'),
    ],
  },
  'supreme-court-cases': {
    lead: 'Supreme Court decisions, how each justice voted, and rulings that changed earlier precedent.',
    figures: [
      count('decisions', 'decision'),
      count('justice-votes', 'vote by a justice', 'votes by justices'),
      count('altered-precedent', 'ruling that changed precedent', 'rulings that changed precedent'),
    ],
  },
  'agency-court-challenges': {
    lead: 'Recent federal court cases over agency decisions, and the parts of the federal rulebook cited most.',
    figures: [
      count('agency-review-cases', 'court case over an agency decision', 'court cases over agency decisions'),
      count('fr-citations', 'citation of federal rules', 'citations of federal rules'),
    ],
  },
  'policy-topic-vocabularies': {
    lead: 'The official subject lists that Congress and agencies use to sort bills, rules, and lobbying reports.',
    figures: [
      count('vocabularies', 'subject list'),
      count('terms', 'entry', 'entries'),
      count('relationships', 'link between entries', 'links between entries'),
    ],
  },
  'identifier-verification': {
    lead: 'How organizations are matched across public records, and which ones merged, split, or closed.',
    figures: [
      count('archives', 'connected archive'),
      count('datasets', 'dataset'),
      count('record-changes', 'recorded change'),
    ],
  },
};

/**
 * The paragraph under a dashboard's finding: what the page holds, then the main figures
 * that the finding does not state already. Only complete figures are stated, and a figure
 * that is missing is left out.
 */
export function buildDashboardAtAGlance(args: DashboardSummaryArgs): string {
  const { stats } = args;
  const headline = args.headline?.trim() ?? '';
  const summary = DASHBOARD_SUMMARIES[getCanonicalDashboardSlug(args.id ?? '')];
  if (!summary) {
    const text = args.fallbackSummary?.trim().replace(/\.$/, '') || `${args.title} from federal public records`;
    return `${text}.`;
  }
  const figures = joinPhrases(
    summary.figures.map(({ key, phrase }) => {
      const stat = findFigure(stats, key);
      return stat && !isStatedIn(headline, stat.value) ? phrase(stat.value, stat) : null;
    })
  );
  return [
    summary.lead,
    figures ? `This page ${headline ? 'also ' : ''}covers ${figures}.` : null,
    ...(summary.notes?.(stats) ?? []),
  ]
    .filter(Boolean)
    .join(' ');
}

const comparableText = (text: string): string => text.trim().replace(/\s+/g, ' ').replace(/\.$/, '').toLowerCase();

/** The findings that the reader has not seen yet in the headline, summary, figures or chart text. */
export function findUnshownTakeaways(insight: InsightDashboard, pageSummary: string): string[] {
  const headline = comparableText(insight.cardHeadline);
  const charts = [insight.comparisonChart, ...(insight.supportingCharts ?? [])];
  const shown = [
    headline,
    pageSummary,
    ...charts.map((chart) => chart.subtitle),
    ...insight.stats.flatMap((stat) => [stat.plainNote, stat.scopeNote ?? '']),
  ].map(comparableText);
  return insight.takeaways.filter((takeaway) => {
    const text = comparableText(takeaway);
    return text && !(headline && text.startsWith(headline)) && !shown.some((s) => s.includes(text));
  });
}
