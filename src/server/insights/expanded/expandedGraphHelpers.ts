import type { DdkTableRef } from '../../../types/navigation.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { sourceTables, witnessMeasures } from '../../dashboardSources.ts';
import type { MultiCatalogDataCache, WitnessDecisionRow } from '../../graph/graphTypes.ts';
import { rankByLinkedRecords, type LinkRanking } from './entityLinkRankings.ts';

export const EXPANDED_GRAPH_INSIGHT_IDS = [
  'insight-agency-lineage',
  'insight-corporate-shadow-footprint',
  'insight-ownership-interlocks',
  'insight-jfc-coalitions',
  'insight-pre-flagged-conflicts',
  'insight-hearing-intelligence',
  'insight-popular-act-churn',
  'insight-topic-atlas',
  'insight-catalog-integrity',
] as const;

export type ExpandedGraphInsightId = (typeof EXPANDED_GRAPH_INSIGHT_IDS)[number];

export interface ExpandedGraphHydrationContext {
  data: MultiCatalogDataCache;
  refspecDate: string;
  entitiesDate: string;
  witnessAsOfDate: string;
  nowSuffix: string;
  relationshipsTable: string;
  relationshipSources: DdkTableRef[];
  agencyNameMap: Map<string, string>;
  titleCounts: Map<string, number>;
  topTitles: [string, number][];
  schemeNameMap: Map<string, string>;
  topSchemes: [string, number][];
  hearingOrganizations: LinkRanking[];
  acceptedWitnessRows: WitnessDecisionRow[];
  distinctWitnessCount: number;
  distinctLobbyistCount: number;
}

export type ExpandedInsightHydrator = (
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
) => InsightDashboard;

export function buildExpandedGraphContext(
  data: MultiCatalogDataCache
): ExpandedGraphHydrationContext {
  const refspecDate = data.refspecUpdatedDate || '';
  const entitiesDate = data.entitiesUpdatedDate || data.witnessAsOfDate || '';
  const witnessAsOfDate = data.witnessAsOfDate || entitiesDate;
  const agencyNameMap = new Map(data.agencies.map((a) => [a.resource_iri, a.name]));

  const titleCounts = new Map<string, number>();
  for (const act of data.popularActs) {
    if (!act.usc_title) continue;
    titleCounts.set(act.usc_title, (titleCounts.get(act.usc_title) ?? 0) + 1);
  }
  const topTitles = Array.from(titleCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const schemeNameMap = new Map(data.atlasSchemes.map((s) => [s.scheme, s.name]));
  const schemeCounts = new Map<string, number>();
  for (const c of data.atlasConcepts) {
    schemeCounts.set(c.scheme, (schemeCounts.get(c.scheme) ?? 0) + 1);
  }
  const topSchemes = Array.from(schemeCounts.entries())
    .sort((a, b) => b[1] - a[1]);

  const hearingOrganizations = rankByLinkedRecords(data.edges, ['testified_representing'], 'object');

  const { accepted: acceptedWitnessRows, distinctWitnessCount, distinctLobbyistCount } =
    witnessMeasures(data.witnessDecisions);

  const relationshipsTable = 'spicyentities.projected-relationships';
  const relationshipSources = sourceTables({
    [relationshipsTable]: 'Recorded relationships, dates and data flags',
    'spicyentities.organization-crosswalk': 'Public organization names and identifiers',
    'spicyentities.person-crosswalk': 'Public names and roles of people',
  });

  return {
    data,
    refspecDate,
    entitiesDate,
    witnessAsOfDate,
    nowSuffix: data.projectedAsOfDate ? ' as of ' + data.projectedAsOfDate : '',
    relationshipsTable,
    relationshipSources,
    agencyNameMap,
    titleCounts,
    topTitles,
    schemeNameMap,
    topSchemes,
    hearingOrganizations,
    acceptedWitnessRows,
    distinctWitnessCount,
    distinctLobbyistCount,
  };
}
