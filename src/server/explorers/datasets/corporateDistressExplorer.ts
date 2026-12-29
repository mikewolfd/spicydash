import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asOptionalNumber,
  asString as s,
  formatUtcShortDate,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeCaseName,
  normalizeDisplayName,
  normalizeJudgeLookupName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCourtName,
  formatSecReportedValue,
} from '../../../utils/civicLabelFormatters.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import { readFullTableColumns, scanReleaseTable } from '../../core/parquetSlice.ts';
import { titleCaseOrg } from '../../insights/core/coreTypes.ts';
import { secCompanyNames } from '../../insights/extended/corporateDistress.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  buildSearchBlob,
  readExplorerSliceRows,
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerMultiCatalogData,
  type ExplorerRow,
} from '../explorerCore.ts';
import {
  getExplorerEntityLookup,
  type ExplorerEntityLookup,
} from '../explorerEntityLinking.ts';
import { NOT_AVAILABLE, NOT_REPORTED } from '../../reportedText.ts';

/** Few cases are of companies, so many are read to list some hundreds. */
const BANKRUPTCY_ROWS_READ = 40_000;

const DISTRESS_TABS: DashboardExplorerTab[] = [
  { id: 'bankruptcy', label: 'Company bankruptcies', sourceTable: 'courtlistener_bankruptcy_dockets' },
  { id: 'sec', label: 'SEC corporate filings', sourceTable: 'sec_filings' },
  { id: 'facts', label: 'Yearly results', sourceTable: 'sec_reported_facts' },
];

/** The list shows this many reports. A company's own page has all of its reports. */
const NEWEST_REPORTS = 5000;
/** Yearly reports are rare next to the thousands of event reports, so each form also has its own newest. */
const NEWEST_PER_FORM = 1000;

/** Names the companies when there are only a few, because the loaded filings are then a sample. */
export function describeSecCompanies(rows: ExplorerRow[]): string {
  const companies = [...new Set(rows.map((r) => r.cells.issuer))].sort();
  if (companies.length === 0) return '';
  return companies.length > 5
    ? ''
    : `Covers only ${new Intl.ListFormat('en-US').format(companies).replace(/\.$/, '')}.`;
}

export type Orgs = Pick<ExplorerMultiCatalogData, 'orgIdByExternalId' | 'orgMetaById'>;

const paddedCik = (raw: unknown): string => s(raw).replace(/^0+/, '').padStart(10, '0');

/** A company's name and page. Without a page, the name is the one that the company gave the SEC. */
export function describeIssuer(cik: string, { orgIdByExternalId, orgMetaById }: Orgs, names: ReadonlyMap<string, string>) {
  const orgId = orgIdByExternalId.get(`cik:${cik}`);
  const org = orgId ? orgMetaById.get(orgId) : undefined;
  const filedName = names.get(cik);
  const destination: CivicDestination | undefined = org && { kind: 'archetype', archetype: 'corporate-family', key: org.orgId };
  return {
    name: org
      ? normalizeDisplayName(org.canonicalName)
      : filedName
        ? titleCaseOrg(filedName)
        : `Company name not listed (CIK ${cik})`,
    destinations: destination && { issuer: destination },
  };
}

/** The newest reports of all, and the newest of each form. */
export function keepNewestReports(
  rows: Record<string, unknown>[],
  { overall = NEWEST_REPORTS, perForm = NEWEST_PER_FORM } = {}
): Record<string, unknown>[] {
  const ofForm = new Map<string, number>();
  return rows
    .sort((a, b) => s(b.filing_date).localeCompare(s(a.filing_date)))
    .filter((row, at) => {
      const place = ofForm.get(s(row.form)) ?? 0;
      ofForm.set(s(row.form), place + 1);
      return at < overall || place < perForm;
    });
}

/** The newest reports of a table that is sorted by company. */
async function readNewestFilings(manifest: ExplorerLoaderContext['manifest']): Promise<Record<string, unknown>[]> {
  const columns = ['cik', 'accession', 'form', 'filing_date', 'filing_url', 'primary_document_url'];
  let kept: Record<string, unknown>[] = [];
  await scanReleaseTable(manifest, 'sec_filings', columns, (rows) => {
    kept = keepNewestReports([...kept, ...rows]);
  });
  return kept;
}

