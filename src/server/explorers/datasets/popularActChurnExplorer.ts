import type { EntityArchetypeId } from '../../../types/navigation.ts';
import { queryLivingLawLineage } from '../../graph/graphQueries.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerRow,
} from '../explorerCore.ts';

export async function loadPopularActChurnExplorer(): Promise<ExplorerDataset> {
  const res = await queryLivingLawLineage('', 60);
  const rows: ExplorerRow[] = res.items.map((item, i) => ({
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
  return {
    title: 'Look Up Federal Laws by Popular Name',
    subtitle: 'Search federal statutes by popular name, U.S. Code title, or Statutes at Large citation.',
    searchPlaceholder: 'Search any law (e.g. Clean Water Act, Social Security, Title 42)...',
    sourceTable: 'refspec.popular_acts',
    activeTab: 'default',
    filterLabel: 'U.S. Code Title',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: res.totalPopularActs,
    scannedRows: rows.length,
    columns: [
      { key: 'name', label: 'Popular Act Name' },
      { key: 'usc', label: 'U.S. Code Citation', mono: true, officialIdType: 'usc' },
      { key: 'stat', label: 'Statutes at Large', mono: true, officialIdType: 'stat' },
      { key: 'table3', label: 'Public Law / Table III', mono: true, officialIdType: 'plaw' },
    ],
    rows,
  };
}
