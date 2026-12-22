import type { InsightDashboard } from '../../../types/entities.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { extractConflictTriangles } from '../../../utils/graphKernel.ts';
import { measuredCounts } from '../../dashboardSources.ts';
import { partOf, rankingOr, takeawayList } from '../findings.ts';
import {
  hubBars,
  rankHubs,
  type ExpandedGraphHydrationContext,
} from './expandedGraphHelpers.ts';

export function hydratePreFlaggedConflictsInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const {
    data,
    relCounts,
    formerOfficialHubs,
    relationshipSources,
    relationshipsTable,
    nowSuffix,
    entitiesDate,
  } = ctx;
  const conflicts = data.conflictEdgeCount;
  const currentConflicts = data.edges.filter((e) => e.conflict && e.isCurrent).length;
  const former = relCounts.former_official_of ?? 0;
  const conflictSample = extractConflictTriangles(data.edges, 18);
  const officeRanking = rankHubs(formerOfficialHubs);
  const topOffice = officeRanking[0]?.[1];

  return {
    ...base,
    title: base.title,
    ddkTables: relationshipSources,
    comparisonChart: rankingOr(
      {
        id: 'former-official-office-ranking',
        title: 'Offices named most often by former officials',
        subtitle: `Prior government service disclosed on lobbying filings${nowSuffix}. One person can have several links.`,
        variant: 'horizontal',
        primarySeriesName: 'Former-official links',
        unit: 'count',
        sourceTable: relationshipsTable,
        points: hubBars(officeRanking, 'link', (hub) => ({
          tab: 'former',
          filter: normalizeDisplayName(hub.label),
        })),
      },
      measuredCounts(
        'Source-disagreement records by status',
        'A data flag indicates a disagreement between source records. It does not establish misconduct.',
        relationshipsTable,
        [
          ['Current', currentConflicts, 'Marked current in source data'],
          ['Other', conflicts - currentConflicts, 'Not marked current'],
        ]
      ).comparisonChart
    ),
    takeaways: takeawayList(
      topOffice &&
        `Former officials name ${topOffice.label} most often: ${partOf(topOffice.count, former, 'links')}.`,
      conflicts > 0 &&
        `Two public sources disagree on ${conflicts.toLocaleString('en-US')} relationship records, and ${currentConflicts.toLocaleString('en-US')} of those are marked current. A disagreement is not a finding of misconduct.`
    ),
    dataSource: 'live',
    releaseId: data.entitiesRelease,
    updatedDate: entitiesDate,
    cardHeadline: `${conflicts.toLocaleString('en-US')} source disagreements (${currentConflicts.toLocaleString('en-US')} marked current)`,
    cardSummary: `Records where two public sources disagree (not ethics violations or misconduct findings) alongside ${former.toLocaleString('en-US')} former-official links${data.projectedAsOfDate ? ` (as of ${data.projectedAsOfDate})` : ''}.`,
    plainSummary:
      'Tracks linked records where two federal sources disagree on a role or date (not a finding of misconduct) alongside recorded former-official role transitions.',
    whyItMatters: '',
    stats: [
      {
        label: 'Source disagreements',
        value: conflicts.toLocaleString('en-US'),
        numericValue: conflicts,
        unitKind: 'count' as const,
        scopeNote: `${currentConflicts.toLocaleString('en-US')} marked current · not ethics violations`,
        plainNote: 'Relationship records where two public sources disagree',
        stafferNote: 'spicyentities.projected_relationships · conflict = true',
      },
      {
        label: 'Current source disagreements',
        value: currentConflicts.toLocaleString('en-US'),
        numericValue: currentConflicts,
        unitKind: 'count' as const,
        scopeNote: `Out of ${conflicts.toLocaleString('en-US')} total disagreements`,
        plainNote: 'Source disagreements on relationship records marked currently active',
        stafferNote: 'conflict = true AND is_current = true',
      },
      {
        label: 'Former official links',
        value: former.toLocaleString('en-US'),
        numericValue: former,
        unitKind: 'count' as const,
        plainNote: 'Recorded former-official organizational relationships',
        stafferNote: 'spicyentities.projected_relationships · former_official_of',
      },
      {
        label: 'Indexed relationships',
        value: data.edges.length.toLocaleString('en-US'),
        numericValue: data.edges.length,
        unitKind: 'count' as const,
        plainNote: data.projectedAsOfDate
          ? `Total indexed relationship records as of ${data.projectedAsOfDate}`
          : 'Total indexed relationship records in our data',
        stafferNote: 'spicyentities.projected_relationships',
      },
    ],
    tables: [
      {
        ...base.tables[0],
        sourceTable: relationshipsTable,
        title: 'Source-disagreement records and former-official links',
        subtitle:
          'Source disagreements note where two public source files show conflicting values or overlapping dates for manual verification, not a finding of wrongdoing.',
        scopeNote: `${currentConflicts.toLocaleString('en-US')} of ${conflicts.toLocaleString('en-US')} source-disagreement records are marked current.`,
        rows: conflictSample.map((c) => ({
          id: c.id,
          cells: {
            subject: c.officialName,
            relType: c.relationshipType,
            object: c.organizationName,
            status:
              c.conflictKind === 'relationship-conflict'
                ? 'Source disagreement'
                : 'Former official',
          },
        })),
      },
    ],
  };
}
