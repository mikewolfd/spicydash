import { mergeCompatiblePopularActRows } from '../../../utils/popularActsMerge.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import type { RefspecPopularActRow } from '../../graph/graphTypes.ts';
import type { ExplorerDataset, ExplorerRow } from '../explorerCore.ts';

const NOT_LISTED = 'Not listed';

function popularActCodeCitation(act: RefspecPopularActRow): string {
  if (!act.usc_title) return '';
  return act.usc_section ? `${act.usc_title} U.S.C. § ${act.usc_section}` : `Title ${act.usc_title}`;
}

function popularActStatutesCitation(act: RefspecPopularActRow): string {
  return act.statutes_at_large_volume
    ? `${act.statutes_at_large_volume} Stat. ${act.statutes_at_large_page}`
    : '';
}

/** "95-217" is a public law number; "1935:531" is chapter 531 of the laws of 1935, the older way. */
function enactmentCitation(act: RefspecPopularActRow): string {
  const chapter = act.table3_key.match(/^(\d{4}):(\d+)$/);
  return chapter ? `${chapter[1]}, ch. ${chapter[2]}` : act.table3_key;
}

/** Every named law, those with the most citations first, then by name. */
export function transformPopularActRows(acts: RefspecPopularActRow[]): ExplorerRow[] {
  return mergeCompatiblePopularActRows(acts)
    .map((act) => {
      const citations = [popularActCodeCitation(act), popularActStatutesCitation(act), enactmentCitation(act)];
      return { act, citations, known: citations.filter(Boolean).length };
    })
    .sort((a, b) => b.known - a.known || a.act.name.localeCompare(b.act.name))
    .map(({ act, citations: [usc, stat, publicLaw] }, i): ExplorerRow => ({
      id: `law-${i}`,
      _filterVal: act.usc_title ? `Title ${act.usc_title}` : 'No U.S. Code title listed',
      cells: {
        name: act.name,
        usc: usc || NOT_LISTED,
        stat: stat || NOT_LISTED,
        table3: publicLaw || NOT_LISTED,
      },
      ...(act.see_also ? { cellSubtext: { name: `See: ${act.see_also}` } } : {}),
      cellDestinations: {
        name: { kind: 'archetype', archetype: 'popular-act', key: act.name },
      },
      sortValues: { usc, stat, table3: publicLaw },
    }));
}

function codeTitleOptions(rows: ExplorerRow[]) {
  const counts = new Map<string, number>();
  for (const { _filterVal: value = '' } of rows) counts.set(value, (counts.get(value) ?? 0) + 1);
  return Array.from(counts)
    .sort((a, b) => Number(a[0].startsWith('No')) - Number(b[0].startsWith('No')) || a[0].localeCompare(b[0], 'en-US', { numeric: true }))
    .map(([value, count]) => ({ value, label: `${value} (${count.toLocaleString('en-US')})`, count }));
}

export async function loadPopularActChurnExplorer(): Promise<ExplorerDataset> {
  const { popularActs } = await getMultiCatalogData();
  const rows = transformPopularActRows(popularActs);
  return {
    title: 'Look up federal laws by popular name',
    subtitle: 'Search federal laws by the name people use, by U.S. Code title, or by Statutes at Large citation.',
    searchPlaceholder: 'Search any law (e.g. Clean Water Act, Social Security, Title 42)…',
    sourceTable: 'refspec.popular_acts',
    activeTab: 'default',
    filterLabel: 'U.S. Code title',
    filterOptions: codeTitleOptions(rows),
    sourceTotalRows: popularActs.length,
    scannedRows: popularActs.length,
    columns: [
      { key: 'name', label: 'Popular act name' },
      { key: 'usc', label: 'U.S. Code citation', mono: true, officialIdType: 'usc' },
      { key: 'stat', label: 'Statutes at Large', mono: true, officialIdType: 'stat' },
      { key: 'table3', label: 'Public law or chapter', mono: true, officialIdType: 'plaw' },
    ],
    rows,
  };
}
