import { SITE_NAME } from '../data/siteName.ts';
import { formatRecordDateRange } from '../utils/recordDates.ts';
import type {
  TopicBriefingPayload,
  TopicCongressTrendPoint,
  TopicRankedActor,
} from '../types/entities.ts';
import type { KeyStat } from '../types/visualizations.ts';
import { formatOrdinal } from '../utils/civicPrimitives.ts';
import { hasCongressEnded, soFar } from '../utils/congressCalendar.ts';
import { formatUsdCompact } from '../utils/formatters.ts';
import { formatReadableDate } from '../utils/homepageFormatting.ts';
import { countOf } from '../utils/joinNames.ts';
import type { TopicEvidenceSet, TopicLobbyingEvidence, TopicRulesEvidence } from './crsTopicEvidence.ts';

export interface TopicBillCoverage {
  /** Congresses drawn in the chart, for example "108th–119th Congress". */
  span: string;
  /** The same span, plus any earlier bills it leaves out. */
  fullSpan: string;
  trend: TopicCongressTrendPoint[];
  /** Labeled bills from before the Congresses drawn in the chart. */
  earlierBills: number;
}

/** One range for the chart and the text, with the few stray older bills named. */
export function describeBillCoverage(
  byCongress: ReadonlyMap<number, number>,
  firstLabeledCongress: number,
  newestCongress: number
): TopicBillCoverage {
  const trend: TopicCongressTrendPoint[] = [];
  for (let c = firstLabeledCongress; c <= newestCongress; c += 1) {
    trend.push({ congress: c, label: formatOrdinal(c), billCount: byCongress.get(c) ?? 0 });
  }
  let earlierBills = 0;
  for (const [congress, count] of byCongress) {
    if (congress < firstLabeledCongress) earlierBills += count;
  }
  const span =
    firstLabeledCongress === newestCongress
      ? `${formatOrdinal(newestCongress)} Congress`
      : `${formatOrdinal(firstLabeledCongress)}–${formatOrdinal(newestCongress)} Congress`;
  return {
    span,
    fullSpan: earlierBills > 0 ? `${span}, plus ${countOf(earlierBills, 'earlier bill')}` : span,
    trend,
    earlierBills,
  };
}

export interface TopicBillFacts {
  topicName: string;
  kind: 'area' | 'subject';
  totalBills: number;
  currentCongress: number;
  currentCongressBills: number;
  priorCongress: number;
  priorCongressBills: number;
  /** Bills of the current Congress signed into law. */
  newLawCount: number;
  coverage: TopicBillCoverage;
  committees: TopicRankedActor[];
  sponsors: TopicRankedActor[];
  /** Share of this Congress's bills that have detailed subjects, when too low to rely on. */
  weakCurrentShare?: number;
  /** Congress stopped using this name on bills when it replaced its list of subjects. */
  isRetired?: boolean;
  /** False when Congress has no such subject, so no bills were looked up. */
  isBillSubject: boolean;
}

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** The day one year before `today`, both as YYYY-MM-DD. */
export function yearBefore(today: string): string {
  return new Date(Date.parse(today) - YEAR_MS).toISOString().slice(0, 10);
}

export interface PastYearRules {
  proposed: number;
  final: number;
}

export function countPastYearRules(
  rules: Pick<TopicRulesEvidence, 'proposed' | 'final'>,
  today: string
): PastYearRules {
  const since = yearBefore(today);
  const count = (list: readonly { date: string }[]): number => list.filter((r) => r.date >= since).length;
  return { proposed: count(rules.proposed), final: count(rules.final) };
}

function describeRecentRules(evidence: TopicEvidenceSet, today: string): string {
  const { rules } = evidence;
  if (rules.state !== 'loaded' || rules.total === 0) return '';
  const { proposed, final } = countPastYearRules(rules, today);
  const open = rules.openForComment.length;
  if (proposed + final === 0) {
    return `Agencies have published no rules tagged with this subject in the past 12 months.`;
  }
  const published = `Agencies published ${[proposed, final].map((count, i) => countOf(count, i === 0 ? 'proposed rule' : 'final rule').replace(/^0 /, 'no ')).join(' and ')} on this in the past 12 months.`;
  return open > 0
    ? `${published} ${open === 1 ? 'One was' : `${open.toLocaleString('en-US')} were`} open for public comment on ${formatReadableDate(today)}.`
    : published;
}

