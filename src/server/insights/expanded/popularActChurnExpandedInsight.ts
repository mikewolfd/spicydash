import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import { mergeCompatiblePopularActRows } from '../../../utils/popularActsMerge.ts';
import { sourceTables } from '../../dashboardSources.ts';
import type { RefspecPopularActRow } from '../../graph/graphTypes.ts';
import { countStat } from '../insightStats.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';
import { uscTitleLabel } from './uscTitles.ts';

const NEWEST_LAWS = 15;

/** "1251", "note" or "App." from a section field that can carry a stray bracket. */
function withoutStrayBracket(raw: string): string {
  const text = raw.trim();
  return text.includes(')') && !text.includes('(') ? text.replace(/\)+$/, '').trim() : text;
}

function uscCitation(act: RefspecPopularActRow): string {
  const section = withoutStrayBracket(act.usc_section);
  return /^\d/.test(section)
    ? `${act.usc_title} U.S.C. § ${section}`
    : `${act.usc_title} U.S.C. ${section}`;
}

/** Congress and law number of a modern public law. Older laws are cited by chapter. */
function publicLawNumber(act: RefspecPopularActRow): [congress: number, law: number] | null {
  const match = act.table3_key?.match(/^(\d{2,3})-(\d+)$/);
  return match ? [Number(match[1]), Number(match[2])] : null;
}

function lawLabel(act: RefspecPopularActRow): string {
  if (publicLawNumber(act)) return `Public Law ${act.table3_key}`;
  const chapter = act.table3_key?.match(/^(\d{4}):(\d+)$/);
  return chapter ? `Chapter ${chapter[2]} of ${chapter[1]}` : 'Not reported';
}

function toLawRow(act: RefspecPopularActRow, idx: number): DataTableRow {
  const usc = uscCitation(act);
  const stat = act.statutes_at_large_volume
    ? `${act.statutes_at_large_volume} Stat. ${act.statutes_at_large_page}`
    : '';
  const uscLink = /§/.test(usc) ? composeOfficialSourceLink(usc, 'usc') : null;
  const statLink = stat ? composeOfficialSourceLink(stat, 'stat') : null;
  const lawLink = publicLawNumber(act) ? composeOfficialSourceLink(act.table3_key, 'table3') : null;
  const cellHrefs: NonNullable<DataTableRow['cellHrefs']> = {};
  if (uscLink) cellHrefs.usc = { url: uscLink.url, label: uscLink.label, external: true };
  if (statLink) cellHrefs.stat = { url: statLink.url, label: statLink.label, external: true };
  if (lawLink) cellHrefs.pubLaw = { url: lawLink.url, label: lawLink.label, external: true };
  return {
    id: `named-law-${idx}`,
    cells: { name: act.name, pubLaw: lawLabel(act), usc, stat: stat || 'Not reported' },
    cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
  };
}

/** Named laws that have a place in the U.S. Code, newest public law first. */
function newestNamedLaws(acts: RefspecPopularActRow[]): RefspecPopularActRow[] {
  return mergeCompatiblePopularActRows(acts)
    .flatMap((act) => {
      const number = publicLawNumber(act);
      return number && act.usc_title && act.usc_section ? [{ act, number }] : [];
    })
    .sort(
      (a, b) =>
        b.number[0] - a.number[0] ||
        b.number[1] - a.number[1] ||
        a.act.name.localeCompare(b.act.name)
    )
    .map(({ act }) => act);
}

export function hydratePopularActChurnInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, titleCounts, topTitles, refspecDate } = ctx;
  const entries = data.popularActs.length.toLocaleString('en-US');
  const crossReferences = data.popularActs.filter((a) => a.see_also && !a.usc_title).length;
  const cited = data.popularActs.filter((a) => a.usc_title && a.usc_section).length;
  const newest = newestNamedLaws(data.popularActs);
  const [topTitle, topCount] = topTitles[0] ?? ['', 0];
  const headline = topTitle
    ? `More named laws are filed under ${uscTitleLabel(topTitle)} than any other part of the U.S. Code: ${topCount.toLocaleString('en-US')} of ${entries} index entries`
    : `The index of named laws has ${entries} entries`;

  return {
    ...base,
    title: 'Popular Acts index and U.S. Code references',
    ddkTables: sourceTables({
      'refspec.usc-popular-names': 'Popular names, citations and cross-references in the U.S. Code',
    }),
    dataSource: 'live',
    releaseId: data.refspecRelease,
    updatedDate: refspecDate,
    cardHeadline: headline,
    cardSummary: `${headline}. The House index of popular names has ${entries} entries, and one law can have several.`,
    stats: [
      countStat({
        key: 'entries',
        label: 'Index entries',
        value: data.popularActs.length,
        plainNote: 'Entries in the House index of popular law names',
        scopeNote: 'One law can have several entries',
        stafferNote: 'refspec.usc-popular-names',
      }),
      countStat({
        key: 'cited-entries',
        label: 'Entries with a U.S. Code section',
        value: cited,
        plainNote: `Spread across ${titleCounts.size} titles of the Code`,
        stafferNote: 'refspec.usc-popular-names · entries with a title and section',
      }),
      countStat({
        key: 'cross-references',
        label: 'Names that point to another name',
        value: crossReferences,
        plainNote: 'Older or shorter names, and laws that were renamed',
        stafferNote: 'refspec.usc-popular-names · see-also entries',
      }),
      ...(topTitle
        ? [
            {
              label: 'Most referenced title',
              value: uscTitleLabel(topTitle),
              plainNote: `${topCount.toLocaleString('en-US')} index entries`,
              stafferNote: 'refspec.usc-popular-names · entries by title',
            },
          ]
        : []),
    ],
    comparisonChart: {
      ...base.comparisonChart,
      primarySeriesName: 'Index entries',
      sourceTable: 'refspec.usc-popular-names',
      title: 'Where named laws sit in the U.S. Code',
      subtitle: 'Index entries by U.S. Code title. One law can have several entries.',
      points: topTitles.map(([title, count]) => ({
        label: uscTitleLabel(title),
        primaryValue: count,
        primaryLabel: `${count.toLocaleString('en-US')} entries`,
      })),
    },
    tables: [
      {
        ...base.tables[0],
        title: 'Newest named laws in the U.S. Code',
        subtitle: `The ${Math.min(NEWEST_LAWS, newest.length)} most recent public laws with a popular name and a U.S. Code section.`,
        sourceTable: 'refspec.usc-popular-names',
        totalMatches: newest.length,
        columns: [
          { key: 'name', label: 'Popular name' },
          { key: 'pubLaw', label: 'Law', mono: true },
          { key: 'usc', label: 'U.S. Code', mono: true },
          { key: 'stat', label: 'Statutes at Large', mono: true },
        ],
        rows: newest.slice(0, NEWEST_LAWS).map(toLawRow),
      },
    ],
  };
}
