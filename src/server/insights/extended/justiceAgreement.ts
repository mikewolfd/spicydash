import type { DataTableSection, CourtCoalitions } from '../../../types/visualizations.ts';
import { asNumber as num, asOptionalNumber, asString as str, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { normalizeCaseName } from '../../../utils/displayNormalization.ts';
import { justiceSurname, SCDB_ISSUE_AREAS } from '../../justiceNames.ts';
import { shareOf } from '../insightStats.ts';

type SourceRow = Record<string, unknown>;

interface JusticePair {
  names: [string, string];
  together: number;
  shared: number;
}

/** Fewer shared cases than this, and one vote moves the share too much to compare. */
const MIN_SHARED_CASES = 10;
/** Pairs charted: the ones that agreed most, then the ones that agreed least. */
const CHARTED_AT_EACH_END = 4;

const DISSENT = 1;
const MAJORITY = 2;

/** The side of each justice in each case where the justices split. */
function sidesByCase(votes: SourceRow[], caseIds: ReadonlySet<string>): Map<string, number>[] {
  const byCase = new Map<string, Map<string, number>>();
  for (const row of votes) {
    const id = str(row.case_id);
    const side = asOptionalNumber(row.majority);
    if (!caseIds.has(id) || (side !== DISSENT && side !== MAJORITY)) continue;
    const sides = byCase.get(id) ?? new Map<string, number>();
    byCase.set(id, sides.set(str(row.justice_name), side));
  }
  return [...byCase.values()].filter((sides) => new Set(sides.values()).size > 1);
}

/**
 * How often each two justices took the same side in the newest term. Unanimous cases are left
 * out: every pair agrees in those, which hides the differences.
 */
export function rankJusticePairs(
  cases: SourceRow[],
  votes: SourceRow[]
): { term: number; splitCases: number; pairs: JusticePair[] } {
  const term = cases.reduce((newest, r) => Math.max(newest, num(r.term)), 0);
  const caseIds = new Set(cases.filter((r) => num(r.term) === term).map((r) => str(r.case_id)));
  const split = sidesByCase(votes, caseIds);
  const justices = [...new Set(split.flatMap((sides) => [...sides.keys()]))].sort((a, b) =>
    justiceSurname(a).localeCompare(justiceSurname(b))
  );
  const pairs = justices.flatMap((a, i) =>
    justices.slice(i + 1).map((b): JusticePair => {
      const shared = split.filter((sides) => sides.has(a) && sides.has(b));
      return {
        names: [justiceSurname(a), justiceSurname(b)],
        together: shared.filter((sides) => sides.get(a) === sides.get(b)).length,
        shared: shared.length,
      };
    })
  );
  return {
    term,
    splitCases: split.length,
    pairs: pairs
      .filter((p) => p.shared >= MIN_SHARED_CASES)
      .sort((a, b) => b.together / b.shared - a.together / a.shared || b.shared - a.shared),
  };
}

const percent = (pair: JusticePair): number => Math.round(shareOf(pair.together, pair.shared) ?? 0);

export function justiceAgreementTable(cases: SourceRow[], votes: SourceRow[]): DataTableSection[] {
  const { term, splitCases, pairs } = rankJusticePairs(cases, votes);
  if (pairs.length < CHARTED_AT_EACH_END * 2) return [];
  const [most, least] = [pairs[0], pairs[pairs.length - 1]];
  const describe = (p: JusticePair) => p.names.join(' and ');
  /** Names one pair and counts those with the same share, so a tie is not read as a lead. */
  const describeTied = (p: JusticePair) => {
    const others = pairs.filter((q) => q !== p && percent(q) === percent(p)).length;
    return `${describe(p)}${others > 0 ? ` and ${others === 1 ? 'one other pair' : `${others} other pairs`}` : ''} took the same side in ${percent(p)}%`;
  };
  const charted = [...pairs.slice(0, CHARTED_AT_EACH_END), ...pairs.slice(-CHARTED_AT_EACH_END)];
  const omittedCount = Math.max(0, pairs.length - charted.length);
  const justiceNames = [...new Set(pairs.flatMap((p) => p.names))].sort((a, b) => a.localeCompare(b));
  const byPair = new Map<string, number>();
  for (const p of pairs) {
    const pct = percent(p);
    byPair.set(`${p.names[0]}|${p.names[1]}`, pct);
    byPair.set(`${p.names[1]}|${p.names[0]}`, pct);
  }
  const matrixCells = justiceNames.map((r) =>
    justiceNames.map((c) => (r === c ? null : (byPair.get(`${r}|${c}`) ?? null)))
  );
  return [
    {
      id: 'justice-agreement',
      title: 'Which justices vote together',
      subtitle: `When the Court split in the ${term} term, ${describeTied(most)} of cases. ${describeTied(least)}. Counts the ${splitCases.toLocaleString('en-US')} decisions with at least one dissent.`,
      sourceTable: 'scdb_justice_votes',
      totalMatches: pairs.length,
      visual: {
        kind: 'ranked-bar' as const,
        items: charted.map((p) => ({ id: p.names.join('-'), label: describe(p), value: percent(p), valueLabel: `${percent(p)}%` })),
        fullBar: 100,
        legend: [{ label: 'Share of split decisions on the same side, for the pairs at each end', color: 'var(--color-chart-1)' }],
        ...(omittedCount > 0
          ? {
              dividerAfterIndex: CHARTED_AT_EACH_END - 1,
              dividerLabel: `${omittedCount.toLocaleString('en-US')} middle ${omittedCount === 1 ? 'pair' : 'pairs'} omitted (switch to matrix or table for all ${pairs.length})`,
            }
          : {}),
        matrix: {
          labels: justiceNames,
          cells: matrixCells,
          caption: `Share of ${term} term split decisions where each pair of justices voted on the same side`,
          note: `Includes ${splitCases.toLocaleString('en-US')} non-unanimous decisions; cells marked n/a have fewer than ${MIN_SHARED_CASES} shared split votes.`,
        },
      },
      columns: [
        { key: 'pair', label: 'Justices' },
        { key: 'share', label: 'Same side', align: 'right', mono: true },
        { key: 'cases', label: 'Split decisions both voted in', align: 'right', mono: true },
      ],
      rows: pairs.map((p) => ({
        id: `pair-${p.names.join('-').toLowerCase()}`,
        cells: {
          pair: describe(p),
          share: `${percent(p)}%`,
          cases: `${p.together} of ${p.shared}`,
        },
        sortValues: { share: percent(p), cases: p.shared },
      })),
    },
  ];
}

// Appointing president's party for the post-2020 Roberts Court. A new justice needs
// an explicit assignment before any case involving that justice can be classified.
const REPUBLICAN_APPOINTEES = new Set(['Roberts', 'Thomas', 'Alito', 'Gorsuch', 'Kavanaugh', 'Barrett']);
const DEMOCRATIC_APPOINTEES = new Set(['Breyer', 'Sotomayor', 'Kagan', 'Jackson']);

type Split = CourtCoalitions['cases'][number];

export function classifySixThree(votes: SourceRow[]): Split['coalition'] {
  const seen = new Set<string>();
  let republican = 0, majority = 0, republicanMajority = 0;
  for (const row of votes) {
    const name = justiceSurname(str(row.justice_name));
    const side = asOptionalNumber(row.majority);
    const isRepublican = REPUBLICAN_APPOINTEES.has(name);
    if (seen.has(name) || (!isRepublican && !DEMOCRATIC_APPOINTEES.has(name)) ||
        (side !== DISSENT && side !== MAJORITY)) return 'unknown';
    seen.add(name);
    if (isRepublican) republican++;
    if (side === MAJORITY) {
      majority++;
      if (isRepublican) republicanMajority++;
    }
  }
  if (seen.size !== 9 || majority !== 6 || republican !== 6) return 'unknown';
  return republicanMajority === 6 ? 'bloc' : 'cross';
}

/** SCDB lawType 1/2 are the Constitution and amendments, 3/6 are federal statutes. */
function legalBasis(raw: unknown): Split['law'] {
  switch (asOptionalNumber(raw)) {
    case 1: case 2: return 'Constitutional';
    case 3: case 6: return 'Statutory';
    default: return 'Other';
  }
}

export function courtCoalitions(cases: SourceRow[], votes: SourceRow[]): CourtCoalitions {
  const earlier = { decisions: 0, sixThree: 0 };
  const recent = { decisions: 0, sixThree: 0 };
  const split: SourceRow[] = [];
  const byId = new Map<string, SourceRow[]>();
  for (const row of cases) {
    const term = asOptionalNumber(row.term);
    if (term == null || str(row.chief) !== 'Roberts') continue;
    const era = term >= 2020 ? recent : earlier;
    era.decisions++;
    if (num(row.maj_votes) !== 6 || num(row.min_votes) !== 3) continue;
    era.sixThree++;
    if (term < 2020) continue;
    split.push(row);
    const id = str(row.case_id);
    if (id) byId.set(id, []);
  }
  for (const vote of votes) byId.get(str(vote.case_id))?.push(vote);
  return {
    earlier, recent,
    cases: split.map((row) => {
      const caseId = str(row.case_id);
      const votes = byId.get(caseId) ?? [];
      const side = (code: number) => votes.flatMap(vote =>
        asOptionalNumber(vote.majority) === code ? [justiceSurname(str(vote.justice_name))] : []);
      return {
        caseId, caseName: normalizeCaseName(str(row.case_name), 'people'), term: num(row.term),
        dateDecision: formatIsoDate(row.date_decision), usCite: str(row.us_cite), docket: str(row.docket),
        majorityJustices: side(MAJORITY), dissentJustices: side(DISSENT),
        coalition: classifySixThree(votes),
        law: legalBasis(row.law_type),
        issue: SCDB_ISSUE_AREAS[num(row.issue_area)] ?? 'Issue not reported',
      };
    }),
  };
}
