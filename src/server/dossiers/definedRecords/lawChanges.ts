/**
 * Which sections of the U.S. Code each public law changed. The Code's editors list this in a table
 * of their own ("Table III"), and in a newer one for the laws of the current Congress.
 */
import { toUsCodeKey, usCodeCitationOf } from '../../../data/usCodeCitations.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { asString as s, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { countOf } from '../../../utils/joinNames.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows, type KeyedRows } from '../keyedReads.ts';
import { buildRelatedTable } from './buildDefinedRecord.ts';
import type { TableSpec } from './pageSpec.ts';

const MOST_SECTIONS = 400;
const MOST_LAWS = 100;

const sectionKeyOf = (row: RawDossierRow): string =>
  /^\d+$/.test(s(row.usc_title)) && s(row.usc_section_key) ? toUsCodeKey(s(row.usc_title), s(row.usc_section_key)) : '';

/** In the words of the editors: "nt new" is a new note, "gen amd" a section written anew. */
export function describeChange(action: unknown, place: unknown): string {
  const text = s(action).toLowerCase();
  const what = /repeal|^rep\./.test(text)
    ? 'Repealed'
    : /elim|omit/.test(text)
      ? 'Removed'
      : /tr|renum|rev\. t/.test(text)
        ? 'Moved'
        : /new/.test(text)
          ? 'Added'
          : /gen amd/.test(text)
            ? 'Rewritten'
            : 'Changed';
  return `${what}${s(place) === 'note' ? ', in a note' : s(place) === 'preceding' ? ', in the list before it' : ''}`;
}

const LAWS_BY_ACT: LookupTable = {
  table: 'table3_records',
  keyColumn: 'act_key',
  columns: ['act_key', 'act_section', 'usc_title', 'usc_section_key', 'usc_place', 'status'],
  inKeyOrder: true,
};

const NEW_LAWS_BY_ACT: LookupTable = {
  table: 'law_code_sections',
  keyColumn: 'law_id',
  columns: ['law_id', 'law_number', 'act_section', 'usc_title', 'usc_section_key', 'usc_place', 'action'],
  keysOf: (row) => [s(row.law_number)],
};

/** What the page of a section shows of one law. The build adds the law's title. */
const SECTION_COLUMNS = ['key', 'law', 'title', 'date', 'part', 'change'];

const LAWS_BY_SECTION: LookupTable = {
  table: 'table3_records',
  keyColumn: 'usc_section_key',
  columns: ['act_key', 'act_date', 'act_section', 'usc_title', 'usc_section_key', 'usc_place', 'status'],
  keysOf: (row) => [sectionKeyOf(row)],
  shape: {
    columns: SECTION_COLUMNS,
    of: (row) => ({ key: sectionKeyOf(row), law: s(row.act_key), title: s(row.law_title), date: formatIsoDate(row.act_date), part: s(row.act_section), change: describeChange(row.status, row.usc_place) }),
  },
  onlyFromLookup: true,
};

const NEW_LAWS_BY_SECTION: LookupTable = {
  table: 'law_code_sections',
  keyColumn: 'usc_section_key',
  columns: ['law_number', 'act_section', 'usc_title', 'usc_section_key', 'usc_place', 'action'],
  keysOf: (row) => [sectionKeyOf(row)],
  shape: {
    columns: SECTION_COLUMNS,
    of: (row) => ({ key: sectionKeyOf(row), law: s(row.law_number), title: s(row.law_title), date: s(row.law_date), part: s(row.act_section), change: describeChange(row.action, row.usc_place) }),
  },
  onlyFromLookup: true,
};

export const LAW_CHANGE_LOOKUPS = [LAWS_BY_ACT, NEW_LAWS_BY_ACT, LAWS_BY_SECTION, NEW_LAWS_BY_SECTION];

const placeOf = (law: string): number => law.split('-').reduce((sum, part) => sum * 10_000 + Number(part), 0);

