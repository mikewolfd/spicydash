import type { KeyStat } from '../../../types/visualizations.ts';
import { asOptionalNumber, asString as s, billWithCongress, formatBillIdLabel, formatOrdinal, truncateText } from '../../../utils/civicPrimitives.ts';
import { endSentence } from '../../../utils/readerText.ts';
import { joinNames } from '../../../utils/joinNames.ts';
import { US_STATE_BY_ABBR } from '../../../utils/districtParser.ts';
import type { FiledTable, LookupTable } from '../../core/lookupFiles.ts';
import { readRowRun, type RunTable } from '../../core/rowRuns.ts';
import { logDegradedRead } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import { describeTieBreaker } from '../archetypes/billVotes.ts';
import { describePosition } from '../archetypes/memberVotes.ts';
import { linkTo, listOf, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows, type KeyedRows } from '../keyedReads.ts';
import { describeVotesNeeded, describeVoteQuestion, officialVoteUrl, parseVoteId, ROLL_CALL_COLUMNS } from '../rollCallVotes.ts';
import { amendmentIdOf } from './amendment.ts';
import { dayOf } from './buildDefinedRecord.ts';
import type { PageRecord, PageSpec } from './pageSpec.ts';

const VOTES: LookupTable = {
  table: 'roll_call_votes',
  keyColumn: 'vote_id',
  columns: [
    ...ROLL_CALL_COLUMNS, 'yea', 'nay', 'present', 'not_voting', 'tie_breaker_by_whom', 'tie_breaker_vote', 'legis_num',
    'majority_requirement', 'tally_kind', 'tallies', 'documents', 'amendments',
  ],
};

/** Votes on a nomination, for the page of the nomination. */
export const NOMINATION_VOTES: FiledTable = {
  table: 'roll_call_votes',
  keyColumn: 'nomination_id',
  columns: [...ROLL_CALL_COLUMNS, 'yea', 'nay', 'majority_requirement', 'documents'],
  keysOf: (row) => documentsOf(row).map(({ nomination_id }) => s(nomination_id)),
};

/** Ten million rows, which the source keeps together by vote. */
export const VOTE_POSITIONS: RunTable = {
  table: 'member_votes',
  keyColumn: 'vote_id',
  columns: ['bioguide_id', 'member_name', 'party', 'state', 'position', 'position_normalized'],
};

export const VOTE_LOOKUPS = [VOTES];

const documentsOf = (row: RawDossierRow): RawDossierRow[] => listOf<RawDossierRow>(row.documents);

async function readPositions(voteId: string): Promise<KeyedRows> {
  try {
    const read = await readRowRun(await getLiveManifest(), VOTE_POSITIONS, voteId);
    return { ...read, rows: [...read.rows].sort((a, b) => s(a.member_name).localeCompare(s(b.member_name))) };
  } catch (err) {
    logDegradedRead('rollCallVote', VOTE_POSITIONS.table, err);
    return { rows: [], coverage: { state: 'failed', reason: 'This source could not be read right now.' } };
  }
}

/** Official sources disagree on the bill of a few votes, so those name none. */
const billOf = (row: RawDossierRow): string => ((asOptionalNumber(row.conflict_count) ?? 0) > 0 ? '' : s(row.bill_id));
const nominationOf = (row: RawDossierRow): RawDossierRow | undefined => documentsOf(row).find(({ nomination_id }) => s(nomination_id));

/** "Robert Law" from "Robert Law, of the District of Columbia, to be Under Secretary…". Otherwise the number. */
function nomineeOf(row: RawDossierRow): string {
  const nomination = nominationOf(row);
  const [name, rest] = s(nomination?.title).split(/,\s+(?=(?:of|to be)\s)/);
  return rest && name.length <= 60 ? name : s(nomination?.name);
}

/** What the members were deciding on, where the question alone does not say. */
function describeSubject(row: RawDossierRow): string {
  const nomination = s(nominationOf(row)?.title).replace(/\.$/, '');
  if (nomination) return `The vote was on the nomination of ${nomination}.`;
  const { detail } = describeVoteQuestion(row);
  return detail && !readAmendment(row) ? `The vote was on: ${endSentence(detail)}` : '';
}

