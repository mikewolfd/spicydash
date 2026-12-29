import type { InsightDashboard } from '../../../types/entities.ts';
import { titleCaseOrg } from '../core/coreTypes.ts';
import { directoryDestination } from '../../graph/graphIndexBuilders.ts';
import { namesOfOneEntity, subsidiariesFilter } from '../../tableFilterNames.ts';
import { countStat, rankedBars } from '../insightStats.ts';
import { rankByLinkedRecords } from './entityLinkRankings.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export function hydrateCorporateShadowInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, relationshipSources, relationshipsTable, nowSuffix, entitiesDate } = ctx;
  const subsidiaries = rankByLinkedRecords(data.edges, ['ultimate_parent'], 'subject');
  const parents = rankByLinkedRecords(data.edges, ['ultimate_parent'], 'object');
  const sponsoredPacs = rankByLinkedRecords(data.edges, ['connected_organization'], 'subject');
  const sponsors = rankByLinkedRecords(data.edges, ['connected_organization'], 'object');
  const topParents = parents.slice(0, 10).map((p) => ({ ...p, name: titleCaseOrg(p.label) }));
  const isOneParent = namesOfOneEntity(parents.map((p) => p.label));
  // Never says who has the most: a company's count shows how many of its units registered, not how many it owns.
  const linked = `Federal records link ${subsidiaries.length.toLocaleString('en-US')} subsidiaries to ${parents.length.toLocaleString('en-US')} parent companies, counting past links`;
  const summary = parents.length
    ? `${linked}. They link ${sponsoredPacs.length.toLocaleString('en-US')} political committees to the companies, unions and other groups they name${nowSuffix}.`
    : `The data links ${sponsoredPacs.length.toLocaleString('en-US')} political committees to the companies, unions and other groups they name${nowSuffix}.`;

  return {
    ...base,
    title: 'Corporate parent and committee links',
    ddkTables: relationshipSources,
    dataSource: 'live',
    releaseId: data.entitiesRelease,
    updatedDate: entitiesDate,
    cardHeadline: parents.length
      ? linked
      : `${sponsoredPacs.length.toLocaleString('en-US')} political committees name a connected organization`,
    cardSummary: summary,
    plainSummary: summary,
    stats: [
      countStat({
        key: 'subsidiaries',
        label: 'Subsidiaries linked to a parent company',
        value: subsidiaries.length,
        plainNote: `Owned by ${parents.length.toLocaleString('en-US')} parent companies. Past links are included.`,
        stafferNote: `${relationshipsTable} · ultimate_parent, distinct subsidiaries`,
      }),
      countStat({
        key: 'sponsored-pacs',
        label: 'Political committees with a connected organization',
        value: sponsoredPacs.length,
        plainNote: `They name ${sponsors.length.toLocaleString('en-US')} companies, unions and other groups. Past links are included.`,
        stafferNote: `${relationshipsTable} · connected_organization, distinct committees`,
      }),
    ],
    comparisonChart: {
      id: 'parent-companies-by-subsidiaries',
      title: 'Parent companies with the most subsidiaries in federal records',
      subtitle: `Different subsidiaries linked to each parent${nowSuffix}, including past ones. Only subsidiaries that appear in federal records are counted. A company that registered each clinic or branch separately ranks high, and many large companies own more than are shown here.`,
      variant: 'horizontal',
      primarySeriesName: 'Subsidiaries',
      unit: 'count',
      sourceTable: relationshipsTable,
      points: topParents.map((p) => ({
        label: p.name,
        primaryValue: p.linked.size,
        primaryLabel: `${p.linked.size.toLocaleString('en-US')} subsidiaries`,
        // Some releases do not say which parents are current. Then none counts as current, which is not a fact about them.
        ...(parents.some((parent) => parent.current > 0) ? { meta: `${p.current.toLocaleString('en-US')} current` } : {}),
        destination: directoryDestination(data, p.id),
        tableFilter: isOneParent(p.label) ? { tab: 'ownership', filter: subsidiariesFilter(p.label) } : undefined,
      })),
    },
    tables: [
      {
        ...base.tables[0],
        title: 'Groups connected to the most political committees',
        subtitle: `Different political committees that named each group as their connected organization${nowSuffix}, including past ones. It can be a company, a union, a party or a joint fundraising campaign.`,
        sourceTable: relationshipsTable,
        columns: [
          { key: 'entity', label: 'Connected group' },
          { key: 'pacs', label: 'Political committees', align: 'right', mono: true },
          { key: 'latest', label: 'Newest committee' },
        ],
        rows: sponsors.slice(0, 10).map((s) => ({
          id: s.id,
          cells: {
            entity: titleCaseOrg(s.label),
            pacs: s.linked.size.toLocaleString('en-US'),
            latest: titleCaseOrg(s.latestLabel),
          },
          cellDestinations: { entity: directoryDestination(data, s.id) },
          sortValues: { pacs: s.linked.size },
        })),
        visual: rankedBars(
          'Political committees',
          sponsors.slice(0, 10).map((s) => ({
            id: s.id,
            label: titleCaseOrg(s.label),
            value: s.linked.size,
            valueLabel: s.linked.size.toLocaleString('en-US'),
            destination: directoryDestination(data, s.id),
          }))
        ),
      },
    ],
  };
}
