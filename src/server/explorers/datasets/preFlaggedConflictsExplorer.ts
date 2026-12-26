import type { DashboardExplorerTab } from '../../../types/entities.ts';
import type { EntityArchetypeId } from '../../../types/navigation.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatRelationshipLabel } from '../../../utils/formatters.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerMultiCatalogData,
  type ExplorerRow,
} from '../explorerCore.ts';
import { readRelationshipEpisodes, type RelationshipEpisode } from './relationshipSourceRows.ts';
import { knownIsoDate } from '../../../utils/recordDates.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

const CONFLICT_TABS: DashboardExplorerTab[] = [
  { id: 'relationship-conflict', label: 'Where sources disagree', sourceTable: 'spicyentities.projected_relationships' },
];

const SOURCE_NAMES: Record<string, string> = {
  'fec:candidate-master': 'FEC candidate file',
  'fec:committee-master': 'FEC committee file',
  'fec:ccl-linkage': 'FEC candidate–committee link file',
  'fec:leadership-pac': 'FEC leadership PAC list',
  'usaspending:prime-transaction-parent': 'USAspending award records',
  'usaspending:recipient-profile': 'USAspending recipient profile',
};

function sourceName(id: string): string {
  return SOURCE_NAMES[id] ?? id.replace(/[:_-]+/g, ' ').trim();
}

function describeEpisodes(episodes: readonly RelationshipEpisode[]): string {
  return episodes
    .map((episode) => {
      const source = sourceName(episode.source);
      const from = knownIsoDate(episode.from, episode.precision || 'exact_day');
      const through = knownIsoDate(episode.through, episode.precision || 'exact_day');
      if (!from && !through) return `${source}: no dates`;
      return `${source}: ${from === through || !through ? from : `${from || 'unknown'} to ${through}`}`;
    })
    .join('; ');
}

function subjectArchetype(edge: ExplorerMultiCatalogData['edges'][number]): EntityArchetypeId {
  return edge.subjectKind === 'person' ? 'lobbyist-witness' : 'corporate-family';
}

export function transformSourceConflictRows(
  edges: ExplorerMultiCatalogData['edges'],
  episodesByRelationship: ReadonlyMap<string, readonly RelationshipEpisode[]>
): ExplorerRow[] {
  return edges
    .filter((e) => e.conflict)
    .map((e): ExplorerRow => {
      const relation = formatRelationshipLabel(e.relationshipType);
      return {
        id: `conf-${e.key}`,
        _filterVal: relation,
        cells: {
          person: normalizeDisplayName(e.subjectLabel),
          relation,
          org: normalizeDisplayName(e.objectLabel),
          sources: describeEpisodes(episodesByRelationship.get(e.key) ?? []) || NOT_REPORTED,
        },
        cellDestinations: {
          person: { kind: 'archetype', archetype: subjectArchetype(e), key: e.subjectId },
          org: { kind: 'archetype', archetype: 'corporate-family', key: e.objectId },
        },
      };
    });
}

export async function loadPreFlaggedConflictsExplorer(): Promise<ExplorerDataset> {
  const { edges } = await getMultiCatalogData();
  const episodes = await readRelationshipEpisodes(edges.filter((e) => e.conflict).map((e) => e.key));
  const rows = transformSourceConflictRows(edges, episodes);
  const unread = rows.filter((r) => r.cells.sources === NOT_REPORTED).length;
  if (rows.length > 0 && unread === rows.length) throw new Error('No source statements were found for the disputed links');
  return {
    title: 'Former officials, and facts sources disagree on',
    subtitle:
      'Links where two federal records give different dates for the same relationship. This is a data check, not a finding of misconduct.',
    searchPlaceholder: 'Search person, organization, or source…',
    sourceTable: 'spicyentities.projected_relationships',
    tabs: CONFLICT_TABS,
    activeTab: 'relationship-conflict',
    filterLabel: 'Relationship',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: rows.length,
    scannedRows: rows.length,
    columns: [
      { key: 'person', label: 'Person or organization' },
      { key: 'relation', label: 'Relationship' },
      { key: 'org', label: 'Connected record' },
      { key: 'sources', label: 'What each source says' },
    ],
    rows,
  };
}
