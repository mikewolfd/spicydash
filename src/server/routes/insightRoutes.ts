import type { Express } from 'express';
import { escapeCsvCell } from '../../utils/civicPrimitives.ts';
import { getLiveActivityFeed } from '../activity/feedService.ts';
import {
  prepareDashboardExplorerCsvStream,
  queryDashboardExplorer,
} from '../explorers/explorerService.ts';
import {
  asyncRoute,
  clampInt,
  clampStr,
  sendJsonCached,
  streamCsvDownload,
} from '../httpHelpers.ts';
import {
  getAllLiveInsights,
  getLiveInsightById,
  isValidInsightId,
} from '../liveInsightsService.ts';
import {
  enrichInsightsWithPrecomputedTrails,
  enrichInsightWithPrecomputedTrails,
} from '../precomputedTrailsService.ts';
import { getLiveTopicBriefing, getLiveTopicsIndex } from '../topicBriefingService.ts';

// Incomplete responses use a max age of 0, so a reload can fill the gaps.
const DASHBOARD_MAX_AGE_SECONDS = 300;
const EXPLORER_MAX_AGE_SECONDS = 120;

export function registerInsightRoutes(app: Express): void {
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
        sendJsonCached(
          res,
          { ...envelope, insights: enriched },
          envelope.source === 'live' ? DASHBOARD_MAX_AGE_SECONDS : 0
        );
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
          res.status(404).json({ error: 'Dashboard not found', notFound: true });
          return;
        }
        const payload = await getLiveInsightById(id, req.query.refresh === '1');
        let enriched = payload.insight;
        try {
          enriched = await enrichInsightWithPrecomputedTrails(payload.insight);
        } catch (trailErr) {
          console.warn(`[api/insights/${id}] trail enrichment skipped:`, trailErr);
        }
        sendJsonCached(
          res,
          { ...payload, insight: enriched },
          payload.source === 'live' ? DASHBOARD_MAX_AGE_SECONDS : 0
        );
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
          res.status(404).json({ error: 'Dashboard not found', notFound: true });
          return;
        }
        const params = {
          insightId: id,
          query: clampStr(req.query.q, 120),
          filter: clampStr(req.query.filter, 256, 'all'),
          tab: req.query.tab ? clampStr(req.query.tab, 80) : undefined,
          sort: req.query.sort ? clampStr(req.query.sort, 80) : undefined,
          dir: (req.query.dir === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc',
          page: clampInt(req.query.page, 1, 100_000, 1),
          pageSize: clampInt(req.query.pageSize, 5, 100, 25),
        };
        if (req.query.format === 'csv') {
          const { incomplete, ...plan } = await prepareDashboardExplorerCsvStream(params);
          await streamCsvDownload(res, {
            ...plan,
            escapeCell: escapeCsvCell,
            maxAgeSeconds: incomplete ? 0 : EXPLORER_MAX_AGE_SECONDS,
          });
          return;
        }
        const payload = await queryDashboardExplorer(params);
        sendJsonCached(
          res,
          payload,
          payload.missingDetailTables ? 0 : EXPLORER_MAX_AGE_SECONDS
        );
      }
    )
  );

  app.get(
    '/api/topics',
    asyncRoute(
      {
        label: 'api/topics',
        fallbackMessage: 'Unable to load CRS policy areas.',
        retryable: true,
      },
      async (req, res) => {
        const payload = await getLiveTopicsIndex(req.query.refresh === '1');
        sendJsonCached(res, payload, 600);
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
        const topicId = clampStr(req.params.id, 80);
        const payload = await getLiveTopicBriefing(topicId, req.query.refresh === '1');
        if (!payload) {
          res.status(404).json({ error: 'Unknown topic briefing ID', notFound: true });
          return;
        }
        sendJsonCached(res, payload, 300);
      }
    )
  );
}
