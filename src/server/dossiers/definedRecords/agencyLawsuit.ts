import { asString as s } from '../../../utils/civicPrimitives.ts';
import { formatCourtName } from '../../../utils/civicLabelFormatters.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { normalizeCaseName, normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { toUsCodeKey } from '../../../data/usCodeCitations.ts';
import type { FiledTable, LookupTable } from '../../core/lookupFiles.ts';
import { describeCaseType } from '../../courtCaseTypes.ts';
import { NOT_REPORTED } from '../../reportedText.ts';
import { readTextList } from '../../topicRules.ts';
import { linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows } from '../keyedReads.ts';
import { dayOf } from './buildDefinedRecord.ts';
import type { PageSpec } from './pageSpec.ts';

/**
 * Words that only the names of organizations and governments have. Many people who sue the
 * government are private, so a name without one of these is counted and not listed.
 */
const ORGANIZATION_WORDS =
  /\b(?:agency|administration|alliance|association|authority|board|bureau|cent(?:er|re)|church|city|clinic|coalition|college|commission|committee|commonwealth|company|cooperative|corp(?:oration)?|council|county|department|district|federation|foundation|fund|group|health|hospital|inc(?:orporated)?|institute|international|l\.?l\.?c|l\.?l\.?p|l\.?p|law school|league|ltd|ministries|nation(?:al)?|network|office|organization|partners(?:hip)?|project|school|service|services|society|state of|tribe|trust|union|united states|university|u\.s\.)(?=\W|$)/i;

/** Only a name with one of these is looked up among agencies: each lookup is a download, and a case can have dozens of parties. */
const AGENCY_WORDS = /\b(?:administration|agency|bureau|commission|department|office|service)\b/i;

/** Names that hold such a word and still are a person's: "John Smith, Secretary of the Department of Labor". */
const PERSON_IN_OFFICE = /\b(?:secretary|director|commissioner|administrator|attorney general|warden|officers?|ranger|chair(?:man|woman|person)?|president|unknown|(?:john|jane|does?) does?|capacity|personally|estate of|on behalf of|individually)\b/i;

export const isOrganizationParty = (name: string): boolean => ORGANIZATION_WORDS.test(name) && !PERSON_IN_OFFICE.test(name);

const DOCKETS: LookupTable = {
  table: 'court_dockets',
  keyColumn: 'cl_docket_id',
  columns: ['cl_docket_id', 'case_name', 'court', 'court_id', 'docket_number', 'date_filed', 'date_terminated', 'nature_of_suit', 'cause', 'assigned_to', 'parties'],
  // Private people's names are not published with the page's own data.
  shape: {
    // The build finds the last two (see publish/lookupJoins.ts).
    columns: [
      'cl_docket_id', 'case_name', 'court', 'court_id', 'docket_number', 'date_filed', 'date_terminated', 'nature_of_suit', 'cause', 'assigned_to',
      'organizations', 'people', 'judge_id', 'law_key',
    ],
    of: (row) => {
      const parties = [...new Set(readTextList(row.parties))];
      const organizations = parties.filter(isOrganizationParty);
      return { ...row, organizations, people: parties.length - organizations.length };
    },
  },
};

export const LAWSUIT_LOOKUPS = [DOCKETS];

/**
 * The sections of the U.S. Code that a court's code for the ground of a case can mean, best first.
 * "05:0702 Administrative Procedure Act" is 5 U.S.C. 702, and some courts add two letters of their own.
 */
export function lawKeysOfCause(cause: unknown): string[] {
  const [, title, number, letters] = s(cause).match(/^(\d{1,2}):\s*0*(\d+)([a-z]*)/i) ?? [];
  return title ? [...new Set([`${number}${letters.toLowerCase()}`, number])].map((section) => toUsCodeKey(title, section)) : [];
}

