import type { MemberVotesPayload } from '../../../types/entities.ts';
import type { DataTableRow, DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import {
  billWithCongress,
  asNumber as n,
  asString as s,
  formatOrdinal,
} from '../../../utils/civicPrimitives.ts';
import { getLiveManifest } from '../../manifestService.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';
import { readRequiredDossierTable } from '../fullTableReads.ts';
import { getMemberVoteIndex } from '../memberVoteIndex.ts';
import {
  compareVotesNewestFirst,
  parseVoteId,
  ROLL_CALL_COLUMNS,
  sharedVoteCells,
} from '../rollCallVotes.ts';

const VOTES_SHOWN = 100;
/** A share of the first few votes of a new Congress says little about a member. */
const FEWEST_VOTES_FOR_SHARE = 50;

const SECTION = {
  id: 'member-votes',
  title: 'Voting record',
  sourceTable: 'member_votes',
} as const;

/** The position as readers say it. A vote for Speaker names a candidate, not yes or no. */
export function describePosition(row: RawDossierRow): string {
  const printed = s(row.position);
  switch (s(row.position_normalized)) {
    case 'yea':
      return 'Yes';
    case 'nay':
      return 'No';
    case 'not_voting':
      return 'Did not vote';
    case 'present':
      return 'Present';
    default:
      return printed ? `Voted for ${printed}` : 'Not reported';
  }
}

function formatShare(part: number, whole: number): string {
  const pct = (part / whole) * 100;
  if (part > 0 && pct < 0.1) return 'Under 0.1%';
  return `${pct.toFixed(1)}%`;
}

function buildStats(votes: RawDossierRow[]): KeyStat[] {
  const count = (rows: RawDossierRow[], position: string) =>
    rows.filter((v) => s(v.position_normalized) === position).length;
  const f = (value: number) => value.toLocaleString('en-US');
  const congressOf = (v: RawDossierRow) => parseVoteId(s(v.vote_id))?.congress ?? 0;
  const years = votes.map((v) => s(v.vote_day).slice(0, 4)).filter(Boolean).sort();
  const newestCongress = Math.max(...votes.map(congressOf));
  const votesIn = new Map<number, number>();
  for (const vote of votes) votesIn.set(congressOf(vote), (votesIn.get(congressOf(vote)) ?? 0) + 1);
  const comparable = [...votesIn].filter(([, total]) => total >= FEWEST_VOTES_FOR_SHARE).map(([congress]) => congress);
  const latestCongress = comparable.length > 0 ? Math.max(...comparable) : newestCongress;
  const latest = votes.filter((v) => congressOf(v) === latestCongress);
  const missed = count(votes, 'not_voting');
  const missedLatest = count(latest, 'not_voting');
  const first = years[0];
  const last = years[years.length - 1];

  const stats: KeyStat[] = [
    {
      label: 'Roll calls',
      value: f(votes.length),
      scopeNote: first ? (first === last ? first : `${first}–${last}`) : undefined,
      plainNote: 'Recorded votes this member could take part in.',
      stafferNote: 'member_votes by bioguide_id.',
    },
    {
      label: 'Voted yes',
      value: f(count(votes, 'yea')),
      scopeNote: `And ${f(count(votes, 'nay'))} times no.`,
      plainNote: 'Yes to a motion can mean no to the bill, as with a motion to set it aside.',
      stafferNote: 'member_votes.position_normalized.',
    },
    {
      label: 'Missed votes',
      value: formatShare(missed, votes.length),
      scopeNote: `${f(missed)} of ${f(votes.length)} roll calls.`,
      plainNote: 'Share of roll calls where the member did not vote.',
      stafferNote: 'member_votes.position_normalized = not_voting.',
    },
  ];
  if (latest.length < votes.length) {
    stats.push({
      label: `Missed in the ${formatOrdinal(latestCongress)} Congress`,
      value: formatShare(missedLatest, latest.length),
      scopeNote: `${f(missedLatest)} of ${f(latest.length)} roll calls.`,
      plainNote:
        latestCongress === newestCongress
          ? 'The most recent Congress with votes by this member.'
          : `This member has had too few votes in the ${formatOrdinal(newestCongress)} Congress to compare yet.`,
      stafferNote: 'member_votes.position_normalized = not_voting in the latest Congress.',
    });
  }
  return stats;
}

function buildVoteRow(vote: RawDossierRow): DataTableRow {
  const shared = sharedVoteCells(vote);
  const billId = n(vote.conflict_count) > 0 ? '' : s(vote.bill_id);
  return {
    id: s(vote.vote_id),
    ...shared,
    cells: {
      ...shared.cells,
      position: describePosition(vote),
      bill: billId ? billWithCongress(billId) : '—',
    },
    cellDestinations: {
      ...shared.cellDestinations,
      ...(billId ? { bill: { kind: 'archetype', archetype: 'bill-diff', key: billId } } : {}),
    },
  };
}

/** "House votes since 1990 and Senate votes since 1989", from the votes on file. */
function describeSourceSpan(rolls: RawDossierRow[]): string {
  return (['House', 'Senate'] as const)
    .map((chamber) => {
      const days = rolls
        .filter((r) => parseVoteId(s(r.vote_id))?.chamber === chamber)
        .map((r) => s(r.vote_day))
        .filter(Boolean)
        .sort();
      return days[0] ? `${chamber} votes since ${days[0].slice(0, 4)}` : '';
    })
    .filter(Boolean)
    .join(' and ');
}

interface RollIndex {
  byId: Map<string, RawDossierRow>;
  span: string;
}

const INDEX_OF_ROLLS = new WeakMap<RawDossierRow[], RollIndex>();

/** Made once for a list of votes: CI writes thousands of members from the same list. */
function rollIndexOf(rolls: RawDossierRow[]): RollIndex {
  const index = INDEX_OF_ROLLS.get(rolls) ?? {
    byId: new Map(rolls.map((r) => [s(r.vote_id), r])),
    span: describeSourceSpan(rolls),
  };
  INDEX_OF_ROLLS.set(rolls, index);
  return index;
}

export function transformMemberVotes(
  positions: RawDossierRow[],
  rolls: RawDossierRow[]
): MemberVotesPayload {
  const { byId: rollById, span } = rollIndexOf(rolls);
  const votes = positions
    .map((p): RawDossierRow => ({ ...rollById.get(s(p.vote_id)), ...p }))
    .sort(compareVotesNewestFirst);
  const table: DataTableSection = {
    ...SECTION,
    subtitle: `How this member voted, newest first.${span ? ` The record holds ${span}.` : ''}`,
    totalMatches: votes.length,
    scopeNote:
      votes.length > VOTES_SHOWN
        ? `Showing the ${VOTES_SHOWN} most recent of ${votes.length.toLocaleString('en-US')} roll calls. The figures above count all of them.`
        : undefined,
    coverage:
      votes.length > 0
        ? { state: 'complete', count: votes.length }
        : {
            state: 'confirmed_empty',
            reason: `No recorded votes were found for this member.${span ? ` The record holds ${span}.` : ''}`,
          },
    columns: [
      { key: 'date', label: 'Date', mono: true },
      { key: 'position', label: 'Vote' },
      { key: 'title', label: 'Question' },
      { key: 'bill', label: 'Bill', mono: true },
      { key: 'result', label: 'Result' },
    ],
    rows: votes.slice(0, VOTES_SHOWN).map(buildVoteRow),
  };
  const countPosition = (position: string) =>
    votes.filter((v) => s(v.position_normalized) === position).length;
  return {
    stats: votes.length > 0 ? buildStats(votes) : [],
    positions: { yes: countPosition('yea'), no: countPosition('nay'), missed: countPosition('not_voting') },
    table,
  };
}

/** Reads every vote of every member the first time, so CI does it for all members at once. */
export async function getMemberVotes(bioguideId: string): Promise<MemberVotesPayload> {
  const manifest = await getLiveManifest();
  const [index, rolls] = await Promise.all([
    getMemberVoteIndex(manifest),
    readRequiredDossierTable('Roll-call votes', 'roll_call_votes', ROLL_CALL_COLUMNS),
  ]);
  return transformMemberVotes(index.votesOf(bioguideId), rolls.rows);
}
