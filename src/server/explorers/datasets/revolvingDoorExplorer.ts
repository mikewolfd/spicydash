import type { EntityArchetypeId } from '../../../types/navigation.ts';
import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import { validateArchetypeDestination } from '../../dossiers/linkValidator.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerMultiCatalogData,
  type ExplorerRow,
} from '../explorerCore.ts';

const REVOLVING_DOOR_TABS: DashboardExplorerTab[] = [
  { id: 'former', label: 'Former federal officials', sourceTable: 'spicyentities.projected_relationships' },
  { id: 'witnesses', label: 'Congressional witnesses', sourceTable: 'spicyentities.projected_relationships' },
];

export function transformRevolvingDoorExplorerRows(
  edges: ExplorerMultiCatalogData['edges'],
  activeTab: string,
  resolveOrgDest?: (objectId: string) => { kind: 'archetype'; archetype: EntityArchetypeId; key: string } | { kind: 'none' }
): { rows: ExplorerRow[]; matchedCount: number } {
  const targetRel = activeTab === 'witnesses' ? 'testified_representing' : 'former_official_of';
  const matched = edges
    .filter((e) => e.relationshipType === targetRel)
    .sort((a, b) => (b.validFrom || '').localeCompare(a.validFrom || ''));
  const rows: ExplorerRow[] = matched.slice(0, 2500).map((e, i) => {
    const subj = normalizeDisplayName(e.subjectLabel);
    const obj = normalizeDisplayName(e.objectLabel);
    const dateStr = formatCleanDateToken(e.validFrom) || '—';
    const fallbackOrgDest = {
      kind: 'archetype' as const,
      archetype: (activeTab === 'former' ? 'federal-agency' : 'corporate-family') as EntityArchetypeId,
      key: e.objectId,
    };
    const orgDest = resolveOrgDest ? resolveOrgDest(e.objectId) : fallbackOrgDest;
    return {
      id: `rev-${activeTab}-${i}`,
      _filterVal: obj,
      cells: {
        person: subj,
        org: obj,
        role:
          cleanRoleDetail(e.roleDetail, subj) ||
          (activeTab === 'witnesses' ? 'Congressional witness' : 'Former official'),
        date: dateStr,
      },
      cellDestinations: {
        person: {
          kind: 'archetype' as const,
          archetype: 'lobbyist-witness' as EntityArchetypeId,
          key: e.subjectId,
        },
        ...(orgDest.kind === 'archetype' ? { org: orgDest } : {}),
      },
      sortValues: { date: e.validFrom || '' },
    };
  });
  return { rows, matchedCount: matched.length };
}

export async function loadRevolvingDoorExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const multi = await getMultiCatalogData();
  const activeTab = REVOLVING_DOOR_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'former';
  const { rows, matchedCount } = transformRevolvingDoorExplorerRows(
    multi.edges,
    activeTab,
    (objectId) => {
      const dest = validateArchetypeDestination(
        multi,
        activeTab === 'former' ? 'federal-agency' : 'corporate-family',
        objectId
      );
      return dest.kind === 'archetype' ? dest : { kind: 'none' };
    }
  );
  return {
    title: 'Explore former federal officials and congressional witnesses',
    subtitle:
      activeTab === 'witnesses'
        ? 'Individuals who testified before Congress representing companies, trade groups, or agencies.'
        : 'Former federal officials disclosed on Lobbying Disclosure Act filings.',
    searchPlaceholder: 'Search person, agency, company, or role…',
    sourceTable: 'spicyentities.projected_relationships',
    tabs: REVOLVING_DOOR_TABS,
    activeTab,
    filterLabel: activeTab === 'former' ? 'Agency or body' : 'Organization',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
    sourceTotalRows: matchedCount,
    scannedRows: rows.length,
    columns: [
      { key: 'person', label: 'Person' },
      { key: 'org', label: activeTab === 'former' ? 'Former agency or body' : 'Represented organization' },
      { key: 'role', label: 'Disclosed role' },
      { key: 'date', label: 'Date or filed', mono: true },
    ],
    rows,
  };
}
