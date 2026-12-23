/**
 * Page tests answer `fetch` themselves. This sends the parts of the app that normally read
 * Parquet files, search the name list or trace connections through that `fetch` too, one address for each question.
 */
import type { GraphNodeSummary } from '../types/graph.ts';
import { fetchApiJson } from '../utils/api.ts';
import { provideConnectionFinder, provideSearchEngine } from '../utils/multiCatalogClient.ts';
import { provideRecordPages } from '../utils/recordPages.ts';
import { forgetSiteFiles } from '../utils/siteData.ts';

export function answerPartsThroughFetch(): void {
  forgetSiteFiles();
  provideRecordPages(async () => ({
    buildRecordPage: (archetype, key) => fetchApiJson(`/test/records/${archetype}/${encodeURIComponent(key)}`),
    loadRelationships: (archetype, key) =>
      fetchApiJson(`/test/records/${archetype}/${encodeURIComponent(key)}/relationships`),
    loadBillSummary: (billId) => fetchApiJson(`/test/records/bill-diff/${billId}/summary`),
    previewTable: (tableName) => fetchApiJson(`/test/previews/${tableName}`),
  }));
  provideSearchEngine(async () => ({
    search: (query, { exact }) =>
      fetchApiJson(`/test/search?${new URLSearchParams({ q: query, ...(exact ? { exact: '1' } : {}) })}`),
  }));
  provideConnectionFinder(async () => ({
    suggestNodes: async (query) => (await ask<{ nodes: GraphNodeSummary[] }>('nodes', { q: query })).nodes,
    findPath: (from, to, maxHops) => ask('path', { from, to, maxHops: String(maxHops) }),
    analyzeNeighborhood: (key) => ask('neighborhood', { key }),
  }));
}

function ask<T>(question: string, params: Record<string, string>): Promise<T> {
  return fetchApiJson<T>(`/test/connections/${question}?${new URLSearchParams(params)}`);
}
