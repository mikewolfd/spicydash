import { SITE_NAME } from '../../../data/siteName.ts';
import { usCodeSectionHeading } from '../../../data/usCodeCitations.ts';
import { US_CODE_TITLES } from '../../../data/usCodeTitles.ts';
import { asRawString, asString as s } from '../../../utils/civicPrimitives.ts';
import { formatCourtName } from '../../../utils/civicLabelFormatters.ts';
import { normalizeCaseName } from '../../../utils/displayNormalization.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { splitStatutoryBoundaries } from '../../../utils/statutoryText.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { readTextList } from '../../topicRules.ts';
import { linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { readFiledRows, readKeyedRows, type KeyedRows } from '../keyedReads.ts';
import { LAWSUITS_BY_LAW } from './agencyLawsuit.ts';
import { LAWS_OF_SECTION_TABLE, readLawsOfSection } from './lawChanges.ts';
import type { PageSpec } from './pageSpec.ts';

/** A few sections, such as the definitions of the Social Security Act, are as long as a book. */
const LONGEST_TEXT = 60_000;

/**
 * The newest edition of the Code. The source keeps older ones beside it, and the names of sections,
 * the laws in them and the lawsuits about them in other tables, so the build joins them
 * (see publish/lookupJoins.ts).
 */
const PART_STARTS = /(?<=(?:\b(?:or|[a-z]{3,}|[A-Z][a-z]{3,})|[;:—”]|[a-z)”]\.))(?=\([0-9A-Za-z]{1,5}\)|[A-Z][a-z]*(?:[\s—–,.;:]|$))/g;

/** The source joins the parts of a section without a space, as in "of objectiveThe objective", "In generalIf—", and "shall—(1)". */
export const splitParts = (text: string): string =>
  splitStatutoryBoundaries(text.replace(PART_STARTS, '\n')).join('\n');

const SECTIONS: LookupTable = {
  table: 'uscode_edition_sections',
  keyColumn: 'native_identifier',
  columns: ['native_identifier', 'edition_id', 'source_context', 'body_text'],
  keysOf: (row) => [s(row.key)],
  shape: {
    columns: ['native_identifier', 'text', 'heading', 'status', 'chapter', 'edition', 'laws', 'lawsuits'],
    of: (row) => {
      const text = splitParts(asRawString(row.body_text).trim());
      return { ...row, native_identifier: s(row.key), text: text.length > LONGEST_TEXT ? `${text.slice(0, LONGEST_TEXT)}...` : text };
    },
  },
  onlyFromLookup: true,
};

export const US_CODE_LOOKUPS = [SECTIONS];

const citationOf = (row: RawDossierRow): string => usCodeSectionHeading(s(row.native_identifier));
const titleNumber = (row: RawDossierRow): string => s(row.native_identifier).match(/^\d+/)?.[0] ?? '';

function titleOf(row: RawDossierRow): string {
  const number = titleNumber(row);
  return US_CODE_TITLES[number] ? `Title ${number}, ${US_CODE_TITLES[number]}` : `Title ${number}`;
}

/** What the source says of sections that are no longer law. */
const ENDED: Record<string, string> = {
  repealed: 'Congress repealed this section, so it is no longer law.',
  omitted: 'The current U.S. Code leaves this section out.',
  transferred: 'This section was moved to another place in the U.S. Code.',
  renumbered: 'This section now has another number.',
  reserved: 'This number is reserved, and no law is in it.',
  vacant: 'No law is in this section.',
};

const lawsuitsOf = (row: RawDossierRow): number => Number(s(row.lawsuits)) || 0;
const lawsOf = (row: RawDossierRow): string[] => readTextList(row.laws);

async function readSection(key: string): Promise<KeyedRows> {
  const read = await readKeyedRows(SECTIONS, [key]);
  // 42 U.S.C. 1396a and 1396A are different sections, and files do not tell them apart.
  const exact = read.rows.filter((row) => s(row.native_identifier) === key);
  return exact.length > 0 ? { ...read, rows: exact } : read;
}

/** The words of a section that is law now, for the page of the law that starts there. */
export async function readSectionInForce(key: string): Promise<{ heading: string; text: string } | undefined> {
  const [row] = (await readSection(key)).rows;
  if (!row || ENDED[s(row.status)]) return undefined;
  return { heading: s(row.heading).replace(/\.$/, ''), text: asRawString(row.text) };
}