export async function readSecNames(manifest: ExplorerLoaderContext['manifest']): Promise<Map<string, string>> {
  const { rows } = await readFullTableColumns(manifest, 'sec_issuer_sources', ['cik', 'kind', 'metadata_json']);
  return secCompanyNames(rows);
}

export function transformSecFilingExplorerRows(
  filRows: Record<string, unknown>[],
  multi: Orgs,
  names: ReadonlyMap<string, string> = new Map()
): ExplorerRow[] {
  return filRows
    .sort((a, b) => s(b.filing_date).localeCompare(s(a.filing_date)))
    .map((r, i) => {
      const padCik = paddedCik(r.cik);
      const issuer = describeIssuer(padCik, multi, names);
      const form = s(r.form, 'Filing');
      const url = s(r.primary_document_url || r.filing_url);
      return {
        id: `sec-f-${s(r.accession) || i}`,
        _filterVal: form,
        cells: {
          issuer: issuer.name,
          cik: padCik,
          form,
          date: s(r.filing_date).slice(0, 10) || NOT_REPORTED,
          accession: s(r.accession) || NOT_REPORTED,
        },
        cellDestinations: issuer.destinations,
        cellHrefs: url.startsWith('http')
          ? { accession: { url, label: 'Open filing on SEC EDGAR', external: true } }
          : undefined,
        sortValues: reportedSortValues({ date: s(r.filing_date) }),
      };
    });
}

const ANNUAL_FORM = /^(?:10-K|10-KT|20-F|40-F)(?:\/A)?$/;
/**
 * The SEC labels that hold each figure, best first. Companies choose their own label, so a bank's
 * revenue is under another one than a utility's.
 */
const YEARLY_LABELS = {
  revenue: [
    'Revenues',
    'RegulatedAndUnregulatedOperatingRevenue',
    'RevenuesNetOfInterestExpense',
    'RevenueFromContractWithCustomerExcludingAssessedTax',
    'RevenueFromContractWithCustomerIncludingAssessedTax',
  ],
  netIncome: ['NetIncomeLoss', 'ProfitLoss', 'NetIncomeLossAvailableToCommonStockholdersBasic'],
  assets: ['Assets'],
  perShare: ['EarningsPerShareDiluted', 'EarningsPerShareBasic'],
} as const;
type YearlyFigure = keyof typeof YEARLY_LABELS;
const FIGURE_OF_LABEL = new Map<string, YearlyFigure>(
  (Object.keys(YEARLY_LABELS) as YearlyFigure[]).flatMap((figure) =>
    YEARLY_LABELS[figure].map((label): [string, YearlyFigure] => [label, figure])
  )
);
const DAY_MS = 86_400_000;

/** A figure from a yearly report, in dollars, for a whole year or for the day the year ended. */
function yearlyFigureOf(r: Record<string, unknown>): YearlyFigure | undefined {
  const figure = FIGURE_OF_LABEL.get(s(r.concept));
  if (!figure || !ANNUAL_FORM.test(s(r.form)) || asOptionalNumber(r.value_text) == null) return undefined;
  if (s(r.unit) !== (figure === 'perShare' ? 'USD/shares' : 'USD')) return undefined;
  if (figure === 'assets') return figure;
  const days = (Date.parse(s(r.period_end)) - Date.parse(s(r.period_start))) / DAY_MS;
  return days >= 340 && days <= 385 ? figure : undefined;
}

interface CompanyYear {
  end: string;
  /** The year's facts by SEC label. */
  facts: Map<string, Record<string, unknown>>;
}

/** Each company's years from the newest full year on. A later one can hold only what the company owned on a day. */
type YearsOfCompanies = Map<string, Map<string, CompanyYear['facts']>>;

const hasFullYear = (facts: CompanyYear['facts']): boolean => [...facts.keys()].some((label) => FIGURE_OF_LABEL.get(label) !== 'assets');

/**
 * The newest full year. A company that changes its accounting year files a report for a few months,
 * which has its assets but no yearly results, so that report must not take the place of a full year.
 */