function describeRecentBills(facts: TopicBillFacts, today: string): string {
  const { currentCongressBills, priorCongressBills, newLawCount, kind, weakCurrentShare } = facts;
  if (facts.totalBills === 0) return '';
  const current = formatOrdinal(facts.currentCongress);
  const prior = formatOrdinal(facts.priorCongress);
  const yet = soFar(facts.currentCongress, today);
  // With most new bills still unlabelled, a zero only means that none has been found yet.
  if (currentCongressBills === 0 && weakCurrentShare !== undefined) return '';
  if (currentCongressBills === 0) return `No bills on it are listed from the ${current} Congress${yet}.`;
  // A count that misses most new bills must not be set against a complete one.
  const comparison =
    kind === 'area' && weakCurrentShare === undefined
      ? `, compared with ${priorCongressBills.toLocaleString('en-US')} in all of the ${prior}`
      : '';
  const atLeast = weakCurrentShare === undefined ? '' : 'at least ';
  const ended = hasCongressEnded(facts.currentCongress, today);
  const laws = newLawCount > 0
    ? ended
      ? ` ${countOf(newLawCount, 'bill')} became law.`
      : ` ${countOf(newLawCount, 'bill has', 'bills have')} become law.`
    : '';
  return `The ${current} Congress ${ended ? 'saw' : 'has seen'} ${atLeast}${countOf(currentCongressBills, 'bill')} on it${yet}${comparison}.${laws}`;
}

/** What changed lately, in up to four short sentences. */
export function buildTopicSummary(facts: TopicBillFacts, evidence: TopicEvidenceSet, today: string): string {
  const text = [describeRecentRules(evidence, today), describeRecentBills(facts, today)].filter(Boolean).join(' ');
  return text || `${SITE_NAME} has little on “${facts.topicName}” yet. What there is appears below.`;
}

function countTile(label: string, count: number, unit: string | undefined, plainNote: string, stafferNote: string): KeyStat {
  return {
    label,
    value: count.toLocaleString('en-US'),
    numericValue: count,
    unitKind: 'count',
    unit,
    plainNote,
    stafferNote,
  };
}

/** Up to four figures about now. A figure whose source failed or holds nothing is left out. */
export function buildTopicStats(facts: TopicBillFacts, evidence: TopicEvidenceSet, today: string): KeyStat[] {
  const stats: KeyStat[] = [];
  const { rules, reports, lobbying } = evidence;
  if (rules.state === 'loaded' && rules.total > 0) {
    const { proposed, final } = countPastYearRules(rules, today);
    stats.push(
      countTile(
        'Open for comment',
        rules.openForComment.length,
        rules.openForComment.length === 1 ? 'rule' : 'rules',
        `Rules on this subject taking public comments on ${formatReadableDate(today)}.`,
        'federal_register_documents · comments_close_on not passed'
      ),
      countTile(
        'Rules in the past 12 months',
        proposed + final,
        `${proposed.toLocaleString('en-US')} proposed, ${final.toLocaleString('en-US')} final`,
        'Published in the Federal Register with a related subject.',
        'federal_register_documents · by topics'
      )
    );
  }
  if (facts.totalBills > 0 && (facts.currentCongressBills > 0 || facts.weakCurrentShare === undefined)) {
    const yet = soFar(facts.currentCongress, today);
    const prior = `${facts.priorCongressBills.toLocaleString('en-US')} in the ${formatOrdinal(facts.priorCongress)}`;
    stats.push(
      countTile(
        `${formatOrdinal(facts.currentCongress)} Congress bills`,
        facts.currentCongressBills,
        facts.weakCurrentShare === undefined ? `${yet && 'so far, '}${prior}` : `or more${yet}`,
        facts.kind === 'area'
          ? `Bills labeled ${facts.topicName} in that Congress.`
          : 'Bills with this subject, or with its name in the title.',
        `congress_bills · congress=${facts.currentCongress}`
      )
    );
  }
  if (reports.state === 'loaded' && (reports.reports.length > 0 || reports.openRecommendations.length > 0)) {
    stats.push(
      countTile(
        'Open GAO advice',
        reports.openRecommendations.length,
        reports.openRecommendations.length === 1 ? 'recommendation' : 'recommendations',
        'Advice on related subjects that GAO still lists as open.',
        'gao_recommendations · listed_open'
      )
    );
  }
  if (stats.length < 4 && lobbying.state === 'loaded' && lobbying.total.filings > 0) {
    stats.push(buildLobbyingStat(lobbying));
  }
  return stats;
}

