import type { RollupMode } from '../types/navigation.ts';
import type { DataTableSection } from '../types/visualizations.ts';
import type { AtlasConceptHit } from '../types/graph.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';

/**
 * The record page of a term from an official list that is not a policy topic, such as a
 * Treasury account or a court case category. Topics have their own page, named by `topicSlug`.
 */
export function buildOfficialTermDossier(
  entries: AtlasConceptHit[],
  rollupMode: RollupMode,
  topicSlug?: string
): LiveArchetypeDossier {
  const title = entries.find((entry) => /[a-z]/.test(entry.label))?.label ?? entries[0].label;
  const lists = new Set(entries.map((entry) => entry.scheme)).size;
  const links = entries.flatMap((from) => from.related.map((to) => ({ from, to })));
  const tables: DataTableSection[] = [
    {
      id: 'term-definitions',
      title: 'Where this term is listed',
      subtitle: 'Each row is one official list. The same words can mean different things in different lists.',
      sourceTable: 'refspec.atlas-concepts',
      columns: [
        { key: 'source', label: 'List' },
        { key: 'code', label: 'Code' },
        { key: 'meaning', label: 'Published definition' },
      ],
      rows: entries.map((entry) => ({
        id: entry.resource,
        cells: {
          source: entry.schemeShortName,
          code: entry.codes.join(', ') || 'None',
          meaning: entry.definition || 'Not reported',
        },
      })),
    },
  ];
  const stats: LiveArchetypeDossier['stats'] = [
    {
      label: 'Classifications',
      value: String(entries.length),
      targetSectionId: 'term-definitions',
      plainNote: 'Official lists with this term',
      stafferNote: 'Distinct resource IDs',
    },
  ];
  if (links.length > 0) {
    stats.push({
      label: 'Related terms',
      value: String(links.length),
      targetSectionId: 'term-relations',
      plainNote: 'Published relationships',
      stafferNote: 'Outgoing statements',
    });
    tables.push({
      id: 'term-relations',
      title: 'Related terms',
      subtitle: 'Links between terms, as published by the agencies that keep these lists.',
      sourceTable: 'refspec.atlas-relations',
      columns: [
        { key: 'term', label: 'Related term' },
        { key: 'predicate', label: 'Relationship' },
        { key: 'scheme', label: 'List' },
      ],
      rows: links.map(({ to }, i) => ({
        id: String(i),
        cells: { term: to.targetLabel, predicate: to.predicate, scheme: to.targetScheme },
        cellDestinations: {
          term:
            to.targetLabel.toLowerCase() === title.toLowerCase()
              ? { kind: 'none' }
              : { kind: 'archetype', archetype: 'atlas-concept', key: to.targetResource },
        },
      })),
    });
  }
  const resources = entries.map((e) => `'${e.resource.replaceAll("'", "''")}'`).join(', ');
  const ddkTable = (tableName: string, plainRole: string, column: string) => {
    const filter = `${column} IN (${resources})`;
    return { tableName, plainRole, filterHint: filter, whereSql: filter };
  };
  return {
    key: title,
    title,
    ...(topicSlug ? { topicSlug } : {}),
    archetype: 'atlas-concept',
    archetypeLabel: topicSlug ? 'Policy topic' : 'Official term',
    engineGroup: 'legal-policy',
    subtitle: lists === 1 ? entries[0].schemeShortName : `${lists} official lists`,
    plainSummary: entries.find((e) => e.definition)?.definition ?? '',
    whyItMatters: '',
    catalogSources: ['refspec'],
    servingTable: 'atlas-concepts',
    rollupMode,
    supportsParentRollup: false,
    conflictCount: 0,
    identifiersHeading: 'Official classifications',
    identifiers: entries.map((entry) => ({
      label: entry.schemeShortName,
      value: entry.codes.join(', ') || entry.label,
      system: 'plain',
    })),
    stats,
    relationships: [],
    tables,
    ddkTables: [
      ddkTable('refspec.atlas-concepts', 'Official terms and codes', 'resource'),
      ddkTable('refspec.atlas-relations', 'Relationships between terms', 'subject'),
    ],
  };
}
