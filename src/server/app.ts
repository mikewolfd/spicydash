import express, { type Express } from 'express';
import { compressResponses } from './compression.ts';
import { apiNotFoundHandler, securityHeaders } from './httpHelpers.ts';
import { registerCatalogRoutes } from './routes/catalogRoutes.ts';
import { registerEntityRoutes } from './routes/entityRoutes.ts';
import { registerGraphRoutes } from './routes/graphRoutes.ts';
import { registerInsightRoutes } from './routes/insightRoutes.ts';
import { registerSourceRoutes } from './routes/sourceRoutes.ts';
import type { PreloadStatus } from './startupPreload.ts';

/** The API with its headers and routes. server.ts adds the pages and starts listening. */
export function createApiApp(mode: string, health: () => PreloadStatus & { uptimeMs: number }): Express {
  const app = express();
  app.set('env', mode);
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(compressResponses);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    const { ready, failed, uptimeMs } = health();
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ ok: true, ready, failedPreloads: failed, uptimeMs });
  });

  registerInsightRoutes(app);
  registerCatalogRoutes(app);
  registerEntityRoutes(app);
  registerGraphRoutes(app);
  registerSourceRoutes(app);

  // Any unmatched /api/* path must return a JSON 404 instead of falling through to the HTML SPA shell.
  app.use('/api', apiNotFoundHandler);
  return app;
}
