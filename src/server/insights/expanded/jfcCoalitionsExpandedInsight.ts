import type { InsightDashboard } from '../../../types/entities.ts';
import { measuredCounts } from '../../dashboardSources.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export function hydrateJfcCoalitionsInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, relCounts, jfcHubs, relationshipSources, relationshipsTable, nowSuffix, entitiesDate } = ctx;
  const jfc = relCounts.joint_fundraising_participant ?? 0;
  const lpac = relCounts.leadership_pac_sponsor ?? 0;
  const pcc = relCounts.principal_campaign_committee ?? 0;
  const auth = relCounts.authorized_committee ?? 0;
  const topJfc = Array.from(jfcHubs.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 15);

  return {
    ...base,
    title: 'Joint fundraising and leadership PACs',
    dataSource: 'live',
    releaseId: data.entitiesRelease,
    updatedDate: entitiesDate,
    cardHeadline: `${jfc.toLocaleString('en-US')} joint fundraising links and ${lpac.toLocaleString('en-US')} leadership PAC sponsor links`,
    cardSummary: `Maps ${jfc.toLocaleString('en-US')} joint fundraising links, ${lpac.toLocaleString('en-US')} leadership PAC sponsor links, and ${pcc.toLocaleString('en-US')} principal campaign committee links${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
    ddkTables: relationshipSources,
    ...measuredCounts(
      'Campaign committee relationships',
      'Records by relationship type' + nowSuffix + ', including historical links.',
      relationshipsTable,
      [
        ['Principal committee', pcc, 'Principal campaign committee links'],
        ['Authorized committee', auth, 'Authorized committee links'],
        ['Joint fundraising', jfc, 'Participant links'],
        ['Leadership PAC', lpac, 'Sponsor links'],
      ]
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
