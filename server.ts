import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_22_ARCHETYPES } from './src/data/archetypeRegistry.ts';
import {
  getCatalogTablePreview,
  previewToCsv,
} from './src/server/catalogPreviewService.ts';
import {
  exportDashboardExplorerCsv,
  queryDashboardExplorer,
} from './src/server/explorers/explorerService.ts';
import {
  apiNotFoundHandler,
  asyncRoute,
  clampInt,
  clampStr,
  securityHeaders,
  sendCsvDownload,
  sendJsonCached,
} from './src/server/httpHelpers.ts';
import { logDegradedRead } from './src/server/logger.ts';
import { getLiveActivityFeed } from './src/server/activity/feedService.ts';
import {
  getAllLiveInsights,
  getLiveInsightById,
  isValidInsightId,
} from './src/server/liveInsightsService.ts';
import { getArchetypeDossier } from './src/server/dossiers/registry.ts';
import {
  getEntityRelationshipsPage,
  getGraphSummary,
  queryAtlasBridge,
  queryConflictTriangles,
  queryGraphNeighborhood,
  queryGraphPath,
  queryLifecycleTimeline,
  queryLivingLawLineage,
} from './src/server/graph/graphQueries.ts';
import {
  searchGraphNodes,
  searchMultiCatalog,
} from './src/server/graph/graphSearch.ts';
import {
  getCatalogStatuses,
  getFederationGraphPayload,
  getMultiCatalogData,
  queryFederationRoute,
} from './src/server/graph/graphStore.ts';
import {
  attachPrecomputedTrailsToDossier,
  enrichInsightsWithPrecomputedTrails,
  enrichInsightWithPrecomputedTrails,
  getPrecomputedTrailsBundle,
  getPrecomputedTrailsForContext,
} from './src/server/precomputedTrailsService.ts';
import { getLiveTopicBriefing } from './src/server/topicBriefingService.ts';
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
  app.use(securityHeaders);
  app.use(express.json({ limit: '64kb' }));

  app.get(
    '/api/activity',
    asyncRoute(
      {
        label: 'api/activity',
        fallbackMessage: 'Unable to reach the live federal activity feed.',
        retryable: true,
      },
      async (req, res) => {
        const payload = await getLiveActivityFeed(req.query.refresh === '1');
        sendJsonCached(res, payload, 300);
      }
    )
  );

  app.get(
    '/api/insights',
    asyncRoute(
      {
        label: 'api/insights',
        fallbackMessage: 'Unable to compute live insights from the DDK catalog.',
        retryable: true,
      },
      async (req, res) => {
        const envelope = await getAllLiveInsights(req.query.refresh === '1');
        let enriched = envelope.insights;
        try {
          enriched = await enrichInsightsWithPrecomputedTrails(envelope.insights);
        } catch (trailErr) {
          console.warn('[api/insights] trail enrichment skipped:', trailErr);
        }
        sendJsonCached(res, { ...envelope, insights: enriched }, 300);
      }
    )
  );

  app.get(
    '/api/insights/:id',
    asyncRoute(
      {
        label: 'api/insights/:id',
        fallbackMessage: 'Unable to compute this live dashboard from the DDK catalog.',
        retryable: true,
      },
      async (req, res) => {
        const id = clampStr(req.params.id, 100);
        if (!isValidInsightId(id)) {
          res.status(400).json({ error: 'Invalid insight dashboard ID' });
          return;
        }
        const payload = await getLiveInsightById(id, req.query.refresh === '1');
        let enriched = payload.insight;
        try {
          enriched = await enrichInsightWithPrecomputedTrails(payload.insight);
        } catch (trailErr) {
          console.warn(`[api/insights/${id}] trail enrichment skipped:`, trailErr);
        }
        sendJsonCached(res, { ...payload, insight: enriched }, 300);
      }
    )
  );

  app.get(
    '/api/insights/:id/explore',
    asyncRoute(
      {
        label: 'api/insights/:id/explore',
        fallbackMessage: 'Unable to query searchable records for this dashboard.',
        retryable: true,
      },
      async (req, res) => {
        const id = clampStr(req.params.id, 100);
        if (!isValidInsightId(id)) {
          res.status(400).json({ error: 'Invalid insight dashboard ID' });
          return;
        }
        const params = {
          insightId: id,
          query: clampStr(req.query.q, 120),
          filter: clampStr(req.query.filter, 120, 'all'),
          tab: req.query.tab ? clampStr(req.query.tab, 80) : undefined,
          sort: req.query.sort ? clampStr(req.query.sort, 80) : undefined,
          dir: (req.query.dir === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc',
          page: clampInt(req.query.page, 1, 100_000, 1),
          pageSize: clampInt(req.query.pageSize, 5, 100, 25),
        };
        if (req.query.format === 'csv') {
          const csvResult = await exportDashboardExplorerCsv(params);
          sendCsvDownload(res, csvResult.filename, csvResult.csv, 120);
          return;
        }
        const payload = await queryDashboardExplorer(params);
        sendJsonCached(res, payload, 120);
      }
    )
  );

  app.get(
    '/api/topics/:id',
    asyncRoute(
      {
        label: 'api/topics/:id',
        fallbackMessage: 'Unable to build live topic briefing.',
        retryable: true,
      },
      async (req, res) => {
        const topicId = clampStr(req.params.id, 60);
        const payload = await getLiveTopicBriefing(topicId);
        if (!payload) {
          res.status(404).json({ error: 'Unknown topic briefing ID' });
          return;
        }
        sendJsonCached(res, payload, 300);
      }
    )
  );

  app.get(
    '/api/catalog/preview',
    asyncRoute(
      {
        label: 'api/catalog/preview',
        status: 404,
        fallbackMessage: 'Unable to preview requested catalog table.',
      },
      async (req, res) => {
        const tableName = clampStr(req.query.table, 120).trim();
        if (!tableName) {
          res.status(400).json({ error: 'Missing required table query parameter' });
          return;
        }
        const limit = clampInt(req.query.limit, 5, 50, 20);
        const preview = await getCatalogTablePreview(tableName, limit);
        if (req.query.format === 'csv') {
          const csv = previewToCsv(preview);
          const safeName = tableName.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase();
          sendCsvDownload(res, `civicledger-${safeName}-sample.csv`, csv);
          return;
        }
        sendJsonCached(res, preview, 300);
      }
    )
  );

  app.get(
    '/api/trails',
    asyncRoute(
      {
        label: 'api/trails',
        fallbackMessage: 'Unable to load live precomputed trails.',
        retryable: true,
      },
      async (req, res) => {
        const archetypeRaw = req.query.archetype
          ? clampStr(req.query.archetype, 60)
          : undefined;
        const archetype =
          archetypeRaw && VALID_ARCHETYPES.has(archetypeRaw)
            ? (archetypeRaw as EntityArchetypeId)
            : undefined;
        const payload = await getPrecomputedTrailsForContext({
          insightId: req.query.insightId ? clampStr(req.query.insightId, 80) : undefined,
          archetype,
          recordTemplate: req.query.template
            ? (clampStr(req.query.template, 40) as EntityTemplate)
            : undefined,
          limit: req.query.limit ? clampInt(req.query.limit, 1, 12, 2) : undefined,
        });
        sendJsonCached(res, payload, 300);
      }
    )
  );

  app.get(
    '/api/catalogs/status',
    asyncRoute(
      {
        label: 'api/catalogs/status',
        status: 500,
        fallbackMessage: 'Unable to load catalog status',
        exposeError: false,
      },
      async (_req, res) => {
        const catalogs = await getCatalogStatuses();
        sendJsonCached(res, { catalogs }, 300);
      }
    )
  );

  app.get(
    '/api/search',
    asyncRoute(
      {
        label: 'api/search',
        fallbackMessage: 'Unable to execute live multi-catalog search.',
        retryable: true,
        exposeError: false,
      },
      async (req, res) => {
        const payload = await searchMultiCatalog(clampStr(req.query.q, 120));
        sendJsonCached(res, payload, 60);
      }
    )
  );

  app.get(
    '/api/entities/:archetype/:key',
    asyncRoute(
      {
        label: 'api/entities/:archetype/:key',
        fallbackMessage: 'Unable to load this live entity dossier from the DDK catalog.',
        retryable: true,
        exposeError: false,
      },
      async (req, res) => {
        const archetype = clampStr(req.params.archetype, 60);
        if (!VALID_ARCHETYPES.has(archetype)) {
          res.status(400).json({ error: 'Invalid entity archetype' });
          return;
        }
        const key = clampStr(req.params.key, 1024);
        const rollup: RollupMode = req.query.rollup === 'legal' ? 'legal' : 'parent';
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
        sendJsonCached(res, enrichedDossier, 120);
      }
    )
  );

  app.get(
    '/api/entities/:archetype/:key/relationships',
    asyncRoute(
      {
        label: 'api/entities/:archetype/:key/relationships',
        fallbackMessage: 'Unable to load paginated entity relationships.',
        retryable: true,
        exposeError: false,
      },
      async (req, res) => {
        const archetype = clampStr(req.params.archetype, 60);
        if (!VALID_ARCHETYPES.has(archetype)) {
          res.status(400).json({ error: 'Invalid entity archetype' });
          return;
        }
        const payload = await getEntityRelationshipsPage({
          archetype: archetype as EntityArchetypeId,
          key: clampStr(req.params.key, 1024),
          q: clampStr(req.query.q, 120),
          role: clampStr(req.query.role, 80, 'all'),
          page: clampInt(req.query.page, 1, 100_000, 1),
          pageSize: clampInt(req.query.pageSize, 5, 100, 25),
        });
        sendJsonCached(res, payload, 120);
      }
    )
  );

  app.get(
    '/api/graph/summary',
    asyncRoute(
      {
        label: 'api/graph/summary',
        status: 500,
        fallbackMessage: 'Unable to load graph summary',
        exposeError: false,
      },
      async (_req, res) => {
        sendJsonCached(res, await getGraphSummary(), 300);
      }
    )
  );

  app.get(
    '/api/graph/nodes',
    asyncRoute(
      {
        label: 'api/graph/nodes',
        status: 500,
        fallbackMessage: 'Unable to search indexed graph nodes',
        exposeError: false,
      },
      async (req, res) => {
        const nodes = await searchGraphNodes(
          clampStr(req.query.q, 120),
          clampInt(req.query.limit, 1, 20, 10)
        );
        sendJsonCached(res, { nodes }, 120);
      }
    )
  );

  app.get(
    '/api/graph/path',
    asyncRoute(
      {
        label: 'api/graph/path',
        status: 500,
        fallbackMessage: 'Unable to compute shortest path',
        exposeError: false,
      },
      async (req, res) => {
        const result = await queryGraphPath(
          clampStr(req.query.from, 120),
          clampStr(req.query.to, 120),
          clampInt(req.query.maxHops, 1, 4, 4)
        );
        res.json(result);
      }
    )
  );

  app.get(
    '/api/graph/neighborhood',
    asyncRoute(
      {
        label: 'api/graph/neighborhood',
        status: 500,
        fallbackMessage: 'Unable to analyze entity network',
        exposeError: false,
      },
      async (req, res) => {
        const result = await queryGraphNeighborhood(
          clampStr(req.query.key, 160),
          clampInt(req.query.maxLinks, 4, 20, 12),
          clampInt(req.query.maxKeystones, 3, 8, 6)
        );
        sendJsonCached(res, result, 180);
      }
    )
  );

  app.get(
    '/api/graph/conflicts',
    asyncRoute(
      {
        label: 'api/graph/conflicts',
        status: 500,
        fallbackMessage: 'Unable to load conflict triangles',
        exposeError: false,
      },
      async (req, res) => {
        const result = await queryConflictTriangles(
          clampStr(req.query.kind, 40, 'all'),
          clampInt(req.query.limit, 1, 80, 40)
        );
        sendJsonCached(res, result, 180);
      }
    )
  );

  app.get(
    '/api/graph/lineage',
    asyncRoute(
      {
        label: 'api/graph/lineage',
        status: 500,
        fallbackMessage: 'Unable to load statutory lineage',
        exposeError: false,
      },
      async (req, res) => {
        const result = await queryLivingLawLineage(
          clampStr(req.query.q, 100),
          clampInt(req.query.limit, 1, 60, 30)
        );
        sendJsonCached(res, result, 180);
      }
    )
  );

  app.get(
    '/api/graph/atlas',
    asyncRoute(
      {
        label: 'api/graph/atlas',
        status: 500,
        fallbackMessage: 'Unable to query Vocabulary Atlas',
        exposeError: false,
      },
      async (req, res) => {
        const result = await queryAtlasBridge(
          clampStr(req.query.q, 100),
          clampStr(req.query.scheme, 120, 'all'),
          clampInt(req.query.limit, 1, 50, 24)
        );
        sendJsonCached(res, result, 180);
      }
    )
  );

  app.get(
    '/api/graph/lifecycle',
    asyncRoute(
      {
        label: 'api/graph/lifecycle',
        status: 500,
        fallbackMessage: 'Unable to load lifecycle timeline',
        exposeError: false,
      },
      async (req, res) => {
        const scope = req.query.scope;
        const result = await queryLifecycleTimeline(
          clampStr(req.query.q, 100),
          clampInt(req.query.limit, 1, 80, 35),
          scope === 'agencies' || scope === 'entities' ? scope : 'all'
        );
        sendJsonCached(res, result, 180);
      }
    )
  );

  app.get(
    '/api/federation/graph',
    asyncRoute(
      {
        label: 'api/federation/graph',
        status: 500,
        fallbackMessage: 'Unable to load federated catalog graph',
        exposeError: false,
      },
      async (_req, res) => {
        const graph = await getFederationGraphPayload();
        if (!graph) {
          res.status(503).json({ error: 'Federated catalog graph unavailable' });
          return;
        }
        sendJsonCached(res, graph, 300);
      }
    )
  );

  app.get(
    '/api/federation/route',
    asyncRoute(
      {
        label: 'api/federation/route',
        status: 500,
        fallbackMessage: 'Unable to compute federated route',
        exposeError: false,
      },
      async (req, res) => {
        const from = clampStr(req.query.from, 140);
        const to = clampStr(req.query.to, 140);
        const maxHops = clampInt(req.query.maxHops, 1, 8, 6);
        if (!from || !to) {
          res.status(400).json({
            error: 'Both "from" and "to" dataset parameters are required',
          });
          return;
        }
        const route = await queryFederationRoute(from, to, maxHops);
        sendJsonCached(res, route, 300);
      }
    )
  );

  // Any unmatched /api/* path must return a JSON 404 instead of falling through to the HTML SPA shell.
  app.use('/api', apiNotFoundHandler);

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
        await getLiveActivityFeed(false).catch((err) => logDegradedRead('server.prewarm', 'liveActivity', err));
        await getAllLiveInsights(false).catch((err) => logDegradedRead('server.prewarm', 'liveInsights', err));
      } catch (err) {
        logDegradedRead('server.prewarm', 'coldBoot', err);
      }
    }, 250);
  });
}

startServer();