/** The newest cases that cite each section, for the page of the section. */
export const LAWSUITS_BY_LAW: FiledTable = {
  table: 'court_dockets',
  keyColumn: 'cause',
  columns: ['cl_docket_id', 'case_name', 'court', 'court_id', 'date_filed', 'cause'],
  keysOf: (row) => [s(row.law_key) || (lawKeysOfCause(row.cause)[0] ?? '')],
  newestBy: 'date_filed',
  mostRowsPerKey: 50,
};

/** "05:702 Administrative Procedure Act" starts with the title and section of the U.S. Code. */
function lawOf(row: RawDossierRow): string {
  if (/^no cause code/i.test(s(row.cause))) return '';
  const [, title, section, name] = s(row.cause).match(/^(\d{1,2}):\s*0*(\d+[a-z]*)\S*\s+(.+)$/i) ?? [];
  return title ? `${name} (${Number(title)} U.S.C. ${section})` : s(row.cause);
}

const judgeOf = (row: RawDossierRow): string => (/^unassigned$/i.test(s(row.assigned_to)) ? '' : s(row.assigned_to));
const courtOf = (row: RawDossierRow): string => formatCourtName(s(row.court));
const typeOf = (row: RawDossierRow): string => {
  const type = describeCaseType(row.nature_of_suit);
  return type === NOT_REPORTED ? '' : type;
};
const peopleOf = (row: RawDossierRow): number => Number(s(row.people)) || 0;

export const AGENCY_LAWSUIT: PageSpec = {
  source: DOCKETS,
  read: (key) => readKeyedRows(DOCKETS, [key]),
  role: 'Federal court cases about agency decisions, from CourtListener',
  title: ({ row }) => normalizeCaseName(s(row.case_name)) || `Case ${s(row.docket_number)}`,
  subtitle: [
    { label: 'Court', value: courtOf },
    { label: 'Docket', value: (row) => (s(row.docket_number) ? `Docket ${s(row.docket_number)}` : '') },
  ],
  summary: ({ row }) => {
    const [filed, ended] = [dayOf(row.date_filed), dayOf(row.date_terminated)];
    const start = `This federal court case${filed ? ` was filed on ${filed}` : ' has no filing date in the source'}`;
    return `${start}${ended ? ` and closed on ${ended}` : ''}.${ended ? ' The data does not say who won.' : ' The data has no closing date for it.'}`;
  },
  factsHeading: 'Case facts',
  facts: [
    { label: 'Docket number', value: 'docket_number' },
    { label: 'Court', value: courtOf, page: (row) => linkTo('court', s(row.court_id)) },
    { label: 'Filed', value: 'date_filed', as: 'date' },
    { label: 'Closed', value: 'date_terminated', as: 'date' },
    { label: 'Type of case', value: typeOf },
    { label: 'Law cited', value: lawOf, page: (row) => (s(row.law_key) ? linkTo('usc-section', s(row.law_key)) : undefined) },
    { label: 'Judge', value: judgeOf, page: (row) => (s(row.judge_id) ? linkTo('federal-judge', s(row.judge_id)) : undefined) },
  ],
  tables: [
    {
      id: 'lawsuit-parties',
      title: 'Agencies and organizations in the case',
      subtitle: 'On either side, as the court lists them. The data does not say which side each is on.',
      rows: ({ row }) => readTextList(row.organizations).map((name) => ({ name })),
      scopeNote: ({ row }) => (peopleOf(row) > 0 ? `${countOf(peopleOf(row), 'other name')}, mostly of people, ${peopleOf(row) === 1 ? 'is' : 'are'} left out.` : undefined),
      fields: [
        {
          key: 'name',
          label: 'Name',
          value: (row) => normalizeDisplayName(s(row.name)),
          page: (row) => (AGENCY_WORDS.test(s(row.name)) ? linkTo('federal-agency', s(row.name).replace(/^(?:the\s+)?(?:united states|u\.?s\.?)\s+(?=\w)/i, '')) : undefined),
        },
      ],
    },
  ],
  list: { order: 'Newest first', sortBy: 'date_filed', detail: [{ label: 'Court', value: courtOf }, { label: 'Filed', value: 'date_filed', as: 'date' }] },
};
