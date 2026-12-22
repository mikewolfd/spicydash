import { getCanonicalDashboardSlug } from '../data/dashboardCatalog.ts';
import type { KeyStat } from '../types/visualizations.ts';
import { formatCatalogUpdatedLabel } from './formatters.ts';
import { formatBillCode, formatCongressFilter } from './civicPrimitives.ts';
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

function joinList(parts: Array<string | null | undefined>): string {
  const clean = parts.filter((p): p is string => Boolean(p && p.trim()));
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} and ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')}, and ${clean[clean.length - 1]}`;
}

function isUsableValue(raw: string | undefined | null): boolean {
  const val = String(raw ?? '').trim();
  if (!val) return false;
  if (/^(?:n\/a|not (?:covered|available|loaded|reported)|none found yet|listed|undated|unavailable|unknown|-|—|0(?:\.0+)?%?)$/i.test(val)) {
    return false;
  }
  return true;
}

function findStat(stats: KeyStat[], labelPattern: RegExp): string | null {
  const match = stats.find((s) => labelPattern.test(s.label));
  if (!match) return null;
  const val = String(match.value ?? '').trim();
  if (!isUsableValue(val)) return null;
  if (match.coverage && match.coverage.state !== 'complete') return null;
  return val;
}

function findStatAny(stats: KeyStat[], labelPattern: RegExp): string | null {
  const match = stats.find((s) => labelPattern.test(s.label));
  if (!match) return null;
  const val = String(match.value ?? '').trim();
  return isUsableValue(val) ? val : null;
}

