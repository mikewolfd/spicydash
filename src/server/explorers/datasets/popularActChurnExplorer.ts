import type { PopularActLineageItem } from '../../../types/graph.ts';
import type { EntityArchetypeId } from '../../../types/navigation.ts';
import { queryLivingLawLineage } from '../../graph/graphQueries.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerRow,
} from '../explorerCore.ts';

export function transformPopularActRows(items: PopularActLineageItem[]): ExplorerRow[] {
  return items.map((item, i) => ({
    id: `law-${i}`,
    _filterVal: item.uscTitle ? `Title ${item.uscTitle}` : 'Other',
    cells: {
      name: item.name,
      usc:
        item.uscTitle && item.uscSection
          ? `${item.uscTitle} U.S.C. § ${item.uscSection}`
          : item.uscTitle
            ? `Title ${item.uscTitle}`
            : '—',
      stat: item.statutesAtLarge || '—',
      table3: item.table3Key || '—',
    },
    cellDestinations: {
      name: {
        kind: 'archetype' as const,
        archetype: 'popular-act' as EntityArchetypeId,
        key: item.name,
      },
    },
  }));
}

export async function loadPopularActChurnExplorer(): Promise<ExplorerDataset> {
  const res = await queryLivingLawLineage('', Number.POSITIVE_INFINITY);
  const rows = transformPopularActRows(res.items);
  return {
    title: 'Look up federal laws by popular name',
    subtitle: 'Search federal statutes by popular name, U.S. Code title, or Statutes at Large citation.',
    searchPlaceholder: 'Search any law (e.g. Clean Water Act, Social Security, Title 42)…',
    sourceTable: 'refspec.popular_acts',
    activeTab: 'default',
    filterLabel: 'U.S. Code title',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: res.totalPopularActs,
    // Entries for one act are merged, so there are fewer rows than entries.
    scannedRows: res.totalPopularActs,
    columns: [
      { key: 'name', label: 'Popular act name' },
      { key: 'usc', label: 'U.S. Code citation', mono: true, officialIdType: 'usc' },
      { key: 'stat', label: 'Statutes at Large', mono: true, officialIdType: 'stat' },
      { key: 'table3', label: 'Public law or Table III', mono: true, officialIdType: 'plaw' },
    ],
    rows,
  };
}
