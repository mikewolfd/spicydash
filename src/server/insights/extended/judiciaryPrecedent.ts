import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatRowCount } from '../../../utils/formatters.ts';
import {
  formatDateOrFallback,
  makeBars,
  spanOf,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { partOf, takeawayList } from '../findings.ts';

export function transformJudiciaryPrecedent(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  scdbCases: ExtendedTableSlice,
  justiceVotesTotal: number,
  docketsTotal: number
): InsightDashboard {
  const recentCases = [...scdbCases.rows]
    .filter((r) => str(r.case_name))
    .sort(
      (a, b) =>
        num(b.term) - num(a.term) ||
        formatIsoDate(b.date_decision).localeCompare(
          formatIsoDate(a.date_decision)
        )
    );
  const byChief = topCounts(scdbCases.rows, 'chief', '');
  const terms = spanOf(scdbCases.rows.map((r) => str(r.term)));
  const alterations = scdbCases.rows.filter(
    (r) => num(r.precedent_alteration) === 1
  ).length;

  const rows: DataTableRow[] = recentCases.slice(0, 12).map((r, idx) => ({
    id: `scdb-${idx}`,
    cells: {
      caseName: str(r.case_name, 'Supreme Court decision'),
      term: str(r.term, 'Listed'),
      vote: `${num(r.maj_votes)}-${num(r.min_votes)}`,
      cite: str(r.us_cite, formatDateOrFallback(r.date_decision)),
      precedent:
        r.precedent_alteration == null
          ? 'Unknown'
          : num(r.precedent_alteration) === 1
            ? 'Yes'
            : 'No',
    },
    sortValues: {
      term: num(r.term),
    },
  }));

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${scdbCases.totalRows.toLocaleString('en-US')} Supreme Court decisions and ${formatRowCount(justiceVotesTotal)} justice votes`,
    cardSummary: `The Supreme Court Database covers ${scdbCases.totalRows.toLocaleString('en-US')} decisions from the ${terms} terms. It flags ${alterations.toLocaleString('en-US')} decisions as altering precedent.`,
    takeaways: takeawayList(
      alterations > 0 &&
        `The Supreme Court Database flags ${partOf(alterations, scdbCases.totalRows, 'decisions')} as altering earlier precedent.`,
      byChief[0] &&
        `The ${byChief[0].key} Court issued the most decisions: ${partOf(byChief[0].count, scdbCases.totalRows, 'decisions')}. Tenures vary in length.`
    ),
    stats: [
      {
        label: 'SCOTUS decisions',
        value: scdbCases.totalRows.toLocaleString('en-US'),
        plainNote: 'Supreme Court Database cases',
        stafferNote: 'Total rows in scdb_cases',
      },
      {
        label: 'Justice votes',
        value: justiceVotesTotal.toLocaleString('en-US'),
        plainNote: 'Individual justice ballots',
        stafferNote: 'Total rows in scdb_justice_votes',
      },
      {
        label: 'Altered precedent',
        value: alterations.toLocaleString('en-US'),
        plainNote: 'Decisions flagged by the Supreme Court Database',
        stafferNote: 'Rows with precedent_alteration=1 in the release',
      },
      {
        label: 'Court dockets',
        value: docketsTotal.toLocaleString('en-US'),
        plainNote: 'Selected lower-court dockets',
        stafferNote: 'Total rows in court_dockets',
      },
    ],
    comparisonChart: {
      id: 'scdb-by-chief',
      title: 'Chief justice eras with the most decisions',
      subtitle: `Leading eras by decision count across ${byChief.length} chief justices. Tenures vary in length, so these totals do not measure decisions per year.`,
      sourceTable: 'scdb_cases',
      primarySeriesName: 'Decisions',
      unit: 'count',
      points: makeBars(
        byChief.map((c) => ({
          label: `${c.key} Court`,
          value: c.count,
          valueLabel: `${c.count.toLocaleString('en-US')} rulings`,
          explorerFilter: { filter: `${normalizeDisplayName(c.key)} Court` },
        }))
      ),
    },
    tables: [
      {
        id: 'scdb-recent-decisions-table',
        title: 'Recent U.S. Supreme Court decisions and vote margins',
        subtitle:
          'Ordered by term and decision date. The flag describes what the decision did to prior precedent. It does not indicate whether the ruling still stands.',
        sourceTable: 'scdb_cases',
        columns: [
          { key: 'caseName', label: 'Case name' },
          { key: 'term', label: 'Term', mono: true },
          { key: 'vote', label: 'Vote split', mono: true },
          { key: 'cite', label: 'U.S. citation or date', mono: true },
          { key: 'precedent', label: 'Altered precedent?' },
        ],
        rows,
      },
    ],
  };
}

export async function buildJudiciaryPrecedentInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [scdbCases, justiceVotes, dockets] = await Promise.all([
    ctx.read(
      'scdb_cases',
      [
        'term',
        'chief',
        'case_name',
        'date_decision',
        'maj_votes',
        'min_votes',
        'split_vote',
        'precedent_alteration',
        'us_cite',
      ],
      60_000
    ),
    ctx.count('scdb_justice_votes'),
    ctx.count('court_dockets'),
  ]);
  return transformJudiciaryPrecedent(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    scdbCases,
    justiceVotes.totalRows,
    dockets.totalRows
  );
}
