import type { Express } from 'express';
import { ALL_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import type {
  EntityArchetypeId,
  EntityTemplate,
} from '../../types/navigation.ts';
import {
  getCatalogTablePreview,
  previewToCsv,
} from '../catalogPreviewService.ts';
import { getCatalogStatuses } from '../graph/graphStore.ts';
import {
  asyncRoute,
  clampInt,
  clampStr,
  sendCsvDownload,
  sendJsonCached,
} from '../httpHelpers.ts';
import { fetchLiveDdkIndex } from '../../utils/ddkBridge.ts';
import { getPrecomputedTrailsForContext } from '../precomputedTrailsService.ts';
import { builtInSearchEngine } from '../search/builtInSearchEngine.ts';
import type { SearchEngine } from '../../types/entities.ts';

const VALID_ARCHETYPES = new Set<string>(ALL_ARCHETYPES.map((a) => a.id));

// A record keeps this list complete: a template added to the type fails to compile here.
const ENTITY_TEMPLATES: Record<EntityTemplate, true> = {
  person: true,
  organization: true,
  bill: true,
  agency: true,
  rule: true,
  court_case: true,
  committee: true,
  place: true,
};

function isEntityTemplate(value: string): value is EntityTemplate {
  return Object.hasOwn(ENTITY_TEMPLATES, value);
}

export function registerCatalogRoutes(
  app: Express,
  searchEngine: SearchEngine = builtInSearchEngine
): void {
  app.get(
    '/api/catalog/preview',
    asyncRoute(
      {
        label: 'api/catalog/preview',
        fallbackMessage: 'Unable to preview this table right now.',
        retryable: true,
      },
      async (req, res) => {
        const tableName = clampStr(req.query.table, 120).trim();
        if (!tableName) {
          res.status(400).json({ error: 'Missing required table query parameter' });
          return;
        }
        const limit = clampInt(req.query.limit, 5, 50, 20);
        const preview = await getCatalogTablePreview(tableName, limit);
        if (!preview) {
          res.setHeader('Cache-Control', 'no-store');
          res.status(404).json({ error: 'No table with this name is in the catalog.', notFound: true });
          return;
        }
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
    '/api/catalog/ddk-index',
    asyncRoute(
      {
        label: 'api/catalog/ddk-index',
        fallbackMessage: 'Unable to load the live data catalog index.',
        retryable: true,
      },
      async (_req, res) => {
        const index = await fetchLiveDdkIndex();
        sendJsonCached(res, index, 300);
      }
    )
  );

  app.get(
    '/api/trails',
    asyncRoute(
      {
        label: 'api/trails',
        fallbackMessage: 'Unable to load linked public records.',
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
        const template = clampStr(req.query.template, 40);
        const payload = await getPrecomputedTrailsForContext({
          insightId: req.query.insightId ? clampStr(req.query.insightId, 80) : undefined,
          archetype,
          recordTemplate: isEntityTemplate(template) ? template : undefined,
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
        fallbackMessage: 'Unable to search public records right now.',
        retryable: true,
      },
      async (req, res) => {
        const exact = req.query.exact === '1' || req.query.exact === 'true';
        const payload = await searchEngine.search(clampStr(req.query.q, 120), { exact });
        sendJsonCached(res, payload, 60);
      }
    )
  );
}