export function newestFullYear(years: ReadonlyMap<string, CompanyYear['facts']>): CompanyYear {
  const newestFirst = [...years].sort(([a], [b]) => b.localeCompare(a));
  const [end, facts] = newestFirst.find(([, own]) => hasFullYear(own)) ?? newestFirst[0];
  return { end, facts };
}

/**
 * The fact under the best label. A few companies put only a small part of their sales, or $0, under
 * "Revenues", so a total more than twice as large under another label is used instead.
 */
function bestFact(facts: CompanyYear['facts'], figure: YearlyFigure): Record<string, unknown> | undefined {
  const found = [...YEARLY_LABELS[figure]].map((label) => facts.get(label)).filter((r) => r !== undefined);
  if (figure !== 'revenue') return found[0];
  const amount = (r: Record<string, unknown>) => asOptionalNumber(r.value_text) ?? 0;
  const [first] = found;
  return found.find((r) => amount(first) >= 0 && amount(r) > 2 * amount(first)) ?? first;
}

/** Keeps each company's newest years. The report filed last wins, because it can correct an earlier one. */
export function collectNewestYears(companies: YearsOfCompanies, rows: Record<string, unknown>[]): void {
  for (const r of rows) {
    if (!yearlyFigureOf(r)) continue;
    const cik = paddedCik(r.cik);
    const end = s(r.period_end).slice(0, 10);
    const years = companies.get(cik) ?? new Map<string, CompanyYear['facts']>();
    companies.set(cik, years);
    if ([...years].some(([later, own]) => later > end && hasFullYear(own))) continue;
    const facts = years.get(end) ?? new Map<string, Record<string, unknown>>();
    years.set(end, facts);
    const label = s(r.concept);
    const before = facts.get(label);
    if (!before || s(r.filed_date) >= s(before.filed_date)) facts.set(label, r);
    if (hasFullYear(facts)) for (const earlier of years.keys()) if (earlier < end) years.delete(earlier);
  }
}

export function transformSecYearExplorerRows(
  companies: ReadonlyMap<string, ReadonlyMap<string, CompanyYear['facts']>>,
  multi: Orgs,
  names: ReadonlyMap<string, string> = new Map()
): ExplorerRow[] {
  return [...companies]
    .map(([cik, years]): ExplorerRow => {
      const { end, facts } = newestFullYear(years);
      const issuer = describeIssuer(cik, multi, names);
      const revenue = bestFact(facts, 'revenue');
      const netIncome = bestFact(facts, 'netIncome');
      const assets = bestFact(facts, 'assets');
      const perShare = bestFact(facts, 'perShare');
      const source = netIncome ?? revenue ?? assets ?? perShare;
      const show = (r?: Record<string, unknown>) =>
        r ? formatSecReportedValue(s(r.value_text), s(r.unit), formatUsdCompact) : NOT_AVAILABLE;
      const amount = (r?: Record<string, unknown>) => asOptionalNumber(r?.value_text);
      const url = s(source?.filing_url);
      const form = s(source?.form, 'Filing');
      return {
        id: `sec-year-${cik}`,
        _filterVal: end.slice(0, 4),
        cells: {
          issuer: issuer.name,
          end,
          revenue: show(revenue),
          netIncome: show(netIncome),
          assets: show(assets),
          perShare: show(perShare),
          form,
        },
        cellDestinations: issuer.destinations,
        cellHrefs: url.startsWith('http') ? { form: { url, label: 'Open SEC filing', external: true } } : undefined,
        sortValues: reportedSortValues({
          end,
          revenue: amount(revenue),
          netIncome: amount(netIncome),
          assets: amount(assets),
          perShare: amount(perShare),
        }),
      };
    })
    .sort((a, b) => b.cells.end.localeCompare(a.cells.end) || a.cells.issuer.localeCompare(b.cells.issuer, 'en-US'));
}

/** The legal form that ends a company's name: "Acme Holdings, LLC", "Doe & Sons, Inc.". */
const COMPANY_ENDING =
  /[\s,](?:inc|incorporated|corp|corporation|company|co|ltd|limited|l\.?l\.?c|l\.?l\.?p|l\.?p|p\.?l\.?l\.?c|p\.?c|n\.?a)\.?(?:,? (?:et al\.?|debtors?))?$/i;
