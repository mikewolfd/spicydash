/** The tables behind judge and court pages, filed by the keys that those pages have. */
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { kindKey, type FiledTable } from '../../core/lookupFiles.ts';
import { JUDICIAL_GIFT_COLUMNS, JUDICIAL_TRIP_COLUMNS } from '../../judicialDisclosureRules.ts';
import { findArchiveYears, type ArchiveYears } from './judgeDisclosures.ts';
import { birthKeyOf, courtPersonNameParts, fjcNameParts, lastWordOf } from './judgeIdentity.ts';

/** A judge has about twenty reports, and each can be in another file. */
const ENTRIES_IN_A_FILE = 40;

export const courtHashOf = (courtLabelId: unknown): string => s(courtLabelId).split(':').pop() ?? '';

export const FJC_JUDGES: FiledTable = {
  table: 'fjc_judges',
  keyColumn: 'judge',
  columns: [
    'nid', 'jid_raw', 'last_name', 'first_name', 'middle_name_raw', 'suffix_raw',
    'birth_year_raw', 'death_year_raw', 'biography_url',
  ],
  keysOf: (row) => [s(row.nid), s(row.jid_raw), kindKey('last', lastWordOf(fjcNameParts(row).last))],
};

export const FJC_APPOINTMENTS: FiledTable = {
  table: 'fjc_appointments',
  keyColumn: 'nid',
  columns: [
    'nid', 'service_ordinal', 'court_label_id', 'appointment_title_raw', 'appointing_president_raw',
    'appointing_president_party_raw', 'aba_rating_raw', 'senate_vote_type_raw', 'ayes_nays_raw', 'nomination_date',
  ],
  keysOf: (row) => [s(row.nid)],
};

export const FJC_SERVICE_TERMS: FiledTable = {
  table: 'fjc_service_terms',
  keyColumn: 'judge-or-court',
  columns: [
    'nid', 'service_ordinal', 'court_label_id', 'senior_status_date', 'termination_date', 'termination_reason_raw',
  ],
  keysOf: (row) => [s(row.nid), kindKey('court', courtHashOf(row.court_label_id))],
};

export const COURT_PEOPLE: FiledTable = {
  table: 'court_people',
  keyColumn: 'person',
  columns: [
    'person_id', 'fjc_id', 'slug', 'name_first', 'name_middle', 'name_last', 'name_suffix',
    'date_dob', 'dob_city', 'dob_state', 'is_alias_of_id',
  ],
  keysOf: (row) => {
    const { last } = courtPersonNameParts(row);
    return [
      kindKey('person', s(row.person_id)),
      kindKey('fjc', s(row.fjc_id)),
      kindKey('slug', s(row.slug)),
      kindKey('last', lastWordOf(last)),
      kindKey('born', birthKeyOf(last, row.date_dob)),
    ];
  },
};

export const JUDGE_DISCLOSURES: FiledTable<ArchiveYears | undefined> = {
  table: 'court_financial_disclosures',
  keyColumn: 'person_id',
  columns: ['financial_disclosure_id', 'year', 'person_id', 'report_type', 'filepath'],
  keysOf: (row) => [s(row.person_id)],
  summarize: findArchiveYears,
};

const reportOf: FiledTable['keysOf'] = (row) => [s(row.financial_disclosure_id)];

export const JUDGE_TRIPS: FiledTable = {
  table: 'court_financial_disclosure_reimbursements',
  keyColumn: 'financial_disclosure_id',
  columns: JUDICIAL_TRIP_COLUMNS,
  keysOf: reportOf,
  rowsPerFile: ENTRIES_IN_A_FILE,
};

export const JUDGE_GIFTS: FiledTable = {
  table: 'court_financial_disclosure_gifts',
  keyColumn: 'financial_disclosure_id',
  columns: JUDICIAL_GIFT_COLUMNS,
  keysOf: reportOf,
  rowsPerFile: ENTRIES_IN_A_FILE,
};
