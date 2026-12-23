import type { Express } from 'express';
import type { SourceCoverage } from '../../types/sources.ts';
import { asyncRoute, clampStr, sendJsonCached } from '../httpHelpers.ts';
import { getSourceDetail, getSourcesIndex } from '../sources/sourceCoverageService.ts';

/** The browser gives up after 20 seconds, and a first count of every source takes longer. */
const INDEX_WAIT_MS = 10_000;

/** A result with a missing source is kept only briefly, so its dates show up soon. */
function maxAge(sources: SourceCoverage[]): number {
  return sources.some((source) => source.dateState === 'unreadable' || source.dateState === 'counting') ? 30 : 300;
}

export function registerSourceRoutes(app: Express): void {
  app.get(
    '/api/sources',
    asyncRoute(
      {
        label: 'api/sources',
        fallbackMessage: 'Unable to load the list of sources right now.',
        retryable: true,
      },
      async (_req, res) => {
        const payload = await getSourcesIndex(INDEX_WAIT_MS);
        sendJsonCached(res, payload, maxAge(payload.sources));
      }
    )
  );

  app.get(
    '/api/sources/:id',
    asyncRoute(
      {
        label: 'api/sources/:id',
        fallbackMessage: 'Unable to load this source right now.',
        retryable: true,
      },
      async (req, res) => {
        const payload = await getSourceDetail(clampStr(req.params.id, 80));
        if (!payload) {
          res.status(404).json({ error: 'Source not found.', notFound: true });
          return;
        }
        sendJsonCached(res, payload, maxAge([payload.coverage]));
      }
    )
  );
}
