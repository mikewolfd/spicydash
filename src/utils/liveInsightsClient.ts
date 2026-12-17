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

async function parseErrorMessage(
  res: Response,
  fallbackMessage: string
): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    if (body?.error) return body.error;
  } catch {
    // ignore non-JSON body
  }
  return `${fallbackMessage} (HTTP ${res.status}).`;
}

export async function fetchAllLiveInsights(
  refresh = false
): Promise<LiveInsightsResponse> {
  const url = refresh ? '/api/insights?refresh=1' : '/api/insights';
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(
        res,
        'Unable to load live insight dashboards from the public DDK catalog'
      )
    );
  }
  return (await res.json()) as LiveInsightsResponse;
}

export async function fetchLiveInsightById(
  insightId: string,
  refresh = false
): Promise<LiveSingleInsightResponse> {
  const safeId = encodeURIComponent(insightId);
  const url = refresh
    ? `/api/insights/${safeId}?refresh=1`
    : `/api/insights/${safeId}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(
        res,
        'Unable to load this live dashboard from the public DDK catalog'
      )
    );
  }
  return (await res.json()) as LiveSingleInsightResponse;
}
