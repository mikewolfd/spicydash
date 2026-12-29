import type { CrsTopicSummary, CrsTopicsIndexPayload, TopicBriefingPayload } from '../types/entities.ts';
import { congressionalDay } from '../utils/congressCalendar.ts';
import { toPolicyAreaSlug } from '../utils/topicSlug.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import {
  loadBillsAggregateSnapshot,
  loadCrsConceptSnapshot,
  type BillsSnapshotCache,
  type ConceptSnapshotCache,
  type CrsConceptRecord,
} from './crsTopicData.ts';
import { loadTopicEvidence } from './crsTopicEvidence.ts';
import { describeBillCoverage } from './crsTopicSummary.ts';
import { getMultiCatalogData } from './graph/graphStore.ts';
import { getLiveManifest, type CatalogManifestCache } from './manifestService.ts';
import { composeBriefing, describeAreaTopic, describeTermTopic } from './topicBriefing.ts';
import { getTopicDirectory } from './topicDirectory.ts';

const TOPIC_INDEX_CACHE = new TtlCache<CrsTopicsIndexPayload>({
  ttlMs: 30 * 60 * 1000,
  maxEntries: 2,
});

const TOPIC_BRIEFING_CACHE = new TtlCache<TopicBriefingPayload | null>({
  ttlMs: 20 * 60 * 1000,
  maxEntries: 120,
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
    congressSpan: describeBillCoverage(byCongress, bills.firstLabeledCongress, bills.newestCongress)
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

export async function getCrsTopicBriefing(
  rawSlug: string,
  forceRefresh = false
): Promise<TopicBriefingPayload | null> {
  const slug = toPolicyAreaSlug(rawSlug);
  if (!slug) return null;
  const [manifest, concepts, multi] = await Promise.all([
    resolveRelease(forceRefresh),
    loadCrsConceptSnapshot(),
    getMultiCatalogData(),
  ]);
  const directory = getTopicDirectory(multi);
  const area = concepts.conceptsBySlug.get(slug);
  const term = area ? undefined : directory.bySlug.get(directory.slugFor(slug) ?? slug);
  if (!area && !term) return null;

  const cacheKey = `${manifest.releaseId}::${slug}`;
  let degraded = false;
  const payload = await TOPIC_BRIEFING_CACHE.getOrLoad(cacheKey, async () => {
    const today = congressionalDay();
    const bills = await loadBillsAggregateSnapshot();
    const context = { bills, directory, areas: concepts.conceptsBySlug };
    const subject = area ? describeAreaTopic(area, context) : term && describeTermTopic(term, context);
    if (!subject) return null;
    const evidence = await loadTopicEvidence(manifest, {
      slug,
      kind: subject.kind,
      subjects: subject.subjects,
      crosswalk: subject.crosswalk,
      issueTitles: concepts.ldaIssueTitles,
      today,
    });
    const briefing = await composeBriefing(subject, evidence, bills, today);
    degraded = briefing.degraded;
    return briefing.payload;
  });
  // A page with a failed part is shown once and then tried again, never kept.
  if (degraded) TOPIC_BRIEFING_CACHE.delete(cacheKey);
  return payload;
}
