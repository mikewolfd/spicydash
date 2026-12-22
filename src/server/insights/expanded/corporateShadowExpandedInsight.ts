import type { InsightDashboard } from '../../../types/entities.ts';
import { measuredCounts } from '../../dashboardSources.ts';
import { formatNameInRole } from '../../graph/edgeLabels.ts';
import { rankingOr, takeawayList } from '../findings.ts';
import {
  hubBars,
  rankHubs,
  type ExpandedGraphHydrationContext,
} from './expandedGraphHelpers.ts';

export function hydrateCorporateShadowInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, relCounts, parentHubs, relationshipSources, relationshipsTable, nowSuffix, entitiesDate } = ctx;
  const upCount = relCounts.ultimate_parent ?? 0;
  const connCount = relCounts.connected_organization ?? 0;
  const rankedHubs = rankHubs(parentHubs);
  const topParents = rankedHubs.slice(0, 15);
  const parentRanking = rankedHubs.filter(([, h]) => h.relationshipType === 'ultimate_parent');
  const sponsorRanking = rankedHubs.filter(
    ([, h]) => h.relationshipType === 'connected_organization'
  );
  const topParent = parentRanking[0]?.[1];
  const topSponsor = sponsorRanking[0]?.[1];
  const counts = measuredCounts(
    'Parent and committee relationships',
    'Counts of relationship records' + nowSuffix + ', including historical links.',
    relationshipsTable,
    [
      ['Ultimate parent', upCount, 'Subsidiary to parent links'],
      ['Connected organization', connCount, 'Political committee to organization links'],
    ]
  );

  return {
    ...base,
    title: 'Corporate parent and committee links',
    ddkTables: relationshipSources,
    stats: counts.stats,
    comparisonChart: rankingOr(
      {
        id: 'corporate-parent-ranking',
        title: 'Parent companies with the most recorded subsidiaries',
        subtitle: `Subsidiary links${nowSuffix}, including historical ones.`,
        variant: 'horizontal',
        primarySeriesName: 'Subsidiary links',
        unit: 'count',
        sourceTable: relationshipsTable,
        points: hubBars(parentRanking, 'subsidiary link', (hub) => ({
          tab: 'ownership',
          filter: formatNameInRole(hub.label, hub.relationshipType),
        })),
      },
      counts.comparisonChart
    ),
    takeaways: takeawayList(
      topParent &&
        `${topParent.label} has the most recorded subsidiaries, with ${topParent.count.toLocaleString('en-US')} links.`,
      topSponsor &&
        `${topSponsor.label} is connected to the most political committees, with ${topSponsor.count.toLocaleString('en-US')} links.`
    ),
    dataSource: 'live',
    releaseId: data.entitiesRelease,
    updatedDate: entitiesDate,
    cardHeadline: `${upCount.toLocaleString('en-US')} corporate parent links and ${connCount.toLocaleString('en-US')} committee-to-organization links`,
    cardSummary: `Links ${upCount.toLocaleString('en-US')} corporate parent relationships and ${connCount.toLocaleString('en-US')} FEC committee relationships across ${data.edges.length.toLocaleString('en-US')} indexed relationship records${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
    plainSummary: `Connects parent corporations, subsidiaries, and FEC-affiliated political action committees across ${data.edges.length.toLocaleString('en-US')} indexed relationship records${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
    tables: [
      {
        ...base.tables[0],
        sourceTable: relationshipsTable,
        rows: topParents.map(([id, h]) => ({
          id,
          cells: {
            entity: h.label,
            type: h.type,
            edges: h.count.toLocaleString('en-US'),
            conflicts: String(h.conflicts),
          },
        })),
      },
    ],
  };
}
