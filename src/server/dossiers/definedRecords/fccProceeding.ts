import { asRawString, asString as s, formatIsoDate, truncateText } from '../../../utils/civicPrimitives.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { composeFccFilingUrl } from '../../../utils/officialUrlComposer.ts';
import { FCC_FILINGS_BASE_COLUMNS, fccBureauName, parseFccFilingRow } from '../../core/fccFilings.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows } from '../keyedReads.ts';
import { dayOf } from './buildDefinedRecord.ts';
import type { PageSpec } from './pageSpec.ts';

const PROCEEDINGS: LookupTable = {
  table: 'fcc_proceedings',
  keyColumn: 'name',
  columns: ['name', 'description', 'bureau_name', 'rulemaking_or_docket', 'date_created', 'date_closed', 'date_nprm', 'rule_section'],
};

/** A longer description is shown in full below the title. */
const TITLE_LENGTH = 160;

/** Some proceedings have thousands of filings. */
const FILINGS_SHOWN = 50;

const FILINGS: LookupTable = {
  table: 'fcc_filings',
  keyColumn: 'proceedings',
  columns: [...FCC_FILINGS_BASE_COLUMNS],
  keysOf: (row) => parseFccFilingRow(row).proceedingNames,
  shape: {
    columns: ['id', 'filer', 'type', 'date'],
    of: (row) => {
      const { submissionId, firstFilerName, submissionType, rawDateReceived } = parseFccFilingRow(row);
      return { id: submissionId, filer: firstFilerName, type: submissionType, date: formatIsoDate(rawDateReceived) || s(rawDateReceived).slice(0, 10) };
    },
  },
  // The source has the newest first.
  mostRowsPerKey: FILINGS_SHOWN,
  onlyFromLookup: true,
};

export const FCC_LOOKUPS = [PROCEEDINGS, FILINGS];

/** The FCC writes the end of an open proceeding as the last day of 2099. */
const closingDay = (row: RawDossierRow): string => (/^(?:2099|9999)/.test(formatIsoDate(row.date_closed) || s(row.date_closed)) ? '' : dayOf(row.date_closed));

export const FCC_PROCEEDING: PageSpec = {
  source: PROCEEDINGS,
  read: (key) => readKeyedRows(PROCEEDINGS, [key]),
  role: 'Proceedings of the Federal Communications Commission',
  related: {
    filings: { table: 'fcc_filings', role: 'Comments and other papers filed with the FCC', read: (key) => readKeyedRows(FILINGS, [key]) },
  },
  title: ({ key, row }) => `FCC proceeding ${key}: ${truncateText(s(row.description), TITLE_LENGTH) || 'no description'}`,
  subtitle: [
    { label: 'Bureau', value: (row) => fccBureauName(row.bureau_name) },
    { label: 'Opened', value: (row) => (dayOf(row.date_created) ? `Opened ${dayOf(row.date_created)}` : '') },
  ],
  summary: ({ row, related }) => {
    const kind = { R: 'petition to change a rule', D: 'docket' }[s(row.rulemaking_or_docket)] ?? 'proceeding';
    const [opened, closed] = [dayOf(row.date_created), closingDay(row)];
    const { length } = related.filings.rows;
    return [
      `The Federal Communications Commission opened this ${kind}${opened ? ` on ${opened}` : ''}${closed ? ` and closed it on ${closed}` : ''}.`,
      length > 0 ? `The newest filing we have is from ${dayOf(related.filings.rows[0].date) || 'an unreported date'}.` : '',
    ].filter(Boolean).join(' ');
  },
  passage: ({ row }) =>
    s(row.description).length > TITLE_LENGTH
      ? { id: 'fcc-proceeding-subject', title: 'What it is about', credit: 'This is the FCC’s own description.', text: asRawString(row.description) }
      : undefined,
  factsHeading: 'Proceeding facts',
  facts: [
    { label: 'Proceeding number', value: 'name' },
    { label: 'Agency', value: () => 'Federal Communications Commission', page: () => linkTo('federal-agency', 'Federal Communications Commission') },
    { label: 'Bureau', value: (row) => fccBureauName(row.bureau_name) },
    { label: 'Opened', value: 'date_created', as: 'date' },
    { label: 'Closed', value: closingDay },
    { label: 'Rule proposed', value: 'date_nprm', as: 'date' },
    { label: 'Rule section', value: 'rule_section' },
  ],
  tables: [
    {
      id: 'fcc-proceeding-filings',
      title: 'Newest filings',
      subtitle: ({ related }) =>
        related.filings.rows.length === 0
          ? 'Comments and other papers that people and companies sent to the FCC.'
          : related.filings.rows.length >= FILINGS_SHOWN
          ? `The newest ${FILINGS_SHOWN} comments and other papers. The FCC’s site lists them all.`
          : `${countOf(related.filings.rows.length, 'comment or other paper', 'comments and other papers')} that people and companies sent to the FCC.`,
      rows: 'filings',
      scopeNote: () => 'Only recent filings are in this data. A name that may be a private person’s is not shown. The FCC’s site has both.',
      fields: [
        { key: 'filer', label: 'From', value: 'filer', url: (row) => composeFccFilingUrl(s(row.id)) },
        { key: 'type', label: 'Type', value: (row) => { const type = s(row.type).toLowerCase(); return type.charAt(0).toUpperCase() + type.slice(1); } },
        { key: 'date', label: 'Received', value: 'date', as: 'date', mono: true },
      ],
    },
  ],
  list: { order: 'Newest first', sortBy: 'date_created' },
};
