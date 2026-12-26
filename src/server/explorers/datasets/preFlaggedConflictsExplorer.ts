import type { DashboardExplorerTab } from '../../../types/entities.ts';
import type { EntityArchetypeId } from '../../../types/navigation.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { asString, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { formatRelationshipLabel } from '../../../utils/formatters.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerMultiCatalogData,
  type ExplorerRow,
} from '../explorerCore.ts';
import { readSourcePeriods } from './relationshipSourceRows.ts';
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

interface SourceStatement {
  source: string;
  from: string;
  through: string;
}

/** Reads what each source says about each relationship, by relationship. */
export function groupSourceStatements(periods: Record<string, unknown>[]): Map<string, SourceStatement[]> {
  const byRelationship = new Map<string, SourceStatement[]>();
  const inOrder = [...periods].sort(
    (a, b) =>
      asString(a.asserted_by).localeCompare(asString(b.asserted_by)) ||
      Number(a.episode_ordinal) - Number(b.episode_ordinal)
  );
  for (const period of inOrder) {
    const source = asString(period.asserted_by);
    if (!source) continue;
    const precision = asString(period.date_precision, 'exact_day');
    const key = asString(period.relationship_key);
    const statements = byRelationship.get(key) ?? [];
    byRelationship.set(key, statements);
    statements.push({
      source: sourceName(source),
      from: knownIsoDate(formatIsoDate(period.valid_from), precision),
      through: knownIsoDate(formatIsoDate(period.valid_through), precision),
    });
  }
  return byRelationship;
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
  statementsByRelationship: ReadonlyMap<string, SourceStatement[]>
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
          sources: describeStatements(statementsByRelationship.get(e.key) ?? []) || NOT_REPORTED,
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
  const periods = await readSourcePeriods(edges.filter((edge) => edge.conflict).map((edge) => edge.key));
  const rows = transformSourceConflictRows(edges, groupSourceStatements(periods));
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
