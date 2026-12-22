import { getDashboardCatalogEntry } from '../data/dashboardCatalog.ts';
import type {
  CrsTopicSummary,
  CrsTopicsIndexPayload,
  TopicBriefingPayload,
  TopicRankedActor,
} from '../types/entities.ts';
import { toPolicyAreaSlug } from '../utils/topicSlug.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { CRS_POLICY_CROSSWALK, type PolicyCrosswalk } from './crsTopicCrosswalk.ts';
import {
  loadBillsAggregateSnapshot,
  loadCrsConceptSnapshot,
  type BillsSnapshotCache,
  type ConceptSnapshotCache,
  type CrsConceptRecord,
  type PolicyAreaAggregate,
} from './crsTopicData.ts';
import { loadTopicEvidence, type CrosswalkEvidence } from './crsTopicEvidence.ts';
import { buildTopicQuestions, type QuestionTarget } from './crsTopicQuestions.ts';
import {
  buildTopicNotes,
  buildTopicStats,
  buildTopicSummary,
  describeBillCoverage,
  type TopicBillFacts,
} from './crsTopicSummary.ts';
import {
  buildLobbyingIssuesTable,
  buildTopicBillsTable,
  buildRulesTable,
} from './crsTopicTables.ts';
import { queryDashboardExplorer } from './explorers/explorerService.ts';
import { getMultiCatalogData } from './graph/graphStore.ts';
import { getLiveManifest, type CatalogManifestCache } from './manifestService.ts';

const TOPIC_INDEX_CACHE = new TtlCache<CrsTopicsIndexPayload>({
  ttlMs: 30 * 60 * 1000,
  maxEntries: 2,
});

const TOPIC_BRIEFING_CACHE = new TtlCache<TopicBriefingPayload>({
  ttlMs: 20 * 60 * 1000,
  maxEntries: 48,
});

const REFRESH_COOLDOWN_MS = 30 * 1000;
let lastRefreshAt = 0;

/**
 * Everything here is cached under the release it was read from, so a refresh
 * only has to ask whether a newer release exists. It never repeats a table scan
 * for the same release, and it asks at most once per cooldown.
 */
async function resolveRelease(refresh: boolean): Promise<CatalogManifestCache> {
  const now = Date.now();
  const checkNow = refresh && now - lastRefreshAt >= REFRESH_COOLDOWN_MS;
  if (checkNow) lastRefreshAt = now;
  return getLiveManifest(checkNow);
}

function buildTopicKeywords(name: string): string[] {
  const lower = name.toLowerCase();
  const words = lower.split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && t !== 'and');
  return [...new Set([lower, ...words])];
}

function summarizeTopic(concept: CrsConceptRecord, bills: BillsSnapshotCache): CrsTopicSummary {
  const agg = bills.byPolicyArea.get(concept.name.toLowerCase());
  const byCongress = agg?.byCongress ?? new Map<number, number>();
  return {
    slug: concept.slug,
    name: concept.name,
    resourceIri: concept.resourceIri,
    definition: concept.definition,
    totalBills: agg?.totalBills ?? 0,
    currentCongress: bills.currentCongress,
    currentCongressBills: byCongress.get(bills.currentCongress) ?? 0,
    priorCongress: bills.priorCongress,
    priorCongressBills: byCongress.get(bills.priorCongress) ?? 0,
    congressSpan: describeBillCoverage(byCongress, bills.firstLabeledCongress, bills.currentCongress)
      .fullSpan,
    keywords: buildTopicKeywords(concept.name),
  };
}

