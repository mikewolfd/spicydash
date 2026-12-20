import type { EntityArchetypeId } from '../../../types/navigation.ts';
import { queryAtlasBridge } from '../../graph/graphQueries.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerRow,
} from '../explorerCore.ts';

export async function loadTopicAtlasExplorer(): Promise<ExplorerDataset> {
  const res = await queryAtlasBridge('', 'all', 250);
  const rows: ExplorerRow[] = res.hits.map((hit, i) => ({
    id: `atlas-${i}`,
    _filterVal: hit.schemeShortName,
    cells: {
      term: hit.label,
      scheme: hit.schemeShortName,
      codes: hit.codes.join(', ') || '—',
      related: hit.related.slice(0, 2).map((r) => r.targetLabel).join('; ') || '—',
    },
    cellDestinations: {
      term: {
        kind: 'archetype' as const,
        archetype: 'atlas-concept' as EntityArchetypeId,
        key: hit.label,
      },
    },
  }));
  return {
    title: 'Explore Federal Policy Topic Vocabularies',
    subtitle: 'Search official subject classifications across CRS Legislative Subjects, CFR parts, and federal agency taxonomies.',
    searchPlaceholder: 'Search any policy term (e.g. Energy, Medicare, Antitrust, Water)...',
    sourceTable: 'refspec.atlas_concepts',
    activeTab: 'default',
    filterLabel: 'Vocabulary Scheme',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: res.totalConcepts,
    scannedRows: rows.length,
    columns: [
      { key: 'term', label: 'Policy Term' },
      { key: 'scheme', label: 'Classification Scheme' },
      { key: 'codes', label: 'Codes', mono: true },
      { key: 'related', label: 'Related Terms' },
    ],
    rows,
  };
}