const isForCandidates = (row: RawDossierRow): boolean => s(row.tally_kind) === 'candidates';

/** A longer purpose is shown in full above the tables. */
const PURPOSE_IN_FACTS = 200;

function readAmendment(row: RawDossierRow): { number: string; purpose: string } | undefined {
  const [amendment] = listOf<RawDossierRow>(row.amendments).filter(({ number }) => s(number));
  if (!amendment) return undefined;
  return { number: s(amendment.number), purpose: /^no statement of purpose/i.test(s(amendment.purpose)) ? '' : s(amendment.purpose) };
}

function amendmentOf(row: RawDossierRow): string {
  const { number = '', purpose = '' } = readAmendment(row) ?? {};
  return [number, truncateText(purpose, PURPOSE_IN_FACTS)].filter(Boolean).join(': ');
}

const PARTIES: Record<string, string> = { R: 'Republican', D: 'Democratic', I: 'Independent', ID: 'Independent Democrat' };
const partyOf = (row: RawDossierRow): string => PARTIES[s(row.party).toUpperCase()] ?? s(row.party);

const PARTY_PLURALS: Record<string, string> = { R: 'Republicans', D: 'Democrats', I: 'Independents' };

/** "Republicans 215 to 2, Democrats 0 to 212", counted from each member's vote. */
export function splitByParty(positions: RawDossierRow[]): string {
  const parts = Object.entries(PARTY_PLURALS).flatMap(([party, name]) => {
    const votes = positions.filter((row) => s(row.party).toUpperCase() === party).map((row) => s(row.position_normalized));
    const [yes, no] = ['yea', 'nay'].map((position) => votes.filter((vote) => vote === position).length);
    return yes + no > 0 ? [`${name} ${yes} to ${no}`] : [];
  });
  return joinNames(parts);
}

/** "Moore (NC)" and "Grassley (R-IA)" have other columns for what stands in brackets. */
const voterName = (row: RawDossierRow): string => s(row.member_name).replace(/\s*\([A-Z-]{2,6}\)$/, '');

const MAJORITIES: Record<string, string> = { '1/2': 'More than half', '3/5': 'Three-fifths', '2/3': 'Two-thirds' };

function describeStats({ row }: PageRecord): KeyStat[] {
  if (isForCandidates(row)) return [];
  return [
    { label: 'Yes', column: 'yea', note: 'Members who voted yes.' },
    { label: 'No', column: 'nay', note: 'Members who voted no.' },
    { label: 'Present', column: 'present', note: 'Members who took neither side.' },
    { label: 'Did not vote', column: 'not_voting', note: 'Members who were absent or chose not to vote.' },
  ].flatMap(({ label, column, note }) => {
    const count = asOptionalNumber(row[column]);
    return count === null || (column === 'present' && count === 0)
      ? []
      : [{ label, value: count.toLocaleString('en-US'), numericValue: count, plainNote: note, stafferNote: `roll_call_votes.${column} by vote_id.` }];
  });
}

