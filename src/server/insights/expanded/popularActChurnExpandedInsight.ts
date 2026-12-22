import type { InsightDashboard } from '../../../types/entities.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import { mergeCompatiblePopularActRows } from '../../../utils/popularActsMerge.ts';
import { sourceTables } from '../../dashboardSources.ts';
import { formatUscCitation } from '../../graph/graphIndexBuilders.ts';
import { partOf, takeawayList } from '../findings.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export function hydratePopularActChurnInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, titleCounts, topTitles, refspecDate } = ctx;
  const crossRefCount = data.popularActs.filter((a) => Boolean(a.see_also && !a.usc_title)).length;
  const withCitations = data.popularActs.filter((a) => Boolean(a.usc_title && a.usc_section));

  const mergedPreview = mergeCompatiblePopularActRows(data.popularActs);
  const citedPreview = mergedPreview
    .filter((a) => Boolean(a.usc_title && a.usc_section))
    .slice(0, 14)
    .map((a, i) => {
      const uscText = formatUscCitation(a);
      const statText = a.statutes_at_large_volume
        ? `${a.statutes_at_large_volume} Stat. ${a.statutes_at_large_page}`
        : '—';
      const pubLawText = a.table3_key || '—';
      const uscHref = composeOfficialSourceLink(uscText, 'usc');
      const statHref = statText !== '—' ? composeOfficialSourceLink(statText, 'stat') : null;
      const pubLawHref = pubLawText !== '—' ? composeOfficialSourceLink(pubLawText, 'table3') : null;
      const cellHrefs: Record<string, { url: string; label: string; external?: boolean }> = {};
      if (uscHref) cellHrefs.usc = { url: uscHref.url, label: uscHref.label, external: true };
      if (statHref) cellHrefs.stat = { url: statHref.url, label: statHref.label, external: true };
      if (pubLawHref) cellHrefs.pubLaw = { url: pubLawHref.url, label: pubLawHref.label, external: true };
      return {
        id: `pa-${i}`,
        cells: {
          name: a.name,
          usc: uscText,
          pubLaw: pubLawText,
          stat: statText,
        },
        cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
      };
    });

  const seeAlsoPreview = mergedPreview
    .filter((a) => Boolean(a.see_also && !a.usc_title))
    .slice(0, 4)
    .map((a, i) => ({
      id: `pa-see-${i}`,
      cells: {
        name: a.name,
        usc: `See: ${a.see_also}`,
        pubLaw: a.table3_key || '—',
        stat: '—',
      },
    }));

  return {
    ...base,
    title: 'Popular Acts index and U.S. Code references',
    ddkTables: sourceTables({
      'refspec.usc-popular-names': 'Popular names, citations and cross-references in the U.S. Code',
    }),
    dataSource: 'live',
    releaseId: data.refspecRelease,
    updatedDate: refspecDate,
    cardHeadline: `${data.popularActs.length.toLocaleString('en-US')} Popular Name Table index entries across ${titleCounts.size} U.S.C. titles`,
    cardSummary: `Indexes U.S. House Popular Name Table entries (including multiple citations per statute and ${crossRefCount.toLocaleString('en-US')} name references and renamings).`,
    stats: [
      {
        label: 'Index entries',
        value: data.popularActs.length.toLocaleString('en-US'),
        scopeNote: 'Includes cross-references and multiple citations per act',
        plainNote: 'Popular Name Table index entries (not unique statutes)',
        stafferNote: 'refspec.usc-popular-names',
      },
      {
        label: 'Name references and renamings',
        value: crossRefCount.toLocaleString('en-US'),
        plainNote: 'Entries pointing to another name, including renamed laws',
        stafferNote: 'see_also populated without direct U.S.C. citation',
      },
      {
        label: 'U.S.C. titles covered',
        value: String(titleCounts.size),
        plainNote: 'Distinct United States Code titles referenced',
        stafferNote: 'COUNT(DISTINCT usc_title)',
      },
      ...(topTitles[0]
        ? [
            {
              label: 'Most referenced title',
              value: `Title ${topTitles[0][0]}`,
              plainNote: `${topTitles[0][1].toLocaleString('en-US')} index entries`,
              stafferNote: 'Top usc_title by index entry count',
            },
          ]
        : []),
    ],
    takeaways: takeawayList(
      topTitles[0] &&
        `U.S. Code Title ${topTitles[0][0]} has the most entries: ${partOf(topTitles[0][1], data.popularActs.length, 'entries')}.`,
      crossRefCount > 0 &&
        `${partOf(crossRefCount, data.popularActs.length, 'entries')} point to another name instead of a citation. These include renamed laws.`
    ),
    comparisonChart: {
      ...base.comparisonChart,
      primarySeriesName: 'Index entries',
      sourceTable: 'refspec.usc-popular-names',
      title: 'Popular Name Table index entries by U.S.C. title',
      subtitle: 'Counts reflect index entries (multiple citations per act included), not unique statutes.',
      points: topTitles.map(([title, count]) => ({
        label: `U.S.C. Title ${title}`,
        primaryValue: count,
        primaryLabel: `${count.toLocaleString('en-US')} entries`,
        explorerFilter: { filter: `Title ${title}` },
      })),
    },
    tables: [
      {
        ...base.tables[0],
        title: 'Popular Name Table index entries and cross-references',
        subtitle: 'Includes direct U.S. Code citations and name references from the U.S. House Popular Name Table.',
        scopeNote: `${data.popularActs.length.toLocaleString('en-US')} total index entries (${withCitations.length.toLocaleString('en-US')} with direct U.S.C. citations, ${crossRefCount.toLocaleString('en-US')} name references and renamings).`,
        sourceTable: 'refspec.usc-popular-names',
        columns: [
          { key: 'name', label: 'Popular name entry' },
          { key: 'usc', label: 'U.S. Code or see also', mono: true },
          { key: 'pubLaw', label: 'Table III key', mono: true },
          { key: 'stat', label: 'Statutes at Large', mono: true },
        ],
        rows: [...citedPreview, ...seeAlsoPreview],
      },
    ],
  };
}
