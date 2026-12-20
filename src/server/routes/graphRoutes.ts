import type { Express } from 'express';
import {
  getGraphSummary,
  queryAtlasBridge,
  queryConflictTriangles,
  queryGraphNeighborhood,
  queryGraphPath,
  queryLifecycleTimeline,
  queryLivingLawLineage,
} from '../graph/graphQueries.ts';
import { searchGraphNodes } from '../graph/graphSearch.ts';
import {
  getFederationGraphPayload,
  queryFederationRoute,
} from '../graph/graphStore.ts';
import {
  asyncRoute,
  clampInt,
  clampStr,
  sendJsonCached,
} from '../httpHelpers.ts';

export function registerGraphRoutes(app: Express): void {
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
}
