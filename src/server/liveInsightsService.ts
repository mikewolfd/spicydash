import { readerProse } from '../utils/readerText.ts';
import { DashboardSources, withCardFigures } from './dashboardSources.ts';
import {
  assertAllowedCatalogUrl,
  getLiveManifest,
  readParquetTable,
  type CatalogManifestCache,
} from './manifestService.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import {
  DASHBOARD_CATALOG,
  DASHBOARD_CATALOG_BY_SLUG,
  isOptionalSourceInsight,
} from '../data/dashboardCatalog.ts';
import {
  CORE_INSIGHT_IDS,
  DASHBOARD_DIRECTORY_BY_ID as BASE_BY_ID,
} from '../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../types/entities.ts';
import { getHydratedExpandedInsights } from './insights/expanded/registry.ts';
import { EXTENDED_LIVE_INSIGHT_IDS } from './insights/extended/extendedHelpers.ts';
import { buildExtendedLiveInsight } from './insights/extended/registry.ts';
import type { CoreInsightId, LiveBuildContext } from './insights/core/coreTypes.ts';
import { CORE_INSIGHT_REGISTRY } from './insights/core/registry.ts';
import {
  buildCanonicalDashboardFromParts,
  getRequiredLegacyIdsForSlug,
} from './insights/mergedInsights.ts';
import { getMultiCatalogData } from './graph/graphStore.ts';
import { validateInsightDestinations } from './dossiers/linkValidator.ts';
import { logDegradedRead } from './logger.ts';
import type { StaleDataNotice } from '../types/navigation.ts';

/**
 * Parts are stored by catalog release, and the files of a release never change. So they are kept
 * for hours, and a dashboard opened on its own reuses what the full list has already built.
 */
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export { assertAllowedCatalogUrl, getLiveManifest, type CatalogManifestCache };

export interface LiveInsightsEnvelope {
  releaseId: string;
  computedAt: string;
  source: 'live' | 'partial';
  insights: InsightDashboard[];
  /** Dashboards that could not be built at all. */
  failedIds?: string[];
  /** Dashboards shown without some of their sources, with the names of what is missing. */
  incomplete?: { id: string; missingParts: string[] }[];
  /** Present when the catalog cannot be reached and an earlier release is shown. */
  staleData?: StaleDataNotice;
}

export interface LiveInsightResult {
  releaseId: string;
  computedAt: string;
  source: 'live' | 'partial';
  insight: InsightDashboard;
  /** Names of the sources that could not be loaded, for a dashboard built without them. */
  missingParts?: string[];
  staleData?: StaleDataNotice;
}

const insightStore = new TtlCache<InsightDashboard>({
  ttlMs: CACHE_TTL_MS,
  maxEntries: 64,
});

/** Only canonical dashboard slugs are valid (greenfield — no legacy IDs). */
export function isValidInsightId(id: string): boolean {
  return DASHBOARD_CATALOG_BY_SLUG.has(id);
}

async function computeSingleInsight(
  sourceId: string,
  manifest: CatalogManifestCache,
  sources: DashboardSources
): Promise<InsightDashboard> {
  const base = BASE_BY_ID.get(sourceId);
  if (!base) {
    throw new Error(`Unknown source insight ID: ${sourceId}`);
  }
  const loader = CORE_INSIGHT_REGISTRY[sourceId as CoreInsightId];
  if (!loader) {
    return base;
  }
  const ctx: LiveBuildContext = {
    releaseId: manifest.releaseId,
    releaseShortId: manifest.releaseShortId,
    updatedDate: manifest.updatedDate,
    tableRowCounts: manifest.tableRowCounts,
  };
  return loader({
    base,
    manifest,
    sources,
    ctx,
    // Async, so a missing table rejects like any failed read. A throw while a builder is
    // still starting its reads would leave the ones already running without a handler.
    read: async <T>(table: string, columns: string[]) => {
      const rowCount = sources.count(table, manifest.tableRowCounts);
      sources.add(table, `All ${rowCount.toLocaleString('en-US')} rows available for analysis`);
      return readParquetTable<T>(manifest, table, columns);
    },
  });
}

