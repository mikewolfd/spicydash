import { cfrCitationOf, toCfrKey } from '../../../data/cfrCitations.ts';
import { asNumber as n, asString as s, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { cfrTitleLabel } from '../../insights/extended/cfrTitles.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows, type KeyedRows } from '../keyedReads.ts';
import type { PageSpec } from './pageSpec.ts';

/** Some parts, such as airworthiness directives, change several times a day. */
export const RULES_LISTED = 100;
/** Search finds the parts that agencies often change by name, and all of them by number. */
const RULES_TO_BE_FOUND = 5;

export const partKeyOf = (row: RawDossierRow): string => (s(row.title) && s(row.part) ? toCfrKey(s(row.title), s(row.part)) : '');
/** The table lists each part, its subparts and its sections. A part in several volumes is there several times. */
const isWholePart = (row: RawDossierRow): boolean => row.part_granule === true;

/** The build keeps the newest edition, and adds how many rules changed each part (see publish/lookupJoins.ts). */
const PARTS: LookupTable = {
  table: 'cfr_sections',
  keyColumn: 'cfr_ref',
  columns: ['cfr_ref', 'title', 'part', 'part_granule', 'heading', 'edition_year', 'section'],
  keysOf: (row) => (isWholePart(row) ? [partKeyOf(row)] : []),
  shape: {
    columns: ['cfr_ref', 'title', 'heading', 'edition', 'sections', 'rules', 'latest'],
    of: (row) => ({
      cfr_ref: partKeyOf(row),
      title: s(row.title),
      heading: normalizeDisplayName(s(row.heading).replace(/\s*\(continued\)$/i, '')),
      edition: s(row.edition_year),
      sections: n(row.sections),
      rules: n(row.rules),
      latest: s(row.latest),
    }),
  },
  onlyFromLookup: true,
};

const SECTIONS: LookupTable = {
  table: 'cfr_sections',
  keyColumn: 'part',
  columns: ['title', 'part', 'part_granule', 'section', 'heading', 'edition_year'],
  keysOf: (row) => (!isWholePart(row) && s(row.section) ? [partKeyOf(row)] : []),
  shape: {
    columns: ['key', 'number', 'heading'],
    of: (row) => ({ key: partKeyOf(row), number: `${s(row.part)}.${s(row.section)}`, heading: s(row.heading).replace(/\.$/, '') }),
  },
  onlyFromLookup: true,
};

const RULES: LookupTable = {
  table: 'federal_register_cfr_references',
  keyColumn: 'part',
  columns: ['document_number', 'publication_date', 'title', 'part'],
  keysOf: (row) => [partKeyOf(row)],
  shape: {
    columns: ['key', 'number', 'date', 'name', 'kind'],
    of: (row) => ({ key: partKeyOf(row), number: s(row.document_number), date: formatIsoDate(row.publication_date), name: s(row.name), kind: s(row.kind) }),
  },
  onlyFromLookup: true,
};

export const CFR_LOOKUPS = [PARTS, SECTIONS, RULES];

async function readInOrder(source: LookupTable, key: string, order: (a: RawDossierRow, b: RawDossierRow) => number): Promise<KeyedRows> {
  const read = await readKeyedRows(source, [key]);
  return { ...read, rows: [...read.rows].sort(order) };
}

const titleOfPart = (row: RawDossierRow): string => cfrTitleLabel(s(row.title));
const eCfrPart = (row: RawDossierRow): string => s(row.cfr_ref).replace(/^\d+-cfr-/, '');

export const CFR_PART: PageSpec = {
  source: PARTS,
  read: async (key) => {
    const read = await readKeyedRows(PARTS, [key]);
    return { ...read, rows: read.rows.slice(0, 1) };
  },
  role: 'Parts and sections of the Code of Federal Regulations',
  filterHint: (key) => `title = '${key.split('-cfr-')[0]}' AND part = '${key.split('-cfr-')[1]}'`,
  related: {
    sections: { table: 'cfr_sections', role: 'Parts and sections of the Code of Federal Regulations', read: (key) => readInOrder(SECTIONS, key, (a, b) => s(a.number).localeCompare(s(b.number), 'en', { numeric: true })) },
    rules: { table: 'federal_register_cfr_references', role: 'Which published rules name each part', read: (key) => readInOrder(RULES, key, (a, b) => s(b.date).localeCompare(s(a.date))) },
  },
  title: ({ row }) => [cfrCitationOf(s(row.cfr_ref)), s(row.heading)].filter(Boolean).join(': '),
  subtitle: [{ label: 'Title', value: titleOfPart }, { label: 'Edition', value: (row) => `${s(row.edition)} edition` }],
  summary: ({ row }) =>
    [
      `This is one part of the Code of Federal Regulations, the book of rules that federal agencies have in force.`,
      n(row.rules) > 0 ? `Since 2021, agencies published ${countOf(n(row.rules), 'final or proposed rule')} that would change it or did.` : '',
    ].filter(Boolean).join(' '),
  factsHeading: 'Place in the rule book',
  facts: [
    { label: 'Part', value: (row) => cfrCitationOf(s(row.cfr_ref)) },
    { label: 'Title', value: titleOfPart },
    { label: 'Sections', value: 'sections', as: 'count' },
    { label: 'Latest rule', value: 'latest', as: 'date' },
    { label: 'Edition', value: 'edition' },
  ],
  tables: [
    {
      id: 'cfr-rules',
      title: 'Rules that change it',
      subtitle: ({ row, related }) =>
        n(row.rules) > related.rules.rows.length ? `The newest ${related.rules.rows.length} of ${countOf(n(row.rules), 'rule')} since 2021.` : 'Final and proposed rules since 2021, newest first.',
      rows: 'rules',
      fields: [
        { key: 'name', label: 'Rule', value: 'name', fullWidth: true, page: (row) => linkTo('federal-rule', s(row.number)) },
        { key: 'kind', label: 'Stage', value: (row) => (s(row.kind) === 'Rule' ? 'Final rule' : 'Proposed rule') },
        { key: 'date', label: 'Published', value: 'date', as: 'date', mono: true },
      ],
    },
    {
      id: 'cfr-sections',
      title: 'Sections in this part',
      subtitle: ({ row }) => `As they stood in the ${s(row.edition)} edition. The links open today’s text on eCFR.gov.`,
      rows: 'sections',
      fields: [
        { key: 'number', label: 'Section', value: (row) => `§ ${s(row.number)}`, url: (row) => `https://www.ecfr.gov/current/title-${s(row.key).split('-cfr-')[0]}/section-${encodeURIComponent(s(row.number))}` },
        { key: 'heading', label: 'What it covers', value: 'heading' },
      ],
    },
  ],
  links: ({ row }) => [{ label: 'Read the current text on eCFR.gov', url: `https://www.ecfr.gov/current/title-${s(row.title)}/part-${encodeURIComponent(eCfrPart(row))}` }],
  list: { order: 'Changed by the most rules since 2021 first', sortBy: 'rules', inSearch: (row) => n(row.rules) >= RULES_TO_BE_FOUND, detail: [{ label: 'Title', value: titleOfPart }, { label: 'Rules', value: (row) => (n(row.rules) > 0 ? countOf(n(row.rules), 'rule') : '') }] },
};
