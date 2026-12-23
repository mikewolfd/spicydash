import type { CoverageState } from '../../../types/coverage.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { asOptionalNumber, asString as s } from '../../../utils/civicPrimitives.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';
import { isUnreadCoverage } from '../reportedValues.ts';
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

/** Names the "strip the initials" rule cannot read. */
const IRREGULAR_NAMES: Record<string, string | undefined> = {
  SDOConnor: 'O’Connor',
  WVanDevanter: 'Van Devanter',
};

/** The source writes initials and surname together: "KBJackson", "JHarlan2". */
export function justiceSurname(raw: string): string {
  const name = raw.trim();
  return IRREGULAR_NAMES[name] ?? name.replace(/^[A-Z]+(?=[A-Z][a-z])/, '').replace(/\d+$/, '');
}

/** How each justice voted, the majority first and those who took no part last. */
export function buildJusticeVotesTable(
  rows: RawDossierRow[],
  coverage: CoverageState
): DataTableSection[] {
  // A few old cases carry the code "-99" where the justice is unknown
  const byJustice = new Map(rows.filter((r) => /[A-Za-z]/.test(s(r.justice_name))).map((r) => [s(r.justice_name), r]));
  if (byJustice.size === 0 && !isUnreadCoverage(coverage)) return [];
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
        { key: 'opinion', label: 'Wrote an opinion' },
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
              opinion: vote === null ? '—' : OPINIONS[asOptionalNumber(row.opinion) ?? 0] ?? NOT_REPORTED,
            },
          };
        }),
    },
  ];
}
