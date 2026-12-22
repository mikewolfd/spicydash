import type { DashboardExplorerTab } from '../../../types/entities.ts';
import type { EntityArchetypeId } from '../../../types/navigation.ts';
import { formatCleanDateToken } from '../../../utils/civicLabelFormatters.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatRelationshipLabel } from '../../../utils/formatters.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerMultiCatalogData,
  type ExplorerRow,
} from '../explorerCore.ts';
import { NOT_REPORTED } from './explorerDatasetHelpers.ts';
import { readRelationshipField } from './relationshipSourceRows.ts';
import { loadRevolvingDoorExplorer } from './revolvingDoorExplorer.ts';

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

interface SourceStatement {
  source: string;
  from: string;
  through: string;
}

const EPISODE_SEPARATOR = '\x1e';
const FIELD_SEPARATOR = '\x1f';

/**
 * Reads what each source says about one relationship. The catalog stores one entry per
 * source and period: start, end, date precision, how the dates were seen, and the source.
 */
export function parseSourceStatements(evidence: string): SourceStatement[] {
  return evidence
    .split(EPISODE_SEPARATOR)
    .map((episode) => episode.split(FIELD_SEPARATOR))
    .filter((fields) => fields.length >= 5 && fields[4])
    .map(([from, through, precision, , source]) => ({
      source: sourceName(source),
      from: precision === 'year' ? from.slice(0, 4) : formatCleanDateToken(from),
      through: precision === 'year' ? through.slice(0, 4) : formatCleanDateToken(through),
    }));
}

function describeStatements(statements: SourceStatement[]): string {
  return statements
    .map(({ source, from, through }) => {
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
  evidenceByRelationship: ReadonlyMap<string, string>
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
          sources: describeStatements(parseSourceStatements(evidenceByRelationship.get(e.key) ?? '')) || NOT_REPORTED,
        },
        cellDestinations: {
          person: { kind: 'archetype', archetype: subjectArchetype(e), key: e.subjectId },
          org: { kind: 'archetype', archetype: 'corporate-family', key: e.objectId },
        },
      };
    });
}

export async function loadPreFlaggedConflictsExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  // Old links to this tab asked for former officials. Nothing flags them, so they get the full list.
  if (ctx.requestedTab === 'revolving-door') return loadRevolvingDoorExplorer({ ...ctx, requestedTab: 'former' });
  const [multi, evidence] = await Promise.all([
    getMultiCatalogData(),
    readRelationshipField({ column: 'conflict', value: 'true' }, 'episode_evidence'),
  ]);
  const rows = transformSourceConflictRows(multi.edges, evidence);
  return {
    title: 'Explore former officials and source disagreements',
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
