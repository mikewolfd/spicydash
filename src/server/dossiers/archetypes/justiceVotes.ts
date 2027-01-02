import type { CoverageState } from '../../../types/coverage.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { asOptionalNumber, asString as s } from '../../../utils/civicPrimitives.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';
import { isUnreadCoverage } from '../reportedValues.ts';
import { justiceSurname } from '../../justiceNames.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

export const JUSTICE_VOTE_COLUMNS = ['case_id', 'justice', 'justice_name', 'vote', 'opinion', 'majority'];

/** The "vote" codes of the Supreme Court Database (scdb.la.psu.edu/online-codebook/the-vote-in-the-case). */
const VOTES: Record<number, string | undefined> = {
  1: 'With the majority',
  2: 'Dissented',
  3: 'With the majority, and joined a separate opinion',
  4: 'Agreed with the result, for different reasons',
  5: 'With the judgment of the Court',
  6: 'Dissented from the Court’s refusal to hear or fully review the case',
  7: 'Dissented on whether the Court had the power to decide',
  8: 'Took part in a tied vote',
};

const OPINIONS: Record<number, string | undefined> = {
  1: 'No',
  2: 'Yes',
  3: 'Yes, with another justice',
};

function describeOpinionRole(row: RawDossierRow, soleMajorityWriter: boolean): string {
  const vote = asOptionalNumber(row.vote);
  if (vote === null) return '—';
  const opinion = asOptionalNumber(row.opinion) ?? 0;
  if (opinion !== 2 && opinion !== 3) return OPINIONS[opinion] ?? NOT_REPORTED;
  const joint = opinion === 3 ? ' (with another justice)' : '';
  const majority = asOptionalNumber(row.majority);
  if (vote === 2 || vote === 6 || vote === 7 || majority === 1) return `Dissenting opinion${joint}`;
  if (vote === 3) return `Concurring opinion${joint}`;
  if (vote === 4) return `Concurring in the judgment${joint}`;
  if (vote === 5) return `Judgment opinion${joint}`;
  if (vote === 1 && majority === 2) {
    return `${soleMajorityWriter ? 'Opinion of the Court' : 'Majority or concurring opinion'}${joint}`;
  }
  return `Wrote an opinion${joint}`;
}

/** Name of the sole justice coded as authoring the majority opinion, or empty when ambiguous/absent. */
export function findOpinionOfCourtAuthor(rows: RawDossierRow[]): string {
  const byJustice = new Map(rows.filter((r) => /[A-Za-z]/.test(s(r.justice_name))).map((r) => [s(r.justice_name), r]));
  const writers = [...byJustice.values()].filter((row) => {
    const opinion = asOptionalNumber(row.opinion);
    return asOptionalNumber(row.vote) === 1 && asOptionalNumber(row.majority) === 2 && (opinion === 2 || opinion === 3);
  });
  return writers.length === 1 ? justiceSurname(s(writers[0].justice_name)) : '';
}

/** How each justice voted, the majority first and those who took no part last. */
export function buildJusticeVotesTable(
  rows: RawDossierRow[],
  coverage: CoverageState
): DataTableSection[] {
  // A few old cases carry the code "-99" where the justice is unknown
  const byJustice = new Map(rows.filter((r) => /[A-Za-z]/.test(s(r.justice_name))).map((r) => [s(r.justice_name), r]));
  if (byJustice.size === 0 && !isUnreadCoverage(coverage)) return [];
  const majorityWriters = [...byJustice.values()].filter((row) => {
    const opinion = asOptionalNumber(row.opinion);
    return asOptionalNumber(row.vote) === 1 && asOptionalNumber(row.majority) === 2 && (opinion === 2 || opinion === 3);
  });
  const soleMajorityWriter = majorityWriters.length === 1;
  const side = (row: RawDossierRow) => {
    const majority = asOptionalNumber(row.majority);
    if (asOptionalNumber(row.vote) === null) return 2;
    return majority === 1 ? 1 : 0;
  };
  return [
    {
      id: 'justice-votes',
      title: 'How each justice voted',
      subtitle: 'As recorded by the Supreme Court Database, a research project that codes every decision.',
      sourceTable: 'scdb_justice_votes',
      coverage: byJustice.size > 0 ? { state: 'complete', count: byJustice.size } : coverage,
      columns: [
        { key: 'justice', label: 'Justice' },
        { key: 'vote', label: 'Vote' },
        { key: 'opinion', label: 'Opinion role' },
      ],
      rows: [...byJustice.values()]
        .sort((a, b) => side(a) - side(b) || (asOptionalNumber(a.justice) ?? 0) - (asOptionalNumber(b.justice) ?? 0))
        .map((row) => {
          const vote = asOptionalNumber(row.vote);
          return {
            id: `justice-${s(row.justice_name)}`,
            cells: {
              justice: justiceSurname(s(row.justice_name)),
              vote: vote === null ? 'No vote recorded' : VOTES[vote] ?? NOT_REPORTED,
              opinion: describeOpinionRole(row, soleMajorityWriter),
            },
          };
        }),
    },
  ];
}
