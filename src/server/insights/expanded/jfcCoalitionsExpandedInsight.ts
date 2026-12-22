import type { InsightDashboard } from '../../../types/entities.ts';
import { measuredCounts } from '../../dashboardSources.ts';
import { rankingOr, takeawayList } from '../findings.ts';
import {
  hubBars,
  rankHubs,
  type ExpandedGraphHydrationContext,
} from './expandedGraphHelpers.ts';

function describeCurrentLinks(total: number, current: number): string {
  if (current === 0) return 'None are marked current.';
  if (current === total) return 'All are marked current.';
  return current === 1
    ? 'One is marked current.'
    : `${current.toLocaleString('en-US')} are marked current.`;
}

export function hydrateJfcCoalitionsInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, relCounts, jfcHubs, relationshipSources, relationshipsTable, nowSuffix, entitiesDate } = ctx;
  const jfc = relCounts.joint_fundraising_participant ?? 0;
  const lpac = relCounts.leadership_pac_sponsor ?? 0;
  const pcc = relCounts.principal_campaign_committee ?? 0;
  const auth = relCounts.authorized_committee ?? 0;
  const rankedHubs = rankHubs(jfcHubs);
  const topJfc = rankedHubs.slice(0, 15);
  const jointRanking = rankedHubs.filter(
    ([, h]) => h.relationshipType === 'joint_fundraising_participant'
  );
  const leader = jointRanking[0]?.[1];
  const counts = measuredCounts(
    'Campaign committee relationships',
    'Records by relationship type' + nowSuffix + ', including historical links.',
    relationshipsTable,
    [
      ['Principal committee', pcc, 'Principal campaign committee links'],
      ['Authorized committee', auth, 'Authorized committee links'],
      ['Joint fundraising', jfc, 'Participant links'],
      ['Leadership PAC', lpac, 'Sponsor links'],
    ]
  );

  return {
    ...base,
    title: 'Joint fundraising and leadership PACs',
    dataSource: 'live',
    releaseId: data.entitiesRelease,
    updatedDate: entitiesDate,
    cardHeadline: `${jfc.toLocaleString('en-US')} joint fundraising links and ${lpac.toLocaleString('en-US')} leadership PAC sponsor links`,
    cardSummary: `Maps ${jfc.toLocaleString('en-US')} joint fundraising links, ${lpac.toLocaleString('en-US')} leadership PAC sponsor links, and ${pcc.toLocaleString('en-US')} principal campaign committee links${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
    ddkTables: relationshipSources,
    stats: counts.stats,
    comparisonChart: rankingOr(
      {
        id: 'joint-fundraising-ranking',
        title: 'Committees with the most joint fundraising links',
        subtitle: `FEC joint fundraising records${nowSuffix}, including historical links.`,
        variant: 'horizontal',
        primarySeriesName: 'Joint fundraising links',
        unit: 'count',
        sourceTable: relationshipsTable,
        points: hubBars(jointRanking, 'link', (hub) => {
          const fecId = data.orgMetaById.get(hub.orgId)?.fecCommitteeId;
          return fecId ? { tab: 'committees', query: fecId } : undefined;
        }),
      },
      counts.comparisonChart
    ),
    takeaways: takeawayList(
      leader &&
        `${leader.label} has the most joint fundraising links: ${leader.count.toLocaleString('en-US')}. ${describeCurrentLinks(leader.count, leader.active)}`
    ),
    tables: [
      {
        ...base.tables[0],
        sourceTable: relationshipsTable,
        rows: topJfc.map(([id, h]) => ({
          id,
          cells: {
            committee: h.label,
            role: h.role,
            members: h.count.toLocaleString('en-US'),
            status: h.active.toLocaleString('en-US'),
          },
        })),
      },
    ],
  };
}