/** One row for each group, with the parts of the law that made the change. */
function mergeParts(rows: RawDossierRow[], groupOf: (row: RawDossierRow) => string): RawDossierRow[] {
  const merged = new Map<string, RawDossierRow & { parts: Set<string> }>();
  for (const row of rows) {
    const key = groupOf(row);
    const known = merged.get(key) ?? { ...row, parts: new Set<string>() };
    if (s(row.part)) known.parts.add(s(row.part));
    merged.set(key, known);
  }
  return [...merged.values()].map(({ parts, ...row }) => ({ ...row, part: [...parts].join(', ') }));
}

async function readBoth([newer, older]: readonly [LookupTable, LookupTable], key: string): Promise<{ newer: KeyedRows; older: KeyedRows }> {
  const [first, second] = await Promise.all([readKeyedRows(newer, [key]), readKeyedRows(older, [key])]);
  return { newer: first, older: second };
}

/** The laws that changed a section, newest first. The newer table replaces the older for the laws in both. */
export async function readLawsOfSection(key: string): Promise<KeyedRows> {
  const { newer, older } = await readBoth([NEW_LAWS_BY_SECTION, LAWS_BY_SECTION], key);
  // 42 U.S.C. 1396a and 1396A are different sections, and files do not tell them apart.
  for (const read of [newer, older]) read.rows = read.rows.filter((row) => s(row.key) === key);
  const known = new Set(newer.rows.map((row) => s(row.law)));
  const rows = mergeParts([...newer.rows, ...older.rows.filter((row) => !known.has(s(row.law)))], (row) => `${s(row.law)} ${s(row.change)}`);
  rows.sort((a, b) => placeOf(s(b.law)) - placeOf(s(a.law)));
  return { rows: rows.slice(0, MOST_LAWS), coverage: rows.length > 0 ? { state: 'complete', count: rows.length } : older.coverage };
}

export const LAWS_OF_SECTION_TABLE: Omit<TableSpec, 'rows'> = {
  id: 'us-code-changes',
  title: 'Laws that changed this section',
  subtitle: 'Newest first, as the editors of the U.S. Code list them.',
  scopeNote: () => 'The lists start with laws of late 2014.',
  fields: [
    {
      key: 'law',
      label: 'Law',
      value: (row) => s(row.title) || `Public Law ${s(row.law)}`,
      note: (row) => (s(row.title) ? `Public Law ${s(row.law)}` : ''),
      page: (row) => linkTo('bill-diff', `pl-${s(row.law)}`),
    },
    { key: 'change', label: 'Change', value: 'change' },
    { key: 'part', label: 'Section of the law', value: 'part' },
    { key: 'date', label: 'Date of the law', value: 'date', as: 'date', mono: true },
  ],
};

const SECTIONS_OF_LAW_TABLE: Omit<TableSpec, 'rows'> = {
  id: 'bill-code-sections',
  title: 'Sections of the U.S. Code that this law changed',
  subtitle: 'As the editors of the U.S. Code list them.',
  fields: [
    { key: 'section', label: 'Section', value: (row) => usCodeCitationOf(s(row.key)), page: (row) => linkTo('usc-section', s(row.key)) },
    { key: 'change', label: 'Change', value: 'change' },
    { key: 'part', label: 'Section of the law', value: 'part' },
  ],
};

/** For the page of a bill that became a law. */
export async function readSectionsOfLaw(law: string | undefined): Promise<DataTableSection[]> {
  if (!law) return [];
  const { newer, older } = await readBoth([NEW_LAWS_BY_ACT, LAWS_BY_ACT], law);
  const source = newer.rows.length > 0 ? newer : older;
  const listed = source.rows
    .map((row): RawDossierRow => ({ key: sectionKeyOf(row), part: s(row.act_section), change: describeChange(row.action ?? row.status, row.usc_place) }))
    .filter((row) => s(row.key));
  const rows = mergeParts(listed, (row) => `${s(row.key)} ${s(row.change)}`);
  const table = source === newer ? NEW_LAWS_BY_ACT.table : LAWS_BY_ACT.table;
  return buildRelatedTable(
    { ...SECTIONS_OF_LAW_TABLE, scopeNote: () => (rows.length > MOST_SECTIONS ? `The first ${MOST_SECTIONS} of ${countOf(rows.length, 'change')} are listed here.` : undefined) },
    table,
    { ...source, rows: rows.slice(0, MOST_SECTIONS) }
  );
}
