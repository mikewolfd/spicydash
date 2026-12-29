import { countryNameOf, listCountries } from '../../../data/countries.ts';
import { asNumber as n, asString as s, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { countOf } from '../../../utils/joinNames.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { titleCaseOrg } from '../../insights/core/coreTypes.ts';
import { FOREIGN_PRINCIPALS } from '../archetypes/foreignPrincipalDossier.ts';
import { linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { readFiledRows, readKeyedRows, type KeyedRows } from '../keyedReads.ts';
import type { PageRecord, PageSpec, TableField } from './pageSpec.ts';

const CLIENTS_LISTED = 100;

/** One row for each country, with its years inside (see publish/countryJoins.ts). */
const AID: LookupTable = {
  table: 'foreign_assistance_observations',
  keyColumn: 'recipient_code',
  columns: ['recipient_code'],
  shape: {
    columns: ['recipient_code', 'region', 'income', 'year', 'paid', 'before', 'rank', 'ranked', 'details', 'years'],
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

/** Three months between two fiscal years, when the start of the year moved from July to October. */
const isTransitionQuarter = (row: RawDossierRow): boolean => s(row.year) === '1976tq';
const describeYear = (row: RawDossierRow): string => {
  if (isTransitionQuarter(row)) return 'July to September 1976, between two fiscal years';
  return row.late === true ? 'Agencies are still reporting' : '';
};

const aidYears = (row: RawDossierRow): RawDossierRow[] =>
  ((row.years ?? []) as unknown[][]).map(([year, promised, paid, adjusted]) => ({ year, promised, paid, adjusted }));

/** What the money of the headline year went to, from the build (see publish/aidDetails.ts). */
type AidParts = 'purposes' | 'projects' | 'partners' | 'agencies';
const PART_COLUMNS: Record<AidParts, string[]> = {
  purposes: ['name', 'group', 'paid'],
  projects: ['name', 'about', 'partner', 'agency', 'paid'],
  partners: ['name', 'kind', 'paid'],
  agencies: ['name', 'paid'],
};
function aidParts(row: RawDossierRow, part: AidParts): { rows: RawDossierRow[]; total: number } {
  const details = row.details as (Record<AidParts, { rows: unknown[][]; total: number }> & { paid: number }) | null | undefined;
  if (!details) return { rows: [], total: 0 };
  const { rows, total } = details[part];
  return { total, rows: rows.map((values) => ({ of: details.paid, ...Object.fromEntries(PART_COLUMNS[part].map((column, i) => [column, values[i]])) })) };
}

const formatAidShare = (part: unknown, whole: unknown): string => {
  const share = (100 * n(part)) / n(whole);
  return share > 0 && share <= 100 ? (share < 1 ? 'Under 1%' : `${Math.round(share)}%`) : '';
};

/** "41% less than the year before", or nothing where a change says little. */
function compareWithYearBefore(paid: number, before: number): string {
  if (paid <= 0 || before <= 0) return '';
  const change = Math.round((100 * (paid - before)) / before);
  if (Math.abs(change) > 300) return '';
  return change === 0 ? 'about the same as the year before' : `${Math.abs(change)}% ${change < 0 ? 'less' : 'more'} than the year before`;
}

const aidAmount = (key: string, label: string): TableField => ({
  key, label, value: (row) => (row[key] === null || row[key] === undefined ? '' : formatUsdCompact(n(row[key]))), align: 'right', mono: true,
});

const SHARE: TableField = { key: 'share', label: 'Share', value: (row) => formatAidShare(row.paid, row.of), align: 'right', mono: true };
const AGENCY = { key: 'agency', label: 'U.S. agency' };

const largestOnly = (part: AidParts) => ({ row }: PageRecord): string | undefined => {
  const { rows, total } = aidParts(row, part);
  return total > rows.length ? `The ${rows.length} largest of ${total.toLocaleString('en-US')}.` : undefined;
};

/** "Rule of Law" stays readable in a sentence: "rule of law". "HIV/AIDS" keeps its capitals. */
const lowerFirstWord = (text: string): string => text.replace(/\b[A-Z][a-z]+/g, (word) => word.toLowerCase());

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
    const change = compareWithYearBefore(n(row.paid), n(row.before));
    const [top = {}] = aidParts(row, 'purposes').rows;
    const topShare = formatAidShare(top.paid, top.of);
    return [
      s(row.year) ? `U.S. agencies have reported paying out ${formatUsdCompact(n(row.paid))} in aid for ${name} in fiscal year ${s(row.year)}${change && `, ${change}`}.` : `The records list no aid paid out for ${name} in the last full fiscal year.`,
      topShare && topShare !== 'Under 1%' ? `The largest share, ${topShare}, went to ${lowerFirstWord(s(top.name))}.` : '',
      active > 0 ? `${countOf(active, 'client')} from there now ${active === 1 ? 'has' : 'have'} someone registered to speak for them in the United States.` : '',
    ].filter(Boolean).join(' ');
  },
  factsHeading: 'Country facts',
  facts: [
    { label: 'Region', value: 'region' },
    { label: 'Rank by U.S. aid', value: (row) => (n(row.rank) > 0 ? `${s(row.rank)} of ${s(row.ranked)} in fiscal ${s(row.year)}` : '') },
    { label: 'Income level', value: (row) => s(row.income).replace(/ Country$/i, '').toLowerCase().replace(/^./, (first) => first.toUpperCase()) },
  ],
  tables: [
    {
      id: 'country-aid-purposes',
      title: 'What the aid was for',
      subtitle: ({ row }) => `Money that U.S. agencies paid out in fiscal year ${s(row.year)}, by purpose.`,
      rows: ({ row }) => aidParts(row, 'purposes').rows,
      scopeNote: largestOnly('purposes'),
      fields: [
        { key: 'purpose', label: 'Purpose', value: 'name', note: (row) => s(row.group), fullWidth: true },
        aidAmount('paid', 'Paid out'),
        SHARE,
      ],
    },
    {
      id: 'country-aid-projects',
      title: 'Projects that got the most',
      subtitle: ({ row }) => `The agencies’ own names and descriptions, for payments in fiscal year ${s(row.year)}.`,
      rows: ({ row }) => aidParts(row, 'projects').rows,
      scopeNote: largestOnly('projects'),
      fields: [
        { key: 'project', label: 'Project', value: 'name', note: (row) => s(row.about), fullWidth: true },
        aidAmount('paid', 'Paid out'),
        { key: 'partner', label: 'Run by', value: 'partner' },
        { ...AGENCY, value: 'agency', page: (row) => linkTo('federal-agency', s(row.agency)) },
      ],
    },
    {
      id: 'country-aid-partners',
      title: 'Who ran the projects',
      subtitle: ({ row }) => `The companies, groups and governments that agencies paid in fiscal year ${s(row.year)}. Agencies may withhold names for safety.`,
      rows: ({ row }) => aidParts(row, 'partners').rows,
      scopeNote: largestOnly('partners'),
      fields: [
        { key: 'partner', label: 'Name', value: 'name', note: (row) => s(row.kind), fullWidth: true },
        aidAmount('paid', 'Paid out'),
        SHARE,
      ],
    },
    {
      id: 'country-aid-agencies',
      title: 'U.S. agencies in charge',
      subtitle: ({ row }) => `The agencies that managed the aid paid out in fiscal year ${s(row.year)}.`,
      rows: ({ row }) => aidParts(row, 'agencies').rows,
      scopeNote: largestOnly('agencies'),
      fields: [{ ...AGENCY, value: 'name', page: (row) => linkTo('federal-agency', s(row.name)) }, aidAmount('paid', 'Paid out'), SHARE],
    },
    {
      id: 'country-aid',
      title: 'U.S. aid by year',
      subtitle: 'Aid that U.S. agencies have reported, by fiscal year (October to September, and July to June through 1976). Recent military aid may be missing.',
      rows: ({ row }) => aidYears(row).map((year) => ({ ...year, late: s(row.year) !== '' && n(year.year) > n(row.year) })),
      fields: [
        { key: 'year', label: 'Fiscal year', value: (row) => (isTransitionQuarter(row) ? '1976 transition quarter' : s(row.year)), mono: true, note: describeYear },
        aidAmount('paid', 'Paid out'),
        aidAmount('adjusted', 'Paid out, adjusted for inflation'),
        aidAmount('promised', 'Promised'),
      ],
      scopeNote: ({ row }) => {
        // The source does not name the year of its prices, but in that year both figures are the same.
        const priceYear = aidYears(row).find(({ paid, adjusted }) => n(paid) !== 0 && n(paid) === n(adjusted));
        return `A figure below zero means that more was taken back than given.${priceYear ? ` Adjusted figures are in ${s(priceYear.year)} prices.` : ''}`;
      },
    },
    {
      id: 'country-clients',
      title: 'Who from there has hired U.S. agents',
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
