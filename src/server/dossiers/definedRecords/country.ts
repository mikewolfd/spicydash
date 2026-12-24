import { countryNameOf, listCountries } from '../../../data/countries.ts';
import { asNumber as n, asString as s, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { countOf } from '../../../utils/joinNames.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { titleCaseOrg } from '../../insights/core/coreTypes.ts';
import { FOREIGN_PRINCIPALS } from '../archetypes/foreignPrincipalDossier.ts';
import { linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { readFiledRows, readKeyedRows, type KeyedRows } from '../keyedReads.ts';
import type { PageSpec, TableField } from './pageSpec.ts';

const CLIENTS_LISTED = 100;

/** One row for each country, with its years inside (see publish/countryJoins.ts). */
const AID: LookupTable = {
  table: 'foreign_assistance_observations',
  keyColumn: 'recipient_code',
  columns: ['recipient_code'],
  shape: {
    columns: ['recipient_code', 'region', 'income', 'year', 'paid', 'years'],
    of: (row) => row,
  },
  onlyFromLookup: true,
};

export const COUNTRY_LOOKUPS = [AID];

const nameOfCountry = (row: RawDossierRow): string => countryNameOf(s(row.recipient_code));

/** Foreign governments, parties and companies from the country that hired someone to speak for them here. */
async function readClients(key: string): Promise<KeyedRows> {
  const country = listCountries().find((known) => known.key === key.toLowerCase());
  const names = country ? [country.name, ...country.also] : [];
  const read = await readFiledRows(FOREIGN_PRINCIPALS, names.map((name) => `country:${name.toLowerCase()}`));
  const isActive = (row: RawDossierRow) => !s(row.termination_date);
  const byClient = new Map<string, RawDossierRow>();
  for (const row of [...read.rows].sort((a, b) => Number(isActive(b)) - Number(isActive(a)) || formatIsoDate(b.registration_date).localeCompare(formatIsoDate(a.registration_date)))) {
    const client = s(row.principal_name).toLowerCase();
    if (client && !byClient.has(client)) byClient.set(client, { ...row, active: isActive(row) });
  }
  return { rows: [...byClient.values()], coverage: read.coverage };
}

const aidYears = (row: RawDossierRow): RawDossierRow[] =>
  ((row.years ?? []) as unknown[][]).map(([year, promised, paid, adjusted]) => ({ year, promised, paid, adjusted }));

const aidAmount = (key: string, label: string): TableField => ({
  key, label, value: (row) => (row[key] === null || row[key] === undefined ? '' : formatUsdCompact(n(row[key]))), align: 'right', mono: true,
});

export const COUNTRY: PageSpec = {
  source: AID,
  read: (key) => readKeyedRows(AID, [key]),
  role: 'U.S. aid by country and year',
  filterHint: (key) => `recipient_code = '${key.toUpperCase()}'`,
  related: { clients: { table: FOREIGN_PRINCIPALS.table, role: 'Foreign clients of U.S. lobbyists and advisers', read: readClients } },
  title: ({ row }) => nameOfCountry(row),
  subtitle: [{ label: 'Region', value: 'region' }],
  summary: ({ row, related }) => {
    const active = related.clients.rows.filter((client) => client.active === true).length;
    const name = nameOfCountry(row);
    return [
      s(row.year) ? `U.S. agencies paid out ${formatUsdCompact(n(row.paid))} in aid for ${name} in fiscal year ${s(row.year)}.` : `The records list no aid paid out for ${name} in the last full fiscal year.`,
      active > 0 ? `${countOf(active, 'client')} from there now ${active === 1 ? 'has' : 'have'} someone registered to speak for them in the United States.` : '',
    ].filter(Boolean).join(' ');
  },
  factsHeading: 'Country facts',
  facts: [
    { label: 'Region', value: 'region' },
    { label: 'Income level', value: (row) => s(row.income).replace(/ Country$/i, '').toLowerCase().replace(/^./, (first) => first.toUpperCase()) },
  ],
  tables: [
    {
      id: 'country-aid',
      title: 'U.S. aid by year',
      subtitle: 'Military and other aid from all U.S. agencies, by fiscal year (October to September).',
      rows: ({ row }) => aidYears(row),
      fields: [
        { key: 'year', label: 'Fiscal year', value: 'year', mono: true },
        aidAmount('paid', 'Paid out'),
        aidAmount('adjusted', 'Paid out, adjusted for inflation'),
        aidAmount('promised', 'Promised'),
      ],
      scopeNote: () => 'Agencies still add to the latest years. A figure below zero means that more was taken back than given.',
    },
    {
      id: 'country-clients',
      title: 'Who from there lobbies in the United States',
      subtitle: ({ related }) =>
        related.clients.rows.length > CLIENTS_LISTED
          ? `${CLIENTS_LISTED} of ${countOf(related.clients.rows.length, 'client')} over the years, those still registered first.`
          : 'Clients of registered foreign agents over the years, those still registered first.',
      rows: 'clients',
      arrange: (clients) => clients.slice(0, CLIENTS_LISTED),
      fields: [
        { key: 'client', label: 'Client', value: (row) => titleCaseOrg(s(row.principal_name)), page: (row) => linkTo('foreign-principal', `${s(row.registration_number)}::${s(row.principal_name)}`), fullWidth: true },
        { key: 'since', label: 'Registered', value: 'registration_date', as: 'date', mono: true },
        { key: 'status', label: 'Status', value: (row) => (row.active === true ? 'Still registered' : 'Ended') },
      ],
    },
  ],
  links: () => [{ label: 'See all aid data on ForeignAssistance.gov', url: 'https://foreignassistance.gov/' }],
  list: {
    order: 'Most U.S. aid in the latest full year first', sortBy: 'paid',
    detail: [{ label: 'Region', value: 'region' }, { label: 'Aid', value: (row) => (s(row.year) ? `${formatUsdCompact(n(row.paid))} in fiscal ${s(row.year)}` : '') }],
  },
};