function formatSummaryDate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const isoMatch = trimmed.match(/\b(19|20)\d{2}-\d{2}-\d{2}(?!\d)/);
  if (isoMatch) {
    const dt = new Date(`${isoMatch[0]}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      });
    }
  }
  const fromCatalog = formatCatalogUpdatedLabel(trimmed);
  if (fromCatalog) {
    return fromCatalog.replace(/^Catalog updated\s+/i, '');
  }
  return null;
}

function catalogDateClause(updatedDate?: string | null): string {
  const formatted = formatSummaryDate(updatedDate);
  return formatted ? ` (catalog updated ${formatted})` : '';
}

interface DashboardSummaryArgs {
  id?: string;
  title: string;
  stats: KeyStat[];
  updatedDate?: string | null;
  fallbackSummary?: string;
}

/** A count to state, found by the label of its figure. */
type CountFigure = [label: RegExp, singular: string, plural?: string];

interface DashboardSummary {
  /** What the page holds, true with or without figures. */
  lead: string;
  counts?: CountFigure[];
  /** Phrases that need more than a count: money with its period, medians, dates. */
  phrases?: (stats: KeyStat[]) => Array<string | null>;
  /** Text after the figures, inside the same sentence. */
  closing?: (stats: KeyStat[]) => string;
}

const statFor = (stats: KeyStat[], label: RegExp): KeyStat | undefined => stats.find((s) => label.test(s.label));

const inPeriod = (stat: KeyStat | undefined): string => (stat?.periodLabel ? ` in ${stat.periodLabel}` : '');

/** ", latest <date>" from a figure whose value is a date. */
function latestDate(stats: KeyStat[], label: RegExp, wording: string): string {
  const date = formatSummaryDate(findStat(stats, label));
  return date ? `${wording} ${date}` : '';
}

function formatBillIdForProse(raw: string): string {
  const m = raw.trim().match(/^(\d+)-(hr|s|hjres|sjres|hconres|sconres|hres|sres)-(\d+)$/i);
  if (!m) return raw.trim();
  return `${formatBillCode(m[2], m[3])} (${formatCongressFilter(Number(m[1]))})`;
}

const LOBBYING_SPENT = /in-house expenses/i;
const LOBBYING_FIRMS = /firm income/i;

function describeLobbying(stats: KeyStat[]): string | null {
  const inHouse = findStat(stats, LOBBYING_SPENT);
  const firms = findStat(stats, LOBBYING_FIRMS);
  if (!inHouse || !firms) return null;
  return `${inHouse} that organizations spent on their own lobbying and ${firms} paid to lobbying firms${inPeriod(statFor(stats, LOBBYING_SPENT))} (the two overlap)`;
}

/** Payments with their count: "$2.1B in 14,000,000 general payments". */
function describePayments(stats: KeyStat[], kind: 'general' | 'research'): string | null {
  const amount = findStat(stats, new RegExp(`^${kind} payments`, 'i'));
  const count = formatCountNoun(findStat(stats, new RegExp(`${kind} payment count`, 'i')), `${kind} payment`);
  if (!amount) return null;
  return count ? `${amount} in ${count}` : `${amount} in ${kind} payments`;
}

function describeMedian(stats: KeyStat[], label: RegExp, wording: string): string | null {
  const days = findStat(stats, label)?.replace(/\s+days$/i, '-day');
  return days ? `a ${days} ${wording}` : null;
}

/** The opening paragraph of each dashboard, by address. */
const DASHBOARD_SUMMARIES: Readonly<Record<string, DashboardSummary>> = {
  'awards-and-leases': {
    lead: 'Federal awards, organizations barred from federal work, and buildings the government leases.',
    counts: [[/gsa federal leases/i, 'leased building']],
    phrases: (stats) => {
      const awards = formatCountNoun(findStatAny(stats, /distinct awards/i), 'award');
      const amount = findStatAny(stats, /^net obligations/i);
      if (!awards) return [];
      return [`${awards}${amount ? ` worth ${amount}` : ''} (a partial set, not all federal spending)`];
    },
  },
  'house-office-spending': {
    lead: 'What House offices get to spend, and what congressional committees report doing.',
    counts: [
      [/allowance pages/i, 'page of office allowances', 'pages of office allowances'],
      [/activity reports/i, 'committee activity report'],
      [/house disclosures/i, 'House financial disclosure'],
    ],
  },
  'lobbying-and-outside-spending': {
    lead: 'Who pays to lobby Congress, who pays for outside election spending, and which cases reach the Federal Election Commission.',
    counts: [[/fec legal matters/i, 'FEC case']],
    phrases: (stats) => [describeLobbying(stats)],
  },
  'campaign-committees-and-groups': {
    lead: 'Campaign committees, candidates who raise money together, and political groups that file with the IRS.',
    counts: [
      [/joint fundraising/i, 'joint fundraising committee'],
      [/leadership pac/i, 'leadership PAC'],
      [/^organizations$/i, 'political group filing with the IRS', 'political groups filing with the IRS'],
    ],
  },
  'foreign-agent-registrations': {
    lead: 'Foreign governments, parties, and companies whose U.S. agents registered with the Justice Department.',
    counts: [
      [/fara principals/i, 'foreign client'],
      [/fara registrants/i, 'registered agent'],
      [/no termination/i, 'entry with no end date reported', 'entries with no end date reported'],
    ],
  },
  'company-ownership-and-boards': {
    lead: 'Parent companies and their subsidiaries, major shareholders, shared directors, and company-sponsored PACs.',
    counts: [
      [/ultimate parent|linked to a parent/i, 'subsidiary linked to a parent company', 'subsidiaries linked to a parent company'],
      [/connected organization|linked to a sponsor/i, 'political committee linked to a sponsor', 'political committees linked to a sponsor'],
    ],
  },
  'sec-corporate-reports': {
    lead: 'Reports that a small set of public companies filed with the SEC, and the figures in them.',
    counts: [[/sec filings/i, 'SEC filing'], [/sec financial facts/i, 'reported figure']],
  },
  'bankruptcy-filings': {
    lead: 'Federal bankruptcy cases from an older court archive.',
    counts: [[/bankruptcy dockets/i, 'archived case']],
    closing: (stats) => latestDate(stats, /snapshot date/i, ', copied on'),
  },
  'official-financial-disclosures': {
    lead: 'Stock trades that lawmakers and senior officials reported, with travel and gifts that federal judges reported.',
    counts: [
      [/senate transactions/i, 'Senate trade'],
      [/executive transactions/i, 'executive branch trade'],
      [/reimbursement entries/i, 'trip paid for a judge', 'trips paid for judges'],
      [/reported gifts/i, 'gift to a judge', 'gifts to judges'],
    ],
  },
  'former-officials-and-data-flags': {
    lead: 'Lobbyists who used to work for the federal government, and records on which public sources disagree.',
    counts: [
      [/^former officials$/i, 'former official'],
      [/^former official links$/i, 'record of an earlier government job', 'records of an earlier government job'],
      [/^source disagreements/i, 'record where sources disagree', 'records where sources disagree'],
    ],
  },
  'hearings-and-witnesses': {
    lead: 'Congressional hearings, the witnesses who testified, and the witnesses who are registered lobbyists.',
    counts: [
      [/^witness appearances$/i, 'witness appearance'],
      [/^witness appearances by lobbyists$/i, 'appearance by a registered lobbyist', 'appearances by registered lobbyists'],
      [/hearing videos/i, 'hearing video'],
    ],
  },
  'scorecards-and-votes': {
    lead: 'How advocacy groups rate members of Congress, next to the votes behind the ratings.',
    counts: [
      [/scorecard publishers/i, 'advocacy group'],
      [/scorecard editions/i, 'scorecard'],
      [/distinct roll calls/i, 'recorded vote'],
    ],
  },
  'bill-version-changes': {
    lead: 'What changed in a bill from one version to the next, with White House statements on bills.',
    counts: [[/version comparisons/i, 'version comparison'], [/policy statements/i, 'White House statement']],
    closing: (stats) => {
      const top = findStat(stats, /most section changes/i);
      return `${latestDate(stats, /latest version date/i, ' through')}${top ? `; ${formatBillIdForProse(top)} changed the most` : ''}`;
    },
  },
  'popular-acts-and-us-code': {
    lead: 'Federal laws by their common names, and where each one sits in the U.S. Code.',
    counts: [[/index entries/i, 'name in the index', 'names in the index'], [/titles covered/i, 'title of the Code', 'titles of the Code']],
    closing: (stats) => {
      const top = findStat(stats, /most referenced title/i);
      return top ? `, most often in ${top}` : '';
    },
  },
  'executive-orders-and-statements': {
    lead: 'Orders that presidents signed, and statements the White House published on bills in Congress.',
    counts: [
      [/^(?:executive orders|distinct order numbers)$/i, 'executive order'],
      [/^white house (?:saps|statements on bills)$/i, 'White House statement on a bill', 'White House statements on bills'],
    ],
    closing: (stats) => latestDate(stats, /latest order signed/i, ', with the latest order signed on'),
  },
  'federal-rulemaking': {
    lead: 'Federal rules under White House review, meetings about them, and how long rules take.',
    counts: [[/pending oira/i, 'review under way', 'reviews under way']],
    phrases: (stats) => [
      describeMedian(stats, /concluded review median/i, 'median for finished reviews'),
      describeMedian(stats, /proposal-to-final median/i, 'median from proposal to final rule'),
    ],
  },
  'fcc-filings': {
    lead: 'Comments and other filings that people and companies sent to the Federal Communications Commission.',
    counts: [[/fcc filings/i, 'filing'], [/^proceedings$/i, 'proceeding']],
    closing: (stats) => latestDate(stats, /latest filing/i, ' through'),
  },
  'gao-recommendations': {
    lead: 'Fixes that the Government Accountability Office asked agencies to make, and which are still open.',
    counts: [
      [/^open recommendations/i, 'open recommendation'],
      [/priority open/i, 'priority recommendation'],
      [/published gao reports/i, 'report'],
    ],
  },
  'medicare-medicaid-drugs': {
    lead: 'What Medicare and Medicaid spend on drugs, before rebates, and what hospitals report about their costs.',
    phrases: (stats) => {
      const drugStat = statFor(stats, /part d \+ medicaid/i);
      const drugs = findStat(stats, /part d \+ medicaid/i);
      const hospitals = formatCountNoun(findStat(stats, /hospital cost reports/i), 'hospital cost report');
      return [
        drugs ? `${drugs} for the costliest drugs${inPeriod(drugStat)}` : null,
        hospitals ? `${hospitals}${inPeriod(statFor(stats, /hospital cost reports/i))}` : null,
      ];
    },
  },
  'clinician-industry-payments': {
    lead: 'What drug and device companies paid doctors and other clinicians.',
    phrases: (stats) => [describePayments(stats, 'general'), describePayments(stats, 'research')],
  },
  'agency-history': {
    lead: 'How federal agencies were renamed, split, and merged over time.',
    counts: [
      [/agency records/i, 'agency record'],
      [/alternate names/i, 'other name'],
      [/reorganizations/i, 'reorganization'],
    ],
  },
  'supreme-court-cases': {
    lead: 'Supreme Court decisions, how each justice voted, and rulings that changed earlier precedent.',
    counts: [
      [/scotus decisions/i, 'decision'],
      [/justice votes/i, 'vote by a justice', 'votes by justices'],
      [/altered precedent/i, 'ruling that changed precedent', 'rulings that changed precedent'],
    ],
  },
  'agency-court-challenges': {
    lead: 'Recent federal court cases over agency decisions, and the parts of the federal rulebook cited most.',
    counts: [
      [/cfr section records/i, 'section of federal rules', 'sections of federal rules'],
      [/federal register citations/i, 'citation of those rules', 'citations of those rules'],
    ],
  },
  'policy-topic-vocabularies': {
    lead: 'The official subject lists that Congress and agencies use to sort bills, rules, and lobbying reports.',
    counts: [
      [/vocabularies/i, 'subject list'],
      [/source entries/i, 'subject'],
      [/relationships/i, 'link between subjects', 'links between subjects'],
    ],
  },
  'identifier-verification': {
    lead: 'How organizations are matched across public records, and which ones merged, split, or closed.',
    counts: [
      [/connected public archives/i, 'connected archive'],
      [/indexed public datasets/i, 'dataset'],
      [/recorded status changes/i, 'recorded change'],
    ],
  },
};

/** Budget figures and the debt come from different sources and dates, so each gets its own sentence. */
function summarizeBudget({ stats, updatedDate }: DashboardSummaryArgs): string {
  const outlays = findStat(stats, /outlays/i);
  const revenue = findStat(stats, /revenue/i);
  const interest = findStat(stats, /net interest/i);
  const debt = findStat(stats, /gross debt/i);
  const period = statFor(stats, /outlays/i)?.periodLabel;
  const debtDate = formatSummaryDate(statFor(stats, /gross debt/i)?.asOfDate);
  const budgetSentence =
    outlays && revenue
      ? ` ${period ? `In ${period}, the` : 'The'} government spent ${outlays} and collected ${revenue}${interest ? `, with ${interest} going to interest` : ''}${catalogDateClause(updatedDate)}.`
      : '';
  const debtSentence = debt ? ` The federal debt, a separate daily figure, was ${debt}${debtDate ? ` on ${debtDate}` : ''}.` : '';
  return `What the federal government collects, spends, and owes.${budgetSentence}${debtSentence}`;
}

/**
 * Opening paragraph of a dashboard: what the page holds, then its main figures. Only complete
 * figures are stated, and a figure that is missing is left out.
 */
export function buildDashboardAtAGlance(args: DashboardSummaryArgs): string {
  const slug = getCanonicalDashboardSlug(args.id ?? '');
  if (slug === 'federal-budget') return summarizeBudget(args);
  const summary = DASHBOARD_SUMMARIES[slug];
  if (!summary) {
    const text = args.fallbackSummary?.trim().replace(/\.$/, '') || `${args.title} from federal public records`;
    return `${text}${catalogDateClause(args.updatedDate)}.`;
  }
  const figures = joinList([
    ...(summary.phrases?.(args.stats) ?? []),
    ...(summary.counts ?? []).map(([label, one, many]) => formatCountNoun(findStat(args.stats, label), one, many)),
  ]);
  if (!figures) return summary.lead;
  return `${summary.lead} This page covers ${figures}${summary.closing?.(args.stats) ?? ''}${catalogDateClause(args.updatedDate)}.`;
}
