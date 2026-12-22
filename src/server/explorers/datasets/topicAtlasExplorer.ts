import type { AtlasConceptHit } from '../../../types/graph.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import { topFilterOptions, type ExplorerDataset, type ExplorerRow } from '../explorerCore.ts';

const RELATED_TERMS_SHOWN = 2;

/** Broad subject lists open the table; the rest follow by vocabulary name. */
const FIRST_SCHEMES = [
  'urn:ref:atlas-resource-scheme:crs-policy-areas',
  'urn:ref:atlas-resource-scheme:crs-legislative-subject-terms',
];

function schemeOrder(scheme: string): number {
  const position = FIRST_SCHEMES.indexOf(scheme);
  return position === -1 ? FIRST_SCHEMES.length : position;
}

export function transformVocabularyRows(concepts: AtlasConceptHit[]): ExplorerRow[] {
  return [...concepts]
    .sort(
      (a, b) =>
        schemeOrder(a.scheme) - schemeOrder(b.scheme) ||
        a.schemeShortName.localeCompare(b.schemeShortName) ||
        a.label.localeCompare(b.label, 'en-US', { numeric: true })
    )
    .map((hit): ExplorerRow => ({
      id: `atlas-${hit.resource}`,
      _filterVal: hit.schemeShortName,
      cells: {
        term: hit.label,
        scheme: hit.schemeShortName,
        codes: hit.codes.join(', ') || 'None',
        related:
          hit.related
            .slice(0, RELATED_TERMS_SHOWN)
            .map((r) => r.targetLabel)
            .join('; ') || 'None listed',
      },
      cellDestinations: {
        term: { kind: 'archetype', archetype: 'atlas-concept', key: hit.label },
      },
    }));
}

export async function loadTopicAtlasExplorer(): Promise<ExplorerDataset> {
  const { atlas, atlasConcepts, atlasSchemes } = await getMultiCatalogData();
  const rows = transformVocabularyRows(atlas.search('', 'all', atlasConcepts.length));
  return {
    title: 'Explore federal policy topic vocabularies',
    subtitle:
      'The official subject lists that Congress, the Federal Register, courts, and agencies use to label their records.',
    searchPlaceholder: 'Search any policy term (e.g. Energy, Medicare, Antitrust, Water)…',
    sourceTable: 'refspec.atlas_concepts',
    activeTab: 'default',
    filterLabel: 'Subject list',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), atlasSchemes.length),
    sourceTotalRows: atlasConcepts.length,
    scannedRows: rows.length,
    columns: [
      { key: 'term', label: 'Term' },
      { key: 'scheme', label: 'Subject list' },
      { key: 'codes', label: 'Codes', mono: true },
      { key: 'related', label: 'Related terms' },
    ],
    rows,
  };
}
