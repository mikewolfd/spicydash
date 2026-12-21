import type { InsightDashboard } from '../../../types/entities.ts';
import { measuredCounts } from '../../dashboardSources.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export function hydrateCorporateShadowInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, relCounts, parentHubs, relationshipSources, relationshipsTable, nowSuffix, entitiesDate } = ctx;
  const upCount = relCounts.ultimate_parent ?? 0;
  const connCount = relCounts.connected_organization ?? 0;
  const topParents = Array.from(parentHubs.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 15);

  return {
    ...base,
    title: 'Corporate parent and committee links',
    ddkTables: relationshipSources,
    ...measuredCounts(
      'Parent and committee relationships',
      'Counts of relationship records' + nowSuffix + ', including historical links.',
      relationshipsTable,
      [
        ['Ultimate parent', upCount, 'Subsidiary to parent links'],
        ['Connected organization', connCount, 'Political committee to organization links'],
      ]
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
