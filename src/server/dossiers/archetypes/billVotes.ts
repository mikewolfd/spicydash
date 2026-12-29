import type { CoverageState } from '../../../types/coverage.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';
import { countCoverage, formatReportedCount } from '../reportedValues.ts';
import {
  compareVotesNewestFirst,
  ROLL_CALL_COLUMNS,
  sharedVoteCells,
  votesNeededNote,
} from '../rollCallVotes.ts';

export const BILL_VOTE_COLUMNS = [...ROLL_CALL_COLUMNS, 'yea', 'nay', 'majority_requirement', 'not_voting', 'party_totals', 'tie_breaker_by_whom', 'tie_breaker_vote'];

export interface BillVotes {
  stat: KeyStat;
  table?: DataTableSection;
}

const PARTY_NAMES: Record<string, string> = {
  r: 'Republicans',
  republican: 'Republicans',
  d: 'Democrats',
  democrat: 'Democrats',
  democratic: 'Democrats',
};

/** "Republicans 218 to 2 · Democrats 0 to 212". Only the House publishes totals by party. */
export function describePartySplit(partyTotals: unknown): string {
  if (!Array.isArray(partyTotals)) return '';
  return (partyTotals as RawDossierRow[])
    .map((p) => ({
      name: PARTY_NAMES[s(p.party).toLowerCase()],
      yes: n(p['yea-total']),
      no: n(p['nay-total']),
    }))
    .filter((p) => p.name && p.yes + p.no > 0)
    .map((p) => `${p.name} ${p.yes} to ${p.no}`)
    .join(' · ');
}

/** Without this a Senate vote of 50 to 50 that passed would look like a mistake. */
export function describeTieBreaker(vote: RawDossierRow): string {
  const who = s(vote.tie_breaker_by_whom);
  const position = s(vote.tie_breaker_vote).toLowerCase();
  const said = { yea: 'yes', nay: 'no' }[position];
  return who && said ? `${who} broke the tie, voting ${said}` : '';
}

export function buildBillVotes(rows: RawDossierRow[], read: CoverageState): BillVotes {
  const votes = [...rows].sort(compareVotesNewestFirst);
  // "Not covered" must survive here; countCoverage turns every other empty read into a zero.
  const coverage = read.state === 'not_covered' ? read : countCoverage(read, votes.length);
  const { displayValue, scopeNote } = formatCoverageStatDisplay(coverage);
  const hasDisputedLink = votes.some((v) => n(v.conflict_count) > 0);
  return {
    stat: {
      label: 'Roll-call votes',
      value: displayValue,
      scopeNote: coverage.state === 'confirmed_empty' ? undefined : scopeNote,
      coverage,
      targetSectionId: votes.length > 0 ? 'bill-votes' : undefined,
      plainNote: 'Votes in the House or Senate that recorded how each member voted.',
      stafferNote: 'roll_call_votes by bill_id (row-group filtered full read).',
    },
    table:
      votes.length > 0
        ? {
            id: 'bill-votes',
            title: 'Roll-call votes',
            subtitle:
              'House and Senate votes tied to this bill, newest first, including votes on amendments and procedure. Voice votes leave no count, so they are not here.',
            sourceTable: 'roll_call_votes',
            coverage,
            scopeNote: hasDisputedLink
              ? 'Official sources disagree on whether some of these votes were about this bill.'
              : undefined,
            columns: [
              { key: 'date', label: 'Date', mono: true },
              { key: 'chamber', label: 'Chamber' },
              { key: 'title', label: 'Question' },
              { key: 'result', label: 'Result' },
              { key: 'yes', label: 'Yes', align: 'right', mono: true },
              { key: 'no', label: 'No', align: 'right', mono: true },
              { key: 'missed', label: 'Not voting', align: 'right', mono: true },
            ],
            rows: votes.map((v) => {
              const shared = sharedVoteCells(v);
              const resultNote = [describePartySplit(v.party_totals), describeTieBreaker(v), votesNeededNote(v)].filter(Boolean).join(' · ');
              return {
                id: s(v.vote_id),
                ...shared,
                cells: {
                  ...shared.cells,
                  yes: formatReportedCount(v.yea),
                  no: formatReportedCount(v.nay),
                  missed: formatReportedCount(v.not_voting),
                },
                cellSubtext: { ...shared.cellSubtext, ...(resultNote ? { result: resultNote } : {}) },
              };
            }),
          }
        : undefined,
  };
}
