import { formatRecordDate } from '../utils/recordDates.ts';
import type {
  TopicBriefingPayload,
  TopicCongressTrendPoint,
  TopicRankedActor,
} from '../types/entities.ts';
import type { KeyStat } from '../types/visualizations.ts';
import { formatOrdinal } from '../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../utils/formatters.ts';
import { countOf } from './joinNames.ts';
import type { CrosswalkEvidence, TopicLobbyingEvidence } from './crsTopicEvidence.ts';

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
  currentCongress: number
): TopicBillCoverage {
  const trend: TopicCongressTrendPoint[] = [];
  for (let c = firstLabeledCongress; c <= currentCongress; c += 1) {
    trend.push({ congress: c, label: formatOrdinal(c), billCount: byCongress.get(c) ?? 0 });
  }
  let earlierBills = 0;
  for (const [congress, count] of byCongress) {
    if (congress < firstLabeledCongress) earlierBills += count;
  }
  const span =
    firstLabeledCongress === currentCongress
      ? `${formatOrdinal(currentCongress)} Congress`
      : `${formatOrdinal(firstLabeledCongress)}–${formatOrdinal(currentCongress)} Congress`;
  return {
    span,
    fullSpan: earlierBills > 0 ? `${span}, plus ${countOf(earlierBills, 'earlier bill')}` : span,
    trend,
    earlierBills,
  };
}

export interface TopicBillFacts {
  topicName: string;
  totalBills: number;
  currentCongress: number;
  currentCongressBills: number;
  priorCongress: number;
  priorCongressBills: number;
  coverage: TopicBillCoverage;
  committees: TopicRankedActor[];
  sponsors: TopicRankedActor[];
  subjectTermCount: number;
}

export function buildTopicSummary(facts: TopicBillFacts): string {
  const { topicName, totalBills, currentCongressBills, priorCongressBills, coverage } = facts;
  const current = formatOrdinal(facts.currentCongress);
  const prior = formatOrdinal(facts.priorCongress);
  const older =
    coverage.earlierBills > 0
      ? `, including ${coverage.earlierBills.toLocaleString('en-US')} from before the ${coverage.trend[0]?.label ?? current} Congress`
      : '';
  const total = `${countOf(totalBills, 'bill carries', 'bills carry')} the official policy area “${topicName}”${older}.`;
  const recent =
    currentCongressBills === 0
      ? `None are from the ${current} Congress so far.`
      : `${countOf(currentCongressBills, 'is', 'are')} from the ${current} Congress so far, compared with ${priorCongressBills.toLocaleString('en-US')} in all of the ${prior}.`;
  return `${total} ${recent}`;
}

function buildCommitteeStat({ committees, totalBills }: TopicBillFacts): KeyStat {
  const leader = committees[0];
  return {
    label: 'Busiest committee',
    value: leader?.name ?? 'Not reported',
    unit: leader
      ? `received ${leader.count.toLocaleString('en-US')} of ${countOf(totalBills, 'bill')} (${Math.round((leader.count / totalBills) * 100)}%)`
      : undefined,
    plainNote: 'A bill can be sent to more than one committee.',
    stafferNote: 'Full committees by distinct referred bills, bill_committees joined on bill_id.',
  };
}

function buildLobbyingStat(lobbying: TopicLobbyingEvidence): KeyStat {
  return {
    label: 'In-house lobbying expenses',
    value: formatUsdCompact(lobbying.total.inHouseExpensesUsd),
    numericValue: lobbying.total.inHouseExpensesUsd,
    unitKind: 'usd',
    unit: `${countOf(lobbying.issues.length, 'lobbying issue')} matched`,
    scopeNote: `Outside firms separately reported ${formatUsdCompact(lobbying.total.firmIncomeUsd)} in income. The two overlap, so do not add them.`,
    asOfDate: lobbying.periodEnd || undefined,
    plainNote: `Full totals of the reports filed for ${formatRecordDate(lobbying.periodStart, 'exact_day')} to ${formatRecordDate(lobbying.periodEnd, 'exact_day')} that list a related issue. A report can also cover other issues.`,
    stafferNote: 'lobbying_issue_financial_observations, each filing_uuid counted once per topic.',
  };
}

