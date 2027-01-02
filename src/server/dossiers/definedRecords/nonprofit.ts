import { fieldOfNonprofit, kindOfNonprofit } from '../../../data/nonprofitFields.ts';
import type { CivicDestination, DdkTableRef } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { countOf, joinNames } from '../../../utils/joinNames.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows, type KeyedRows } from '../keyedReads.ts';
import { buildRelatedTable, dayOf } from './buildDefinedRecord.ts';
import type { PageSpec, TableField } from './pageSpec.ts';

/** In a year. Pages for the 440,000 smaller ones would take most of the space that the site has. */
export const SMALLEST_REVENUE = 5_000_000;
export const GRANTS_LISTED = 20;
/** Search finds larger ones by name, and all unions, business leagues and advocacy groups (501(c)(4) to (6)). */
const LARGE_REVENUE = 100_000_000;
const isKnownByName = (row: RawDossierRow): boolean => n(row.revenue) >= LARGE_REVENUE || ['4', '5', '6'].includes(s(row.subsection).replace(/^0/, ''));

/** The build puts all facts about a nonprofit into one row (see publish/nonprofitJoins.ts). */
const NONPROFITS: LookupTable = {
  table: 'irs990_filings',
  keyColumn: 'ein',
  columns: ['ein'],
  shape: {
    columns: ['ein', 'name', 'city', 'state', 'subsection', 'field', 'since', 'organization', 'end', 'revenue', 'years', 'recipients', 'given', 'givers', 'received'],
    of: (row) => row,
  },
  onlyFromLookup: true,
};

export const NONPROFIT_LOOKUPS = [NONPROFITS];

const digitsOf = (ein: string): string => ein.replace(/\D/g, '');
const printEin = (ein: string): string => `${ein.slice(0, 2)}-${ein.slice(2)}`;
export const readNonprofit = (ein: string): Promise<KeyedRows> => readKeyedRows(NONPROFITS, [digitsOf(ein)]);

const tuplesIn = (value: unknown) => (value ?? []) as unknown[][];
const returnsOf = (row: RawDossierRow): RawDossierRow[] =>
  tuplesIn(row.years).map(([end, revenue, expenses, grants, months, schedI]) => ({
    end,
    revenue,
    expenses,
    grants,
    months,
    schedI: n(schedI),
  }));
const grantsOf = (value: unknown): RawDossierRow[] => tuplesIn(value).map(([ein, name, total, last]) => ({ ein, name, total, last }));

const homeOf = (row: RawDossierRow): string => [s(row.city), s(row.state)].filter(Boolean).join(', ');
const dollarsOf = (value: unknown): string => formatUsdCompact(n(value));
const amount = (key: string, label: string): TableField => ({ key, label, value: (row) => dollarsOf(row[key]), align: 'right', mono: true });
/** Never display "$0" for Part IX grants when Schedule I reports positive cash grants in that tax year. */
const grantsAmountField: TableField = {
  key: 'grants',
  label: 'Gave as grants',
  value: (row) => {
    const partIx = n(row.grants);
    const schedI = n(row.schedI);
    if (partIx > 0) return dollarsOf(partIx);
    if (schedI > 0) return `${dollarsOf(schedI)} (Schedule I)`;
    return dollarsOf(0);
  },
  note: (row) => (n(row.grants) <= 0 && n(row.schedI) > 0 ? 'Not reported on Form 990 Part IX; sum from Schedule I cash grants below' : ''),
  align: 'right',
  mono: true,
};

function grantFields(label: string): TableField[] {
  return [
    { key: 'name', label, value: 'name', page: (row) => (s(row.ein) ? linkTo('nonprofit', s(row.ein)) : undefined) },
    amount('total', 'Total'),
    { key: 'last', label: 'Latest in year ending', value: 'last', as: 'date', mono: true },
  ];
}

const howMany = (count: unknown, listed: number, noun: string): string =>
  n(count) > listed ? `The ${listed} largest of ${countOf(n(count), noun)}, by all grants in the returns that we have.` : 'All grants in the returns that we have, largest first.';

const MIN_FORM990_YEAR = 1990;
const MAX_MISSING_GAP_YEARS = 25;
const MAX_MISSING_YEARS_LISTED = 10;

/** The table alone would read as complete. */
function describeMissingYears(row: RawDossierRow): string {
  const maxYear = new Date().getUTCFullYear() + 1;
  const years = new Set(
    returnsOf(row)
      .map(({ end }) => Number(s(end).slice(0, 4)))
      .filter((year) => Number.isInteger(year) && year >= MIN_FORM990_YEAR && year <= maxYear)
  );
  if (years.size < 2) return '';
  const first = Math.min(...years);
  const last = Math.max(...years);
  const span = last - first;
  if (span > MAX_MISSING_GAP_YEARS) {
    return `Only ${years.size} yearly returns are listed between ${first} and ${last}.`;
  }
  const missing = Array.from({ length: span }, (_, i) => first + i).filter((year) => !years.has(year));
  if (missing.length === 0) return '';
  if (missing.length > MAX_MISSING_YEARS_LISTED) {
    return `We have no return for ${missing.length} years between ${first} and ${last}.`;
  }
  return `We have no return for ${joinNames(missing.map(String))}.`;
}

