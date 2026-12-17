import { fetchApiJson } from './api';
import { InsightDashboard } from '../types/civic';

export interface LiveInsightsResponse {
  releaseId: string;
  computedAt: string;
  source: 'live' | 'partial';
  insights: InsightDashboard[];
  failedIds?: string[];
}

export interface LiveSingleInsightResponse {
  releaseId: string;
  computedAt: string;
  source: 'live';
  insight: InsightDashboard;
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
