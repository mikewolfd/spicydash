import fs from 'node:fs';
import path from 'node:path';
import type {
  EntityArchetypeId,
  EntityTemplate,
  InsightDashboard,
  LiveArchetypeDossier,
  PrecomputedTrail,
  PrecomputedTrailsBundle,
} from '../types/civic.ts';
import {
  attachTrailsAndEnrichInsight,
  buildAllPrecomputedTrails,
  getTrailsForContext,
} from '../utils/precomputedTrails.ts';
import { getMultiCatalogData } from './multiCatalogGraphService.ts';

interface CachedBundle {
  releaseId: string;
  computedAtMs: number;
  bundle: PrecomputedTrailsBundle;
}

const STATIC_BUNDLE_PATH = path.resolve(
  process.cwd(),
  'data',
  'precomputed-trails.json'
);
const CACHE_TTL_MS = 15 * 60 * 1000;

let cached: CachedBundle | null = null;
let inFlight: Promise<CachedBundle> | null = null;

function tryReadStaticBundle(
  expectedReleaseId?: string
): PrecomputedTrailsBundle | null {
  try {
    if (!fs.existsSync(STATIC_BUNDLE_PATH)) return null;
    const raw = fs.readFileSync(STATIC_BUNDLE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as PrecomputedTrailsBundle;
    if (!parsed || !Array.isArray(parsed.trails) || parsed.trails.length === 0) {
      return null;
    }
    // Bundles with hand-entered examples or guessed routes predate source-based metrics.
    if (!expectedReleaseId || parsed.releaseId !== expectedReleaseId ||
        parsed.trails.some(t => !t.hops.length || t.topMatches.length > 0)) return null;
    return {
      ...parsed,
      source: 'bundle',
      trails: parsed.trails.map((t) => ({ ...t, source: 'bundle' })),
    };
  } catch {
    return null;
  }
}

async function computeReleaseBundle(forceRefresh = false): Promise<CachedBundle> {
  const data = await getMultiCatalogData(forceRefresh);
  const fed = data.federationGraph;
  const releaseId = fed?.releaseId ?? data.entitiesRelease ?? 'baseline';
  const releaseShortId = fed?.releaseShortId ?? releaseId.slice(0, 12);

  // Prefer pre-built static DuckDB release bundle when it matches the active release
  const staticBundle = !forceRefresh ? tryReadStaticBundle(releaseId) : null;
  if (staticBundle) {
    return {
      releaseId,
      computedAtMs: Date.now(),
      bundle: staticBundle,
    };
  }

  const computedAt = new Date().toISOString();
  const trails = buildAllPrecomputedTrails(fed, computedAt).filter(t => t.source === 'live');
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
  const now = Date.now();
  if (!forceRefresh && cached && now - cached.computedAtMs < CACHE_TTL_MS) {
    return cached;
  }
  if (!inFlight) {
    inFlight = computeReleaseBundle(forceRefresh)
      .then((res) => {
        cached = res;
        return res;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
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

export async function getPrecomputedTrailsForContext(ctx: {
  insightId?: string;
  archetype?: EntityArchetypeId;
  recordTemplate?: EntityTemplate;
  limit?: number;
}): Promise<{
  releaseId: string;
  releaseShortId: string;
  source: 'live' | 'bundle' | 'baseline';
  graphUrl?: string;
  routesSqlUrl?: string;
  trails: PrecomputedTrail[];
}> {
  const bundle = await getPrecomputedTrailsBundle(false);
  const trails =
    ctx.insightId || ctx.archetype || ctx.recordTemplate
      ? getTrailsForContext(bundle.trails, ctx)
      : bundle.trails;

  return {
    releaseId: bundle.releaseId,
    releaseShortId: bundle.releaseShortId,
    source: bundle.source,
    graphUrl: bundle.graphUrl,
    routesSqlUrl: bundle.routesSqlUrl,
    trails,
  };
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

export async function attachPrecomputedTrailsToDossier(
  dossier: LiveArchetypeDossier
): Promise<LiveArchetypeDossier> {
  if (dossier.archetype === 'executive-order') {
    return {
      ...dossier,
      precomputedTrails: [],
    };
  }
  const state = await getCachedState(false);
  if (state.bundle.source === 'baseline') {
    return dossier;
  }
  const trails = getTrailsForContext(state.bundle.trails, {
    archetype: dossier.archetype,
    limit: 2,
  });
  return {
    ...dossier,
    precomputedTrails: trails,
  };
}
