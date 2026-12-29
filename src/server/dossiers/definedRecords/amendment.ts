import { asRawString, asString as s, billWithCongress, formatBillIdLabel, formatOrdinal, truncateText } from '../../../utils/civicPrimitives.ts';
import type { FiledTable, LookupTable } from '../../core/lookupFiles.ts';
import { linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { readFiledRows, readKeyedRows } from '../keyedReads.ts';
import { formatSponsorInSentence, formatSponsorName } from '../../sponsorNames.ts';
import { describeVoteQuestion, votesNeededNote } from '../rollCallVotes.ts';
import { dayOf } from './buildDefinedRecord.ts';
import type { Field, PageSpec, TableSpec } from './pageSpec.ts';

const AMENDMENTS: LookupTable = {
  table: 'amendments',
  keyColumn: 'amendment_id',
  columns: [
    'amendment_id', 'purpose', 'description', 'submitted_date', 'latest_action_date', 'latest_action_text',
    'sponsor_bioguide_id', 'sponsor_full_name', 'amended_bill_id', 'amended_amendment_id',
  ],
};

export const AMENDMENT_LOOKUPS = [AMENDMENTS];

const MOST_LISTED = 400;

/** The amendments to each bill, those that Congress acted on last at the top. */
export const BILL_AMENDMENTS: FiledTable = {
  table: 'amendments',
  keyColumn: 'amended_bill_id',
  columns: ['amendment_id', 'purpose', 'description', 'latest_action_date', 'latest_action_text', 'sponsor_bioguide_id', 'sponsor_full_name', 'amended_bill_id'],
  keysOf: (row) => [s(row.amended_bill_id)],
  newestBy: 'latest_action_date',
  mostRowsPerKey: MOST_LISTED,
};

/** "119-samdt-7121", for an amendment that a chamber calls "S.Amdt. 7121". */
export function amendmentIdOf(congress: unknown, number: unknown): string {
  const [, chamber, digits] = s(number).match(/^([HS])\.?\s*Amdt\.?\s*(\d+)$/i) ?? [];
  return digits && s(congress) ? `${s(congress)}-${chamber.toLowerCase()}amdt-${digits}` : '';
}

/** Senate votes on an amendment. The House does not say which amendment a vote was on. */
export const AMENDMENT_VOTES: FiledTable = {
  table: 'roll_call_votes',
  keyColumn: 'amendments',
  columns: ['vote_id', 'question', 'vote_day', 'result', 'yea', 'nay', 'majority_requirement', 'amendments'],
  keysOf: (row) =>
    (Array.isArray(row.amendments) ? row.amendments : []).map((amendment: RawDossierRow | null) => amendmentIdOf(s(row.vote_id).split('-')[0], amendment?.number)),
};

const nameOf = (row: RawDossierRow): string => {
  const [, type, number] = s(row.amendment_id).split('-');
  return `${type === 'hamdt' ? 'House' : 'Senate'} Amendment ${number}`;
};

/** "An amendment numbered 10 printed in House Report 117-75 to …" says only where it was printed. */
const withoutPlace = (text: string): string =>
  text.replace(/^An? (?:[a-z]+ )*amendment\b.*?\bprinted in (?:Part [A-Z] of )?(?:House Report [\d-]+|the Congressional Record)\s+(?=to\s)/i, '').replace(/^\w/, (letter) => letter.toUpperCase());

const purposeOf = (row: RawDossierRow): string => {
  const text = asRawString(row.purpose).trim() || withoutPlace(asRawString(row.description).trim());
  return /^(?:no statement of purpose|purpose will be available)/i.test(text) ? '' : text;
};

const TITLE_LENGTH = 160;
const latestActionOf = (row: RawDossierRow): string => s(row.latest_action_text).replace(/\s*\((?:consideration|text):[^)]*\)/gi, '').trim();

const sponsorOf = (row: RawDossierRow): string => formatSponsorName(s(row.sponsor_full_name));

const SPONSOR: Field = {
  label: 'Sponsor',
  value: sponsorOf,
  page: (row) => (s(row.sponsor_bioguide_id) ? linkTo('member-of-congress', s(row.sponsor_bioguide_id)) : undefined),
};

