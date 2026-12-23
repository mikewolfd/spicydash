/**
 * Senate lobbying reports filed under a company's name. The reports carry no ID that other
 * sources share, so a company is found by its exact legal name. Names that only start the
 * same way are listed for the reader to judge, and never counted.
 */
import type { DdkTableRef } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { asOptionalNumber, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { loadSiteFile, shardOf } from '../../../utils/siteData.ts';
import { NOT_REPORTED } from '../../reportedText.ts';
import { nameWithoutLegalForm, normalizeLegalName } from './legalNames.ts';

type Row = Record<string, unknown>;

export const LOBBYING_TABLE = 'lobbying_quarterly_profiles';
export const LOBBYING_COLUMNS = [
  'client_name',
  'registrant_name',
  'filing_year',
  'income',
  'expenses',
  'selection_status',
];
export const COMPANY_LOBBYING_FILES = 256;

const NAMES_LISTED = 5;
const YEARS_LISTED = 12;
const YEARS_TABLE_ID = 'corp-lobbying';
const NAMES_TABLE_ID = 'corp-lobbying-names';

export interface LobbyingYear {
  year: number;
  reports: number;
  /** What the company reported spending. It can include the fees below, so the two are never added. */
  expenses: number | null;
  /** What outside firms reported being paid by the company. */
  firmIncome: number | null;
  firms: number;
}

interface LobbyingName {
  name: string;
  reports: number;
  firstYear: number;
  lastYear: number;
}

export interface CompanyLobbying {
  /** Newest first. Empty when no report has exactly this name. */
  years: LobbyingYear[];
  similar: LobbyingName[];
}

/** The companies with any lobbying to show, by normalized legal name. */
export interface CompanyLobbyingFile {
  asOf: string;
  companies: Record<string, CompanyLobbying>;
}

export const companyLobbyingFileAt = (n: number): string =>
  `company-lobbying/${n.toString(16).padStart(4, '0')}`;

export const companyLobbyingFileOf = (normalizedName: string): string =>
  `company-lobbying/${shardOf(normalizedName, COMPANY_LOBBYING_FILES)}`;

interface ClientYear extends Omit<LobbyingYear, 'firms'> {
  firms: Set<string>;
}

interface Client {
  name: string;
  years: Map<number, ClientYear>;
}

const addAmount = (sum: number | null, amount: number | null): number | null =>
  amount === null ? sum : (sum ?? 0) + amount;

/** Adds up reports by client. Reports that a later one replaced, or that conflict, are left out. */
export function createLobbyingTally() {
  const clients = new Map<string, Client>();
  return {
    clients,
    add(rows: readonly Row[]): void {
      for (const row of rows) {
        const name = s(row.client_name).trim();
        const key = normalizeLegalName(name);
        const year = asOptionalNumber(row.filing_year);
        if (!key || year === null || s(row.selection_status).toLowerCase() !== 'selected') continue;
        const client = clients.get(key) ?? { name, years: new Map<number, ClientYear>() };
        clients.set(key, client);
        const total = client.years.get(year) ?? { year, reports: 0, expenses: null, firmIncome: null, firms: new Set() };
        client.years.set(year, total);
        total.reports += 1;
        total.expenses = addAmount(total.expenses, asOptionalNumber(row.expenses));
        total.firmIncome = addAmount(total.firmIncome, asOptionalNumber(row.income));
        const registrant = normalizeLegalName(s(row.registrant_name));
        if (registrant && registrant !== key) total.firms.add(registrant);
      }
    },
  };
}

function summarizeName(client: Client): LobbyingName {
  const years = [...client.years.keys()];
  return {
    name: client.name,
    reports: [...client.years.values()].reduce((sum, year) => sum + year.reports, 0),
    firstYear: Math.min(...years),
    lastYear: Math.max(...years),
  };
}

/** What to show for each company name. Companies without any match are left out. */
export function matchCompanies(
  companyNames: Iterable<string>,
  clients: ReadonlyMap<string, Client>
): Map<string, CompanyLobbying> {
  const wanted = new Set([...companyNames].map(normalizeLegalName).filter(Boolean));
  const starts = new Map<string, string[]>();
  for (const key of wanted) starts.set(nameWithoutLegalForm(key), []);
  for (const key of clients.keys()) {
    const words = key.split(' ');
    for (let n = 1; n <= words.length; n++) starts.get(words.slice(0, n).join(' '))?.push(key);
  }

  const found = new Map<string, CompanyLobbying>();
  for (const key of wanted) {
    const years = [...(clients.get(key)?.years.values() ?? [])]
      .sort((a, b) => b.year - a.year)
      .map((year) => ({ ...year, firms: year.firms.size }));
    const similar = (starts.get(nameWithoutLegalForm(key)) ?? [])
      .flatMap((other) => {
        const client = other === key ? undefined : clients.get(other);
        return client ? [summarizeName(client)] : [];
      })
      .sort((a, b) => b.lastYear - a.lastYear || b.reports - a.reports)
      .slice(0, NAMES_LISTED);
    if (years.length > 0 || similar.length > 0) found.set(key, { years, similar });
  }
  return found;
}

const amountText = (amount: number | null): string => (amount === null ? NOT_REPORTED : formatUsdCompact(amount));
const spanOfYears = (first: number, last: number): string => (first === last ? `${first}` : `${first} to ${last}`);

function buildYearsTable(years: LobbyingYear[], asOf: string): DataTableSection {
  return {
    id: YEARS_TABLE_ID,
    title: 'Lobbying reported under this name',
    subtitle:
      'From quarterly reports to the Senate. A company’s own spending can include what it paid outside firms, so do not add the two amounts.',
    sourceTable: LOBBYING_TABLE,
    totalMatches: years.length,
    asOfDate: asOf,
    scopeNote:
      'Matched by exact legal name, because lobbying reports give no ID that other records share. Another company with the same name could be included, and reports filed under a subsidiary’s name are not.',
    columns: [
      { key: 'year', label: 'Year', mono: true },
      { key: 'reports', label: 'Reports', align: 'right', mono: true },
      { key: 'expenses', label: 'Company’s own spending', align: 'right', mono: true },
      { key: 'income', label: 'Paid to outside firms', align: 'right', mono: true },
      { key: 'firms', label: 'Outside firms', align: 'right', mono: true },
    ],
    rows: years.slice(0, YEARS_LISTED).map((y) => ({
      id: `lobbying-${y.year}`,
      cells: {
        year: String(y.year),
        reports: y.reports.toLocaleString('en-US'),
        expenses: amountText(y.expenses),
        income: amountText(y.firmIncome),
        firms: y.firms > 0 ? y.firms.toLocaleString('en-US') : 'None',
      },
      sortValues: { year: y.year, reports: y.reports, expenses: y.expenses ?? -1, income: y.firmIncome ?? -1, firms: y.firms },
    })),
  };
}

function buildNamesTable(similar: LobbyingName[], asOf: string): DataTableSection {
  return {
    id: NAMES_TABLE_ID,
    title: 'Similar names in lobbying reports',
    subtitle: 'These clients’ names start the same way. They may be subsidiaries, or companies with no connection.',
    sourceTable: LOBBYING_TABLE,
    asOfDate: asOf,
    scopeNote: 'Not counted in any figure on this page. To see their reports, search for the name at lda.senate.gov.',
    columns: [
      { key: 'name', label: 'Client name' },
      { key: 'years', label: 'Years', mono: true },
      { key: 'reports', label: 'Reports', align: 'right', mono: true },
    ],
    rows: similar.map((other, idx) => ({
      id: `lobbying-name-${idx}`,
      cells: {
        name: normalizeDisplayName(other.name),
        years: spanOfYears(other.firstYear, other.lastYear),
        reports: other.reports.toLocaleString('en-US'),
      },
      sortValues: { reports: other.reports },
    })),
  };
}

function buildStat(lobbying: CompanyLobbying | undefined, asOf: string): KeyStat {
  const base = {
    label: 'Lobbying reports',
    asOfDate: asOf,
    stafferNote: `${LOBBYING_TABLE} by normalized client_name.`,
  };
  const years = lobbying?.years ?? [];
  if (years.length === 0) {
    return {
      ...base,
      value: 'None found',
      scopeNote: 'No Senate lobbying report has exactly this name.',
      plainNote: 'The company may still lobby under another name, such as a subsidiary’s.',
      ...(lobbying ? { targetSectionId: NAMES_TABLE_ID } : {}),
    };
  }
  const reports = years.reduce((sum, year) => sum + year.reports, 0);
  return {
    ...base,
    value: reports.toLocaleString('en-US'),
    numericValue: reports,
    scopeNote: `Filed under this name for ${spanOfYears(years[years.length - 1].year, years[0].year)}.`,
    plainNote: `Quarterly reports to the Senate, including those of ${countOf(years[0].firms, 'outside firm')} in ${years[0].year}.`,
    targetSectionId: YEARS_TABLE_ID,
  };
}

export function describeCompanyLobbying(
  lobbying: CompanyLobbying | undefined,
  asOf: string
): { tables: DataTableSection[]; stats: KeyStat[]; ddkTables: DdkTableRef[] } {
  return {
    tables: [
      ...(lobbying?.years.length ? [buildYearsTable(lobbying.years, asOf)] : []),
      ...(lobbying?.similar.length ? [buildNamesTable(lobbying.similar, asOf)] : []),
    ],
    stats: [buildStat(lobbying, asOf)],
    ddkTables: [{ tableName: LOBBYING_TABLE, plainRole: 'Quarterly lobbying reports to the Senate' }],
  };
}

export async function readCompanyLobbying(name: string) {
  const key = normalizeLegalName(name);
  const file = await loadSiteFile<CompanyLobbyingFile>(companyLobbyingFileOf(key));
  return describeCompanyLobbying(file.companies[key], file.asOf);
}
