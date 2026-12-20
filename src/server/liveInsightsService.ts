import { DashboardSources, withCardFigures } from './dashboardSources.ts';
import {
  assertAllowedCatalogUrl,
  getLiveManifest,
  readParquetTable,
  type CatalogManifestCache,
} from './manifestService.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { CORE_INSIGHT_IDS, DASHBOARD_DIRECTORY_30, DASHBOARD_DIRECTORY_BY_ID as BASE_BY_ID } from '../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../types/entities.ts';
import { getHydratedExpandedInsights } from './insights/expanded/registry.ts';
import { EXTENDED_LIVE_INSIGHT_IDS } from './insights/extended/extendedHelpers.ts';
import { buildExtendedLiveInsight } from './insights/extended/registry.ts';
import type { CoreInsightId, LiveBuildContext } from './insights/core/coreTypes.ts';
import { CORE_INSIGHT_REGISTRY } from './insights/core/registry.ts';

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

export function isValidInsightId(id: string): boolean {
  return BASE_BY_ID.has(id);
}

async function computeSingleInsight(
  insightId: string,
  manifest: CatalogManifestCache,
  sources: DashboardSources
): Promise<InsightDashboard> {
  const base = BASE_BY_ID.get(insightId);
  if (!base) {
    throw new Error(`Unknown insight ID: ${insightId}`);
  }
  const loader = CORE_INSIGHT_REGISTRY[insightId as CoreInsightId];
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

async function computeCachedLiveInsight(
  insightId: string,
  manifest: CatalogManifestCache,
  force: boolean
): Promise<InsightDashboard> {
  const base = BASE_BY_ID.get(insightId);
  if (!base) {
    throw new Error(`Unknown insight ID: ${insightId}`);
  }
  const requestKey = `${manifest.releaseId}:${insightId}`;
  return insightStore.getOrLoad(
    requestKey,
    async () => {
      const sources = new DashboardSources();
      const data = EXTENDED_LIVE_INSIGHT_IDS.has(insightId)
        ? await buildExtendedLiveInsight(base, manifest, sources)
        : await computeSingleInsight(insightId, manifest, sources);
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
}

export async function getLiveInsightById(
  insightId: string,
  allowForceRefresh = false
): Promise<{
  releaseId: string;
  computedAt: string;
  source: 'live';
  insight: InsightDashboard;
}> {
  const base = BASE_BY_ID.get(insightId);
  if (!base) throw new Error(`Unknown insight ID: ${insightId}`);

  const now = Date.now();
  const force =
    allowForceRefresh && now - lastManualRefreshAt >= REFRESH_COOLDOWN_MS;
  if (force) lastManualRefreshAt = now;

  // Multi-catalog graph insights (the 9 graph-hydrated dashboards)
  if (
    !CORE_INSIGHT_IDS.has(insightId) &&
    !EXTENDED_LIVE_INSIGHT_IDS.has(insightId)
  ) {
    const expanded = await getHydratedExpandedInsights();
    const found = expanded.find((item) => item.id === insightId);
    if (!found || found.dataSource !== 'live') {
      throw new Error(
        `Live catalog data is currently unavailable for "${base.title}".`
      );
    }
    return {
      releaseId: found.releaseId ?? '',
      computedAt: new Date().toISOString(),
      source: 'live',
      insight: found,
    };
  }

  const manifest = await getLiveManifest(force);
  const data = await computeCachedLiveInsight(insightId, manifest, force);
  return {
    releaseId: manifest.releaseId,
    computedAt: new Date().toISOString(),
    source: 'live',
    insight: data,
  };
}

export async function getAllLiveInsights(
  allowForceRefresh = false
): Promise<LiveInsightsEnvelope> {
  const now = Date.now();
  const force =
    allowForceRefresh && now - lastManualRefreshAt >= REFRESH_COOLDOWN_MS;
  if (force) lastManualRefreshAt = now;

  const [manifest, expandedGraphInsights] = await Promise.all([
    getLiveManifest(force),
    getHydratedExpandedInsights().catch(error => {
      console.warn('[live-insights] Cross-catalog dashboards unavailable', error);
      return [];
    }),
  ]);

  const liveGraphById = new Map<string, InsightDashboard>();
  for (const item of expandedGraphInsights) {
    if (item.dataSource === 'live' && !EXTENDED_LIVE_INSIGHT_IDS.has(item.id)) {
      liveGraphById.set(item.id, item);
    }
  }

  // Compute core 6 + extended 15 live Parquet insights in bounded batches of 3
  const parquetIds = [
    ...CORE_INSIGHT_IDS,
    ...Array.from(EXTENDED_LIVE_INSIGHT_IDS),
  ];

  const liveParquetById = new Map<string, InsightDashboard>();
  const failedIds: string[] = [];

  for (let i = 0; i < parquetIds.length; i += 3) {
    const batch = parquetIds.slice(i, i + 3);
    await Promise.all(
      batch.map(async (id) => {
        try {
          const data = await computeCachedLiveInsight(id, manifest, force);
          liveParquetById.set(id, data);
        } catch (err) {
          console.warn(`[live-insights] Live fetch failed for ${id}:`, err);
          failedIds.push(id);
        }
      })
    );
  }

  // Assemble all 30 insights in canonical order, including ONLY genuinely live results (zero static fallback!)
  const orderedLive: InsightDashboard[] = [];
  for (const base of DASHBOARD_DIRECTORY_30) {
    const fromParquet = liveParquetById.get(base.id);
    if (fromParquet) {
      orderedLive.push(fromParquet);
      continue;
    }
    const fromGraph = liveGraphById.get(base.id);
    if (fromGraph) {
      orderedLive.push(fromGraph);
      continue;
    }
    if (!failedIds.includes(base.id)) {
      failedIds.push(base.id);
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
    source: failedIds.length === 0 ? 'live' : 'partial',
    insights: orderedLive,
    failedIds: failedIds.length > 0 ? failedIds : undefined,
  };
}
