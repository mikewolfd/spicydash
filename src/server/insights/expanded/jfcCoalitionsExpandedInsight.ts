import type { InsightDashboard } from '../../../types/entities.ts';
import type { GraphEdgeRecord } from '../../../types/graph.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { titleCaseOrg } from '../core/coreTypes.ts';
import { directoryDestination } from '../../graph/graphIndexBuilders.ts';
import { countStat } from '../insightStats.ts';
import { rankByLinkedRecords, type LinkRanking } from './entityLinkRankings.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

const COALITION_TYPES: Record<string, string> = {
  joint_fundraising_participant: 'Joint fundraising committee',
  leadership_pac_sponsor: 'Leadership PAC',
};

/** The FEC lists one candidate for most joint committees, so who else took part is usually unknown. */
function describeNamedCandidates(edges: GraphEdgeRecord[]): string {
  const committees = rankByLinkedRecords(edges, ['joint_fundraising_participant'], 'object');
  const single = committees.filter((c) => c.linked.size === 1).length;
  return `The source names only one candidate for ${single.toLocaleString('en-US')} of the ${committees.length.toLocaleString('en-US')} joint committees, so other candidates who took part are often missing.`;
}

export const JFC_CANDIDATES_TABLE_ID = 'jfc-candidates-table';

/** Coalitions that are still running come first, then those with the most candidates. */
function rankCoalitions(ctx: ExpandedGraphHydrationContext) {
  return Object.entries(COALITION_TYPES)
    .flatMap(([type, role]) =>
      rankByLinkedRecords(ctx.data.edges, [type], 'object').map((c) => ({ ...c, role }))
    )
    .sort(
      (a, b) =>
        Number(b.current > 0) - Number(a.current > 0) ||
        b.linked.size - a.linked.size ||
        b.latest.localeCompare(a.latest) ||
        a.label.localeCompare(b.label)
    );
}

function candidateTable(
  candidates: LinkRanking[],
  ctx: ExpandedGraphHydrationContext
): DataTableSection {
  const top = candidates.slice(0, 10);
  const { data, relationshipsTable, nowSuffix } = ctx;
  return {
    id: JFC_CANDIDATES_TABLE_ID,
    title: 'Candidates named on the most joint fundraising committees',
    subtitle: `Different joint fundraising committees that name each candidate${nowSuffix}, including past ones. ${describeNamedCandidates(data.edges)}`,
    sourceTable: relationshipsTable,
    columns: [
      { key: 'candidate', label: 'Candidate' },
      { key: 'committees', label: 'Committees', align: 'right', mono: true },
      { key: 'latest', label: 'Newest committee' },
    ],
    rows: top.map((c) => ({
      id: c.id,
      cells: {
        candidate: c.label,
        committees: c.linked.size.toLocaleString('en-US'),
        latest: titleCaseOrg(c.latestLabel),
      },
      cellDestinations: { candidate: directoryDestination(data, c.id) },
      sortValues: { committees: c.linked.size },
    })),
  };
}

export function hydrateJfcCoalitionsInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, relationshipSources, relationshipsTable, nowSuffix, entitiesDate } = ctx;
  const committeeCount = (type: string, side: 'subject' | 'object' = 'object') =>
    rankByLinkedRecords(data.edges, [type], side).length;
  const jointCommittees = committeeCount('joint_fundraising_participant');
  const leadershipPacs = committeeCount('leadership_pac_sponsor');
  const candidates = rankByLinkedRecords(data.edges, ['joint_fundraising_participant'], 'subject');
  const coalitions = rankCoalitions(ctx);
  const top = candidates[0];
  const headline = top
    ? `${top.label} is named on ${top.linked.size.toLocaleString('en-US')} joint fundraising committees, the most in FEC records, but most of those records name only one candidate`
    : `${leadershipPacs.toLocaleString('en-US')} leadership PACs are on record`;
  const summary = `${headline}. The data covers ${jointCommittees.toLocaleString('en-US')} joint fundraising committees and ${leadershipPacs.toLocaleString('en-US')} leadership PACs${nowSuffix}.`;

  return {
    ...base,
    title: 'Joint fundraising and leadership PACs',
    dataSource: 'live',
    releaseId: data.entitiesRelease,
    updatedDate: entitiesDate,
    cardHeadline: headline,
    cardSummary: summary,
    plainSummary: summary,
    ddkTables: relationshipSources,
    stats: [
      countStat({
        key: 'joint-committees',
        label: 'Joint fundraising committees with a named candidate',
        value: jointCommittees,
        plainNote: `They name ${candidates.length.toLocaleString('en-US')} different candidates. Past committees are included.`,
        scopeNote: describeNamedCandidates(data.edges),
        stafferNote: `${relationshipsTable} · joint_fundraising_participant, distinct committees`,
        targetSectionId: JFC_CANDIDATES_TABLE_ID,
      }),
      countStat({
        key: 'leadership-pacs',
        label: 'Leadership PACs linked to a politician',
        value: leadershipPacs,
        plainNote: 'Run by politicians to support other candidates. Past ones are included.',
        stafferNote: `${relationshipsTable} · leadership_pac_sponsor, distinct committees`,
      }),
    ],
    comparisonChart: {
      id: 'jfc-candidates-chart',
      title: 'Candidates named on the most joint fundraising committees',
      subtitle: `Different committees that name each candidate${nowSuffix}, including past ones. ${describeNamedCandidates(data.edges)}`,
      variant: 'horizontal',
      primarySeriesName: 'Joint fundraising committees',
      unit: 'count',
      sourceTable: relationshipsTable,
      points: candidates.slice(0, 7).map((c) => ({
        label: c.label,
        primaryValue: c.linked.size,
        primaryLabel: c.linked.size.toLocaleString('en-US'),
        destination: directoryDestination(data, c.id),
      })),
    },
    tables: [
      ...(candidates.length > 0 ? [candidateTable(candidates, ctx)] : []),
      {
        ...base.tables[0],
        title: 'Joint fundraising committees and leadership PACs',
        subtitle:
          'Committees with a current link come first, then those that name the most candidates.',
        sourceTable: relationshipsTable,
        totalMatches: coalitions.length,
        columns: [
          { key: 'committee', label: 'Committee' },
          { key: 'role', label: 'Type' },
          { key: 'members', label: 'Candidates named', align: 'right', mono: true },
          { key: 'status', label: 'Current?' },
        ],
        rows: coalitions.slice(0, 15).map((c) => ({
          id: c.id,
          cells: {
            committee: titleCaseOrg(c.label),
            role: c.role,
            members: c.linked.size.toLocaleString('en-US'),
            status: c.current > 0 ? 'Yes' : 'No',
          },
          sortValues: { members: c.linked.size },
        })),
      },
    ],
  };
}
