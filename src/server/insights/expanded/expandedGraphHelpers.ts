import type { DdkTableRef } from '../../../types/navigation.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { formatRelationshipLabel } from '../../../utils/formatters.ts';
import { sourceTables, witnessMeasures } from '../../dashboardSources.ts';
import type { MultiCatalogDataCache, WitnessDecisionRow } from '../../graph/graphTypes.ts';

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
  relCounts: Record<string, number>;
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
  parentHubs: Map<string, { label: string; type: string; count: number; conflicts: number }>;
  ownerHubs: Map<string, { label: string; relType: string; count: number; sample: string }>;
  jfcHubs: Map<string, { label: string; role: string; count: number; active: number }>;
  hearingHubs: Map<string, { label: string; count: number; current: number; role: string }>;
  acceptedWitnessRows: WitnessDecisionRow[];
  witnessAcceptedCount: number;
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
  const relCounts = data.relationshipCounts;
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
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12);

  const parentHubs = new Map<
    string,
    { label: string; type: string; count: number; conflicts: number }
  >();
  const ownerHubs = new Map<
    string,
    { label: string; relType: string; count: number; sample: string }
  >();
  const jfcHubs = new Map<
    string,
    { label: string; role: string; count: number; active: number }
  >();
  const hearingHubs = new Map<
    string,
    { label: string; count: number; current: number; role: string }
  >();

  for (const e of data.edges) {
    if (
      e.relationshipType === 'ultimate_parent' ||
      e.relationshipType === 'connected_organization'
    ) {
      const k = `${e.objectId}|${e.relationshipType}`;
      const prev = parentHubs.get(k) ?? {
        label: e.objectLabel,
        type: formatRelationshipLabel(e.relationshipType),
        count: 0,
        conflicts: 0,
      };
      prev.count += 1;
      if (e.conflict) prev.conflicts += 1;
      parentHubs.set(k, prev);
    }

    if (
      e.relationshipType === 'ten_percent_owner_of' ||
      e.relationshipType === 'director_of' ||
      e.relationshipType === 'officer_of'
    ) {
      const k = `${e.subjectId}|${e.relationshipType}`;
      const prev = ownerHubs.get(k) ?? {
        label: e.subjectLabel,
        relType: formatRelationshipLabel(e.relationshipType),
        count: 0,
        sample: e.objectLabel,
      };
      prev.count += 1;
      ownerHubs.set(k, prev);
    }

    if (
      e.relationshipType === 'joint_fundraising_participant' ||
      e.relationshipType === 'leadership_pac_sponsor'
    ) {
      const k = `${e.objectId}|${e.relationshipType}`;
      const prev = jfcHubs.get(k) ?? {
        label: e.objectLabel,
        role: formatRelationshipLabel(e.relationshipType),
        count: 0,
        active: 0,
      };
      prev.count += 1;
      if (e.isCurrent) prev.active += 1;
      jfcHubs.set(k, prev);
    }

    if (e.relationshipType === 'testified_representing') {
      const prev = hearingHubs.get(e.objectId) ?? {
        label: e.objectLabel,
        count: 0,
        current: 0,
        role: e.roleDetail || 'Congressional committee testimony',
      };
      prev.count += 1;
      if (e.isCurrent) prev.current += 1;
      hearingHubs.set(e.objectId, prev);
    }
  }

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
    relCounts,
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
    parentHubs,
    ownerHubs,
    jfcHubs,
    hearingHubs,
    acceptedWitnessRows,
    witnessAcceptedCount: acceptedWitnessRows.length,
    distinctWitnessCount,
    distinctLobbyistCount,
  };
}
