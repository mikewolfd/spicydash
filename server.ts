import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLiveActivityFeed } from './src/server/activity/feedService.ts';
import { getMultiCatalogData } from './src/server/graph/graphStore.ts';
import {
  apiNotFoundHandler,
  securityHeaders,
} from './src/server/httpHelpers.ts';
import { getAllLiveInsights } from './src/server/liveInsightsService.ts';
import { logDegradedRead } from './src/server/logger.ts';
import { getPrecomputedTrailsBundle } from './src/server/precomputedTrailsService.ts';
import { registerCatalogRoutes } from './src/server/routes/catalogRoutes.ts';
import { registerEntityRoutes } from './src/server/routes/entityRoutes.ts';
import { registerGraphRoutes } from './src/server/routes/graphRoutes.ts';
import { registerInsightRoutes } from './src/server/routes/insightRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function scheduleColdBootPrewarm(): void {
  // Pre-warm multi-catalog graph spine, trails, activity feed, and live insights in staggered stages
  // to avoid saturating egress proxy connections on cold boot.
  setTimeout(async () => {
    try {
      await Promise.allSettled([
        getPrecomputedTrailsBundle(false),
        getMultiCatalogData(false),
      ]);
      await getLiveActivityFeed(false).catch((err) =>
        logDegradedRead('server.prewarm', 'liveActivity', err)
      );
      await getAllLiveInsights(false).catch((err) =>
        logDegradedRead('server.prewarm', 'liveInsights', err)
      );
    } catch (err) {
      logDegradedRead('server.prewarm', 'coldBoot', err);
    }
  }, 250);
}

async function startServer(): Promise<void> {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '64kb' }));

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
