import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import { formatRelationshipLabel } from '../../../utils/formatters.ts';
import { queryConflictTriangles } from '../../graph/graphQueries.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerRow,
} from '../explorerCore.ts';

export async function loadPreFlaggedConflictsExplorer(): Promise<ExplorerDataset> {
  const res = await queryConflictTriangles('relationship-conflict', Number.POSITIVE_INFINITY);
  const rows: ExplorerRow[] = res.items.map((item, i) => ({
    id: `conf-${item.id}-${i}`,
    _filterVal: formatRelationshipLabel(item.relationshipType),
    cells: {
      person: normalizeDisplayName(item.officialName),
      relation: formatRelationshipLabel(item.relationshipType),
      org: normalizeDisplayName(item.organizationName),
      detail: cleanRoleDetail(item.roleDetail, item.officialName) || '—',
    },
    cellDestinations: {
      ...(item.subjectDestination ? { person: item.subjectDestination } : {}),
      ...(item.objectDestination ? { org: item.objectDestination } : {}),
    },
  }));
  return {
    title: 'Explore source disagreements',
    subtitle: 'Records where two federal registries differ on a role or date. A disagreement is not a finding of misconduct.',
    searchPlaceholder: 'Search person, organization, or role…',
    sourceTable: 'spicyentities.projected_relationships',
    activeTab: 'relationship-conflict',
    filterLabel: 'Relationship',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: res.totalConflicts,
    scannedRows: rows.length,
    columns: [
      { key: 'person', label: 'Person or organization' },
      { key: 'relation', label: 'Relationship' },
      { key: 'org', label: 'Connected record' },
      { key: 'detail', label: 'Detail' },
    ],
    rows,
  };
}
