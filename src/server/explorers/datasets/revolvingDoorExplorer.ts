import type { EntityArchetypeId } from '../../../types/navigation.ts';
import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import { validateArchetypeDestination } from '../../dossiers/linkValidator.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerMultiCatalogData,
  type ExplorerRow,
} from '../explorerCore.ts';
import { sortDescendingBy } from './explorerDatasetHelpers.ts';
import {
  readDatePrecisions,
  readLobbyistFirms,
  type LobbyistFirmLink,
} from './relationshipSourceRows.ts';
import { logDegradedRead } from '../../logger.ts';
import { knownIsoDate } from '../../../utils/recordDates.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

const REVOLVING_DOOR_TABS: DashboardExplorerTab[] = [
  { id: 'former', label: 'Former federal officials', sourceTable: 'spicyentities.projected_relationships' },
  { id: 'witnesses', label: 'Congressional witnesses', sourceTable: 'spicyentities.projected_relationships' },
];

function relationshipTypeFor(activeTab: string): string {
  return activeTab === 'witnesses' ? 'testified_representing' : 'former_official_of';
}

/**
 * Writes a date only as exactly as the source knows it. Many hearing records carry a stand-in
 * date (1 January, or the day the data was made) with the precision "unknown".
 */
function describeLinkDate(validFrom: string | undefined, precision: string | undefined): string {
  if (!validFrom) return NOT_REPORTED;
  if (precision === 'unknown') {
    return validFrom.endsWith('-01-01') ? `Around ${validFrom.slice(0, 4)}` : NOT_REPORTED;
  }
  return knownIsoDate(validFrom, precision || 'exact_day');
}

function formatLobbyistFirms(firms: readonly LobbyistFirmLink[] | undefined): string {
  if (!firms || firms.length === 0) return NOT_REPORTED;
  if (firms.length === 1) return firms[0].name;
  if (firms.length === 2) return `${firms[0].name}; ${firms[1].name}`;
  return `${firms[0].name}; ${firms[1].name} (+${firms.length - 2} more)`;
}

/** Every disclosed link of the chosen kind, most recent first. */
export function transformRevolvingDoorExplorerRows(
  edges: ExplorerMultiCatalogData['edges'],
  activeTab: string,
  resolveOrgDest?: (objectId: string) => { kind: 'archetype'; archetype: EntityArchetypeId; key: string } | { kind: 'none' },
  precisionByRelationship: ReadonlyMap<string, string> = new Map(),
  firmsByPerson: ReadonlyMap<string, LobbyistFirmLink[]> = new Map()
): ExplorerRow[] {
  const matched = edges.filter((e) => e.relationshipType === relationshipTypeFor(activeTab));
  const rows = matched.map((e, i): ExplorerRow => {
    const subj = normalizeDisplayName(e.subjectLabel);
    const obj = normalizeDisplayName(e.objectLabel);
    const dateStr = describeLinkDate(e.validFrom, precisionByRelationship.get(e.key));
    const firms = activeTab === 'former' ? firmsByPerson.get(e.subjectId) : undefined;
    const primaryFirm = firms?.[0];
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
        role: cleanRoleDetail(e.roleDetail, subj) || NOT_REPORTED,
        ...(activeTab === 'former' ? { firm: formatLobbyistFirms(firms) } : {}),
        date: dateStr,
      },
      cellDestinations: {
        person: {
          kind: 'archetype' as const,
          archetype: 'lobbyist-witness' as EntityArchetypeId,
          key: e.subjectId,
        },
        ...(orgDest.kind === 'archetype' ? { org: orgDest } : {}),
        ...(primaryFirm
          ? { firm: { kind: 'archetype' as const, archetype: 'corporate-family' as EntityArchetypeId, key: primaryFirm.id } }
          : {}),
      },
      sortValues: { date: dateStr === NOT_REPORTED ? '' : e.validFrom || '' },
    };
  });
  return sortDescendingBy(rows, (r) => r.sortValues?.date ?? '');
}

export async function loadRevolvingDoorExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = ctx.requestedTab === 'witnesses' ? 'witnesses' : 'former';
  const [multi, datePrecision] = await Promise.all([
    getMultiCatalogData(),
    readDatePrecisions(relationshipTypeFor(activeTab)),
  ]);
  const orgNameById = new Map<string, string>();
  if (activeTab === 'former') {
    for (const [id, meta] of multi.orgMetaById) {
      if (meta.canonicalName) orgNameById.set(id, normalizeDisplayName(meta.canonicalName));
    }
  }
  const firmsByPerson =
    activeTab === 'former'
      ? await readLobbyistFirms(orgNameById).catch((err) => {
          logDegradedRead('revolvingDoorExplorer', 'lobbyist_at', err);
          return new Map<string, LobbyistFirmLink[]>();
        })
      : new Map<string, LobbyistFirmLink[]>();
  const rows = transformRevolvingDoorExplorerRows(
    multi.edges,
    activeTab,
    (objectId) => {
      const dest = validateArchetypeDestination(
        multi,
        activeTab === 'former' ? 'federal-agency' : 'corporate-family',
        objectId
      );
      return dest.kind === 'archetype' ? dest : { kind: 'none' };
    },
    datePrecision,
    firmsByPerson
  );
  return {
    title: 'Former officials and witnesses',
    subtitle:
      activeTab === 'witnesses'
        ? 'People who testified before Congress for a company, trade group, or agency. Older records often give only a rough year.'
        : 'Past federal jobs that lobbyists listed on their Lobbying Disclosure Act filings, paired with their registered lobbying firm. Open a person or firm to see full client lists.',
    searchPlaceholder:
      activeTab === 'former'
        ? 'Search person, agency, firm, or role…'
        : 'Search person, agency, company, or role…',
    sourceTable: 'spicyentities.projected_relationships',
    tabs: REVOLVING_DOOR_TABS,
    activeTab,
    filterLabel: activeTab === 'former' ? 'Agency or body' : 'Organization',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
    sourceTotalRows: rows.length,
    scannedRows: rows.length,
    columns: [
      { key: 'person', label: 'Person' },
      { key: 'org', label: activeTab === 'former' ? 'Former agency or body' : 'Represented organization' },
      { key: 'role', label: 'Disclosed role' },
      ...(activeTab === 'former' ? [{ key: 'firm', label: 'Lobbying firm' }] : []),
      { key: 'date', label: activeTab === 'former' ? 'First disclosed' : 'Hearing date', mono: true },
    ],
    rows,
  };
}
