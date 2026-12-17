import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_22_ARCHETYPES } from './src/data/archetypeRegistry.ts';
import { getLiveActivityFeed } from './src/server/liveActivityService.ts';
import {
  getAllLiveInsights,
  getLiveInsightById,
  isValidInsightId,
} from './src/server/liveInsightsService.ts';
import {
  getArchetypeDossier,
  getCatalogStatuses,
  getFederationGraphPayload,
  getGraphSummary,
  getMultiCatalogData,
  queryAtlasBridge,
  queryConflictTriangles,
  queryFederationRoute,
  queryGraphPath,
  queryLifecycleTimeline,
  queryLivingLawLineage,
  searchGraphNodes,
  searchMultiCatalog,
} from './src/server/multiCatalogGraphService.ts';
import {
  attachPrecomputedTrailsToDossier,
  enrichInsightsWithPrecomputedTrails,
  enrichInsightWithPrecomputedTrails,
  getPrecomputedTrailsBundle,
  getPrecomputedTrailsForContext,
} from './src/server/precomputedTrailsService.ts';
import type {
  EntityArchetypeId,
  EntityTemplate,
  RollupMode,
} from './src/types/civic.ts';

const VALID_ARCHETYPES = new Set<string>(ALL_22_ARCHETYPES.map((a) => a.id));

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/activity', async (req, res) => {
    try {
      const force = req.query.refresh === '1';
      const payload = await getLiveActivityFeed(force);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(payload);
    } catch (err) {
      console.error('[api/activity] live feed unavailable:', err);
      res.status(503).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to reach the live federal activity feed.',
        retryable: true,
      });
    }
  });

  app.get('/api/insights', async (req, res) => {
    try {
      const force = req.query.refresh === '1';
      const envelope = await getAllLiveInsights(force);
      let enriched = envelope.insights;
      try {
        enriched = await enrichInsightsWithPrecomputedTrails(envelope.insights);
      } catch (trailErr) {
        console.warn('[api/insights] trail enrichment skipped:', trailErr);
      }
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ ...envelope, insights: enriched });
    } catch (err) {
      console.error('[api/insights] live insights unavailable:', err);
      res.status(503).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to compute live insights from the DDK catalog.',
        retryable: true,
      });
    }
  });

  app.get('/api/insights/:id', async (req, res) => {
    const id = String(req.params.id ?? '');
    if (!isValidInsightId(id)) {
      res.status(400).json({ error: 'Invalid insight dashboard ID' });
      return;
    }
    try {
      const force = req.query.refresh === '1';
      const payload = await getLiveInsightById(id, force);
      let enriched = payload.insight;
      try {
        enriched = await enrichInsightWithPrecomputedTrails(payload.insight);
      } catch (trailErr) {
        console.warn(`[api/insights/${id}] trail enrichment skipped:`, trailErr);
      }
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ ...payload, insight: enriched });
    } catch (err) {
      console.error(`[api/insights/${id}] live insight unavailable:`, err);
      res.status(503).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to compute this live dashboard from the DDK catalog.',
        retryable: true,
      });
    }
  });

  app.get('/api/trails', async (req, res) => {
    try {
      const insightId = req.query.insightId
        ? String(req.query.insightId).slice(0, 80)
        : undefined;
      const archetypeRaw = req.query.archetype
        ? String(req.query.archetype).slice(0, 60)
        : undefined;
      const archetype =
        archetypeRaw && VALID_ARCHETYPES.has(archetypeRaw)
          ? (archetypeRaw as EntityArchetypeId)
          : undefined;
      const recordTemplate = req.query.template
        ? (String(req.query.template).slice(0, 40) as EntityTemplate)
        : undefined;
      const limit = req.query.limit
        ? Math.max(1, Math.min(12, Number(req.query.limit) || 2))
        : undefined;

      const payload = await getPrecomputedTrailsForContext({
        insightId,
        archetype,
        recordTemplate,
        limit,
      });
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(payload);
    } catch (err) {
      console.error('[api/trails] error:', err);
      res.status(503).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to load live precomputed trails.',
        retryable: true,
      });
    }
  });

  app.get('/api/catalogs/status', async (_req, res) => {
    try {
      const catalogs = await getCatalogStatuses();
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ catalogs });
    } catch (err) {
      console.error('[api/catalogs/status] error:', err);
      res.status(500).json({ error: 'Unable to load catalog status' });
    }
  });

  app.get('/api/search', async (req, res) => {
    try {
      const q = String(req.query.q ?? '').slice(0, 120);
      const payload = await searchMultiCatalog(q);
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(payload);
    } catch (err) {
      console.error('[api/search] error:', err);
      res.status(503).json({
        error: 'Unable to execute live multi-catalog search.',
        retryable: true,
      });
    }
  });

  app.get('/api/entities/:archetype/:key', async (req, res) => {
    const archetype = String(req.params.archetype ?? '');
    if (!VALID_ARCHETYPES.has(archetype)) {
      res.status(400).json({ error: 'Invalid entity archetype' });
      return;
    }
    const key = String(req.params.key ?? '').slice(0, 1024);
    const rollup: RollupMode = req.query.rollup === 'legal' ? 'legal' : 'parent';
    try {
      const dossier = await getArchetypeDossier(
        archetype as EntityArchetypeId,
        key,
        rollup
      );
      let enrichedDossier = dossier;
      try {
        enrichedDossier = await attachPrecomputedTrailsToDossier(dossier);
      } catch (trailErr) {
        console.warn(`[api/entities/${archetype}] trail enrichment skipped:`, trailErr);
      }
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json(enrichedDossier);
    } catch (err) {
      console.error(`[api/entities/${archetype}] error:`, err);
      res.status(503).json({
        error: 'Unable to load this live entity dossier from the DDK catalog.',
        retryable: true,
      });
    }
  });

  app.get('/api/graph/summary', async (_req, res) => {
    try {
      const summary = await getGraphSummary();
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(summary);
    } catch (err) {
      console.error('[api/graph/summary] error:', err);
      res.status(500).json({ error: 'Unable to load graph summary' });
    }
  });

  app.get('/api/graph/nodes', async (req, res) => {
    try {
      const q = String(req.query.q ?? '').slice(0, 120);
      const limit = Math.max(1, Math.min(20, Number(req.query.limit) || 10));
      const nodes = await searchGraphNodes(q, limit);
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json({ nodes });
    } catch (err) {
      console.error('[api/graph/nodes] error:', err);
      res.status(500).json({ error: 'Unable to search indexed graph nodes' });
    }
  });

  app.get('/api/graph/path', async (req, res) => {
    try {
      const from = String(req.query.from ?? '').slice(0, 120);
      const to = String(req.query.to ?? '').slice(0, 120);
      const maxHops = Math.max(1, Math.min(4, Number(req.query.maxHops) || 4));
      const result = await queryGraphPath(from, to, maxHops);
      res.json(result);
    } catch (err) {
      console.error('[api/graph/path] error:', err);
      res.status(500).json({ error: 'Unable to compute shortest path' });
    }
  });

  app.get('/api/graph/conflicts', async (req, res) => {
    try {
      const kind = String(req.query.kind ?? 'all').slice(0, 40);
      const limit = Math.max(1, Math.min(80, Number(req.query.limit) || 40));
      const result = await queryConflictTriangles(kind, limit);
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json(result);
    } catch (err) {
      console.error('[api/graph/conflicts] error:', err);
      res.status(500).json({ error: 'Unable to load conflict triangles' });
    }
  });

  app.get('/api/graph/lineage', async (req, res) => {
    try {
      const q = String(req.query.q ?? '').slice(0, 100);
      const limit = Math.max(1, Math.min(60, Number(req.query.limit) || 30));
      const result = await queryLivingLawLineage(q, limit);
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json(result);
    } catch (err) {
      console.error('[api/graph/lineage] error:', err);
      res.status(500).json({ error: 'Unable to load statutory lineage' });
    }
  });

  app.get('/api/graph/atlas', async (req, res) => {
    try {
      const q = String(req.query.q ?? '').slice(0, 100);
      const scheme = String(req.query.scheme ?? 'all').slice(0, 120);
      const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 24));
      const result = await queryAtlasBridge(q, scheme, limit);
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json(result);
    } catch (err) {
      console.error('[api/graph/atlas] error:', err);
      res.status(500).json({ error: 'Unable to query Vocabulary Atlas' });
    }
  });

  app.get('/api/graph/lifecycle', async (req, res) => {
    try {
      const q = String(req.query.q ?? '').slice(0, 100);
      const limit = Math.max(1, Math.min(80, Number(req.query.limit) || 35));
      const scope = req.query.scope;
      const result = await queryLifecycleTimeline(q, limit, scope === 'agencies' || scope === 'entities' ? scope : 'all');
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json(result);
    } catch (err) {
      console.error('[api/graph/lifecycle] error:', err);
      res.status(500).json({ error: 'Unable to load lifecycle timeline' });
    }
  });

  app.get('/api/federation/graph', async (_req, res) => {
    try {
      const graph = await getFederationGraphPayload();
      if (!graph) {
        res.status(503).json({ error: 'Federated catalog graph unavailable' });
        return;
      }
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(graph);
    } catch (err) {
      console.error('[api/federation/graph] error:', err);
      res.status(500).json({ error: 'Unable to load federated catalog graph' });
    }
  });

  app.get('/api/federation/route', async (req, res) => {
    try {
      const from = String(req.query.from ?? '').slice(0, 140);
      const to = String(req.query.to ?? '').slice(0, 140);
      const maxHops = Math.max(1, Math.min(8, Number(req.query.maxHops) || 6));
      if (!from || !to) {
        res.status(400).json({ error: 'Both "from" and "to" dataset parameters are required' });
        return;
      }
      const route = await queryFederationRoute(from, to, maxHops);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(route);
    } catch (err) {
      console.error('[api/federation/route] error:', err);
      res.status(500).json({ error: 'Unable to compute federated route' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const HOST = process.env.HOST || '0.0.0.0';

  app.listen(PORT, HOST, () => {
    console.log(`CivicLedger server listening on http://${HOST}:${PORT}`);
    // Pre-warm multi-catalog graph spine, trails, activity feed, and live insights in staggered stages
    // to avoid saturating egress proxy connections on cold boot.
    setTimeout(async () => {
      try {
        await Promise.allSettled([
          getPrecomputedTrailsBundle(false),
          getMultiCatalogData(false),
        ]);
        await getLiveActivityFeed(false).catch(() => {});
        await getAllLiveInsights(false).catch(() => {});
      } catch {
        // Individual endpoints handle live retries on demand
      }
    }, 250);
  });
}

startServer();
