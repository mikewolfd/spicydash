import type { Express } from 'express';
import type { SourceCoverage } from '../../types/sources.ts';
import { asyncRoute, clampStr, sendJsonCached } from '../httpHelpers.ts';
import { getSourceDetail, getSourcesIndex } from '../sources/sourceCoverageService.ts';

/** A result with an unreadable source is kept only briefly, so a recovered source shows up soon. */
function maxAge(sources: SourceCoverage[]): number {
  return sources.some((source) => source.dateState === 'unreadable') ? 30 : 300;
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
        const payload = await getSourcesIndex();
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
