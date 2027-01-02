import { formatRecordDateRange } from '../utils/recordDates.ts';
import { isStillMoving } from './topicStages.ts';
import { getDashboardCatalogEntry } from '../data/dashboardCatalog.ts';
import type { TopicBriefingPayload, TopicLink, TopicRankedActor } from '../types/entities.ts';
import { US_STATE_BY_ABBR } from '../utils/districtParser.ts';
import { buildDestinationHref } from '../utils/destinationModel.ts';
import { toPolicyAreaSlug } from '../utils/topicSlug.ts';
import { CRS_POLICY_CROSSWALK, type PolicyCrosswalk } from './crsTopicCrosswalk.ts';
import type { BillAggregate, BillsSnapshotCache, CrsConceptRecord, TopicBill } from './crsTopicData.ts';
import type { TopicEvidenceSet } from './crsTopicEvidence.ts';
import { buildTopicQuestions, type QuestionTarget } from './crsTopicQuestions.ts';
import {
  buildTopicLimits,
  buildTopicNotes,
  buildTopicStats,
  buildTopicSummary,
  countPastYearRules,
  describeBillCoverage,
  yearBefore,
  type TopicBillFacts,
} from './crsTopicSummary.ts';
import { buildTopicTables, toAdviceItem, toBillItem, toReportItem, toRuleItem } from './crsTopicTables.ts';
import { queryDashboardExplorer } from './explorers/explorerService.ts';
import { formatSponsorName } from './sponsorNames.ts';
import { collectSubjectBills } from './topicBills.ts';
import { areasTaggedWith, type TopicDirectory, type TopicTerm } from './topicDirectory.ts';
import { TOPIC_SUBJECTS, type TopicSubjects } from './topicSubjects.ts';

const ACTORS_SHOWN = 6;
const ITEMS_SHOWN = 5;
/** Readers can act on these only until they close, so nearly all topics list every one. */
const OPEN_COMMENTS_SHOWN = 20;
const RELATED_SHOWN = 16;
const PARENTS_SHOWN = 2;
/** A subject belongs under a policy area that holds at least this share of its bills. */
const PARENT_SHARE = 0.25;
const TABLE_BILLS = 30;

/** Subjects Congress puts on bills of every kind, so they say nothing about a topic. */
const GENERIC_SUBJECTS = new Set([
  'administrative law and regulatory procedures',
  'administrative remedies',
  'advisory bodies',
  'appropriations',
  'civil actions and liability',
  'commemorative events and holidays',
  'congressional oversight',
  'congressional tributes',
  'executive agency funding and structure',
  'federal officials',
  'government employee pay, benefits, personnel management',
  'government information and archives',
  'government studies and investigations',
  'government trust funds',
  'intergovernmental relations',
  'legislative rules and procedure',
  'licensing and registrations',
  'performance measurement',
  'public-private cooperation',
  'state and local government operations',
]);

const STATE_NAMES = new Set(Object.values(US_STATE_BY_ABBR).map((s) => s.name));

export interface TopicContext {
  bills: BillsSnapshotCache;
  directory: TopicDirectory;
  areas: ReadonlyMap<string, CrsConceptRecord>;
}

/** Everything a page needs to know about its subject before the other records are read. */
export interface TopicSubject {
  kind: 'area' | 'subject';
  slug: string;
  name: string;
  definition: string;
  subjects: TopicSubjects;
  crosswalk: PolicyCrosswalk;
  facts: TopicBillFacts;
  recentBills: TopicBill[];
  movedBills: TopicBill[];
  laws: TopicBill[];
  parentTopics: TopicLink[];
  relatedTopics: TopicLink[];
  billsHint?: string;
  /** The subject as Congress spells it, which the bill list can be filtered by. */
  billSubject?: string;
}

function rankCommittees(agg: BillAggregate | undefined): TopicRankedActor[] {
  return Array.from(agg?.committeeCounts ?? [], ([systemCode, info]) => ({
    key: systemCode,
    name: info.name,
    subtitle: info.chamber ? `${info.chamber} committee` : 'Congressional committee',
    count: info.count,
    archetype: 'congressional-committee' as const,
  }))
    .sort((a, b) => b.count - a.count)
    .slice(0, ACTORS_SHOWN);
}

function rankSponsors(agg: BillAggregate | undefined): TopicRankedActor[] {
  return Array.from(agg?.sponsorCounts ?? [], ([bioguideId, info]) => ({
    key: bioguideId,
    name: info.name,
    subtitle: 'Bill sponsor',
    count: info.count,
    archetype: 'member-of-congress' as const,
  }))
    .sort((a, b) => b.count - a.count)
    .slice(0, ACTORS_SHOWN);
}

