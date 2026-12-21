import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLiveActivityFeed } from './src/server/activity/feedService.ts';
import { getAgencyActivitySlices } from './src/server/graph/agencyActivitySlices.ts';
import { getMultiCatalogData } from './src/server/graph/graphStore.ts';
import {
  apiNotFoundHandler,
  securityHeaders,
} from './src/server/httpHelpers.ts';
import { getAllLiveInsights } from './src/server/liveInsightsService.ts';
import { logDegradedRead } from './src/server/logger.ts';
import { getLiveManifest } from './src/server/manifestService.ts';
import { getPrecomputedTrailsBundle } from './src/server/precomputedTrailsService.ts';
import { registerCatalogRoutes } from './src/server/routes/catalogRoutes.ts';
import { registerEntityRoutes } from './src/server/routes/entityRoutes.ts';
import { registerGraphRoutes } from './src/server/routes/graphRoutes.ts';
import { registerInsightRoutes } from './src/server/routes/insightRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function timedPrewarm(name: string, task: () => Promise<unknown>): Promise<void> {
  const start = Date.now();
  try {
    await task();
    console.log(`[startup-preload] ${name}: ${Date.now() - start}ms`);
  } catch (err) {
    console.warn(`[startup-preload] ${name} failed after ${Date.now() - start}ms`);
    logDegradedRead('server.prewarm', name, err);
  }
}

let preloadReady = false;
const preloadStartedAt = Date.now();

function scheduleColdBootPrewarm(): void {
  // Load shared startup dependencies in parallel right after listen so the first
  // profile request does not pay the 13–19s cold initialization cost.
  setTimeout(async () => {
    const totalStart = Date.now();
    await Promise.allSettled([
      timedPrewarm('manifest', () => getLiveManifest(false)),
      timedPrewarm('multiCatalogGraph', () => getMultiCatalogData(false)),
      timedPrewarm('precomputedTrails', () => getPrecomputedTrailsBundle(false)),
      timedPrewarm('liveActivity', () => getLiveActivityFeed(false)),
      timedPrewarm('liveInsights', () => getAllLiveInsights(false)),
      timedPrewarm('agencyActivitySlices', () => getAgencyActivitySlices()),
    ]);
    preloadReady = true;
    console.log(`[startup-preload] total: ${Date.now() - totalStart}ms`);
  }, 50);
}

async function startServer(): Promise<void> {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      ready: preloadReady,
      uptimeMs: Date.now() - preloadStartedAt,
    });
  });

  registerInsightRoutes(app);
  registerCatalogRoutes(app);
  registerEntityRoutes(app);
  registerGraphRoutes(app);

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
    scheduleColdBootPrewarm();
  });
}

startServer();
