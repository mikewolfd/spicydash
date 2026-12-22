import type { ComparisonPoint, DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asOptionalNumber,
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import type { ExplorerRequest } from '../../../utils/destinationModel.ts';
import { normalizeCaseName } from '../../../utils/displayNormalization.ts';
import { countStat, shareOf } from '../insightStats.ts';
import {
  formatDateOrFallback,
  makeBars,
  spanOf,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

interface ChiefJusticeEra {
  chief: string;
  decisions: number;
  altered: number;
  terms: string;
}

function chiefJusticeEras(cases: Record<string, unknown>[]): ChiefJusticeEra[] {
  const byChief = new Map<string, Record<string, unknown>[]>();
  for (const row of cases) {
    const chief = str(row.chief);
    if (!chief) continue;
    const rows = byChief.get(chief);
    if (rows) rows.push(row);
    else byChief.set(chief, [row]);
  }
  return [...byChief.entries()].map(([chief, rows]) => ({
    chief,
    decisions: rows.length,
    altered: rows.filter((r) => num(r.precedent_alteration) === 1).length,
    terms: spanOf(rows.map((r) => str(r.term))),
  }));
}

/** A case without recorded votes has no split. Zero to zero would be a false count. */
function voteSplit(row: Record<string, unknown>): string {
  const majority = asOptionalNumber(row.maj_votes);
  const minority = asOptionalNumber(row.min_votes);
  return majority == null || minority == null ? 'Not reported' : `${majority}-${minority}`;
}

/** A bar and the records-table filter that lists exactly the decisions it counts. */
interface FilteredPoint extends ComparisonPoint {
  tableFilter: Partial<ExplorerRequest>;
}

function precedentBars(eras: ChiefJusticeEra[]): FilteredPoint[] {
  const bars = makeBars(
    eras.map((era) => ({
      label: `${era.chief} Court`,
      value: era.altered,
      valueLabel: `${era.altered.toLocaleString('en-US')} decisions`,
      meta: `${(shareOf(era.altered, era.decisions) ?? 0).toFixed(1)}% of ${era.decisions.toLocaleString('en-US')} decisions, ${era.terms} terms`,
    }))
  );
  return bars.map((bar) => ({ ...bar, tableFilter: { tab: 'altered', filter: bar.label } }));
}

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
  const eras = chiefJusticeEras(scdbCases.rows);
  const terms = spanOf(scdbCases.rows.map((r) => str(r.term)));
  const alterations = eras.reduce((sum, era) => sum + era.altered, 0);
  const byAlterations = eras
    .filter((era) => era.altered > 0)
    .sort((a, b) => b.altered - a.altered || a.chief.localeCompare(b.chief));
  const top = byAlterations[0];
  const decisions = scdbCases.totalRows.toLocaleString('en-US');
  const share = shareOf(alterations, scdbCases.totalRows);
  const headline = `The Supreme Court changed its own precedent in ${alterations.toLocaleString('en-US')} of ${decisions} decisions in the ${terms} terms${share == null ? '' : `, about ${share.toFixed(1)}%`}`;

  const rows: DataTableRow[] = recentCases.slice(0, 12).map((r, idx) => ({
    id: `scdb-${idx}`,
    cells: {
      caseName: normalizeCaseName(str(r.case_name)),
      term: str(r.term, 'Not reported'),
      vote: voteSplit(r),
      cite: str(r.us_cite, formatDateOrFallback(r.date_decision)),
      precedent:
        r.precedent_alteration == null
          ? 'Not reported'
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
    cardHeadline: headline,
    cardSummary: `${headline}.${top ? ` The ${top.chief} Court did so most often, ${top.altered.toLocaleString('en-US')} times.` : ''}`,
    stats: [
      countStat({
        key: 'decisions',
        label: 'SCOTUS decisions',
        value: scdbCases.totalRows,
        plainNote: `Decided in the ${terms} terms`,
        stafferNote: 'scdb_cases · rows',
      }),
      countStat({
        key: 'altered-precedent',
        label: 'Altered precedent',
        value: alterations,
        plainNote: 'Decisions that the Supreme Court Database marks as changing an earlier ruling',
        stafferNote: 'scdb_cases · precedent_alteration = 1',
      }),
      countStat({
        key: 'justice-votes',
        label: 'Justice votes',
        value: justiceVotesTotal,
        plainNote: 'One vote by one justice in one case',
        stafferNote: 'scdb_justice_votes · rows',
      }),
      countStat({
        key: 'dockets',
        label: 'Court dockets',
        value: docketsTotal,
        plainNote: 'A selection of lower-court cases, not all of them',
        stafferNote: 'court_dockets · rows',
      }),
    ],
    comparisonChart: {
      id: 'scdb-by-chief',
      title: 'Decisions that changed precedent, by chief justice',
      subtitle:
        'Named for the chief justice at the time. Chief justices served for different lengths of time, so compare the shares as well as the counts.',
      sourceTable: 'scdb_cases',
      primarySeriesName: 'Decisions that changed precedent',
      unit: 'count',
      points: precedentBars(byAlterations),
    },
    tables: [
      {
        id: 'scdb-recent-decisions-table',
        title: 'Newest Supreme Court decisions',
        subtitle:
          'Newest first. The last column says whether the decision changed an earlier ruling, not whether it still stands.',
        sourceTable: 'scdb_cases',
        columns: [
          { key: 'caseName', label: 'Case name' },
          { key: 'term', label: 'Term', mono: true },
          { key: 'vote', label: 'Vote split', mono: true },
          { key: 'cite', label: 'U.S. citation or date', mono: true },
          { key: 'precedent', label: 'Changed precedent?' },
        ],
        rows,
      },
    ],
  };
}

export async function buildJudiciaryPrecedentInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const justiceVotes = ctx.count('scdb_justice_votes');
  const dockets = ctx.count('court_dockets');
  const scdbCases = await ctx.read(
    'scdb_cases',
    [
      'term',
      'chief',
      'case_name',
      'date_decision',
      'maj_votes',
      'min_votes',
      'precedent_alteration',
      'us_cite',
    ],
    60_000
  );
  return transformJudiciaryPrecedent(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    scdbCases,
    justiceVotes.totalRows,
    dockets.totalRows
  );
}