function findRelatedToArea(agg: BillAggregate | undefined, ownSlug: string, directory: TopicDirectory): TopicLink[] {
  const links = new Map<string, TopicLink>();
  for (const [label, billCount] of [...(agg?.subjectCounts ?? [])].sort((a, b) => b[1] - a[1])) {
    if (links.size >= RELATED_SHOWN) break;
    if (GENERIC_SUBJECTS.has(label.toLowerCase()) || /^Department of /.test(label) || STATE_NAMES.has(label)) continue;
    const slug = directory.slugFor(label);
    const term = slug ? directory.bySlug.get(slug) : undefined;
    if (term && term.slug !== ownSlug && !links.has(term.slug)) {
      links.set(term.slug, { slug: term.slug, name: term.name, billCount });
    }
  }
  return [...links.values()];
}

export function describeAreaTopic(area: CrsConceptRecord, { bills, directory }: TopicContext): TopicSubject {
  const agg = bills.byPolicyArea.get(area.name.toLowerCase());
  const byCongress = agg?.byCongress ?? new Map<number, number>();
  const { currentCongress, priorCongress } = bills;
  const isCurrent = (b: TopicBill): boolean => b.congress === currentCongress;
  return {
    kind: 'area',
    slug: area.slug,
    name: area.name,
    definition: area.definition ?? '',
    subjects: TOPIC_SUBJECTS[area.slug] ?? { register: [], gao: [] },
    crosswalk: CRS_POLICY_CROSSWALK[area.slug] ?? { ldaCodes: [], dashboardSlugs: [] },
    facts: {
      topicName: area.name,
      kind: 'area',
      isBillSubject: true,
      totalBills: agg?.totalBills ?? 0,
      currentCongress,
      currentCongressBills: byCongress.get(currentCongress) ?? 0,
      priorCongress,
      priorCongressBills: byCongress.get(priorCongress) ?? 0,
      newLawCount: agg?.lawsByCongress.get(currentCongress) ?? 0,
      coverage: describeBillCoverage(byCongress, bills.firstLabeledCongress, bills.newestCongress),
      committees: rankCommittees(agg),
      sponsors: rankSponsors(agg),
    },
    recentBills: agg?.recentBills ?? [],
    movedBills: (agg?.movedBills ?? []).filter(isCurrent),
    laws: (agg?.laws ?? []).filter(isCurrent),
    parentTopics: [],
    relatedTopics: findRelatedToArea(agg, area.slug, directory),
    billsHint: `policy_area = '${area.name}'`,
  };
}

function findParentAreas(term: TopicTerm, agg: BillAggregate | undefined, areas: TopicContext['areas']): TopicLink[] {
  const labeled = [...(agg?.areaCounts.values() ?? [])].reduce((sum, n) => sum + n, 0);
  const byBills = [...(agg?.areaCounts ?? [])]
    .filter(([, count]) => count >= labeled * PARENT_SHARE)
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => toPolicyAreaSlug(name));
  return [...new Set([...byBills, ...areasTaggedWith(term)])]
    .flatMap((slug) => areas.get(slug) ?? [])
    .slice(0, PARENTS_SHOWN)
    .map(({ slug, name }) => ({ slug, name }));
}

export function describeTermTopic(term: TopicTerm, { bills, directory, areas }: TopicContext): TopicSubject {
  const { currentCongress, priorCongress } = bills;
  const { aggregate: agg, titleMatches, byCongress, firstLabeledCongress, isRetired, weakCurrentShare } = collectSubjectBills(bills, term);
  const parentTopics = findParentAreas(term, agg, areas);
  const parents = parentTopics.flatMap((p) => CRS_POLICY_CROSSWALK[p.slug] ?? []);
  const isCurrent = (b: TopicBill): boolean => b.congress === currentCongress;
  const byNewest = (a: TopicBill, b: TopicBill): number => b.latestActionDate.localeCompare(a.latestActionDate);
  const currentTitles = titleMatches.filter(isCurrent);
  return {
    kind: 'subject',
    slug: term.slug,
    name: term.name,
    definition: term.definition ?? '',
    subjects: { register: term.subjectTags, gao: term.subjectTags },
    crosswalk: {
      ldaCodes: term.lobbyingCodes,
      dashboardSlugs: [...new Set(parents.flatMap((p) => p.dashboardSlugs))].slice(0, 3),
    },
    facts: {
      topicName: term.name,
      kind: 'subject',
      isBillSubject: term.billSubjects.length > 0 || agg !== undefined,
      totalBills: (agg?.totalBills ?? 0) + titleMatches.length,
      currentCongress,
      currentCongressBills: byCongress.get(currentCongress) ?? 0,
      priorCongress,
      priorCongressBills: byCongress.get(priorCongress) ?? 0,
      newLawCount:
        (agg?.lawsByCongress.get(currentCongress) ?? 0) + currentTitles.filter((b) => b.stage === 'law').length,
      coverage: describeBillCoverage(byCongress, firstLabeledCongress, bills.newestCongress),
      committees: rankCommittees(agg),
      sponsors: rankSponsors(agg),
      isRetired,
      weakCurrentShare,
    },
    recentBills: [...(agg?.recentBills ?? []), ...titleMatches].sort(byNewest).slice(0, TABLE_BILLS),
    movedBills: [...(agg?.movedBills ?? []), ...currentTitles.filter(isStillMoving)].filter(isCurrent).sort(byNewest),
    laws: [...(agg?.laws ?? []), ...currentTitles.filter((b) => b.stage === 'law')].filter(isCurrent).sort(byNewest),
    parentTopics,
    billSubject: agg && (term.billSubjects[0] ?? term.name),
    relatedTopics: term.related
      .filter((slug) => !parentTopics.some((p) => p.slug === slug))
      .flatMap((slug) => {
        const name = directory.bySlug.get(slug)?.name ?? areas.get(slug)?.name;
        return name ? [{ slug, name }] : [];
      })
      .slice(0, RELATED_SHOWN),
  };
}