/** A person who traded under a company's name is still a person: "Jane Doe dba Doe Plumbing LLC". */
const PERSON_WITH_COMPANY = /\b(?:[adf]\W?[bk]\W?a|dba|aka|fka|fdba|formerly|individually|estate of)\b|\ba\/k\/a|\bd\/b\/a|\band\b(?!\s+(?:sons?|daughters?|company|co|associates|brothers|partners)\b)/i;

/**
 * Most people in bankruptcy court are private, so a case is listed only when its name is plainly
 * a company's. "Acme, Inc. v. Beta LLC" is a lawsuit within somebody's bankruptcy, and neither side
 * need be bankrupt, so those are left out too.
 */
export const isCompanyDebtor = (caseName: string): boolean =>
  !PERSON_WITH_COMPANY.test(caseName) &&
  !/(?:^|\s)vs?\.?\s/i.test(caseName) &&
  COMPANY_ENDING.test(caseName.trim());

export function transformBankruptcyDocketRows(
  raw: Record<string, unknown>[],
  lookup?: Pick<ExplorerEntityLookup, 'resolveCourt' | 'resolveJudge'>
): ExplorerRow[] {
  return raw
    .filter((r) => isCompanyDebtor(s(r.case_name)))
    .sort((a, b) => s(b.date_filed).localeCompare(s(a.date_filed)))
    .map((r, i) => {
      const did = s(r.cl_docket_id);
      const courtId = s(r.court_id);
      const court = courtId ? formatCourtName(courtId) : NOT_REPORTED;
      const judge = normalizeJudgeLookupName(normalizeDisplayName(s(r.assigned_to_str)));
      const cellDestinations: Record<string, CivicDestination> = {};
      if (lookup) {
        const courtDest = lookup.resolveCourt(courtId);
        if (courtDest) cellDestinations.court = courtDest;
        const judgeDest = judge ? lookup.resolveJudge(judge) : undefined;
        if (judgeDest) cellDestinations.judge = judgeDest;
      }
      const row: ExplorerRow = {
        id: `bk-${did || i}`,
        _filterVal: court,
        cells: {
          caseName: normalizeCaseName(s(r.case_name)),
          court,
          docket: s(r.docket_number) || NOT_REPORTED,
          judge: judge || NOT_REPORTED,
          filed: s(r.date_filed).slice(0, 10) || NOT_REPORTED,
          terminated: s(r.date_terminated).slice(0, 10) || 'No end date in archive',
        },
        ...(Object.keys(cellDestinations).length > 0 ? { cellDestinations } : {}),
        cellHrefs: {
          caseName: {
            url: did
              ? `https://www.courtlistener.com/docket/${encodeURIComponent(did)}/`
              : `https://www.courtlistener.com/?q=${encodeURIComponent(s(r.case_name))}`,
            label: 'Inspect bankruptcy docket on CourtListener',
            external: true,
          },
        },
        sortValues: reportedSortValues({
          filed: s(r.date_filed),
          terminated: s(r.date_terminated),
        }),
      };
      // Court codes such as "nysb" are how court staff and researchers name a court.
      return { ...row, _searchBlob: `${buildSearchBlob(row)} ${courtId.toLowerCase()}` };
    });
}