function buildLobbyingStat(lobbying: TopicLobbyingEvidence): KeyStat {
  return {
    label: 'In-house lobbying expenses',
    value: formatUsdCompact(lobbying.total.inHouseExpensesUsd),
    numericValue: lobbying.total.inHouseExpensesUsd,
    unitKind: 'usd',
    unit: `${countOf(lobbying.issues.length, 'lobbying issue')} matched`,
    asOfDate: lobbying.periodEnd,
    plainNote: `Full totals of the reports filed for ${formatRecordDateRange(lobbying.periodStart, lobbying.periodEnd)} that list a related issue.`,
    stafferNote: 'lobbying_issue_financial_observations, each filing counted once.',
  };
}

const TRY_AGAIN = 'could not be loaded just now. Try again in a few minutes.';

/** Each note says whether nothing was found, nothing was looked up, or the read failed. */
export function buildTopicNotes(
  facts: TopicBillFacts,
  evidence: TopicEvidenceSet
): TopicBriefingPayload['missingNotes'] {
  const { topicName } = facts;
  const { rules, reports, lobbying } = evidence;
  const notes: TopicBriefingPayload['missingNotes'] = {};

  if (rules.state === 'failed') {
    notes.rules = `Rules ${TRY_AGAIN}`;
  } else if (rules.state === 'not_mapped') {
    notes.rules = `The Federal Register has no subject tag that matches ${topicName}, so no rules were looked up.`;
  } else if (rules.total === 0) {
    notes.rules = `No rules in the Federal Register are tagged ${topicName}.`;
  }
  if (rules.state !== 'loaded' || rules.agencies.length === 0) {
    notes.agencies = rules.state === 'failed' ? `Agencies ${TRY_AGAIN}` : rules.state === 'not_mapped' ? `No rules were looked up for ${topicName}, so no agencies are listed.` : `No agency has published a rule tagged ${topicName} in the past three years.`;
  }

  if (reports.state === 'failed') {
    notes.reports = `GAO reports ${TRY_AGAIN}`;
  } else if (reports.state === 'not_mapped') {
    notes.reports = `GAO has no subject that matches ${topicName}, so no reports were looked up.`;
  } else if (reports.reports.length === 0 && reports.openRecommendations.length === 0) {
    notes.reports = `No GAO reports on ${SITE_NAME} are listed under ${topicName}.`;
  }

  if (!facts.isBillSubject) {
    notes.bills = `Congress does not use ${topicName} as a subject on bills, so no bills were looked up.`;
  } else if (facts.totalBills === 0) {
    notes.bills = `No bills on ${SITE_NAME} are listed under ${topicName}.`;
  }
  if (facts.committees.length === 0) {
    notes.committees = `No committee has received ${topicName} bills in the current or previous Congress.`;
  }
  if (facts.sponsors.length === 0) {
    notes.sponsors = `No sponsors are listed for ${topicName} bills in the current or previous Congress.`;
  }

  if (lobbying.state === 'failed') {
    notes.lobbying = `Lobbying reports ${TRY_AGAIN}`;
  } else if (lobbying.state === 'not_mapped') {
    notes.lobbying = `We have not linked any Senate lobbying issue to ${topicName}, so no lobbying reports were looked up.`;
  } else if (lobbying.issues.length === 0) {
    notes.lobbying = `No lobbying reports on ${SITE_NAME} list an issue related to ${topicName}.`;
  }
  return notes;
}

/** Below this many untagged rules in a hundred, the gap is not worth a sentence. */
const UNTAGGED_WORTH_NOTING = 0.05;

/** What the lists on this page are known to miss. */
export function buildTopicLimits(facts: TopicBillFacts, evidence: TopicEvidenceSet): TopicBriefingPayload['limits'] {
  const limits: TopicBriefingPayload['limits'] = {};
  const { rules } = evidence;
  if (rules.state === 'loaded' && rules.total > 0 && rules.coverage.total > 0) {
    const untagged = 1 - rules.coverage.tagged / rules.coverage.total;
    if (untagged >= UNTAGGED_WORTH_NOTING) {
      limits.rules = `Agencies left the subject off ${Math.round(untagged * 100)}% of rules in the past three years, so some rules on ${facts.topicName} are missing here.`;
    }
  }
  if (facts.isRetired) {
    limits.bills = `Congress has not used ${facts.topicName} as a bill subject since 2008. Newer bills are listed only when their title names it, so many are missing. The related topics may hold more.`;
  } else if (facts.weakCurrentShare !== undefined && facts.isBillSubject) {
    const current = formatOrdinal(facts.currentCongress);
    limits.bills = `Congress has added detailed subjects to only ${Math.round(facts.weakCurrentShare * 100)}% of ${current} Congress bills so far. We also list newer bills that name ${facts.topicName} in the title, but the ${current} count is still too low.`;
  }
  return limits;
}