/** For the page of a bill. */
export const BILL_AMENDMENTS_TABLE: Omit<TableSpec, 'rows'> = {
  id: 'bill-amendments',
  title: 'Amendments offered to this bill',
  subtitle: 'Changes that members proposed. Those that Congress acted on last are at the top. Many are filed and never taken up.',
  scopeNote: ({ related }) => (related.rows.rows.length >= MOST_LISTED ? `Only ${MOST_LISTED} are listed here.` : undefined),
  fields: [
    { key: 'amendment', label: 'Amendment', value: nameOf, page: (row) => linkTo('amendment', s(row.amendment_id)) },
    { key: 'purpose', label: 'Purpose', value: (row) => truncateText(purposeOf(row), 240) },
    { ...SPONSOR, key: 'sponsor' },
    { key: 'action', label: 'Latest action', value: (row) => truncateText(latestActionOf(row), 160), note: (row) => dayOf(row.latest_action_date) },
  ],
};

export const AMENDMENT: PageSpec = {
  source: AMENDMENTS,
  read: (key) => readKeyedRows(AMENDMENTS, [key]),
  role: 'Amendments that members of Congress proposed to bills',
  related: {
    votes: { table: 'roll_call_votes', role: 'Senate votes on amendments', read: (key) => readFiledRows(AMENDMENT_VOTES, [key]) },
  },
  title: ({ row }) => `${nameOf(row)}: ${truncateText(purposeOf(row), TITLE_LENGTH) || (s(row.amended_bill_id) ? `Change to ${formatBillIdLabel(s(row.amended_bill_id))}` : 'Purpose not reported')}`,
  subtitle: [
    { label: 'Congress', value: (row) => `${formatOrdinal(s(row.amendment_id).split('-')[0])} Congress` },
    { label: 'Bill', value: (row) => (s(row.amended_bill_id) ? `To ${formatBillIdLabel(s(row.amended_bill_id))}` : '') },
    { label: 'Sponsor', value: sponsorOf },
  ],
  summary: ({ row }) => {
    const [offered, acted, action] = [dayOf(row.submitted_date), dayOf(row.latest_action_date), latestActionOf(row)];
    const start = `${formatSponsorInSentence(s(row.sponsor_full_name)) || `A member of the ${s(row.amendment_id).includes('-hamdt-') ? 'House' : 'Senate'}`} proposed this change${s(row.amended_bill_id) ? ` to ${formatBillIdLabel(s(row.amended_bill_id))}` : ''}${offered ? ` on ${offered}` : ''}.`;
    return `${start} ${action ? `Latest action${acted ? `, ${acted}` : ''}: ${action.replace(/\.?$/, '.')}` : 'No action on it is reported, as with most amendments that are filed.'}`;
  },
  passage: ({ row }) =>
    purposeOf(row).length > TITLE_LENGTH
      ? { id: 'amendment-purpose', title: 'What the amendment does', credit: 'This is the purpose on Congress.gov.', text: purposeOf(row) }
      : undefined,
  factsHeading: 'Amendment facts',
  facts: [
    { label: 'Number', value: nameOf },
    { label: 'Bill it would change', value: (row) => (s(row.amended_bill_id) ? billWithCongress(s(row.amended_bill_id)) : ''), page: (row) => linkTo('bill-diff', s(row.amended_bill_id)) },
    {
      label: 'Amendment it would change',
      value: (row) => (s(row.amended_amendment_id) ? nameOf({ amendment_id: row.amended_amendment_id }) : ''),
      page: (row) => linkTo('amendment', s(row.amended_amendment_id)),
    },
    SPONSOR,
    { label: 'Submitted', value: 'submitted_date', as: 'date' },
    { label: 'Latest action', value: 'latest_action_date', as: 'date' },
  ],
  tables: [
    {
      id: 'amendment-votes',
      title: 'Senate votes on this amendment',
      subtitle: 'Votes on the amendment itself, or on a motion about it, when the Senate recorded each senator’s vote.',
      rows: 'votes',
      fields: [
        { key: 'question', label: 'Question', value: (row) => describeVoteQuestion(row).question, page: (row) => linkTo('roll-call-vote', s(row.vote_id)) },
        { key: 'result', label: 'Result', value: 'result', note: votesNeededNote },
        { key: 'yes', label: 'Yes', value: 'yea', as: 'count', mono: true, align: 'right' },
        { key: 'no', label: 'No', value: 'nay', as: 'count', mono: true, align: 'right' },
        { key: 'date', label: 'Date', value: 'vote_day', as: 'date', mono: true },
      ],
    },
  ],
  list: { order: 'Newest action first', sortBy: 'latest_action_date' },
};