export function buildTopicsIndex(
  concepts: ConceptSnapshotCache,
  bills: BillsSnapshotCache
): CrsTopicsIndexPayload {
  const topics = Array.from(concepts.conceptsBySlug.values(), (c) => summarizeTopic(c, bills)).sort(
    (a, b) =>
      b.currentCongressBills - a.currentCongressBills ||
      b.totalBills - a.totalBills ||
      a.name.localeCompare(b.name)
  );
  return {
    releaseId: bills.releaseId,
    releaseShortId: bills.releaseShortId,
    updatedDate: bills.updatedDate,
    currentCongress: bills.currentCongress,
    priorCongress: bills.priorCongress,
    totalBillsScanned: bills.totalBillsScanned,
    totalLabeledInScheme: topics.reduce((sum, t) => sum + t.totalBills, 0),
    topics,
    topCurrentCongress: topics.slice(0, 6),
    excludedNonSchemeLabels: Array.from(bills.excludedNonScheme, ([name, totalBills]) => ({
      name,
      totalBills,
    })).sort((a, b) => b.totalBills - a.totalBills),
  };
}

export async function getCrsTopicsIndex(forceRefresh = false): Promise<CrsTopicsIndexPayload> {
  const { releaseId } = await resolveRelease(forceRefresh);
  return TOPIC_INDEX_CACHE.getOrLoad(releaseId, async () => {
    const [concepts, bills] = await Promise.all([
      loadCrsConceptSnapshot(),
      loadBillsAggregateSnapshot(),
    ]);
    return buildTopicsIndex(concepts, bills);
  });
}

const ACTORS_SHOWN = 6;
const SUBJECT_TERMS_SHOWN = 24;

