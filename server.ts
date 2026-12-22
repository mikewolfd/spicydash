import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLiveActivityFeed } from './src/server/activity/feedService.ts';
import { compressResponses } from './src/server/compression.ts';
import { getAgencyActivitySlices } from './src/server/graph/agencyActivitySlices.ts';
import { getCandidateRaces } from './src/server/graph/candidateRaces.ts';
import { getMultiCatalogData } from './src/server/graph/graphStore.ts';
import {
  apiNotFoundHandler,
  securityHeaders,
} from './src/server/httpHelpers.ts';
import { getAllLiveInsights } from './src/server/liveInsightsService.ts';
import { logUnhandledRejections } from './src/server/logger.ts';
import { getLiveManifest } from './src/server/manifestService.ts';
import { getPrecomputedTrailsBundle } from './src/server/precomputedTrailsService.ts';
import { registerCatalogRoutes } from './src/server/routes/catalogRoutes.ts';
import { registerEntityRoutes } from './src/server/routes/entityRoutes.ts';
import { registerGraphRoutes } from './src/server/routes/graphRoutes.ts';
import { registerInsightRoutes } from './src/server/routes/insightRoutes.ts';
import { resolveServerMode } from './src/server/serverMode.ts';
import { createStartupPreload } from './src/server/startupPreload.ts';
import { registerStaticSite } from './src/server/staticSite.ts';

const DIST_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const PRELOAD_RETRY_MS = 60 * 1000;
const startedAt = Date.now();

const preload = createStartupPreload([
  { name: 'manifest', run: () => getLiveManifest(false), required: true },
  { name: 'multiCatalogGraph', run: () => getMultiCatalogData(false) },
  { name: 'precomputedTrails', run: () => getPrecomputedTrailsBundle(false) },
  { name: 'liveActivity', run: () => getLiveActivityFeed(false) },
  { name: 'liveInsights', run: () => getAllLiveInsights(false) },
  { name: 'candidateRaces', run: () => getCandidateRaces() },
  { name: 'agencyActivitySlices', run: () => getAgencyActivitySlices() },
]);

/** Loads shared data right after listen, and keeps retrying whatever failed. */
async function runPreload(): Promise<void> {
  await preload.run();
  const { failed } = preload.status();
  console.log(`[startup-preload] settled after ${Date.now() - startedAt}ms, ${failed.length} failed`);
  if (failed.length > 0) setTimeout(runPreload, PRELOAD_RETRY_MS);
}

async function startServer(): Promise<void> {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const mode = resolveServerMode({
    nodeEnv: process.env.NODE_ENV,
    npmScript: process.env.npm_lifecycle_event,
    hasBuild: fs.existsSync(path.join(DIST_DIR, 'index.html')),
  });

  app.set('env', mode);
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(compressResponses);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    const { ready, failed } = preload.status();
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      ready,
      failedPreloads: failed,
      uptimeMs: Date.now() - startedAt,
    });
  });

  registerInsightRoutes(app);
  registerCatalogRoutes(app);
  registerEntityRoutes(app);
  registerGraphRoutes(app);

  // Any unmatched /api/* path must return a JSON 404 instead of falling through to the HTML SPA shell.
  app.use('/api', apiNotFoundHandler);

  if (mode === 'development') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    registerStaticSite(app, DIST_DIR);
  }

  const bindHost = '0.0.0.0';
  app.listen(PORT, bindHost, () => {
    console.log(`CivicLedger ${mode} server listening on http://${bindHost}:${PORT}`);
    void runPreload();
  });
}

logUnhandledRejections();
startServer();