function buildDashboardLinks(slugs: string[]): TopicBriefingPayload['dashboardLinks'] {
  return slugs.flatMap((slug) => {
    const entry = getDashboardCatalogEntry(slug);
    return entry
      ? [{ insightId: entry.primaryLegacyId, slug: entry.slug, title: entry.title, summary: entry.cardSummary }]
      : [];
  });
}

function probeExplorer(target: QuestionTarget) {
  return queryDashboardExplorer({
    insightId: target.insightId,
    tab: target.tab,
    query: target.query ?? '',
    filter: target.filter ?? 'all',
    page: 1,
    pageSize: 25,
  });
}

const BILL_STAGE_WEIGHT: Readonly<Record<string, number>> = {
  law: 100,
  conference: 70,
  passed_both: 65,
  passed_senate: 50,
  passed_house: 50,
  reported: 35,
  committee: 15,
  introduced: 10,
};

const NAMING_BILL_RE =
  /\b(?:to designate the (?:facility|post office|building|clinic|outpatient|united states)|congressional gold medal|commemorative coin|rename the|naming of|honoring|recognizing|supporting the designation)\b/i;

const MAJOR_BILL_RE =
  /\b(?:national defense authorization|ndaa|appropriations act|farm,? food,? and national security|farm bill|reauthorization act|budget reconciliation|continuing appropriations|infrastructure|tax relief|fiscal year \d{4})\b/i;

/** Ranks legislative weight ahead of facility-naming or commemorative bills, breaking ties by recency. */
function compareBillsByWeight(a: TopicBill, b: TopicBill): number {
  const score = (bill: TopicBill): number => {
    const base = BILL_STAGE_WEIGHT[bill.stage] ?? 10;
    const majorBonus = MAJOR_BILL_RE.test(bill.title) ? 45 : 0;
    const namingPenalty = NAMING_BILL_RE.test(bill.title) ? -40 : 0;
    return base + majorBonus + namingPenalty;
  };
  return score(b) - score(a) || b.latestActionDate.localeCompare(a.latestActionDate);
}

function summarizeRules(rules: TopicEvidenceSet['rules'], today: string): TopicBriefingPayload['rules'] {
  if (rules.state !== 'loaded' || rules.total === 0) return undefined;
  const pastYear = countPastYearRules(rules, today);
  const latest = [...rules.proposed, ...rules.final].sort((a, b) => b.date.localeCompare(a.date));
  return {
    openForComment: rules.openForComment.slice(0, OPEN_COMMENTS_SHOWN).map((r) => toRuleItem(r, today)),
    openCount: rules.openForComment.length,
    asOf: today,
    latest: latest.slice(0, ITEMS_SHOWN).map((r) => toRuleItem(r, today)),
    proposedPastYear: pastYear.proposed,
    finalPastYear: pastYear.final,
    total: rules.total,
    byYear: rules.byYear,
  };
}

function summarizeReports(reports: TopicEvidenceSet['reports'], topicName: string, today: string): TopicBriefingPayload['reports'] {
  if (reports.state !== 'loaded') return undefined;
  const { reports: all, openRecommendations: open } = reports;
  if (all.length === 0 && open.length === 0) return undefined;
  const since = yearBefore(today);
  const named = topicName.toLowerCase();
  const namesTopic = (r: (typeof open)[number]): number =>
    Number(`${r.text} ${r.reportTitle}`.toLowerCase().includes(named));
  // One report can cover several subjects, so advice that names this one comes first. Then
  // comes the advice that GAO most wants acted on, then the newest.
  const advice = [...open].sort((a, b) => namesTopic(b) - namesTopic(a) || Number(b.priority) - Number(a.priority) || b.date.localeCompare(a.date));
  return {
    latest: all.slice(0, ITEMS_SHOWN).map(toReportItem),
    total: all.length,
    pastYear: all.filter((r) => r.date >= since).length,
    openAdvice: advice.slice(0, ITEMS_SHOWN).map(toAdviceItem),
    openAdviceCount: open.length,
  };
}