export const US_CODE_SECTION: PageSpec = {
  source: SECTIONS,
  read: readSection,
  role: 'The text of the U.S. Code',
  filterHint: (key) => `native_identifier = '/us/usc/t${key.replace('-usc-', '/s')}'`,
  related: {
    changes: { table: 'table3_records', role: 'Which laws changed each section', read: (key) => readLawsOfSection(key) },
    lawsuits: { table: 'court_dockets', role: 'Federal court cases about agency decisions', read: (key) => readFiledRows(LAWSUITS_BY_LAW, [key]) },
  },
  title: ({ row }) => [citationOf(row), s(row.heading).replace(/\.$/, '')].filter(Boolean).join(': '),
  subtitle: [
    { label: 'Title', value: titleOf },
    { label: 'Chapter', value: 'chapter' },
  ],
  summary: ({ row }) => {
    const count = lawsuitsOf(row);
    return [
      ENDED[s(row.status)] ?? `This is one section of the U.S. Code, which holds the general and permanent federal laws.`,
      count > 0 ? `${SITE_NAME} has ${countOf(count, 'lawsuit')} about a federal agency’s decision that ${count === 1 ? 'cites' : 'cite'} it.` : '',
    ].filter(Boolean).join(' ');
  },
  stats: ({ row }) =>
    lawsuitsOf(row) > 0
      ? [
          {
            label: 'Lawsuits that cite it',
            value: lawsuitsOf(row).toLocaleString('en-US'),
            numericValue: lawsuitsOf(row),
            targetSectionId: 'us-code-lawsuits',
            plainNote: `Federal court cases about agency decisions on ${SITE_NAME}.`,
            stafferNote: 'Rows of court_dockets whose cause names this title and section.',
          },
        ]
      : [],
  factsHeading: 'Place in the U.S. Code',
  facts: [
    { label: 'Section', value: citationOf },
    { label: 'Title', value: titleOf },
    { label: 'Chapter', value: 'chapter' },
    { label: 'Includes laws through', value: (row) => (s(row.edition) ? `Public Law ${s(row.edition)}` : '') },
  ],
  passage: ({ row }) => {
    const rawText = asRawString(row.text);
    const officialUrl = `https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title${s(row.native_identifier).replace('-usc-', '-section')}&num=0&edition=prelim`;
    return {
      id: 'us-code-text',
      title: 'What the law says',
      credit: 'Official U.S. Code text from the Office of the Law Revision Counsel (editorial and statutory notes omitted).',
      text: rawText,
      more: { label: 'Read full text and notes on uscode.house.gov', url: officialUrl },
      statutory: {
        edition: s(row.edition) || undefined,
        notesOmitted: true,
        officialUrl,
        rawText,
      },
    };
  },
  tables: [
    { ...LAWS_OF_SECTION_TABLE, rows: 'changes' },
    {
      id: 'us-code-laws',
      title: 'Named laws in this section',
      subtitle: 'The official index of popular names lists these laws here.',
      rows: ({ row }) => lawsOf(row).map((name) => ({ name })),
      fields: [{ key: 'name', label: 'Law', value: 'name', page: (row) => linkTo('popular-act', s(row.name)) }],
    },
    {
      id: 'us-code-lawsuits',
      title: 'Lawsuits that cite it',
      subtitle: ({ row, related }) => {
        const shown = related.lawsuits.rows.length;
        return lawsuitsOf(row) > shown ? `The newest ${shown} of ${countOf(lawsuitsOf(row), 'federal court case')} about agency decisions.` : 'Federal court cases about agency decisions, newest first.';
      },
      rows: 'lawsuits',
      scopeNote: () => 'Each case names one main law, so a case can rest on this section without being listed.',
      fields: [
        { key: 'case', label: 'Case', value: (row) => normalizeCaseName(s(row.case_name)), page: (row) => linkTo('agency-lawsuit', s(row.cl_docket_id)) },
        { key: 'court', label: 'Court', value: (row) => formatCourtName(s(row.court)), page: (row) => linkTo('court', s(row.court_id)) },
        { key: 'filed', label: 'Filed', value: 'date_filed', as: 'date', mono: true },
      ],
    },
  ],
  list: { order: 'Most cited in lawsuits against agencies first', sortBy: 'lawsuits', without: ['body_text'], detail: [{ label: 'Title', value: titleOf }, { label: 'Lawsuits', value: (row) => (lawsuitsOf(row) > 0 ? countOf(lawsuitsOf(row), 'lawsuit') : '') }] },
};
