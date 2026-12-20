import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import { formatRelationshipLabel } from '../../../utils/formatters.ts';
import { queryConflictTriangles } from '../../graph/graphQueries.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

const CONFLICT_TABS: DashboardExplorerTab[] = [
  { id: 'relationship-conflict', label: 'Source Data Discrepancy Flags', sourceTable: 'spicyentities.projected_relationships' },
  { id: 'revolving-door', label: 'Former Federal Officials', sourceTable: 'spicyentities.projected_relationships' },
];

export async function loadPreFlaggedConflictsExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = CONFLICT_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'relationship-conflict';
  const res = await queryConflictTriangles(activeTab, 80);
  const rows: ExplorerRow[] = res.items.map((item, i) => ({
    id: `conf-${item.id}-${i}`,
    _filterVal: formatRelationshipLabel(item.relationshipType),
    cells: {
      person: normalizeDisplayName(item.officialName),
      relation: formatRelationshipLabel(item.relationshipType),
      org: normalizeDisplayName(item.organizationName),
      detail: cleanRoleDetail(item.roleDetail, item.officialName) || '—',
      category:
        item.conflictKind === 'relationship-conflict' ? 'Data discrepancy flag' : 'Former official',
    },
    cellDestinations: {
      ...(item.subjectDestination ? { person: item.subjectDestination } : {}),
      ...(item.objectDestination ? { org: item.objectDestination } : {}),
    },
  }));
  return {
    title: 'Explore Source Data Conflict Flags & Former Officials',
    subtitle: 'Data discrepancy flags highlight disagreements between federal registries (not findings of misconduct); former official rows are kept in a separate tab.',
    searchPlaceholder: 'Search person, organization, or role...',
    sourceTable: 'spicyentities.projected_relationships',
    tabs: CONFLICT_TABS,
    activeTab,
    filterLabel: 'Relationship',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: res.totalConflicts,
    scannedRows: rows.length,
    columns: [
      { key: 'person', label: 'Person or Organization' },
      { key: 'relation', label: 'Relationship' },
      { key: 'org', label: 'Connected Entity' },
      { key: 'detail', label: 'Detail' },
      { key: 'category', label: 'Category' },
    ],
    rows,
  };
}
