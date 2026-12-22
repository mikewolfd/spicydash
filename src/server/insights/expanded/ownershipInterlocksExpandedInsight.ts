import type { InsightDashboard } from '../../../types/entities.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { measuredCounts } from '../../dashboardSources.ts';
import { rankingOr, takeawayList } from '../findings.ts';
import { makeBars } from '../extended/extendedHelpers.ts';
import { rankHubs, type ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export function hydrateOwnershipInterlocksInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, relCounts, ownerHubs, relationshipSources, relationshipsTable, nowSuffix, entitiesDate } = ctx;
  const tenPct = relCounts.ten_percent_owner_of ?? 0;
  const dir = relCounts.director_of ?? 0;
  const off = relCounts.officer_of ?? 0;
  const topOwners = rankHubs(ownerHubs).slice(0, 15);
  const leader = topOwners[0]?.[1];
  const counts = measuredCounts(
    'Ownership and board relationships',
    'Relationship records' + nowSuffix + '. One person may appear in several filings.',
    relationshipsTable,
    [
      ['10% owner links', tenPct, 'Reported ownership relationships'],
      ['Director links', dir, 'Board relationships'],
      ['Officer links', off, 'Officer relationships'],
    ]
  );

  return {
    ...base,
    title: 'SEC 10% ownership and corporate boards',
    dataSource: 'live',
    releaseId: data.entitiesRelease,
    updatedDate: entitiesDate,
    cardHeadline: `${tenPct.toLocaleString('en-US')} reported 10% owner links and ${dir.toLocaleString('en-US')} board director roles`,
    cardSummary: `Tracks ${tenPct.toLocaleString('en-US')} reported 10% owner links, ${dir.toLocaleString('en-US')} board director roles, and ${off.toLocaleString('en-US')} officer records${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
    ddkTables: relationshipSources,
    stats: counts.stats,
    comparisonChart: rankingOr(
      {
        id: 'ownership-board-ranking',
        title: 'Owners, directors, and officers with the most company links',
        subtitle: `SEC-reported roles${nowSuffix}, including historical ones. Each role is counted separately.`,
        variant: 'horizontal',
        primarySeriesName: 'Company links',
        unit: 'count',
        sourceTable: relationshipsTable,
        points: makeBars(
          topOwners.map(([, h]) => ({
            label: h.label,
            meta: h.relType,
            value: h.count,
            valueLabel: `${h.count.toLocaleString('en-US')} ${h.count === 1 ? 'link' : 'links'}`,
            explorerFilter: { tab: 'interlocks', filter: normalizeDisplayName(h.label) },
          }))
        ),
      },
      counts.comparisonChart
    ),
    takeaways: takeawayList(
      leader &&
        `${leader.label} has the most company links in one role (${leader.relType}): ${leader.count.toLocaleString('en-US')}.`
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
