import { asString as s, formatOrdinal, truncateText } from '../../../utils/civicPrimitives.ts';
import type { FiledTable } from '../../core/lookupFiles.ts';
import type { TableSpec } from '../definedRecords/pageSpec.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';

/** The reports in which committees explain a bill to the full House or Senate. */
export const BILL_REPORTS: FiledTable = {
  table: 'committee_reports',
  keyColumn: 'bill_id',
  columns: ['bill_id', 'package_id', 'congress', 'chamber', 'report_number', 'part_number', 'date_issued'],
  keysOf: (row) => [s(row.bill_id)],
  newestBy: 'date_issued',
};

const reportNameOf = (row: RawDossierRow): string => {
  const part = s(row.part_number);
  return `${s(row.chamber).toLowerCase() === 'senate' ? 'Senate' : 'House'} Report ${s(row.congress)}-${s(row.report_number)}${part ? `, part ${part}` : ''}`;
};

/** For the page of a bill. */
export const BILL_REPORTS_TABLE: Omit<TableSpec, 'rows'> = {
  id: 'bill-reports',
  title: 'Committee reports on it',
  subtitle: 'When a committee sends a bill to the full chamber, its report says what each part does, why it is needed and who disagreed.',
  fields: [
    {
      key: 'report', label: 'Report', value: reportNameOf,
      url: (row) => (s(row.package_id) ? `https://www.govinfo.gov/app/details/${encodeURIComponent(s(row.package_id))}` : undefined),
    },
    { key: 'date', label: 'Published', value: 'date_issued', as: 'date', mono: true },
  ],
};

/** How congress.gov names the kinds of letter in its addresses. */
const LETTER_KINDS: Record<string, string> = { ec: 'executive-communication', pm: 'presidential-message' };

const letterUrl = (row: RawDossierRow): string | undefined => {
  const kind = LETTER_KINDS[s(row.communication_type).toLowerCase()];
  return kind && /^\d+$/.test(s(row.number)) && /^\d+$/.test(s(row.congress))
    ? `https://www.congress.gov/house-communication/${formatOrdinal(Number(row.congress))}-congress/${kind}/${s(row.number)}`
    : undefined;
};

/** Letters of private people have no agency. Agencies must also send every new rule, which says little about a committee. */
export const isAgencyReport = (row: RawDossierRow): boolean => Boolean(s(row.submitting_agency)) && row.is_rulemaking !== true;

/** For the page of a committee. */
export const COMMITTEE_LETTERS_TABLE: Omit<TableSpec, 'rows'> = {
  id: 'committee-letters',
  title: 'Reports that agencies sent it',
  subtitle: 'Laws make agencies report to Congress on their work. The House passes each report to the committee in charge. New rules, which agencies must also send, are left out.',
  fields: [
    { key: 'date', label: 'Received', value: (row) => s(row.referral_date) || s(row.congressional_record_date), as: 'date', mono: true },
    { key: 'agency', label: 'From', value: 'submitting_agency' },
    { key: 'report', label: 'What it sent', value: (row) => truncateText(s(row.report_nature) || s(row.abstract), 280), url: letterUrl },
  ],
};