export const ROLL_CALL_VOTE: PageSpec = {
  source: VOTES,
  read: (key) => readKeyedRows(VOTES, [key]),
  role: 'Roll-call votes in the House and Senate',
  related: {
    positions: { table: 'member_votes', role: 'How each member voted', read: (key) => readPositions(key) },
  },
  title: ({ key, row }) => {
    const vote = parseVoteId(key);
    const about = billOf(row) ? formatBillIdLabel(billOf(row)) : nomineeOf(row);
    return `${vote ? `${vote.chamber} vote ${vote.roll}` : 'Vote'}: ${describeVoteQuestion(row).question.replace(/\s+(?:PN|H\.|S\.).*$/, '')}${about ? `, ${about}` : ''}`;
  },
  subtitle: [
    { label: 'Congress', value: (row) => { const vote = parseVoteId(s(row.vote_id)); return vote ? `${formatOrdinal(vote.congress)} Congress` : ''; } },
    { label: 'Date', value: 'vote_day', as: 'date' },
    { label: 'Result', value: (row) => (isForCandidates(row) ? `${s(row.result)} elected` : s(row.result)) },
  ],
  summary: ({ key, row, related }) => {
    const chamber = parseVoteId(key)?.chamber ?? 'House';
    const [yes, no] = [asOptionalNumber(row.yea), asOptionalNumber(row.nay)];
    const day = dayOf(row.vote_day);
    if (isForCandidates(row)) return `The ${chamber} chose between candidates${day ? ` on ${day}` : ''}. The result: ${s(row.result) || 'not reported'}.`;
    const split = splitByParty(related.positions.rows);
    const tie = describeTieBreaker(row);
    const needed = describeVotesNeeded(row);
    return [
      `The ${chamber} voted${yes !== null && no !== null ? ` ${yes} to ${no}` : ''}${day ? ` on ${day}` : ''}. The result: ${(s(row.result) || 'not reported').toLowerCase()}.${needed && ` It ${needed}.`}`,
      describeSubject(row),
      split ? `By party, yes to no: ${split}.` : '',
      tie ? `${tie}.` : '',
    ].filter(Boolean).join(' ');
  },
  passage: ({ row }) => {
    const { purpose = '' } = readAmendment(row) ?? {};
    return purpose.length > PURPOSE_IN_FACTS
      ? { id: 'vote-amendment', title: 'What the amendment does', credit: 'This is the purpose that its sponsor stated.', text: purpose }
      : undefined;
  },
  factsHeading: 'Vote facts',
  facts: [
    { label: 'Question', value: (row) => describeVoteQuestion(row).question },
    { label: 'About', value: (row) => (nominationOf(row) || billOf(row) ? '' : describeVoteQuestion(row).detail || s(row.legis_num)) },
    { label: 'Bill', value: (row) => (billOf(row) ? billWithCongress(billOf(row)) : ''), page: (row) => linkTo('bill-diff', billOf(row)) },
    { label: 'Nomination', value: (row) => s(nominationOf(row)?.title) || s(nominationOf(row)?.name), page: (row) => linkTo('nomination', s(nominationOf(row)?.nomination_id)) },
    { label: 'Amendment', value: amendmentOf, page: (row) => linkTo('amendment', amendmentIdOf(s(row.vote_id).split('-')[0], readAmendment(row)?.number)) },
    { label: 'Votes needed', value: (row) => MAJORITIES[s(row.majority_requirement)] ?? '' },
  ],
  stats: describeStats,
  links: ({ key, row }) => {
    const url = officialVoteUrl(key, dayOf(row.vote_day) ? s(row.vote_day) : '');
    return url ? [{ label: url.includes('senate.gov') ? 'See it on Senate.gov' : 'See it at the Clerk of the House', url }] : [];
  },
  tables: [
    {
      id: 'vote-candidates',
      title: 'Votes for each candidate',
      subtitle: 'As the chamber counted them.',
      rows: ({ row }) => (isForCandidates(row) ? listOf<RawDossierRow>(row.tallies).sort((a, b) => (asOptionalNumber(b.count) ?? 0) - (asOptionalNumber(a.count) ?? 0)) : []),
      fields: [
        { key: 'choice', label: 'Candidate or answer', value: 'choice' },
        { key: 'count', label: 'Votes', value: 'count', as: 'count', mono: true, align: 'right' },
      ],
    },
    {
      id: 'vote-members',
      title: 'How each member voted',
      subtitle: ({ row }) =>
        /table|recommit|adjourn/i.test(s(row.question)) ? 'Yes means yes to this motion, which can mean no to the bill.' : 'Every member the chamber recorded for this vote.',
      rows: 'positions',
      fields: [
        { key: 'member', label: 'Member', value: voterName, page: (row) => (s(row.bioguide_id) ? linkTo('member-of-congress', s(row.bioguide_id)) : undefined) },
        { key: 'position', label: 'Vote', value: describePosition },
        { key: 'party', label: 'Party', value: partyOf },
        { key: 'state', label: 'State', value: (row) => US_STATE_BY_ABBR[s(row.state).toUpperCase()]?.name ?? s(row.state) },
      ],
    },
  ],
  list: { order: 'Newest first', sortBy: 'vote_day' },
};
