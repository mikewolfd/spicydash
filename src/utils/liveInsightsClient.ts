import { fetchApiJson } from './api';
import type { InsightDashboard } from '../types/entities';
import type { StaleDataNotice } from '../types/navigation';

export interface LiveInsightsResponse {
  releaseId: string;
  computedAt: string;
  source: 'live' | 'partial';
  insights: InsightDashboard[];
  /** Dashboards that could not be built at all. */
  failedIds?: string[];
  /** Dashboards shown without some of their sources, with the names of what is missing. */
  incomplete?: { id: string; missingParts: string[] }[];
  /** Present when the catalog cannot be reached and an earlier release is shown. */
  staleData?: StaleDataNotice;
}

export interface LiveSingleInsightResponse {
  releaseId: string;
  computedAt: string;
  source: 'live' | 'partial';
  insight: InsightDashboard;
  /** Names of the sources that could not be loaded, for a dashboard built without them. */
  missingParts?: string[];
  staleData?: StaleDataNotice;
}

export async function fetchAllLiveInsights(
  refresh = false
): Promise<LiveInsightsResponse> {
  const url = refresh ? '/api/insights?refresh=1' : '/api/insights';
  return fetchApiJson(url);
}

export async function fetchLiveInsightById(
  insightId: string,
  refresh = false
): Promise<LiveSingleInsightResponse> {
  const safeId = encodeURIComponent(insightId);
  const url = refresh
    ? `/api/insights/${safeId}?refresh=1`
    : `/api/insights/${safeId}`;
  return fetchApiJson(url);
}
