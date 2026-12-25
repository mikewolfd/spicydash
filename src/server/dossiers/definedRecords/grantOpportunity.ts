import { asOptionalNumber, asRawString, asString as s, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { fmtReportedUsd } from '../../reportedText.ts';
import { readJsonTexts } from '../../topicRules.ts';
import { linkTo, stripDossierHtml, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows } from '../keyedReads.ts';
import { dayOf } from './buildDefinedRecord.ts';
import type { PageSpec } from './pageSpec.ts';

/** Older ones are closed for good, and their texts would take a tenth of the site. */
const DAYS_KEPT = 365;
const DAY_MS = 86_400_000;

const GRANTS: LookupTable = {
  table: 'grants_opportunity_observations',
  keyColumn: 'opportunity_id',
  columns: [
    'opportunity_id', 'opportunity_number', 'notice_type', 'title', 'agency_name', 'description', 'post_date', 'close_date', 'estimated_synopsis_close_date',
    'award_floor', 'award_ceiling', 'estimated_total_program_funding', 'funding_category_labels_json', 'eligibility_labels_json', 'assistance_listing_numbers_json',
  ],
  // The build leaves out the older ones (see publish/lookupJoins.ts).
  onlyFromLookup: true,
};

export const GRANT_LOOKUPS = [GRANTS];

const currentDay = (): string => new Date().toISOString().slice(0, 10);

/** Posted or closed within the past year, or not closed yet. */
export function isRecentGrant(row: RawDossierRow, day = currentDay()): boolean {
  const first = new Date(Date.parse(day) - DAYS_KEPT * DAY_MS).toISOString().slice(0, 10);
  return formatIsoDate(row.post_date) >= first || formatIsoDate(row.close_date) >= first;
}

/** Some agencies put an office code first: "69A345 Office of the Under Secretary for Policy". */
const agencyOf = (row: RawDossierRow): string => s(row.agency_name).replace(/^(?=\S*\d)[0-9A-Z]{4,}\s+(?=[A-Z][a-z])/, '');

const amountOf = (value: unknown): string => ((asOptionalNumber(value) ?? 0) > 1 ? fmtReportedUsd(value) : '');

/** Agencies write a date decades away for a grant that takes applications at any time. */
const YEARS_AHEAD = 10;
const closingDayOf = (row: RawDossierRow): string => {
  const day = formatIsoDate(row.close_date);
  return Number(day.slice(0, 4)) > Number(currentDay().slice(0, 4)) + YEARS_AHEAD ? '' : day;
};

function describeDates(row: RawDossierRow): string {
  const closes = closingDayOf(row);
  if (s(row.notice_type) === 'forecast') return 'The agency plans this grant and does not take applications yet.';
  if (!closes) return formatIsoDate(row.close_date) ? 'It takes applications at any time.' : 'The notice gives no closing date.';
  return closes >= currentDay() ? `Applications are due by ${dayOf(closes)}.` : `It closed on ${dayOf(closes)}.`;
}

export const GRANT_OPPORTUNITY: PageSpec = {
  source: GRANTS,
  read: (key) => readKeyedRows(GRANTS, [key]),
  role: 'Notices of federal grants that people and organizations can apply for',
  title: ({ row }) => stripDossierHtml(s(row.title)) || `Grant notice ${s(row.opportunity_number)}`,
  subtitle: [
    { label: 'Agency', value: agencyOf },
    { label: 'Number', value: 'opportunity_number' },
  ],
  summary: ({ row }) => {
    const [posted, total] = [dayOf(row.post_date), amountOf(row.estimated_total_program_funding)];
    return `${agencyOf(row) || 'A federal agency'} posted this grant notice${posted ? ` on ${posted}` : ''}. ${describeDates(row)}${total ? ` It expects to give out ${total} in all.` : ''}`;
  },
  passage: ({ row }) => ({ id: 'grant-text', title: 'What the grant is for', credit: 'The agency wrote this description.', text: asRawString(row.description) }),
  factsHeading: 'Grant facts',
  facts: [
    { label: 'Agency', value: agencyOf, page: (row) => linkTo('federal-agency', agencyOf(row)) },
    { label: 'Applications due', value: closingDayOf, as: 'date' },
    { label: 'Posted', value: 'post_date', as: 'date' },
    { label: 'Largest award', value: (row) => amountOf(row.award_ceiling) },
    { label: 'Smallest award', value: (row) => amountOf(row.award_floor) },
    { label: 'Expected total', value: (row) => amountOf(row.estimated_total_program_funding) },
    { label: 'Notice number', value: 'opportunity_number' },
    { label: 'Assistance listing', value: (row) => readJsonTexts(row.assistance_listing_numbers_json).join(', ') },
  ],
  tables: [
    {
      id: 'grant-eligibility',
      title: 'Who can apply',
      subtitle: 'As the agency marked it on Grants.gov.',
      rows: ({ row }) => readJsonTexts(row.eligibility_labels_json).map((name) => ({ name })),
      fields: [{ key: 'name', label: 'Applicants', value: (row) => s(row.name).replace(/,? \(?(?:see text field|subject to any clarification in text field) entitled.*$/i, '') }],
    },
    {
      id: 'grant-fields',
      title: 'What it covers',
      subtitle: 'The fields that the agency chose for the notice.',
      rows: ({ row }) => readJsonTexts(row.funding_category_labels_json).map((name) => ({ name })),
      fields: [{ key: 'name', label: 'Field', value: 'name' }],
    },
  ],
  list: {
    order: 'Newest first', sortBy: 'post_date', without: ['description'],
    detail: [{ label: 'Agency', value: agencyOf }, { label: 'Due', value: (row) => (closingDayOf(row) ? `Due ${dayOf(closingDayOf(row))}` : '') }],
  },
};
