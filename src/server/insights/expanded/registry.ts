import { EXPANDED_24_INSIGHTS } from '../../../data/expandedInsightsRegistry.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { withCardFigures } from '../../dashboardSources.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import type { MultiCatalogDataCache } from '../../graph/graphTypes.ts';
import { logDegradedRead } from '../../logger.ts';
import { hydrateAgencyLineageInsight } from './agencyLineageExpandedInsight.ts';
import { hydrateCatalogIntegrityInsight } from './catalogIntegrityExpandedInsight.ts';
import { hydrateCorporateShadowInsight } from './corporateShadowExpandedInsight.ts';
import {
  buildExpandedGraphContext,
  EXPANDED_GRAPH_INSIGHT_IDS,
  type ExpandedGraphInsightId,
  type ExpandedInsightHydrator,
} from './expandedGraphHelpers.ts';
import { hydrateHearingIntelligenceInsight } from './hearingIntelligenceExpandedInsight.ts';
import { hydrateJfcCoalitionsInsight } from './jfcCoalitionsExpandedInsight.ts';
import { hydrateOwnershipInterlocksInsight } from './ownershipInterlocksExpandedInsight.ts';
import { hydratePopularActChurnInsight } from './popularActChurnExpandedInsight.ts';
import { hydratePreFlaggedConflictsInsight } from './preFlaggedConflictsExpandedInsight.ts';
import { hydrateTopicAtlasInsight } from './topicAtlasExpandedInsight.ts';

export const EXPANDED_INSIGHT_REGISTRY: Record<ExpandedGraphInsightId, ExpandedInsightHydrator> = {
  'insight-agency-lineage': hydrateAgencyLineageInsight,
  'insight-corporate-shadow-footprint': hydrateCorporateShadowInsight,
  'insight-ownership-interlocks': hydrateOwnershipInterlocksInsight,
  'insight-jfc-coalitions': hydrateJfcCoalitionsInsight,
  'insight-pre-flagged-conflicts': hydratePreFlaggedConflictsInsight,
  'insight-hearing-intelligence': hydrateHearingIntelligenceInsight,
  'insight-popular-act-churn': hydratePopularActChurnInsight,
  'insight-topic-atlas': hydrateTopicAtlasInsight,
  'insight-catalog-integrity': hydrateCatalogIntegrityInsight,
};

const EXPANDED_GRAPH_ID_SET = new Set<string>(EXPANDED_GRAPH_INSIGHT_IDS);

export function hydrateExpandedGraphInsights(data: MultiCatalogDataCache): InsightDashboard[] {
  const ctx = buildExpandedGraphContext(data);
  return EXPANDED_24_INSIGHTS.flatMap((base): InsightDashboard[] => {
    if (!EXPANDED_GRAPH_ID_SET.has(base.id)) return [];
    const hydrator = EXPANDED_INSIGHT_REGISTRY[base.id as ExpandedGraphInsightId];
    try {
      return [withCardFigures(hydrator(base, ctx))];
    } catch (err) {
      // One view without figures must not take the other views down with it.
      logDegradedRead('live-insights', base.id, err);
      return [];
    }
  });
}

/**
 * Live-hydrates the 9 refspec / spicyentities backed dashboards inside EXPANDED_24_INSIGHTS
 * with real counts, charts, and rows computed from the live Parquet catalogs.
 */
export async function getHydratedExpandedInsights(): Promise<InsightDashboard[]> {
  const data = await getMultiCatalogData();
  return hydrateExpandedGraphInsights(data);
}