export async function loadCorporateDistressExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = DISTRESS_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'bankruptcy';

  if (activeTab === 'sec') {
    const [filRows, multi, names] = await Promise.all([
      readNewestFilings(ctx.manifest),
      getMultiCatalogData(),
      readSecNames(ctx.manifest),
    ]);
    const rows = transformSecFilingExplorerRows(filRows, multi, names);
    const total = ctx.tableCount('sec_filings');
    return {
      title: 'Company bankruptcies and SEC reports',
      subtitle: `Yearly (10-K), quarterly (10-Q) and major-event (8-K) reports, newest first. ${describeSecCompanies(rows)}`.trim(),
      searchPlaceholder: 'Search issuer name, CIK, or SEC form type (e.g. 10-K, 8-K)…',
      sourceTable: 'sec_filings',
      tabs: DISTRESS_TABS,
      activeTab,
      filterLabel: 'SEC form',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: total,
      scannedRows: filRows.length,
      scopeNote:
        total !== undefined && total > filRows.length
          ? `This list has ${filRows.length.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} reports: the newest ${NEWEST_REPORTS.toLocaleString('en-US')}, and the newest ${NEWEST_PER_FORM.toLocaleString('en-US')} of each form. A company’s own page lists its reports since 2023.`
          : undefined,
      columns: [
        { key: 'issuer', label: 'Company or issuer' },
        { key: 'cik', label: 'SEC CIK', mono: true, officialIdType: 'cik' },
        { key: 'form', label: 'Form', mono: true },
        { key: 'date', label: 'Filed date', mono: true },
        { key: 'accession', label: 'EDGAR filing', mono: true },
      ],
      rows,
    };
  }

  if (activeTab === 'facts') {
    const years: YearsOfCompanies = new Map();
    const columns = ['cik', 'concept', 'value_text', 'unit', 'period_start', 'period_end', 'filed_date', 'form', 'filing_url'];
    const [multi, names] = await Promise.all([
      getMultiCatalogData(),
      readSecNames(ctx.manifest),
      scanReleaseTable(ctx.manifest, 'sec_reported_facts', columns, (rows) => collectNewestYears(years, rows)),
    ]);
    const rows = transformSecYearExplorerRows(years, multi, names);
    return {
      title: 'Company bankruptcies and SEC reports',
      subtitle: `Each company’s newest full year, in dollars, as the company reported it. ${describeSecCompanies(rows)}`.trim(),
      searchPlaceholder: 'Search company…',
      sourceTable: 'sec_reported_facts',
      tabs: DISTRESS_TABS,
      activeTab,
      filterLabel: 'Year',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: rows.length,
      scannedRows: rows.length,
      scopeNote:
        'We do not check these figures. “Not available” means we did not find the figure in the SEC’s data. The company’s report may still have it. Most foreign companies are missing, because they report under other accounting rules or in other currencies.',
      columns: [
        { key: 'issuer', label: 'Company' },
        { key: 'end', label: 'Year ended', mono: true },
        { key: 'revenue', label: 'Revenue', align: 'right', mono: true },
        { key: 'netIncome', label: 'Net income', align: 'right', mono: true },
        { key: 'assets', label: 'Total assets', align: 'right', mono: true },
        { key: 'perShare', label: 'Earnings per share', align: 'right', mono: true },
        { key: 'form', label: 'Report', mono: true },
      ],
      rows,
    };
  }

  const [raw, multi] = await Promise.all([
    readExplorerSliceRows(
      ctx.manifest,
      'courtlistener_bankruptcy_dockets',
      ['cl_docket_id', 'court_id', 'docket_number', 'case_name', 'date_filed', 'date_terminated', 'assigned_to_str', 'dump_date'],
      BANKRUPTCY_ROWS_READ,
      BANKRUPTCY_ROWS_READ
    ),
    getMultiCatalogData(),
  ]);
  const rows = transformBankruptcyDocketRows(raw, getExplorerEntityLookup(multi));
  const total = ctx.tableCount('courtlistener_bankruptcy_dockets');
  const archiveDate = formatUtcShortDate(raw.map((r) => s(r.dump_date)).sort().at(-1));
  return {
    title: 'Company bankruptcies from the archive',
    subtitle: `Federal bankruptcy cases of companies${archiveDate ? `, from a CourtListener archive dated ${archiveDate}` : ''}. Cases of private people are counted above but not listed here.`,
    searchPlaceholder: 'Filter by company, court code (e.g. deb, nysb), or judge…',
    sourceTable: 'courtlistener_bankruptcy_dockets',
    tabs: DISTRESS_TABS,
    activeTab,
    filterLabel: 'Bankruptcy court',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
    sourceTotalRows: total,
    scannedRows: raw.length,
    scopeNote:
      total !== undefined && total > raw.length
        ? `We looked for companies in ${raw.length.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} cases. A company missing here may still have a case.`
        : undefined,
    columns: [
      { key: 'caseName', label: 'Company' },
      { key: 'court', label: 'Court' },
      { key: 'docket', label: 'Docket number', mono: true },
      { key: 'judge', label: 'Judge' },
      { key: 'filed', label: 'Filed', mono: true },
      { key: 'terminated', label: 'Closed', mono: true },
    ],
    rows,
  };
}
