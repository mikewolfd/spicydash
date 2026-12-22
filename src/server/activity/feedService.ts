import type {
  LiveActivityFeedPayload,
  LiveActivityItem,
} from '../../types/entities.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import { readBoundedParquetSlice } from '../core/parquetSlice.ts';
import { logDegradedRead } from '../logger.ts';
import { getLiveManifest } from '../manifestService.ts';
import {
  filterRecentActivityWindow,
  RECENT_ACTIVITY_WINDOW_DAYS,
} from './activityHelpers.ts';
import {
  ACTIVITY_STREAM_ORDER,
  ACTIVITY_STREAM_REGISTRY,
} from './registry.ts';
import { getMultiCatalogData } from '../graph/graphStore.ts';
import { validateActivityDestinations } from '../dossiers/linkValidator.ts';

const ACTIVITY_CACHE = new TtlCache<LiveActivityFeedPayload>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 1,
});

async function computeLiveActivityFeed(
  forceRefresh = false
): Promise<LiveActivityFeedPayload> {
  const manifest = await getLiveManifest(forceRefresh);
  const streams = ACTIVITY_STREAM_ORDER.map((id) => ACTIVITY_STREAM_REGISTRY[id]);

  const settled = await Promise.allSettled(
    streams.map((stream) =>
      readBoundedParquetSlice(
        manifest,
        stream.table,
        stream.columns,
        stream.maxRows,
        stream.hardCap,
        { fromHead: stream.fromHead }
      )
    )
  );

  const items: LiveActivityItem[] = [];
  for (let i = 0; i < streams.length; i++) {
    const stream = streams[i];
    const result = settled[i];
    if (result.status === 'rejected') {
      logDegradedRead('liveActivity', stream.table, result.reason);
      continue;
    }
    items.push(...stream.transform(result.value.rows));
  }

  // Enforce strict full ISO date recent window so historical rows (1942/1981/2013) never pollute Recent activity
  const windowed = filterRecentActivityWindow(
    items,
    RECENT_ACTIVITY_WINDOW_DAYS
  );
  const recentItems = windowed.items;

  if (recentItems.length === 0) {
    throw new Error(
      'Unable to load recent federal activity from the public catalog.'
    );
  }

  // Guarantee unique React keys across the feed
  const usedIds = new Set<string>();
  for (let i = 0; i < recentItems.length; i++) {
    let candidate = recentItems[i].id;
    if (usedIds.has(candidate)) {
      candidate = `${candidate}-${i}`;
      recentItems[i] = { ...recentItems[i], id: candidate };
    }
    usedIds.add(candidate);
  }

  const graphData = await getMultiCatalogData().catch((err) => {
    logDegradedRead('liveActivity', 'link_validator_graph', err);
    return null;
  });
  const validatedItems = graphData ? validateActivityDestinations(graphData, recentItems) : recentItems;

  return {
    releaseId: manifest.releaseId,
    releaseShortId: manifest.releaseShortId,
    computedAt: new Date().toISOString(),
    source: 'live',
    windowStart: windowed.windowStart,
    windowEnd: windowed.windowEnd,
    windowDays: windowed.windowDays,
    excludedOlderCount: windowed.excludedOlderCount,
    sampledScopeNote:
      windowed.windowStart && windowed.windowEnd
        ? `Sampled federal filings with full dates in the latest ${windowed.windowDays}-day window. Each source contributes a limited number of dated examples.`
        : 'Sampled recent federal filings from public catalog tables.',
    items: validatedItems,
  };
}

export async function getLiveActivityFeed(
  forceRefresh = false
): Promise<LiveActivityFeedPayload> {
  return ACTIVITY_CACHE.getOrLoad(
    'live-activity',
    () => computeLiveActivityFeed(forceRefresh),
    forceRefresh
  );
}
