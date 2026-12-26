import type { InsightDashboard } from '../../../types/entities.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { truncateText } from '../../../utils/civicPrimitives.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { namesOfOneEntity, tenPercentStakesFilter } from '../../tableFilterNames.ts';
import { titleCaseOrg } from '../core/coreTypes.ts';
import { countStat, rankedBars } from '../insightStats.ts';
import {
  findSharedDirectors,
  groupByIdenticalCompanies,
  rankByLinkedRecords,
  type InvestorGroup,
} from './entityLinkRankings.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

const MAX_ROWS = 10;

function groupName({ names }: InvestorGroup): string {
  const others = names.length - 1;
  const first = titleCaseOrg(names[0]);
  return others === 0 ? first : `${first} and ${countOf(others, 'affiliate', 'affiliates')} with the same list`;
}

/** People on the same boards need not have anything else in common. */
function directorGroupName({ names }: InvestorGroup): string {
  const others = names.length - 1;
  const first = titleCaseOrg(names[0]);
  return others === 0 ? first : `${first} and ${countOf(others, 'other', 'others')} on the same boards`;
}

function rankingTable(params: {
  id: string;
  title: string;
  subtitle: string;
  sourceTable: string;
  groups: InvestorGroup[];
  /** What the first column names. */
  who: string;
  nameOf: (group: InvestorGroup) => string;
}): DataTableSection {
  const top = params.groups.slice(0, MAX_ROWS);
  return {
    id: params.id,
    title: params.title,
    subtitle: params.subtitle,
    sourceTable: params.sourceTable,
    columns: [
      { key: 'investor', label: params.who },
      { key: 'companies', label: 'Companies', align: 'right', mono: true },
      { key: 'latest', label: 'Newest company' },
    ],
    rows: top.map((group) => ({
      id: group.id,
      cells: {
        investor: params.nameOf(group),
        companies: group.companies.length.toLocaleString('en-US'),
        latest: titleCaseOrg(group.latestCompany),
      },
      sortValues: { companies: group.companies.length },
    })),
    visual: rankedBars(
      'Companies',
      top.map((group) => ({
        id: group.id,
        label: truncateText(params.nameOf(group), 60, '…'),
        sublabel: `Newest: ${titleCaseOrg(group.latestCompany)}`,
        value: group.companies.length,
        valueLabel: `${group.companies.length.toLocaleString('en-US')} companies`,
        detail: truncateText(group.companies.map(titleCaseOrg).join(', '), 240, '…'),
      }))
    ),
  };
}

export function hydrateOwnershipInterlocksInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, relationshipSources, relationshipsTable, nowSuffix, entitiesDate } = ctx;
  const directors = rankByLinkedRecords(data.boardEdges, ['director_of'], 'subject');
  const owners = rankByLinkedRecords(data.edges, ['ten_percent_owner_of'], 'subject');
  const ownedCompanies = rankByLinkedRecords(data.edges, ['ten_percent_owner_of'], 'object');
  const shared = findSharedDirectors(directors);
  const directorGroups = groupByIdenticalCompanies(
    directors.filter((d) => d.linked.size > 1)
  );
  const ownerGroups = groupByIdenticalCompanies(owners);
  const topOwner = ownerGroups[0];
  const isOneOwner = namesOfOneEntity(owners.map((o) => o.label));
  const summary = `${shared.companies.toLocaleString('en-US')} companies share a director with at least one other company, forming ${shared.companyPairs.toLocaleString('en-US')} pairs. ${owners.length.toLocaleString('en-US')} investors report owning more than 10% of a company${nowSuffix}.`;

  return {
    ...base,
    title: 'SEC 10% ownership and corporate boards',
    dataSource: 'live',
    releaseId: data.entitiesRelease,
    updatedDate: entitiesDate,
    cardHeadline: topOwner
      ? `${groupName(topOwner)} reported stakes above 10% in ${countOf(topOwner.companies.length, 'company', 'companies')}, and no other investor reported more`
      : `${shared.companies.toLocaleString('en-US')} companies share a director with at least one other company`,
    cardSummary: summary,
    plainSummary: summary,
    ddkTables: relationshipSources,
    stats: [
      countStat({
        key: 'owners',
        label: '10% owners',
        value: owners.length,
        plainNote: `Investors that report owning more than 10% of a company, across ${ownedCompanies.length.toLocaleString('en-US')} companies`,
        stafferNote: `${relationshipsTable} · ten_percent_owner_of, distinct owners`,
        targetSectionId: 'ownership-hubs-table',
      }),
      countStat({
        key: 'shared-director-companies',
        label: 'Companies sharing a director',
        value: shared.companies,
        plainNote: `${shared.companyPairs.toLocaleString('en-US')} pairs of companies report the same person or firm as a director`,
        scopeNote: 'Counts board seats that people and firms report to the SEC',
        stafferNote: `${relationshipsTable} · director_of, shared by two or more companies`,
        targetSectionId: 'shared-directors-table',
      }),
    ],
    comparisonChart: {
      id: 'ten-percent-owners-by-companies',
      title: 'Investors with stakes above 10% in the most companies',
      subtitle: `Companies in which each investor reports owning more than 10%${nowSuffix}. Filers that report exactly the same companies share one bar.`,
      variant: 'horizontal',
      primarySeriesName: 'Companies',
      unit: 'count',
      sourceTable: relationshipsTable,
      points: ownerGroups.slice(0, 7).map((group) => ({
        label: groupName(group),
        primaryValue: group.companies.length,
        primaryLabel: `${group.companies.length.toLocaleString('en-US')} companies`,
        tableFilter: isOneOwner(group.names[0])
          ? { tab: 'interlocks', filter: tenPercentStakesFilter(group.names[0]) }
          : undefined,
      })),
    },
    takeaways: [],
    tables: [
      rankingTable({
        id: base.tables[0]?.id ?? 'ownership-hubs-table',
        title: 'Investors with stakes above 10% in the most companies',
        subtitle: 'Filers that report exactly the same companies are shown on one row.',
        sourceTable: relationshipsTable,
        groups: ownerGroups,
        who: 'Investor',
        nameOf: groupName,
      }),
      ...(directorGroups.length > 0
        ? [
            rankingTable({
              id: 'shared-directors-table',
              title: 'People and firms on the boards of the most companies',
              subtitle:
                'An investment firm files as a director when one of its people sits on the board. Those who report exactly the same companies are shown on one row. The SEC puts surnames first.',
              sourceTable: relationshipsTable,
              groups: directorGroups,
              who: 'Director',
              nameOf: directorGroupName,
            }),
          ]
        : []),
    ],
  };
}