async function computeCachedSourceInsight(
  sourceId: string,
  manifest: CatalogManifestCache,
  force: boolean
): Promise<InsightDashboard> {
  const base = BASE_BY_ID.get(sourceId);
  if (!base) {
    throw new Error(`Unknown source insight ID: ${sourceId}`);
  }
  const requestKey = `${manifest.releaseId}:${sourceId}`;
  return insightStore.getOrLoad(
    requestKey,
    async () => {
      const sources = new DashboardSources();
      const data = EXTENDED_LIVE_INSIGHT_IDS.has(sourceId)
        ? await buildExtendedLiveInsight(base, manifest, sources)
        : await computeSingleInsight(sourceId, manifest, sources);
      if (data.pending === true && isOptionalSourceInsight(sourceId)) {
        return {
          ...data,
          ddkTables: [],
          releaseId: data.releaseId ?? manifest.releaseId,
          title: base.title,
          kicker: base.kicker,
        };
      }
      return withCardFigures({
        ...data,
        ddkTables: sources.describe(data),
        releaseId: data.releaseId ?? manifest.releaseId,
        title: base.title,
        kicker: base.kicker,
      });
    },
    force
  );
}

async function resolveSourcePart(
  sourceId: string,
  manifest: CatalogManifestCache | null,
  graphParts: ReadonlyMap<string, InsightDashboard>,
  force: boolean
): Promise<InsightDashboard | null> {
  if (needsGraph(sourceId)) return graphParts.get(sourceId) ?? null;
  if (!manifest) return null;
  return computeCachedSourceInsight(sourceId, manifest, force);
}

const needsGraph = (sourceId: string): boolean =>
  !CORE_INSIGHT_IDS.has(sourceId) && !EXTENDED_LIVE_INSIGHT_IDS.has(sourceId);

/** Graph-backed sources, or none during a graph outage: file-backed sources still work. */
export async function loadGraphParts(
  loadGraphInsights = getHydratedExpandedInsights
): Promise<Map<string, InsightDashboard>> {
  const parts = new Map<string, InsightDashboard>();
  try {
    for (const item of await loadGraphInsights()) {
      if (item.dataSource === 'live' && needsGraph(item.id)) parts.set(item.id, item);
    }
  } catch (err) {
    logDegradedRead('live-insights', 'graph_parts', err);
  }
  return parts;
}

function missingPartsSentence(missingParts: string[]): string {
  const names = missingParts.map((name) => `“${name}”`).join(' and ');
  return `${names} could not be loaded right now, so ${missingParts.length === 1 ? 'its' : 'their'} figures and tables are missing from this page.`;
}

/** Every sentence of a dashboard gets the same dates and spelled-out amounts, whichever source wrote it. */
function withReaderText(insight: InsightDashboard): InsightDashboard {
  return {
    ...insight,
    cardHeadline: readerProse(insight.cardHeadline),
    cardSummary: readerProse(insight.cardSummary),
    plainSummary: readerProse(insight.plainSummary),
    takeaways: insight.takeaways.map(readerProse),
  };
}

/**
 * Builds one dashboard from whichever of its sources loaded. When some did not, the
 * summary says so, because a dashboard with figures silently missing reads as complete.
 * Returns null when too little loaded to show anything.
 */
export function assembleDashboard(
  slug: string,
  parts: ReadonlyMap<string, InsightDashboard>
): { insight: InsightDashboard; missingParts: string[] } | null {
  const primaryId = DASHBOARD_CATALOG_BY_SLUG.get(slug)?.primaryLegacyId ?? '';
  const base = BASE_BY_ID.get(primaryId);
  if (!base) return null;
  const merged = buildCanonicalDashboardFromParts(slug, base, parts);
  if (!merged) return null;
  const insight = withReaderText(merged.pending ? merged : withCardFigures(merged));
  const missingParts = getRequiredLegacyIdsForSlug(slug)
    .filter((id) => !parts.has(id))
    .map((id) => BASE_BY_ID.get(id)?.title ?? 'One source');
  if (missingParts.length === 0) return { insight, missingParts };
  const sentence = missingPartsSentence(missingParts);
  return {
    insight: {
      ...insight,
      cardSummary: `${insight.cardSummary} ${sentence}`.trim(),
      plainSummary: `${insight.plainSummary} ${sentence}`.trim(),
    },
    missingParts,
  };
}

/**
 * Builds every dashboard that can be built. One that fails is listed in `failedIds`
 * and must not take the other 25 down with it. When none can be built this throws, so
 * an empty list is never cached or shown as a result.
 */
