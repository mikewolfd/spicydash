import type { InsightDashboard } from '../../../types/entities.ts';
import { measuredCounts } from '../../dashboardSources.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export function hydrateOwnershipInterlocksInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, relCounts, ownerHubs, relationshipSources, relationshipsTable, nowSuffix, entitiesDate } = ctx;
  const tenPct = relCounts.ten_percent_owner_of ?? 0;
  const dir = relCounts.director_of ?? 0;
  const off = relCounts.officer_of ?? 0;
  const topOwners = Array.from(ownerHubs.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 15);

  return {
    ...base,
    title: 'SEC 10% ownership and corporate boards',
    dataSource: 'live',
    releaseId: data.entitiesRelease,
    updatedDate: entitiesDate,
    cardHeadline: `${tenPct.toLocaleString('en-US')} reported 10% owner links and ${dir.toLocaleString('en-US')} board director roles`,
    cardSummary: `Tracks ${tenPct.toLocaleString('en-US')} reported 10% owner links, ${dir.toLocaleString('en-US')} board director roles, and ${off.toLocaleString('en-US')} officer records${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
    ddkTables: relationshipSources,
    ...measuredCounts(
      'Ownership and board relationships',
      'Relationship records' + nowSuffix + '. One person may appear in several filings.',
      relationshipsTable,
      [
        ['10% owner links', tenPct, 'Reported ownership relationships'],
        ['Director links', dir, 'Board relationships'],
        ['Officer links', off, 'Officer relationships'],
      ]
    ),
    tables: [
      {
        ...base.tables[0],
        sourceTable: relationshipsTable,
        rows: topOwners.map(([id, h]) => ({
          id,
          cells: {
            subject: h.label,
            relType: h.relType,
            targets: h.count.toLocaleString('en-US'),
            sample: h.sample,
          },
        })),
      },
    ],
  };
}