function rankCommittees(agg: PolicyAreaAggregate | undefined): TopicRankedActor[] {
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

function rankSponsors(agg: PolicyAreaAggregate | undefined): TopicRankedActor[] {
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

function collectBillFacts(
  concept: CrsConceptRecord,
  bills: BillsSnapshotCache,
  agg: PolicyAreaAggregate | undefined
): TopicBillFacts {
  const byCongress = agg?.byCongress ?? new Map<number, number>();
  return {
    topicName: concept.name,
    totalBills: agg?.totalBills ?? 0,
    currentCongress: bills.currentCongress,
    currentCongressBills: byCongress.get(bills.currentCongress) ?? 0,
    priorCongress: bills.priorCongress,
    priorCongressBills: byCongress.get(bills.priorCongress) ?? 0,
    coverage: describeBillCoverage(byCongress, bills.firstLabeledCongress, bills.currentCongress),
    committees: rankCommittees(agg),
    sponsors: rankSponsors(agg),
    subjectTermCount: agg?.subjectCounts.size ?? 0,
  };
}

function buildDashboardLinks(slugs: string[]): TopicBriefingPayload['dashboardLinks'] {
  return slugs.flatMap((slug) => {
    const entry = getDashboardCatalogEntry(slug);
    return entry
      ? [
          {
            insightId: entry.primaryLegacyId,
            slug: entry.slug,
            title: entry.title,
            summary: entry.cardSummary,
          },
        ]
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

interface BriefingInputs {
  concept: CrsConceptRecord;
  bills: BillsSnapshotCache;
  crosswalk: PolicyCrosswalk;
  evidence: CrosswalkEvidence;
}

async function composeBriefing({ concept, bills, crosswalk, evidence }: BriefingInputs) {
  const agg = bills.byPolicyArea.get(concept.name.toLowerCase());
  const facts = collectBillFacts(concept, bills, agg);
  const reviews = evidence.reviews.state === 'loaded' ? evidence.reviews : null;
  const lobbying = evidence.lobbying.state === 'loaded' ? evidence.lobbying : null;
  const dashboardLinks = buildDashboardLinks(crosswalk.dashboardSlugs);
  const { questions, checkFailed } = await buildTopicQuestions(
    {
      topicName: concept.name,
      issues: lobbying?.issues ?? [],
      leadOffice: reviews?.leadOffice,
      topSponsor: facts.sponsors[0],
      topCommittee: facts.committees[0],
      leadsWithAwards: crosswalk.dashboardSlugs?.[0] === 'awards-and-leases',
    },
    probeExplorer
  );

  const payload: TopicBriefingPayload = {
    id: concept.slug,
    slug: concept.slug,
    name: concept.name,
    subtitle:
      concept.definition || `Bills and public records with the official policy area “${concept.name}”.`,
    plainSummary: buildTopicSummary(facts),
    stats: buildTopicStats(facts, evidence),
    totalBills: facts.totalBills,
    currentCongress: facts.currentCongress,
    currentCongressBills: facts.currentCongressBills,
    priorCongress: facts.priorCongress,
    priorCongressBills: facts.priorCongressBills,
    congressSpan: facts.coverage.span,
    congressTrend: facts.coverage.trend,
    busiestCommittees: facts.committees,
    topSponsors: facts.sponsors,
    agencies: reviews?.agencies.slice(0, 6) ?? [],
    lobbyingSummary:
      lobbying && lobbying.total.filings > 0
        ? {
            firmIncomeUsd: lobbying.total.firmIncomeUsd,
            inHouseExpensesUsd: lobbying.total.inHouseExpensesUsd,
            issueCount: lobbying.issues.length,
            issueCodes: lobbying.issues.map((t) => t.code),
          }
        : undefined,
    missingNotes: buildTopicNotes(facts, evidence, dashboardLinks.length),
    nextQuestions: questions,
    pendingRules: buildRulesTable(concept.name, evidence.reviews),
    recentBills: buildTopicBillsTable(concept.name, agg?.recentBills ?? []),
    lobbyingIssues: buildLobbyingIssuesTable(concept.name, evidence.lobbying),
    policyConcepts: [
      {
        label: concept.name,
        scheme: 'Congressional Research Service policy areas',
        definition: concept.definition,
        resourceIri: concept.resourceIri,
      },
    ],
    relatedSubjectTerms: Array.from(agg?.subjectCounts ?? [], ([label, billCount]) => ({
      label,
      billCount,
    }))
      .sort((a, b) => b.billCount - a.billCount)
      .slice(0, SUBJECT_TERMS_SHOWN),
    dashboardLinks,
    ddkTables: [
      {
        tableName: 'congress_bills',
        plainRole: 'All bills with this policy area',
        filterHint: `policy_area = '${concept.name}'`,
      },
      { tableName: 'bill_committees', plainRole: 'Committee referrals for these bills' },
      {
        tableName: 'refspec.atlas-concepts',
        plainRole: 'Official policy area list',
        filterHint: `resource = '${concept.resourceIri}'`,
      },
    ],
    releaseId: bills.releaseShortId,
    updatedDate: bills.updatedDate,
  };
  const degraded =
    checkFailed || evidence.reviews.state === 'failed' || evidence.lobbying.state === 'failed';
  return { payload, degraded };
}

export async function getCrsTopicBriefing(
  rawSlug: string,
  forceRefresh = false
): Promise<TopicBriefingPayload | null> {
  const slug = toPolicyAreaSlug(rawSlug);
  if (!slug) return null;
  const [manifest, concepts] = await Promise.all([
    resolveRelease(forceRefresh),
    loadCrsConceptSnapshot(),
  ]);
  const concept = concepts.conceptsBySlug.get(slug);
  if (!concept) return null;

  const cacheKey = `${manifest.releaseId}::${slug}`;
  let degraded = false;
  const payload = await TOPIC_BRIEFING_CACHE.getOrLoad(cacheKey, async () => {
    const crosswalk = CRS_POLICY_CROSSWALK[slug] ?? {
      agencyCodes: [],
      ldaCodes: [],
      dashboardSlugs: [],
    };
    const [bills, { agencies }] = await Promise.all([
      loadBillsAggregateSnapshot(),
      getMultiCatalogData(),
    ]);
    const evidence = await loadTopicEvidence(
      slug,
      manifest,
      agencies,
      crosswalk,
      concepts.ldaIssueTitles
    );
    const briefing = await composeBriefing({ concept, bills, crosswalk, evidence });
    degraded = briefing.degraded;
    return briefing.payload;
  });
  // A page with a failed part is shown once and then tried again, never kept.
  if (degraded) TOPIC_BRIEFING_CACHE.delete(cacheKey);
  return payload;
}