export function assembleAllDashboards(
  parts: ReadonlyMap<string, InsightDashboard>,
  validateLinks: (insight: InsightDashboard) => InsightDashboard
): Required<Pick<LiveInsightsEnvelope, 'insights' | 'failedIds' | 'incomplete'>> {
  const insights: InsightDashboard[] = [];
  const failedIds: string[] = [];
  const incomplete: { id: string; missingParts: string[] }[] = [];
  for (const { slug } of DASHBOARD_CATALOG) {
    try {
      const assembled = assembleDashboard(slug, parts);
      if (!assembled) {
        failedIds.push(slug);
        continue;
      }
      insights.push(validateLinks(assembled.insight));
      if (assembled.missingParts.length > 0) {
        incomplete.push({ id: slug, missingParts: assembled.missingParts });
      }
    } catch (err) {
      logDegradedRead('live-insights', `assemble:${slug}`, err);
      failedIds.push(slug);
    }
  }
  if (insights.length === 0) {
    throw new Error('No dashboard could be built from the public data catalog.');
  }
  return { insights, failedIds, incomplete };
}

/** Checks a dashboard's links against the graph, or leaves them alone if it is unavailable. */
async function loadLinkValidator(): Promise<(insight: InsightDashboard) => InsightDashboard> {
  try {
    const graph = await getMultiCatalogData();
    return (insight) => validateInsightDestinations(graph, insight);
  } catch (err) {
    logDegradedRead('live-insights', 'link_validator_graph', err);
    return (insight) => insight;
  }
}

function staleNotice(manifest: CatalogManifestCache | null): StaleDataNotice | undefined {
  if (!manifest?.stale) return undefined;
  return {
    stale: true,
    asOf: new Date(manifest.fetchedAt).toISOString(),
    sources: ['Public data catalog'],
  };
}

/** The manifest, or null when it is unreachable and graph-backed sources can still be shown. */
async function loadManifest(force: boolean, optional: boolean): Promise<CatalogManifestCache | null> {
  try {
    return await getLiveManifest(force);
  } catch (err) {
    if (!optional) throw err;
    logDegradedRead('live-insights', 'manifest', err);
    return null;
  }
}

export async function getLiveInsightById(
  slug: string,
  allowForceRefresh = false
): Promise<LiveInsightResult> {
  const catalogEntry = DASHBOARD_CATALOG_BY_SLUG.get(slug);
  if (!catalogEntry) throw new Error(`Unknown dashboard slug: ${slug}`);
  const force = allowForceRefresh;

  const requiredIds = getRequiredLegacyIdsForSlug(slug);
  const [manifest, graphParts] = await Promise.all([
    requiredIds.every(needsGraph) ? null : loadManifest(force, requiredIds.some(needsGraph)),
    requiredIds.some(needsGraph) ? loadGraphParts() : new Map<string, InsightDashboard>(),
  ]);

  const parts = new Map<string, InsightDashboard>();
  await Promise.all(
    requiredIds.map(async (sourceId) => {
      try {
        const part = await resolveSourcePart(sourceId, manifest, graphParts, force);
        if (part) parts.set(sourceId, part);
      } catch (err) {
        logDegradedRead('live-insights', `${slug}:${sourceId}`, err);
      }
    })
  );

  const assembled = assembleDashboard(slug, parts);
  if (!assembled) {
    throw new Error(`Live catalog data is currently unavailable for "${catalogEntry.title}".`);
  }
  const { missingParts } = assembled;
  const validateLinks = await loadLinkValidator();
  const insight = validateLinks(assembled.insight);
  return {
    releaseId: insight.releaseId ?? manifest?.releaseId ?? '',
    computedAt: new Date().toISOString(),
    source: missingParts.length === 0 ? 'live' : 'partial',
    insight,
    missingParts: missingParts.length > 0 ? missingParts : undefined,
    staleData: staleNotice(manifest),
  };
}

export async function getAllLiveInsights(
  allowForceRefresh = false
): Promise<LiveInsightsEnvelope> {
  const force = allowForceRefresh;
  const [manifest, parts] = await Promise.all([getLiveManifest(force), loadGraphParts()]);

  const fileBackedIds = [...CORE_INSIGHT_IDS, ...EXTENDED_LIVE_INSIGHT_IDS];
  for (let i = 0; i < fileBackedIds.length; i += 3) {
    await Promise.all(
      fileBackedIds.slice(i, i + 3).map(async (id) => {
        try {
          parts.set(id, await computeCachedSourceInsight(id, manifest, force));
        } catch (err) {
          logDegradedRead('live-insights', id, err);
        }
      })
    );
  }

  const validateLinks = await loadLinkValidator();
  const { insights, failedIds, incomplete } = assembleAllDashboards(parts, validateLinks);

  return {
    releaseId: manifest.releaseId,
    computedAt: new Date().toISOString(),
    source: failedIds.length === 0 && incomplete.length === 0 ? 'live' : 'partial',
    insights,
    failedIds: failedIds.length > 0 ? failedIds : undefined,
    incomplete: incomplete.length > 0 ? incomplete : undefined,
    staleData: staleNotice(manifest),
  };
}
