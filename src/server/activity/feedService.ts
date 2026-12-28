import { fetchMacro } from '../../utils/entities/graphFindings.ts';
import { serviceUnavailable } from '../../utils/entities/graphRequest.ts';
import type { LiveActivityFeedPayload } from '../../types/entities.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import { readBoundedParquetSlice, readFullTableColumns } from '../core/parquetSlice.ts';
import { validateActivityDestinations } from '../dossiers/linkValidator.ts';
import { getMultiCatalogData } from '../graph/graphStore.ts';
import { logDegradedRead } from '../logger.ts';
import { getLiveManifest, type CatalogManifestCache } from '../manifestService.ts';
import type { ActivityStreamDefinition } from './activityHelpers.ts';
import {
  assembleActivityFeed,
  describeActivityScope,
  type ActivityStreamResult,
} from './feedAssembly.ts';
import {
  ACTIVITY_STREAM_ORDER,
  ACTIVITY_STREAM_REGISTRY,
} from './registry.ts';

const ACTIVITY_CACHE_KEY = 'live-activity';

const ACTIVITY_CACHE = new TtlCache<LiveActivityFeedPayload>({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 1,
});

async function loadStream(
  manifest: CatalogManifestCache,
  stream: ActivityStreamDefinition
): Promise<ActivityStreamResult> {
  const result = { id: stream.id, sourceName: stream.sourceName };
  try {
    const [main, related] = await Promise.all([
      readBoundedParquetSlice(
        manifest,
        stream.table,
        stream.columns,
        stream.maxRows,
        stream.hardCap,
        { newestBy: stream.newestBy }
      ),
      stream.related
        ? readFullTableColumns(manifest, stream.related.table, stream.related.columns)
        : Promise.resolve(null),
    ]);
    return {
      ...result,
      items: stream.transform(main.rows, undefined, related?.rows),
      readWholeTable: main.coverage.state !== 'partial_sample',
    };
  } catch (err) {
    logDegradedRead('liveActivity', stream.table, err);
    return { ...result, items: null, readWholeTable: false };
  }
}

async function computeLiveActivityFeed(
  forceRefresh = false
): Promise<LiveActivityFeedPayload> {
  const manifest = await getLiveManifest(forceRefresh);
  const streams = await Promise.all(
    ACTIVITY_STREAM_ORDER.map((id) => loadStream(manifest, ACTIVITY_STREAM_REGISTRY[id]))
  );
  const feed = assembleActivityFeed(streams);
  if (feed.items.length === 0) {
    throw new Error(
      'Unable to load recent federal activity from the public catalog.'
    );
  }
  for (const source of feed.sources) {
    if (source.state === 'none_recent') {
      logDegradedRead(
        'liveActivity',
        source.id,
        `No item in the ${feed.windowStart} to ${feed.windowEnd} window; ${source.excludedCount} older or undated`
      );
    }
  }

  const graphData = await getMultiCatalogData().catch((err) => {
    logDegradedRead('liveActivity', 'link_validator_graph', err);
    return null;
  });

  return {
    releaseId: manifest.releaseId,
    spikes: await fetchMacro().catch((error: unknown) => {
      const state = serviceUnavailable(error) ? 'unavailable' : 'refused';
      console.warn('[activity] Live spikes could not be published', { state });
      return state;
    }),
    releaseShortId: manifest.releaseShortId,
    computedAt: new Date().toISOString(),
    source: 'live',
    windowStart: feed.windowStart,
    windowEnd: feed.windowEnd,
    windowDays: feed.windowDays,
    excludedOlderCount: feed.excludedOlderCount,
    sources: feed.sources,
    sampledScopeNote: describeActivityScope(feed.sources, feed.windowDays),
    items: graphData ? validateActivityDestinations(graphData, feed.items) : feed.items,
  };
}

export async function getLiveActivityFeed(
  forceRefresh = false
): Promise<LiveActivityFeedPayload> {
  const feed = await ACTIVITY_CACHE.getOrLoad(
    ACTIVITY_CACHE_KEY,
    () => computeLiveActivityFeed(forceRefresh),
    forceRefresh
  );
  // A feed with a source missing because of a failed read is served once, not kept.
  if (feed.sources?.some((s) => s.state === 'failed')) {
    ACTIVITY_CACHE.delete(ACTIVITY_CACHE_KEY);
  }
  return feed;
}