function buildSubjectTermStat({ subjectTermCount }: TopicBillFacts): KeyStat {
  return {
    label: 'Detailed subjects',
    value: subjectTermCount.toLocaleString('en-US'),
    numericValue: subjectTermCount,
    unitKind: 'count',
    unit: subjectTermCount === 1 ? 'subject term' : 'subject terms',
    plainNote: 'More specific official subjects listed on these bills.',
    stafferNote: 'Distinct labels in congress_bills.subjects.',
  };
}

export function buildTopicStats(facts: TopicBillFacts, evidence: CrosswalkEvidence): KeyStat[] {
  const { topicName, totalBills, currentCongressBills, priorCongressBills } = facts;
  const current = formatOrdinal(facts.currentCongress);
  const prior = formatOrdinal(facts.priorCongress);
  return [
    {
      label: `${current} Congress bills`,
      value: currentCongressBills.toLocaleString('en-US'),
      numericValue: currentCongressBills,
      unitKind: 'count',
      unit: `so far, ${priorCongressBills.toLocaleString('en-US')} in the ${prior}`,
      plainNote: `Bills labeled ${topicName} in the current Congress.`,
      stafferNote: `congress_bills with policy_area='${topicName}' and congress=${facts.currentCongress}.`,
    },
    {
      label: 'All bills',
      value: totalBills.toLocaleString('en-US'),
      numericValue: totalBills,
      unitKind: 'count',
      unit: facts.coverage.fullSpan,
      plainNote: 'Bills and resolutions with this official policy area.',
      stafferNote: `congress_bills with policy_area='${topicName}'.`,
    },
    buildCommitteeStat(facts),
    evidence.lobbying.state === 'loaded' && evidence.lobbying.total.filings > 0
      ? buildLobbyingStat(evidence.lobbying)
      : buildSubjectTermStat(facts),
  ];
}

/** Each note says whether nothing was found, nothing was looked up, or the read failed. */
export function buildTopicNotes(
  facts: TopicBillFacts,
  evidence: CrosswalkEvidence,
  dashboardCount: number
): TopicBriefingPayload['missingNotes'] {
  const { topicName } = facts;
  const notes: TopicBriefingPayload['missingNotes'] = {};
  if (facts.committees.length === 0) {
    notes.committees = `No committee referrals are listed for ${topicName} bills in our data.`;
  }
  if (facts.sponsors.length === 0) {
    notes.sponsors = `No sponsors are listed for ${topicName} bills in our data.`;
  }

  const { reviews, lobbying } = evidence;
  if (reviews.state === 'failed') {
    notes.agencies = 'Federal agency rule reviews could not be loaded just now. Try again in a few minutes.';
    notes.rules = notes.agencies;
  } else if (reviews.state === 'not_mapped') {
    notes.agencies = `We have not linked any federal agency to ${topicName}, so no rule reviews were looked up.`;
    notes.rules = notes.agencies;
  } else {
    if (reviews.agencies.length === 0) {
      notes.agencies = `None of the agencies linked to ${topicName} appear in the White House rule review records.`;
    }
    if (reviews.rules.length === 0) {
      notes.rules = `No White House rule reviews were found for ${topicName}.`;
    }
  }

  if (lobbying.state === 'failed') {
    notes.lobbying = 'Lobbying reports could not be loaded just now. Try again in a few minutes.';
  } else if (lobbying.state === 'not_mapped') {
    notes.lobbying = `We have not linked any Senate lobbying issue to ${topicName}, so no lobbying reports were looked up.`;
  } else if (lobbying.issues.length === 0) {
    notes.lobbying = `No lobbying reports in our data list an issue related to ${topicName}.`;
  }

  if (dashboardCount === 0) {
    notes.dashboards = `No dashboard covers ${topicName} specifically yet.`;
  }
  return notes;
}
