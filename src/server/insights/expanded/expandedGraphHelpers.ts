import type { DdkTableRef } from '../../../types/navigation.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import type {
  ChartExplorerFilter,
  ComparisonPoint,
} from '../../../types/visualizations.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatRelationshipLabel } from '../../../utils/formatters.ts';
import { mergeCompatiblePopularActRows } from '../../../utils/popularActsMerge.ts';
import { sourceTables, witnessMeasures } from '../../dashboardSources.ts';
import type { MultiCatalogDataCache, WitnessDecisionRow } from '../../graph/graphTypes.ts';
import { makeBars } from '../extended/extendedHelpers.ts';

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

/** An organization or person at one end of many relationship records. */
interface LinkHub {
  label: string;
  count: number;
}

interface ParentHub extends LinkHub {
  relationshipType: string;
  type: string;
  conflicts: number;
}

interface OwnerHub extends LinkHub {
  relationshipType: string;
  relType: string;
  sample: string;
}

interface CommitteeHub extends LinkHub {
  orgId: string;
  relationshipType: string;
  role: string;
  active: number;
}

interface TestimonyHub extends LinkHub {
  current: number;
  role: string;
}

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
  /** Popular Name Table entries, with split citations for one act joined as in the record table. */
  popularActs: MultiCatalogDataCache['popularActs'];
  titleCounts: Map<string, number>;
  topTitles: [string, number][];
  schemeNameMap: Map<string, string>;
  topSchemes: [string, number][];
  parentHubs: Map<string, ParentHub>;
  ownerHubs: Map<string, OwnerHub>;
  jfcHubs: Map<string, CommitteeHub>;
  hearingHubs: Map<string, TestimonyHub>;
  formerOfficialHubs: Map<string, LinkHub>;
  acceptedWitnessRows: WitnessDecisionRow[];
  witnessAcceptedCount: number;
  distinctWitnessCount: number;
  distinctLobbyistCount: number;
}

export type ExpandedInsightHydrator = (
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
) => InsightDashboard;

/** Largest hubs first, with a stable order when counts tie. */
export function rankHubs<T extends LinkHub>(hubs: Map<string, T>): [string, T][] {
  return Array.from(hubs.entries()).sort(
    (a, b) => b[1].count - a[1].count || a[1].label.localeCompare(b[1].label, 'en-US')
  );
}

export function hubBars<T extends LinkHub>(
  hubs: [string, T][],
  noun: string,
  explorerFilter: (hub: T) => ChartExplorerFilter | undefined
): ComparisonPoint[] {
  return makeBars(
    hubs.map(([, hub]) => ({
      label: hub.label,
      value: hub.count,
      valueLabel: `${hub.count.toLocaleString('en-US')} ${hub.count === 1 ? noun : `${noun}s`}`,
      explorerFilter: explorerFilter(hub),
    }))
  );
}

export function buildExpandedGraphContext(
  data: MultiCatalogDataCache
): ExpandedGraphHydrationContext {
  const relCounts = data.relationshipCounts;
  const refspecDate = data.refspecUpdatedDate || '';
  const entitiesDate = data.entitiesUpdatedDate || data.witnessAsOfDate || '';
  const witnessAsOfDate = data.witnessAsOfDate || entitiesDate;
  const agencyNameMap = new Map(data.agencies.map((a) => [a.resource_iri, a.name]));

  const popularActs = mergeCompatiblePopularActRows(data.popularActs);
  const titleCounts = new Map<string, number>();
  for (const act of popularActs) {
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

  const parentHubs = new Map<string, ParentHub>();
  const ownerHubs = new Map<string, OwnerHub>();
  const jfcHubs = new Map<string, CommitteeHub>();
  const hearingHubs = new Map<string, TestimonyHub>();
  const formerOfficialHubs = new Map<string, LinkHub>();

  for (const e of data.edges) {
    if (
      e.relationshipType === 'ultimate_parent' ||
      e.relationshipType === 'connected_organization'
    ) {
      const k = `${e.objectId}|${e.relationshipType}`;
      const prev = parentHubs.get(k) ?? {
        label: normalizeDisplayName(e.objectLabel),
        relationshipType: e.relationshipType,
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
        label: normalizeDisplayName(e.subjectLabel),
        relationshipType: e.relationshipType,
        relType: formatRelationshipLabel(e.relationshipType),
        count: 0,
        sample: normalizeDisplayName(e.objectLabel),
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
        orgId: e.objectId,
        label: normalizeDisplayName(e.objectLabel),
        relationshipType: e.relationshipType,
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
        label: normalizeDisplayName(e.objectLabel),
        count: 0,
        current: 0,
        role: e.roleDetail || 'Congressional committee testimony',
      };
      prev.count += 1;
      if (e.isCurrent) prev.current += 1;
      hearingHubs.set(e.objectId, prev);
    }

    if (e.relationshipType === 'former_official_of') {
      const prev = formerOfficialHubs.get(e.objectId) ?? { label: normalizeDisplayName(e.objectLabel), count: 0 };
      prev.count += 1;
      formerOfficialHubs.set(e.objectId, prev);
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
    popularActs,
    titleCounts,
    topTitles,
    schemeNameMap,
    topSchemes,
    parentHubs,
    ownerHubs,
    jfcHubs,
    hearingHubs,
    formerOfficialHubs,
    acceptedWitnessRows,
    witnessAcceptedCount: acceptedWitnessRows.length,
    distinctWitnessCount,
    distinctLobbyistCount,
  };
}
