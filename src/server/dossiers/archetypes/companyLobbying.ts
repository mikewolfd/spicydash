/**
 * Senate lobbying reports filed under a company's name. The reports carry no ID that other
 * sources share, so a company is found by its exact legal name. Names that only start the
 * same way are listed for the reader to judge, and never counted.
 */
import type { DdkTableRef } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { asOptionalNumber, asString as s, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { groupBy } from '../../../utils/groupBy.ts';
import { loadSiteFile, shardOf } from '../../../utils/siteData.ts';
import { NOT_REPORTED } from '../../reportedText.ts';
import { equivalentLegalNames, nameWithoutLegalForm, normalizeLegalName } from './legalNames.ts';

type Row = Record<string, unknown>;

export const LOBBYING_TABLE = 'lobbying_filings';
export const LOBBYING_COLUMNS = [
  'client_name',
  'client_id',
  'registrant_name',
  'registrant_id',
  'filing_type',
  'filing_year',
  'filing_period',
  'dt_posted',
  'income',
  'expenses',
];
export const COMPANY_LOBBYING_FILES = 256;

const NAMES_LISTED = 8;
const YEARS_LISTED = 12;
export const YEARS_TABLE_ID = 'corp-lobbying';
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

interface Report {
  client: string;
  year: number;
  posted: string;
  registrant: string;
  income: number | null;
  expenses: number | null;
  /** Distinct normalized issue codes / bill references / firm names when present in input rows. */
  issues?: string[];
  bills?: string[];
  registrantName?: string;
}

interface Client {
  name: string;
  reports: Report[];
}

/** Registrations and their amendments ("RR", "RA") say who will lobby, not what was spent. */
const isRegistration = (row: Row): boolean => /^R/i.test(s(row.filing_type).trim());

const timeOf = (value: unknown): string => (value instanceof Date ? value.toISOString() : s(value));

/** How the names in the reports and in the directory are compared. */
export function planCompanyMatch(companyNames: Iterable<string>) {
  const wanted = new Set([...companyNames].map(normalizeLegalName).filter(Boolean));
  const wantedWithAliases = new Set([...wanted].flatMap((key) => equivalentLegalNames(key)));
  const companiesByStem = new Map<string, string[]>();
  for (const key of wanted) {
    const stem = nameWithoutLegalForm(key);
    companiesByStem.set(stem, [...(companiesByStem.get(stem) ?? []), key]);
  }
  const similarStems = new Set([...wantedWithAliases].map(similarStem));
  const startsOf = (key: string): string[] => {
    const words = key.split(' ');
    return words.map((_, n) => words.slice(0, n + 1).join(' ')).filter((start) => similarStems.has(start));
  };
  return {
    wanted,
    startsOf,
    /** Whether a client name can matter to any company page. */
    concerns: (key: string): boolean => wantedWithAliases.has(key) || startsOf(key).length > 0,
    /** "Amazon.com" is taken for "Amazon.com, Inc." and statutory GSE aliases (Fannie Mae / FNMA). */
    ownNames: (key: string): string[] => {
      const stem = nameWithoutLegalForm(key);
      const base = stem !== key && companiesByStem.get(stem)?.length === 1 ? [key, stem] : [key];
      return [...new Set([...base, ...equivalentLegalNames(key)])];
    },
  };
}

const similarStem = (key: string): string => nameWithoutLegalForm(key).replace(/ com$/, '');

/**
 * Adds up reports by client. An amendment repeats the whole report, so only the version posted
 * last counts for each registrant, client and period.
 */
export function createLobbyingTally(concerns: (normalizedName: string) => boolean) {
  const keys = new Map<string, string>();
  const names = new Map<string, string>();
  const latest = new Map<string, Report>();
  const keyOf = (name: string): string => {
    const known = keys.get(name);
    if (known !== undefined) return known;
    const normalized = normalizeLegalName(name);
    const key = normalized && concerns(normalized) ? normalized : '';
    keys.set(name, key);
    if (key && !names.has(key)) names.set(key, name);
    return key;
  };
  return {
    add(rows: readonly Row[]): void {
      for (const row of rows) {
        const client = keyOf(s(row.client_name).trim());
        const year = asOptionalNumber(row.filing_year);
        if (!client || year === null || isRegistration(row)) continue;
        const regNorm = normalizeLegalName(s(row.registrant_name));
        // Collapse self-lobbying duplicate rows where registrant_name == client_name even if IDs differ.
        const isSelfLobby = Boolean(regNorm && regNorm === client);
        const id = isSelfLobby
          ? ['self', client, year, s(row.filing_period)].join('|')
          : [s(row.registrant_id) || regNorm, s(row.client_id) || client, year, s(row.filing_period)].join('|');
        const posted = timeOf(row.dt_posted);
        const known = latest.get(id);
        if (known && known.posted >= posted) continue;
        latest.set(id, {
          client,
          year,
          posted,
          registrant: regNorm,
          income: asOptionalNumber(row.income),
          expenses: asOptionalNumber(row.expenses),
        });
      }
    },
    finish(): Map<string, Client> {
      return new Map(
        [...groupBy(latest.values(), (report) => report.client)].map(([key, reports]) => [
          key,
          { name: names.get(key) ?? key, reports },
        ])
      );
    },
  };
}

const sumAmounts = (amounts: (number | null)[]): number | null => {
  const known = amounts.filter((amount) => amount !== null);
  return known.length > 0 ? known.reduce((sum, amount) => sum + amount, 0) : null;
};

function addUpYears(reports: Report[], ownNames: readonly string[]): LobbyingYear[] {
  const byYear = groupBy(reports, (report) => report.year);
  return [...byYear]
    .map(([year, own]) => ({
      year,
      reports: own.length,
      expenses: sumAmounts(own.map((r) => r.expenses)),
      firmIncome: sumAmounts(own.map((r) => r.income)),
      firms: new Set(own.map((r) => r.registrant).filter((name) => name && !ownNames.includes(name))).size,
    }))
    .sort((a, b) => b.year - a.year);
}
function summarizeName({ name, reports }: Client): LobbyingName {
  const years = reports.map((report) => report.year);
  return {
    name,
    reports: reports.length,
    firstYear: years.reduce((a, b) => Math.min(a, b)),
    lastYear: years.reduce((a, b) => Math.max(a, b)),
  };
}

/** What to show for each company name. Companies without any match are left out. */
export function matchCompanies(
  plan: ReturnType<typeof planCompanyMatch>,
  clients: ReadonlyMap<string, Client>
): Map<string, CompanyLobbying> {
  const clientsByStart = new Map<string, string[]>();
  for (const key of clients.keys()) {
    for (const start of plan.startsOf(key)) clientsByStart.set(start, [...(clientsByStart.get(start) ?? []), key]);
  }
  const found = new Map<string, CompanyLobbying>();
  for (const key of plan.wanted) {
    const ownNames = plan.ownNames(key);
    const years = addUpYears(ownNames.flatMap((name) => clients.get(name)?.reports ?? []), ownNames);
    const similar = (clientsByStart.get(similarStem(key)) ?? [])
      .flatMap((other) => {
        const client = ownNames.includes(other) ? undefined : clients.get(other);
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
      'From lobbying reports to the Senate. A company’s own spending can include what it paid outside firms, so do not add the two amounts.',
    sourceTable: LOBBYING_TABLE,
    totalMatches: years.length,
    asOfDate: asOf,
    scopeNote:
      `Matched by legal name, because lobbying reports give no ID that other records share. Another company with the same name could be included, and reports filed under a subsidiary’s name are not. Each corrected report counts once.${years.length > YEARS_LISTED ? ` Showing the ${YEARS_LISTED} newest of ${years.length} years.` : ''} The newest year may be incomplete.`,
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
    stafferNote: `${LOBBYING_TABLE} by normalized client_name, latest version of each report.`,
  };
  const years = lobbying?.years ?? [];
  const similarCount = (lobbying?.similar ?? []).reduce((sum, item) => sum + item.reports, 0);
  const similarCaveat =
    similarCount > 0
      ? `Exact legal-name match only — ${similarCount.toLocaleString('en-US')} similar/former-name ${similarCount === 1 ? 'filing' : 'filings'} excluded below.`
      : '';
  if (years.length === 0) {
    return {
      ...base,
      value: 'None found',
      scopeNote: similarCaveat || 'No Senate lobbying report matches this name.',
      plainNote: similarCaveat
        ? `Check “Similar names in lobbying reports” below — former names (FKA) or subsidiaries may hold active filings.`
        : 'The company may still lobby under another name, such as a subsidiary’s.',
      ...(lobbying ? { targetSectionId: NAMES_TABLE_ID } : {}),
    };
  }
  const reports = years.reduce((sum, year) => sum + year.reports, 0);
  return {
    ...base,
    value: reports.toLocaleString('en-US'),
    numericValue: reports,
    scopeNote: [`Filed under this name for ${spanOfYears(years[years.length - 1].year, years[0].year)}.`, similarCaveat]
      .filter(Boolean)
      .join(' '),
    plainNote: 'Reports to the Senate by the company or firms it hired.',
    targetSectionId: YEARS_TABLE_ID,
  };
}

/** Older spending is history, not a way to introduce the company. */
const RECENT_YEARS = 3;

/** The newest year whose last reports, due in January, are in: the amount for a year in progress is too low. */
function lastFullYear(years: LobbyingYear[], asOf: string): LobbyingYear | undefined {
  // The catalog writes its day as "Dec 22, 2026".
  const day = formatIsoDate(asOf);
  const newest = years.find(({ year }) => day >= `${year + 1}-02-01`);
  return newest && newest.year >= Number(day.slice(0, 4)) - RECENT_YEARS ? newest : undefined;
}

/** Only the company's own amount: it can include what it paid outside firms, so the two are never added. */
function buildSpendingStat(lobbying: CompanyLobbying | undefined, asOf: string): KeyStat | null {
  const newest = lastFullYear(lobbying?.years ?? [], asOf);
  if (!newest?.expenses) return null;
  const { scopeNote, value } = buildStat(lobbying, asOf);
  const reports = `${value} lobbying ${value === '1' ? 'report' : 'reports'} in all`;
  return {
    label: 'Spent on lobbying',
    value: formatUsdCompact(newest.expenses),
    numericValue: newest.expenses,
    unitKind: 'usd',
    periodLabel: String(newest.year),
    asOfDate: asOf,
    scopeNote: `In ${newest.year}. ${reports}. ${scopeNote}`,
    plainNote: 'What the company reported to the Senate as its own lobbying costs.',
    stafferNote: `${LOBBYING_TABLE}.expenses by normalized client_name, latest version of each report.`,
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
    stats: [buildSpendingStat(lobbying, asOf) ?? buildStat(lobbying, asOf)],
    ddkTables: [{ tableName: LOBBYING_TABLE, plainRole: 'Lobbying reports to the Senate' }],
  };
}

export async function readCompanyLobbying(name: string) {
  const key = normalizeLegalName(name);
  const file = await loadSiteFile<CompanyLobbyingFile>(companyLobbyingFileOf(key));
  return describeCompanyLobbying(file.companies[key], file.asOf);
}
