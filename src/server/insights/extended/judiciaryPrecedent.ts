import type { ComparisonPoint, CourtCoalitions, DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { normalizeCaseName } from '../../../utils/displayNormalization.ts';
import { fmtCourtVote } from '../../reportedText.ts';
import { justiceAgreementTable, courtCoalitions } from './justiceAgreement.ts';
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
/** Each bar opens the records table on exactly the decisions it counts. */
function precedentBars(eras: ChiefJusticeEra[]): ComparisonPoint[] {
  return makeBars(
    eras.map((era) => {
      const pct = Number((shareOf(era.altered, era.decisions) ?? 0).toFixed(1));
      return {
        label: `${era.chief} Court`,
        value: era.altered,
        valueLabel: `${era.altered.toLocaleString('en-US')} decisions`,
        percentValue: pct,
        percentLabel: `${pct.toFixed(1)}% of decisions`,
        meta: `${pct.toFixed(1)}% of ${era.decisions.toLocaleString('en-US')} decisions, ${era.terms} terms`,
        tableFilter: { tab: 'altered', filter: `${era.chief} Court` },
      };
    })
  );
}

export function transformJudiciaryPrecedent(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  scdbCases: ExtendedTableSlice,
  justiceVotesTotal: number,
  justiceVotes: Record<string, unknown>[] = []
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
  const coalitions = courtCoalitions(scdbCases.rows, justiceVotes);
  const eras = chiefJusticeEras(scdbCases.rows);
  const terms = spanOf(scdbCases.rows.map((r) => str(r.term)));
  const alterations = eras.reduce((sum, era) => sum + era.altered, 0);
  const byAlterations = eras
    .filter((era) => era.altered > 0)
    .sort((a, b) => b.altered - a.altered || a.chief.localeCompare(b.chief));
  const top = byAlterations[0];
  const decisions = scdbCases.totalRows.toLocaleString('en-US');
  const share = shareOf(alterations, scdbCases.totalRows);
  const precedentLine = `The Supreme Court changed its own precedent in ${alterations.toLocaleString('en-US')} of ${decisions} decisions in the ${terms} terms${share == null ? '' : `, about ${share.toFixed(1)}%`}`;

  const splitLine = describeSixThree(coalitions);
  const headline = splitLine ?? precedentLine;

  const rows: DataTableRow[] = recentCases.slice(0, 12).map((r, idx) => ({
    id: `scdb-${idx}`,
    cells: {
      caseName: normalizeCaseName(str(r.case_name), 'people'),
      term: str(r.term, 'Not reported'),
      vote: fmtCourtVote(r),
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
    courtCoalitions: coalitions,
    cardSummary: `${headline}.${splitLine ? ` ${precedentLine}.` : ''}${top ? ` The ${top.chief} Court did so most often, ${top.altered.toLocaleString('en-US')} times.` : ''}`,
    stats: [
      ...(splitLine
        ? [
            countStat({
              key: 'six-three',
              label: '6–3 decisions since the 2020 term',
              value: coalitions.recent.sixThree,
              plainNote: `Of ${coalitions.recent.decisions.toLocaleString('en-US')} decisions in those terms`,
              stafferNote: 'scdb_cases · maj_votes = 6, min_votes = 3',
            }),
          ]
        : []),
      countStat({
        key: 'decisions',
        label: 'Supreme Court decisions',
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
    ],
    comparisonChart: {
      id: 'scdb-by-chief',
      title: 'Decisions that changed precedent, by chief justice',
      subtitle:
        'The 7 largest. Named for the chief justice at the time. Chief justices served for different lengths of time, so toggle between counts and shares.',
      percentToggle: {
        countLabel: 'Raw counts',
        percentLabel: '% of decisions',
        percentSeriesName: 'Share of decisions that changed precedent (%)',
      },
      sourceTable: 'scdb_cases',
      primarySeriesName: 'Decisions that changed precedent',
      unit: 'count',
      points: precedentBars(byAlterations),
    },
    tables: [
      ...justiceAgreementTable(scdbCases.rows, justiceVotes),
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
          { key: 'cite', label: 'Citation or date', mono: true },
          { key: 'precedent', label: 'Changed precedent?' },
        ],
        rows,
      },
    ],
  };
}

/** How much more often the Court now splits 6–3 than in Chief Justice Roberts's earlier terms. Null when either part is missing. */
function describeSixThree({ earlier, recent }: CourtCoalitions): string | null {
  const now = shareOf(recent.sixThree, recent.decisions);
  const before = shareOf(earlier.sixThree, earlier.decisions);
  if (now == null || before == null) return null;
  const [share, shareBefore] = [now.toFixed(1), before.toFixed(1)];
  const change = share === shareBefore ? 'the same as the' : now > before ? 'up from' : 'down from';
  return `Since the 2020 term, ${share}% of Supreme Court decisions split 6–3, ${change} ${shareBefore}% in Chief Justice Roberts’s earlier terms`;
}

export async function buildJudiciaryPrecedentInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const scdbCases = await ctx.read(
    'scdb_cases',
    [
      'case_id',
      'term',
      'chief',
      'case_name',
      'docket',
      'date_decision',
      'maj_votes',
      'min_votes',
      'law_type',
      'issue_area',
      'precedent_alteration',
      'us_cite',
    ],
    60_000
  );
  const justiceVotes = await ctx.read(
    'scdb_justice_votes',
    ['case_id', 'justice_name', 'majority'],
    500_000
  );
  return transformJudiciaryPrecedent(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    scdbCases,
    justiceVotes.totalRows,
    justiceVotes.rows
  );
}