export async function composeBriefing(
  topic: TopicSubject,
  evidence: TopicEvidenceSet,
  bills: Pick<BillsSnapshotCache, 'releaseShortId' | 'updatedDate'>,
  today: string,
  probe = probeExplorer
): Promise<{ payload: TopicBriefingPayload; degraded: boolean }> {
  const { facts, crosswalk, name } = topic;
  const { rules, reviews } = evidence;
  const lobbying = evidence.lobbying.state === 'loaded' ? evidence.lobbying : null;
  const agencies =
    rules.state === 'loaded'
      ? rules.agencies.slice(0, ACTORS_SHOWN).map((a) => ({
          key: `urn:ref:federal-register-agency:${a.id}`,
          name: a.name,
          ruleCount: a.count,
        }))
      : [];
  const { questions, checkFailed } = await buildTopicQuestions(
    {
      topicName: name,
      issues: lobbying?.issues ?? [],
      leadOffice: reviews.state === 'loaded' ? reviews.leadOffice : undefined,
      topSponsor: facts.sponsors[0],
      topCommittee: facts.committees[0],
      topAgency: agencies[0],
      parentTopic: topic.parentTopics[0],
      leadsWithAwards: topic.kind === 'area' && crosswalk.dashboardSlugs[0] === 'awards-and-leases',
    },
    probe
  );

  const payload: TopicBriefingPayload = {
    id: topic.slug,
    slug: topic.slug,
    name,
    kind: topic.kind,
    subtitle: topic.definition,
    plainSummary: buildTopicSummary(facts, evidence, today),
    stats: buildTopicStats(facts, evidence, today),
    parentTopics: topic.parentTopics,
    relatedTopics: topic.relatedTopics,
    rules: summarizeRules(rules, today),
    reports: summarizeReports(evidence.reports, name, today),
    newLaws: [...topic.laws].sort(compareBillsByWeight).slice(0, ITEMS_SHOWN).map(toBillItem),
    newLawCount: facts.newLawCount,
    movingBills: [...topic.movedBills].sort(compareBillsByWeight).slice(0, ITEMS_SHOWN).map(toBillItem),
    totalBills: facts.totalBills,
    currentCongress: facts.currentCongress,
    currentCongressBills: facts.currentCongressBills,
    priorCongress: facts.priorCongress,
    priorCongressBills: facts.priorCongressBills,
    congressSpan: facts.coverage.span,
    // A chart that drops to nothing when a name is retired would look like a loss of interest.
    congressTrend: facts.totalBills > 0 && !facts.isRetired ? facts.coverage.trend : [],
    busiestCommittees: facts.committees,
    topSponsors: facts.sponsors.map((s) => ({ ...s, name: formatSponsorName(s.name) })),
    agencies,
    lobbyingSummary:
      lobbying && lobbying.total.filings > 0
        ? {
            firmIncomeUsd: lobbying.total.firmIncomeUsd,
            inHouseExpensesUsd: lobbying.total.inHouseExpensesUsd,
            period: formatRecordDateRange(lobbying.periodStart, lobbying.periodEnd),
            issueCount: lobbying.issues.length,
            issueCodes: lobbying.issues.map((t) => t.code),
            issueNames: lobbying.issues.map((t) => t.title),
          }
        : undefined,
    allBillsHref: topic.billSubject
      ? buildDestinationHref({
          kind: 'dashboard',
          insightId: 'bill-version-changes',
          explorer: { tab: 'bills', query: `subject:"${topic.billSubject}"` },
        })
      : undefined,
    limits: buildTopicLimits(facts, evidence),
    missingNotes: buildTopicNotes(facts, evidence),
    nextQuestions: questions,
    tables: buildTopicTables(name, evidence, [...topic.recentBills].sort(compareBillsByWeight), today),
    dashboardLinks: buildDashboardLinks(crosswalk.dashboardSlugs),
    ddkTables: [
      { tableName: 'congress_bills', plainRole: 'All bills on this topic', filterHint: topic.billsHint },
      { tableName: 'federal_register_documents', plainRole: 'Rules and proposed rules, by their subject tags' },
      { tableName: 'gao_reports', plainRole: 'GAO reports, by their subjects' },
      { tableName: 'gao_recommendations', plainRole: 'GAO advice still open' },
      { tableName: 'bill_committees', plainRole: 'Committee referrals for these bills' },
    ],
    releaseId: bills.releaseShortId,
    updatedDate: bills.updatedDate,
  };
  const degraded = checkFailed || Object.values(evidence).some((e) => e.state === 'failed');
  return { payload, degraded };
}
