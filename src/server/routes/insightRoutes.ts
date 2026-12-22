import type { Express } from 'express';
import { getLiveActivityFeed } from '../activity/feedService.ts';
import {
  escapeCsvCell,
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
import { createRefreshGate } from '../refreshGate.ts';
import { getLiveTopicBriefing, getLiveTopicsIndex } from '../topicBriefingService.ts';

const activityRefresh = createRefreshGate();
/** Shared by the index and every briefing: both reload the same source tables. */
const topicsRefresh = createRefreshGate();

/** A result with missing parts is kept only briefly, so a recovered source shows up soon. */
function insightMaxAge(complete: boolean): number {
  return complete ? 300 : 30;
}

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
        const payload = await getLiveActivityFeed(activityRefresh.allow(req.query.refresh === '1'));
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
          insightMaxAge(envelope.source === 'live')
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
          insightMaxAge(payload.source === 'live')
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
          filter: clampStr(req.query.filter, 120, 'all'),
          tab: req.query.tab ? clampStr(req.query.tab, 80) : undefined,
          sort: req.query.sort ? clampStr(req.query.sort, 80) : undefined,
          dir: (req.query.dir === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc',
          page: clampInt(req.query.page, 1, 100_000, 1),
          pageSize: clampInt(req.query.pageSize, 5, 100, 25),
        };
        if (req.query.format === 'csv') {
          const plan = await prepareDashboardExplorerCsvStream(params);
          await streamCsvDownload(res, {
            ...plan,
            escapeCell: escapeCsvCell,
            maxAgeSeconds: 120,
          });
          return;
        }
        const payload = await queryDashboardExplorer(params);
        sendJsonCached(res, payload, 120);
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
        const payload = await getLiveTopicsIndex(topicsRefresh.allow(req.query.refresh === '1'));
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
        const payload = await getLiveTopicBriefing(
          topicId,
          topicsRefresh.allow(req.query.refresh === '1')
        );
        if (!payload) {
          res.status(404).json({ error: 'Unknown topic briefing ID', notFound: true });
          return;
        }
        sendJsonCached(res, payload, 300);
      }
    )
  );
}