const TABLES = [
  {
    id: 'nonprofit-years',
    title: 'Money by year',
    subtitle: ({ row }: { row: RawDossierRow }) => ['From the return that it files with the IRS each year (Form 990).', describeMissingYears(row)].filter(Boolean).join(' '),
    rowsOf: returnsOf,
    fields: [
      { key: 'end', label: 'Year ending', value: 'end', as: 'date', mono: true, note: (row) => (n(row.months) < 12 ? `Covers only ${countOf(n(row.months), 'month')}` : '') },
      amount('revenue', 'Took in'),
      amount('expenses', 'Spent'),
      grantsAmountField,
    ] as TableField[],
  },
  {
    id: 'nonprofit-grants-made',
    title: 'Who it gives grants to',
    subtitle: ({ row }: { row: RawDossierRow }) => howMany(row.recipients, tuplesIn(row.given).length, 'recipient'),
    rowsOf: (row: RawDossierRow) => grantsOf(row.given),
    fields: grantFields('Recipient'),
    scopeNote: () => 'Cash grants to organizations and governments in the United States. Grants to people are not listed.',
  },
  {
    id: 'nonprofit-grants-received',
    title: 'Which nonprofits give it grants',
    subtitle: ({ row }: { row: RawDossierRow }) => howMany(row.givers, tuplesIn(row.received).length, 'nonprofit'),
    rowsOf: (row: RawDossierRow) => grantsOf(row.received),
    fields: grantFields('Nonprofit'),
    scopeNote: () => 'Only grants that other nonprofits reported with this group’s tax number. Private foundations, companies and governments are not covered.',
  },
];

const SOURCES: DdkTableRef[] = [
  { tableName: 'irs990_filings', plainRole: 'Yearly tax returns of nonprofits' },
  { tableName: 'irs990_grants', plainRole: 'Grants that nonprofits reported' },
];

export const NONPROFIT: PageSpec = {
  source: NONPROFITS,
  read: readNonprofit,
  role: SOURCES[0].plainRole,
  title: ({ row }) => s(row.name),
  subtitle: [
    { label: 'Kind', value: (row) => kindOfNonprofit(s(row.subsection)) },
    { label: 'Place', value: homeOf },
  ],
  summary: ({ row }) => {
    const newest = returnsOf(row).find((filed) => filed.end === row.end) ?? {};
    const kind = kindOfNonprofit(s(row.subsection));
    const about = `${s(row.name)} is a ${kind || 'tax-exempt group'}${homeOf(row) ? ` in ${homeOf(row)}` : ''}.`;
    const effectiveGrants = n(newest.grants) > 0 ? n(newest.grants) : n(newest.schedI);
    const grantsLabel = n(newest.grants) > 0 ? 'as grants to others' : 'in Schedule I cash grants';
    const year = `In the ${n(newest.months) < 12 ? countOf(n(newest.months), 'month') : 'year'} that ended on ${dayOf(newest.end)}, it took in ${dollarsOf(newest.revenue)} and spent ${dollarsOf(newest.expenses)}${effectiveGrants > 0 ? `, ${dollarsOf(effectiveGrants)} of it ${grantsLabel}` : ''}.`;
    return `${about} ${year}`;
  },
  factsHeading: 'Nonprofit facts',
  facts: [
    { label: 'Tax number (EIN)', value: (row) => printEin(s(row.ein)) },
    { label: 'Kind', value: (row) => kindOfNonprofit(s(row.subsection)) },
    { label: 'Field', value: (row) => fieldOfNonprofit(s(row.field)) },
    { label: 'Place', value: homeOf },
    { label: 'Tax-exempt since', value: 'since' },
    { label: 'Latest full year', value: (row) => (dayOf(row.end) ? `Year ending ${dayOf(row.end)}` : '') },
    { label: 'Lobbying and other records', value: (row) => (s(row.organization) ? s(row.name) : ''), page: (row) => linkTo('corporate-family', s(row.organization)) },
  ],
  tables: TABLES.map(({ rowsOf, ...table }) => ({ ...table, rows: ({ row }) => rowsOf(row) })),
  list: {
    order: 'Highest yearly revenue first', sortBy: 'revenue', inSearch: isKnownByName,
    detail: [{ label: 'Kind', value: (row) => kindOfNonprofit(s(row.subsection)) }, { label: 'Place', value: homeOf }, { label: 'Revenue', value: (row) => `${dollarsOf(row.revenue)} a year` }],
  },
};

export interface NonprofitFinances {
  page: CivicDestination;
  tables: DataTableSection[];
  ddkTables: DdkTableRef[];
}

/** The same tables for the page of an organization that also files as a nonprofit. */
export async function readNonprofitFinances(ein: string): Promise<NonprofitFinances | undefined> {
  const read = await readNonprofit(ein);
  const [row] = read.rows;
  if (!row) return undefined;
  const record = { key: s(row.ein), row, related: {} };
  return {
    page: linkTo('nonprofit', s(row.ein)),
    tables: TABLES.flatMap(({ rowsOf, subtitle, ...table }) =>
      buildRelatedTable({ ...table, subtitle: typeof subtitle === 'function' ? subtitle(record) : subtitle }, NONPROFITS.table, { ...read, rows: rowsOf(row) })
    ),
    ddkTables: SOURCES,
  };
}
