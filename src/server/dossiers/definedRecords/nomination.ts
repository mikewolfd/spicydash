import { asRawString, asString as s, formatOrdinal, truncateText } from '../../../utils/civicPrimitives.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows, readFiledRows } from '../keyedReads.ts';
import { describeVoteQuestion, votesNeededNote } from '../rollCallVotes.ts';
import { dayOf } from './buildDefinedRecord.ts';
import type { PageSpec } from './pageSpec.ts';
import { NOMINATION_VOTES } from './rollCallVote.ts';

const NOMINATIONS: LookupTable = {
  table: 'nominations',
  keyColumn: 'nomination_id',
  columns: [
    'nomination_id', 'citation', 'description', 'organization', 'received_date', 'is_civilian', 'is_military',
    'latest_action_date', 'latest_action_text', 'committees_json', 'update_date',
  ],
};

export const NOMINATION_LOOKUPS = [NOMINATIONS];

function readJsonList(value: unknown): RawDossierRow[] {
  try {
    const list: unknown = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(list) ? list : [];
  } catch {
    // Expected: a cell that is not a list names no committee.
    return [];
  }
}

const listOfActions = (row: RawDossierRow): RawDossierRow[] =>
  readJsonList(row.committees_json).flatMap((committee) =>
    readJsonList(committee.activities).map((activity) => ({ ...committee, action: activity.name, date: activity.date }))
  );

const ACTIONS: Record<string, string> = {
  'referred to': 'Received the nomination',
  'hearings by (full committee)': 'Held a hearing',
  'hearings by (subcommittee)': 'Held a hearing in a subcommittee',
  'markup by': 'Met to vote on it',
  'reported by': 'Sent it to the full Senate',
  'discharged from': 'Was relieved of it, so the Senate took it up',
};

/** A longer text is shown in full below the title. */
const TITLE_LENGTH = 160;

/** "Robert Law, of the District of Columbia, to be Under Secretary…, vice Robert Peter Silvers, resigned." */
const nominee = (row: RawDossierRow): string => s(row.description).replace(/,?\s+vice\s[\s\S]*$/i, '').replace(/\.$/, '');

const congressLabel = (row: RawDossierRow): string => {
  const congress = s(row.nomination_id).split('-')[0];
  return congress ? `${formatOrdinal(congress)} Congress` : '';
};

export const NOMINATION: PageSpec = {
  source: NOMINATIONS,
  read: (key) => readKeyedRows(NOMINATIONS, [key]),
  role: 'Nominations that the President sent to the Senate',
  newestBy: 'update_date',
  related: {
    votes: { table: 'roll_call_votes', role: 'Senate roll-call votes on nominations', read: (key) => readFiledRows(NOMINATION_VOTES, [key]) },
  },
  title: ({ row }) => `${s(row.citation)}: ${truncateText(nominee(row), TITLE_LENGTH) || `${row.is_military === true ? 'Military nominations' : 'Nomination'}${s(row.organization) ? `, ${s(row.organization)}` : ''}`}`,
  subtitle: [
    { label: 'Congress', value: congressLabel },
    { label: 'Organization', value: 'organization' },
    { label: 'Received', value: (row) => (dayOf(row.received_date) ? `Received ${dayOf(row.received_date)}` : '') },
  ],
  summary: ({ row }) => {
    const [received, acted, action] = [dayOf(row.received_date), dayOf(row.latest_action_date), s(row.latest_action_text)];
    const unnamed = nominee(row) ? '' : `The record does not say who ${row.is_military === true ? 'the officers are' : 'was nominated'}, but Congress.gov does. `;
    return `${unnamed}${received ? `The Senate received this nomination on ${received}. ` : ''}${action ? `Latest action${acted ? `, ${acted}` : ''}: ${action}` : 'No action is reported.'}`;
  },
  passage: ({ row }) =>
    nominee(row).length > TITLE_LENGTH
      ? { id: 'nomination-text', title: 'The nomination in full', credit: 'This is the text on Congress.gov.', text: asRawString(row.description) }
      : undefined,
  factsHeading: 'Nomination facts',
  facts: [
    { label: 'Number', value: 'citation' },
    { label: 'Agency or service', value: 'organization', page: (row) => linkTo('federal-agency', s(row.organization)) },
    { label: 'Received', value: 'received_date', as: 'date' },
    { label: 'Latest action', value: 'latest_action_date', as: 'date' },
    { label: 'Type', value: (row) => (row.is_military === true ? 'Military' : row.is_civilian === true ? 'Civilian' : '') },
  ],
  tables: [
    {
      id: 'nomination-votes',
      title: 'Senate votes on this nomination',
      subtitle: 'Votes to end debate and to confirm, when the Senate recorded each senator’s vote.',
      rows: 'votes',
      fields: [
        { key: 'question', label: 'Question', value: (row) => describeVoteQuestion(row).question, page: (row) => linkTo('roll-call-vote', s(row.vote_id)) },
        { key: 'result', label: 'Result', value: 'result', note: votesNeededNote },
        { key: 'yes', label: 'Yes', value: 'yea', as: 'count', mono: true, align: 'right' },
        { key: 'no', label: 'No', value: 'nay', as: 'count', mono: true, align: 'right' },
        { key: 'date', label: 'Date', value: 'vote_day', as: 'date', mono: true },
      ],
    },
    {
      id: 'nomination-committees',
      title: 'Committee steps',
      subtitle: 'What Senate committees did with it, newest first.',
      rows: ({ row }) => listOfActions(row).sort((a, b) => s(b.date).localeCompare(s(a.date))),
      fields: [
        { key: 'committee', label: 'Committee', value: 'name', page: (row) => (s(row.systemCode) ? linkTo('congressional-committee', s(row.systemCode)) : undefined) },
        { key: 'action', label: 'Step', value: (row) => ACTIONS[s(row.action).toLowerCase()] ?? s(row.action) },
        { key: 'date', label: 'Date', value: (row) => s(row.date).slice(0, 10), as: 'date', mono: true },
      ],
    },
  ],
  list: { order: 'Newest first', sortBy: 'received_date' },
};
