import type { Express } from 'express';
import { ALL_22_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import type {
  EntityArchetypeId,
  RollupMode,
} from '../../types/navigation.ts';
import { getBillPublisherSummary } from '../dossiers/archetypes/billDiffDossier.ts';
import { getArchetypeDossier } from '../dossiers/registry.ts';
import { getEntityRelationshipsPage } from '../graph/graphQueries.ts';
import {
  asyncRoute,
  clampInt,
  clampStr,
  sendJsonCached,
} from '../httpHelpers.ts';
import { attachPrecomputedTrailsToDossier } from '../precomputedTrailsService.ts';

const VALID_ARCHETYPES = new Set<string>(ALL_22_ARCHETYPES.map((a) => a.id));

export function registerEntityRoutes(app: Express): void {
  app.get(
    '/api/entities/bill-diff/:key/summary',
    asyncRoute(
      {
        label: 'api/entities/bill-diff/:key/summary',
        fallbackMessage: 'Unable to load CRS bill summary from the DDK catalog.',
        retryable: true,
        exposeError: false,
      },
      async (req, res) => {
        const key = clampStr(req.params.key, 256);
        const payload = await getBillPublisherSummary(key);
        sendJsonCached(res, payload, 300);
      }
    )
  );

  app.get(
    '/api/entities/:archetype/:key',
    asyncRoute(
      {
        label: 'api/entities/:archetype/:key',
        fallbackMessage: 'Unable to load this live record profile from the data catalog.',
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
        if (!dossier.notFound) {
          try {
            enrichedDossier = await attachPrecomputedTrailsToDossier(dossier);
          } catch (trailErr) {
            console.warn(`[api/entities/${archetype}] trail enrichment skipped:`, trailErr);
          }
        }
        if (enrichedDossier.notFound) {
          res.setHeader('Cache-Control', 'no-store');
          res.status(404).json(enrichedDossier);
          return;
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
        fallbackMessage: 'Unable to load linked relationship records.',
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
}
