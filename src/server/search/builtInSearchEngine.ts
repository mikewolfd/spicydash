/**
 * The search this site ships with. It answers `/api/search` until another
 * `SearchEngine` takes its place in `catalogRoutes.ts` (see docs/SEARCH_ENGINE.md).
 */
import { DASHBOARD_DIRECTORY_26 } from '../../data/dashboardDirectory.ts';
import type {
  MultiCatalogSearchResponse,
  SearchEngine,
  SitePageMatch,
  TopicLens,
} from '../../types/entities.ts';
import { detectQueryIntent } from '../../utils/resolver.ts';
import { matchesBoundaryAwareQuery, matchesDashboard } from '../../utils/searchMatching.ts';
import {
  buildUnsupportedQueryMessage,
  lookupSearchAlias,
  parseStructuredQuery,
} from '../../utils/searchQuery.ts';
import { getCrsTopicsIndex } from '../crsTopicService.ts';
import { searchMultiCatalog } from '../graph/graphSearch.ts';
import { RefreshingSnapshot } from '../graph/refreshingSnapshot.ts';
import { logDegradedRead } from '../logger.ts';

const MIN_QUERY_CHARS = 2;

/** Searchable text of the policy topics, in the order of the topics page. */
const TOPICS = new RefreshingSnapshot<TopicLens[]>({
  ttlMs: 15 * 60 * 1000,
  retryMs: 60 * 1000,
  load: async () =>
    (await getCrsTopicsIndex()).topics.map((t) => ({
      id: t.slug,
      name: t.name,
      subtitle: t.definition ?? '',
      keywords: t.keywords,
    })),
  onError: (err) => logDegradedRead('search', 'policy topics', err),
});

async function loadTopics(): Promise<TopicLens[]> {
  try {
    return (await TOPICS.get()).value;
  } catch {
    // Expected: the snapshot has logged it, and records and dashboards can still be found.
    return [];
  }
}

type SitePages = Pick<MultiCatalogSearchResponse, 'topics' | 'dashboards'>;

/** Topic and dashboard pages that fit the query. The ones a nickname stands for are promoted. */
export function matchSitePages(rawQuery: string, topics: readonly TopicLens[]): SitePages {
  const query = rawQuery.trim();
  if (query.length < MIN_QUERY_CHARS || buildUnsupportedQueryMessage(parseStructuredQuery(query))) {
    return { topics: [], dashboards: [] };
  }
  const targets = lookupSearchAlias(query)?.targets ?? [];
  const pick = <T extends { id: string }>(
    pages: readonly T[],
    isPromoted: (page: T) => boolean,
    isMatch: (page: T) => boolean
  ): SitePageMatch[] =>
    pages.flatMap((page) => {
      if (isPromoted(page)) return [{ id: page.id, promoted: true }];
      return isMatch(page) ? [{ id: page.id }] : [];
    });
  return {
    topics: pick(
      topics,
      (topic) => targets.some((t) => t.topicId === topic.id),
      ({ name, subtitle, keywords }) => matchesBoundaryAwareQuery(query, { title: name, subtitle, keywords })
    ),
    dashboards: pick(
      DASHBOARD_DIRECTORY_26,
      (dashboard) => targets.some((t) => t.insightId === dashboard.id),
      (dashboard) => matchesDashboard(query, dashboard)
    ),
  };
}

/** The official ID format of the query, or nothing when it is a plain search. */
export function describeQueryFormat(query: string): MultiCatalogSearchResponse['recognizedFormat'] {
  const { kind, label, normalized } = detectQueryIntent(query);
  return kind === 'general' || kind === 'placeholder' ? undefined : { label, value: normalized };
}

export const builtInSearchEngine: SearchEngine = {
  async search(query, options) {
    const [records, topics] = await Promise.all([searchMultiCatalog(query, options), loadTopics()]);
    const recognizedFormat = describeQueryFormat(query);
    return {
      ...records,
      ...matchSitePages(query, topics),
      ...(recognizedFormat ? { recognizedFormat } : {}),
    };
  },
};
