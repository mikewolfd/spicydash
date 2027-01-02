import { asString, formatIsoDate, sanitizeExternalUrl } from '../utils/civicPrimitives.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { readFullTableColumns } from './core/parquetSlice.ts';
import type { CatalogManifestCache } from './manifestService.ts';
import { readTextList } from './topicRules.ts';

export interface GaoReport {
  id: string;
  title: string;
  date: string;
  url: string;
  /** Lower case. */
  subjects: ReadonlySet<string>;
}

export interface GaoRecommendation {
  id: string;
  reportId: string;
  reportTitle: string;
  agency: string;
  text: string;
  date: string;
  priority: boolean;
  /** Lower case. */
  topic: string;
}

export interface GaoIndex {
  /** Newest first. */
  reports: GaoReport[];
  /** Newest first, only those GAO still lists as open. */
  openRecommendations: GaoRecommendation[];
}

const REPORT_COLUMNS = ['report_id', 'title', 'published_date', 'url', 'topics', 'subject_terms'];
const RECOMMENDATION_COLUMNS = [
  'recommendation_id',
  'report_id',
  'publication_title',
  'agency',
  'recommendation',
  'publication_date',
  'priority',
  'listed_open',
  'topics',
];

export function buildGaoIndex(
  reportRows: Iterable<Record<string, unknown>>,
  recommendationRows: Iterable<Record<string, unknown>>
): GaoIndex {
  // Thousands of reports repeat the same few thousand words, so each word is kept once.
  const words = new Map<string, string>();
  const intern = (text: string): string => {
    const key = text.toLowerCase();
    const known = words.get(key);
    if (known !== undefined) return known;
    words.set(key, key);
    return key;
  };
  const byNewest = <T extends { date: string }>(a: T, b: T): number => b.date.localeCompare(a.date);
  const reports = Array.from(reportRows, (row): GaoReport => ({
    id: asString(row.report_id),
    title: asString(row.title),
    date: formatIsoDate(row.published_date),
    url: sanitizeExternalUrl(asString(row.url)) ?? '',
    subjects: new Set([...readTextList(row.topics), ...readTextList(row.subject_terms)].map(intern)),
  }));
  const openRecommendations = Array.from(recommendationRows)
    .filter((row) => row.listed_open === true)
    .map((row): GaoRecommendation => ({
      id: asString(row.recommendation_id),
      reportId: asString(row.report_id),
      reportTitle: asString(row.publication_title),
      agency: asString(row.agency),
      text: asString(row.recommendation),
      date: formatIsoDate(row.publication_date),
      priority: row.priority === true,
      topic: intern(asString(row.topics)),
    }));
  return { reports: reports.sort(byNewest), openRecommendations: openRecommendations.sort(byNewest) };
}

const GAO_INDEX_CACHE = new TtlCache<GaoIndex>({ ttlMs: 60 * 60 * 1000, maxEntries: 2 });

export async function loadGaoIndex(manifest: CatalogManifestCache): Promise<GaoIndex> {
  return GAO_INDEX_CACHE.getOrLoad(manifest.releaseId, async () => {
    const [reports, recommendations] = await Promise.all([
      readFullTableColumns(manifest, 'gao_reports', REPORT_COLUMNS),
      readFullTableColumns(manifest, 'gao_recommendations', RECOMMENDATION_COLUMNS),
    ]);
    return buildGaoIndex(reports.rows, recommendations.rows);
  });
}

export interface TopicReports {
  reports: GaoReport[];
  openRecommendations: GaoRecommendation[];
}

/** Reports listed under any of the subjects, and the open advice from them or filed under the subject itself. */
export function selectTopicReports(index: GaoIndex, subjects: Iterable<string>): TopicReports {
  const wanted = new Set(Array.from(subjects, (s) => s.toLowerCase()));
  const reports = index.reports.filter((r) => [...wanted].some((s) => r.subjects.has(s)));
  const reportIds = new Set(reports.map((r) => r.id));
  return {
    reports,
    // Prefer each recommendation's own GAO topic so multi-topic reports (e.g. COVID PPP, TANF) do not bleed unrelated advice.
    openRecommendations: index.openRecommendations.filter(
      (r) => wanted.has(r.topic) || (!r.topic && reportIds.has(r.reportId))
    ),
  };
}
