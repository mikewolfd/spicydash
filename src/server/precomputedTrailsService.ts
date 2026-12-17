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
import type {
  InlineTableEnrichmentContext,
  LiveTrailStatsSnapshot,
} from '../utils/precomputedTrails.ts';
import { getMultiCatalogData } from './multiCatalogGraphService.ts';

interface CachedBundle {
  releaseId: string;
  computedAtMs: number;
  bundle: PrecomputedTrailsBundle;
  enrichmentCtx: InlineTableEnrichmentContext;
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
    if (
      expectedReleaseId &&
      parsed.releaseId &&
      parsed.releaseId !== expectedReleaseId &&
      parsed.releaseShortId !== expectedReleaseId.slice(0, 12)
    ) {
      return null;
    }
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

  // Build lookup context for inline table enrichment
  const agencyAliasCountByCode = new Map<string, number>();
  const agencyNameByCode = new Map<string, string>();
  const aliasCountsByResource = new Map<string, number>();
  for (const al of data.agencyAliases) {
    aliasCountsByResource.set(
      al.fr_resource,
      (aliasCountsByResource.get(al.fr_resource) ?? 0) + 1
    );
  }
  for (const ag of data.agencies) {
    const aliasCount = Math.max(1, aliasCountsByResource.get(ag.resource_iri) ?? 0);
    if (ag.short_name) {
      agencyAliasCountByCode.set(ag.short_name.toUpperCase(), aliasCount);
      agencyNameByCode.set(ag.short_name.toUpperCase(), ag.name);
    }
    for (const code of ag.regulations_gov_codes ?? []) {
      agencyAliasCountByCode.set(code.toUpperCase(), aliasCount);
      agencyNameByCode.set(code.toUpperCase(), ag.name);
    }
  }

  const conflictCountByOrgLower = new Map<string, number>();
  const conflictDisplayByOrgLower = new Map<string, string>();
  for (const e of data.edges) {
    if (!e.conflict) continue;
    const label = e.objectKind.toLowerCase().includes('org')
      ? e.objectLabel
      : e.subjectLabel;
    if (!label) continue;
    const key = label.toLowerCase();
    conflictCountByOrgLower.set(key, (conflictCountByOrgLower.get(key) ?? 0) + 1);
    if (!conflictDisplayByOrgLower.has(key)) {
      conflictDisplayByOrgLower.set(key, label);
    }
  }

  const enrichmentCtx: InlineTableEnrichmentContext = {
    agencyAliasCountByCode,
    agencyNameByCode,
    conflictCountByOrgLower,
    committeeCount: data.congressionalCommittees.filter((c) => c.is_current).length,
  };

  // Prefer pre-built static DuckDB release bundle when it matches the active release
  const staticBundle = !forceRefresh ? tryReadStaticBundle(releaseId) : null;
  if (staticBundle) {
    return {
      releaseId,
      computedAtMs: Date.now(),
      bundle: staticBundle,
      enrichmentCtx,
    };
  }

  const topConflictOrgs = Array.from(conflictCountByOrgLower.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([key, count]) => ({
      name: conflictDisplayByOrgLower.get(key) ?? key,
      count,
    }));

  const topCommittees = data.congressionalCommittees
    .filter((c) => c.is_current && c.name)
    .slice(0, 4)
    .map((c) => ({
      name: c.name,
      chamber: c.chamber
        ? c.chamber.charAt(0).toUpperCase() + c.chamber.slice(1)
        : 'Congressional',
      code: c.system_code,
    }));

  const liveStats: LiveTrailStatsSnapshot = {
    agencyCount: data.agencies.length,
    committeeCount: data.congressionalCommittees.filter((c) => c.is_current).length,
    recordingCount: data.congressionalRecordingCount,
    channelCount: data.congressionalChannels.length,
    edgeCount: data.edges.length,
    conflictEdgeCount: data.edges.filter((e) => e.conflict).length,
    witnessDecisionCount: data.witnessDecisions.length,
    popularActCount: data.popularActs.length,
    identifierGrammarCount: data.identifierDefinitions.length,
    federationCatalogCount: fed?.catalogs.length,
    federationNodeCount: fed?.nodeCount,
    federationEdgeCount: fed?.edgeCount,
    federationBridgeCount: fed?.crossCatalogBridgeCount,
    topCommittees,
    topConflictOrgs,
  };

  const computedAt = new Date().toISOString();
  const trails = buildAllPrecomputedTrails(fed, liveStats, computedAt);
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
    enrichmentCtx,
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
  return attachTrailsAndEnrichInsight(
    insight,
    state.bundle.trails,
    state.enrichmentCtx
  );
}

export async function enrichInsightsWithPrecomputedTrails(
  insights: InsightDashboard[]
): Promise<InsightDashboard[]> {
  const state = await getCachedState(false);
  if (state.bundle.source === 'baseline') {
    return insights;
  }
  return insights.map((ins) =>
    attachTrailsAndEnrichInsight(ins, state.bundle.trails, state.enrichmentCtx)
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
