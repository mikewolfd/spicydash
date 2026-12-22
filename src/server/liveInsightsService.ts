import { DashboardSources, withCardFigures } from './dashboardSources.ts';
import {
  assertAllowedCatalogUrl,
  getLiveManifest,
  readParquetTable,
  type CatalogManifestCache,
} from './manifestService.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import {
  DASHBOARD_CATALOG_26,
  DASHBOARD_CATALOG_BY_SLUG,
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
import type { MultiCatalogDataCache } from './graph/graphTypes.ts';
import { validateInsightDestinations } from './dossiers/linkValidator.ts';
import { logDegradedRead, warnEmpty, warnNull } from './logger.ts';

const CACHE_TTL_MS = 15 * 60 * 1000;
const REFRESH_COOLDOWN_MS = 30 * 1000;

export { assertAllowedCatalogUrl, getLiveManifest, type CatalogManifestCache };

export interface LiveInsightsEnvelope {
  releaseId: string;
  computedAt: string;
  source: 'live' | 'partial';
  insights: InsightDashboard[];
  failedIds?: string[];
}

const insightStore = new TtlCache<InsightDashboard>({
  ttlMs: CACHE_TTL_MS,
  maxEntries: 64,
});
let lastManualRefreshAt = 0;

/** Only the 26 canonical dashboard slugs are valid (greenfield — no legacy IDs). */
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
    read: <T>(table: string, columns: string[]) => {
      sources.add(
        table,
        'All ' +
          manifest.tableRowCounts[table].toLocaleString('en-US') +
          ' rows available for analysis'
      );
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
  const insight = await insightStore.getOrLoad(
    requestKey,
    async () => {
      const sources = new DashboardSources();
      const data = EXTENDED_LIVE_INSIGHT_IDS.has(sourceId)
        ? await buildExtendedLiveInsight(base, manifest, sources)
        : await computeSingleInsight(sourceId, manifest, sources);
      return withCardFigures({
        ...data,
        ddkTables: sources.describe(data),
        releaseId: manifest.releaseId,
        title: base.title,
        kicker: base.kicker,
      });
    },
    force
  );
  // The next request tries a failed source again, so only a full result is kept.
  if (insight.missingSources) insightStore.delete(requestKey);
  return insight;
}

/** Returns null when the sources this dashboard cannot do without are absent. */
function assembleDashboard(
  slug: string,
  parts: ReadonlyMap<string, InsightDashboard>,
  graphData: MultiCatalogDataCache | null
): InsightDashboard | null {
  const entry = DASHBOARD_CATALOG_BY_SLUG.get(slug);
  const base = entry && BASE_BY_ID.get(entry.primaryLegacyId);
  if (!base) throw new Error(`Missing directory seed for "${slug}"`);
  const merged = buildCanonicalDashboardFromParts(slug, base, parts);
  if (!merged) return null;
  const cardReady = withCardFigures(merged);
  return graphData ? validateInsightDestinations(graphData, cardReady) : cardReady;
}

async function resolveSourcePart(
  sourceId: string,
  manifest: CatalogManifestCache | null,
  expandedById: ReadonlyMap<string, InsightDashboard>,
  force: boolean
): Promise<InsightDashboard | null> {
  if (!CORE_INSIGHT_IDS.has(sourceId) && !EXTENDED_LIVE_INSIGHT_IDS.has(sourceId)) {
    return expandedById.get(sourceId) ?? null;
  }
  if (!manifest) return null;
  return computeCachedSourceInsight(sourceId, manifest, force);
}

