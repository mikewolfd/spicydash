import type { PrecomputedTrailsBundle } from '../types/catalog.ts';
import type { GraphEdgeRecord } from '../types/graph.ts';
import type { InsightDashboard } from '../types/entities.ts';
import {
  attachTrailsAndEnrichInsight,
  buildAllPrecomputedTrails,
  type TrailExampleIds,
} from '../utils/precomputedTrails.ts';
import { getMultiCatalogData } from './graph/graphStore.ts';
import { TtlCache } from '../utils/ttlCache.ts';

interface CachedBundle {
  releaseId: string;
  computedAtMs: number;
  bundle: PrecomputedTrailsBundle;
}

const BUNDLE_CACHE = new TtlCache<CachedBundle>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 1,
});

/** One organization and one person that have relationships in the loaded graph. */
function pickExampleIds(edges: GraphEdgeRecord[]): TrailExampleIds {
  return {
    orgId: edges.find((edge) => edge.subjectKind === 'organization')?.subjectId,
    personId: edges.find((edge) => edge.subjectKind === 'person')?.subjectId,
  };
}

async function computeReleaseBundle(forceRefresh = false): Promise<CachedBundle> {
  const data = await getMultiCatalogData(forceRefresh);
  const fed = data.federationGraph;
  const releaseId = fed?.releaseId ?? data.entitiesRelease ?? 'baseline';
  const releaseShortId = fed?.releaseShortId ?? releaseId.slice(0, 12);

  const computedAt = new Date().toISOString();
  const trails = buildAllPrecomputedTrails(fed, computedAt, pickExampleIds(data.edges))
    .filter((t) => t.source === 'live');
  const bundle: PrecomputedTrailsBundle = {
    releaseId,
    releaseShortId,
    computedAt,
    source: fed ? 'live' : 'baseline',
    graphUrl: fed?.graphUrl,
    routesSqlUrl: fed?.routesSqlUrl,
    trails,
  };

  return {
    releaseId,
    computedAtMs: Date.now(),
    bundle,
  };
}

async function getCachedState(forceRefresh = false): Promise<CachedBundle> {
  return BUNDLE_CACHE.getOrLoad(
    'trails-bundle',
    () => computeReleaseBundle(forceRefresh),
    forceRefresh
  );
}

export async function getPrecomputedTrailsBundle(
  forceRefresh = false
): Promise<PrecomputedTrailsBundle> {
  const state = await getCachedState(forceRefresh);
  if (state.bundle.source === 'baseline') {
    throw new Error(
      'Unable to resolve live federated trails from the public DDK catalog.'
    );
  }
  return state.bundle;
}

export async function enrichInsightWithPrecomputedTrails(
  insight: InsightDashboard
): Promise<InsightDashboard> {
  const state = await getCachedState(false);
  if (state.bundle.source === 'baseline') {
    return insight;
  }
  return attachTrailsAndEnrichInsight(insight, state.bundle.trails);
}

export async function enrichInsightsWithPrecomputedTrails(
  insights: InsightDashboard[]
): Promise<InsightDashboard[]> {
  const state = await getCachedState(false);
  if (state.bundle.source === 'baseline') {
    return insights;
  }
  return insights.map((ins) =>
    attachTrailsAndEnrichInsight(ins, state.bundle.trails)
  );
}
