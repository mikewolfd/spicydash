import type { InsightDashboard } from '../../../types/entities.ts';
import { extractConflictTriangles } from '../../../utils/graphKernel.ts';
import { measuredCounts } from '../../dashboardSources.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export function hydratePreFlaggedConflictsInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, relCounts, relationshipSources, relationshipsTable, entitiesDate } = ctx;
  const conflicts = data.conflictEdgeCount;
  const currentConflicts = data.edges.filter((e) => e.conflict && e.isCurrent).length;
  const former = relCounts.former_official_of ?? 0;
  const conflictSample = extractConflictTriangles(data.edges, 18);

  return {
    ...base,
    title: 'Relationship data flags and former officials',
    ddkTables: relationshipSources,
    comparisonChart: measuredCounts(
      'Flagged relationships by status',
      'A data flag indicates a disagreement in source records. It does not establish misconduct.',
      relationshipsTable,
      [
        ['Current', currentConflicts, 'Flagged and marked current'],
        ['Other', conflicts - currentConflicts, 'Flagged without current status'],
      ]
    ).comparisonChart,
    dataSource: 'live',
    releaseId: data.entitiesRelease,
    updatedDate: entitiesDate,
    cardHeadline: `${conflicts.toLocaleString('en-US')} relationship data conflict flags (${currentConflicts.toLocaleString('en-US')} current)`,
    cardSummary: `Source-record disagreement flags (not ethics conflicts or misconduct findings) alongside ${former.toLocaleString('en-US')} former-official links${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
    plainSummary:
      'Tracks entity relationship records carrying a data conflict flag (where source records disagree or require review, not a finding of misconduct) alongside recorded former-official role transitions.',
    whyItMatters: '',
    stats: [
      {
        label: 'Data conflict flags',
        value: conflicts.toLocaleString('en-US'),
        scopeNote: `${currentConflicts.toLocaleString('en-US')} marked current · not ethics conflicts`,
        plainNote: 'Relationship records where source filings disagree or require review',
        stafferNote: 'spicyentities.projected_relationships · conflict = true',
      },
      {
        label: 'Current conflict flags',
        value: currentConflicts.toLocaleString('en-US'),
        scopeNote: `Out of ${conflicts.toLocaleString('en-US')} total flagged records`,
        plainNote: 'Flagged relationship records marked as currently active',
        stafferNote: 'conflict = true AND is_current = true',
      },
      {
        label: 'Former official links',
        value: former.toLocaleString('en-US'),
        plainNote: 'Recorded former-official organizational relationships',
        stafferNote: 'spicyentities.projected_relationships · former_official_of',
      },
      {
        label: 'Indexed relationships',
        value: data.edges.length.toLocaleString('en-US'),
        plainNote: data.projectedAsOfDate
          ? `Total indexed entity relationships as of ${data.projectedAsOfDate}`
          : 'Total indexed entity relationships in this release',
        stafferNote: 'spicyentities.projected_relationships',
      },
    ],
    tables: [
      {
        ...base.tables[0],
        sourceTable: relationshipsTable,
        title: 'Flagged relationship records and former-official links',
        subtitle:
          'Data conflict flags indicate source-record disagreement or overlapping dates for manual verification, not a finding of wrongdoing.',
        scopeNote: `${currentConflicts.toLocaleString('en-US')} of ${conflicts.toLocaleString('en-US')} flagged relationship records are marked current.`,
        rows: conflictSample.map((c) => ({
          id: c.id,
          cells: {
            subject: c.officialName,
            relType: c.relationshipType,
            object: c.organizationName,
            status:
              c.conflictKind === 'relationship-conflict'
                ? 'Data conflict flag'
                : 'Former official',
          },
        })),
      },
    ],
  };
}