export async function getLiveInsightById(
  slug: string,
  allowForceRefresh = false
): Promise<{
  releaseId: string;
  computedAt: string;
  source: 'live' | 'partial';
  insight: InsightDashboard;
}> {
  const catalogEntry = DASHBOARD_CATALOG_BY_SLUG.get(slug);
  if (!catalogEntry) throw new Error(`Unknown dashboard slug: ${slug}`);

  const now = Date.now();
  const force = allowForceRefresh && now - lastManualRefreshAt >= REFRESH_COOLDOWN_MS;
  if (force) lastManualRefreshAt = now;

  const requiredIds = getRequiredLegacyIdsForSlug(slug);
  const needsGraph = requiredIds.some(
    (id) => !CORE_INSIGHT_IDS.has(id) && !EXTENDED_LIVE_INSIGHT_IDS.has(id)
  );
  const needsParquet = requiredIds.some(
    (id) => CORE_INSIGHT_IDS.has(id) || EXTENDED_LIVE_INSIGHT_IDS.has(id)
  );

  const [manifest, expandedList] = await Promise.all([
    needsParquet ? getLiveManifest(force).catch(warnNull('live-insights', 'manifest')) : null,
    needsGraph
      ? getHydratedExpandedInsights().catch(warnEmpty('live-insights', 'graph_dashboards'))
      : [],
  ]);
  const expandedById = new Map<string, InsightDashboard>();
  for (const item of expandedList) {
    if (item.dataSource === 'live') expandedById.set(item.id, item);
  }

  const loadedParts = new Map<string, InsightDashboard>();
  await Promise.all(
    requiredIds.map(async (sourceId) => {
      try {
        const part = await resolveSourcePart(sourceId, manifest, expandedById, force);
        if (part) loadedParts.set(sourceId, part);
      } catch (err) {
        logDegradedRead('live-insights', sourceId, err);
      }
    })
  );

  const graphData = await getMultiCatalogData().catch(
    warnNull('live-insights', 'link_validator_graph')
  );
  const insight = assembleDashboard(slug, loadedParts, graphData);
  if (!insight) {
    throw new Error(`Live catalog data is currently unavailable for "${catalogEntry.title}".`);
  }
  return {
    releaseId: insight.releaseId ?? manifest?.releaseId ?? '',
    computedAt: new Date().toISOString(),
    source: insight.missingSources ? 'partial' : 'live',
    insight,
  };
}

export async function getAllLiveInsights(
  allowForceRefresh = false
): Promise<LiveInsightsEnvelope> {
  const now = Date.now();
  const force = allowForceRefresh && now - lastManualRefreshAt >= REFRESH_COOLDOWN_MS;
  if (force) lastManualRefreshAt = now;

  const [manifest, expandedGraphInsights] = await Promise.all([
    getLiveManifest(force),
    getHydratedExpandedInsights().catch(warnEmpty('live-insights', 'graph_dashboards')),
  ]);

  const partsMap = new Map<string, InsightDashboard>();
  for (const item of expandedGraphInsights) {
    if (item.dataSource === 'live' && !EXTENDED_LIVE_INSIGHT_IDS.has(item.id)) {
      partsMap.set(item.id, item);
    }
  }

  const parquetIds = [...CORE_INSIGHT_IDS, ...Array.from(EXTENDED_LIVE_INSIGHT_IDS)];
  for (let i = 0; i < parquetIds.length; i += 3) {
    const batch = parquetIds.slice(i, i + 3);
    await Promise.all(
      batch.map(async (id) => {
        try {
          const data = await computeCachedSourceInsight(id, manifest, force);
          partsMap.set(id, data);
        } catch (err) {
          logDegradedRead('live-insights', id, err);
        }
      })
    );
  }

  const orderedLive: InsightDashboard[] = [];
  const failedIds: string[] = [];
  const graphData = await getMultiCatalogData().catch(
    warnNull('live-insights', 'link_validator_graph')
  );
  for (const { slug } of DASHBOARD_CATALOG_26) {
    try {
      const dashboard = assembleDashboard(slug, partsMap, graphData);
      if (dashboard) orderedLive.push(dashboard);
      else failedIds.push(slug);
    } catch (err) {
      logDegradedRead('live-insights', slug, err);
      failedIds.push(slug);
    }
  }

  if (orderedLive.length === 0) {
    throw new Error(
      'Unable to reach the public DDK catalog to compute live insight dashboards.'
    );
  }

  return {
    releaseId: manifest.releaseId,
    computedAt: new Date().toISOString(),
    source:
      failedIds.length > 0 || orderedLive.some((d) => d.missingSources) ? 'partial' : 'live',
    insights: orderedLive,
    failedIds: failedIds.length > 0 ? failedIds : undefined,
  };
}
