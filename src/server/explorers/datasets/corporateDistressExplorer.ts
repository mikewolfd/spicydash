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
import { NOT_REPORTED } from '../../reportedText.ts';

/** Few cases are of companies, so many are read to list some hundreds. */
const BANKRUPTCY_ROWS_READ = 40_000;

const DISTRESS_TABS: DashboardExplorerTab[] = [
  { id: 'bankruptcy', label: 'Company bankruptcies', sourceTable: 'courtlistener_bankruptcy_dockets' },
  { id: 'sec', label: 'SEC corporate filings', sourceTable: 'sec_filings' },
  { id: 'facts', label: 'SEC financial facts', sourceTable: 'sec_reported_facts' },
];

/** Names the companies the SEC rows cover, because the loaded filings are not market-wide. */
export function describeSecCompanies(rows: ExplorerRow[]): string {
  const companies = [...new Set(rows.map((r) => r.cells.issuer))].sort();
  if (companies.length === 0) return '';
  return companies.length > 5
    ? `Covers ${companies.length.toLocaleString('en-US')} companies.`
    : `Covers only ${new Intl.ListFormat('en-US').format(companies).replace(/\.$/, '')}.`;
}

export function transformSecFilingExplorerRows(
  filRows: Record<string, unknown>[],
  multi: Pick<ExplorerMultiCatalogData, 'orgIdByExternalId' | 'orgMetaById'>
): ExplorerRow[] {
  return filRows
    .sort((a, b) => s(b.filing_date).localeCompare(s(a.filing_date)))
    .map((r, i) => {
      const rawCik = s(r.cik).replace(/^0+/, '');
      const padCik = rawCik.padStart(10, '0');
      const orgId = multi.orgIdByExternalId.get(`cik:${padCik}`);
      const org = orgId ? multi.orgMetaById.get(orgId) : undefined;
      const form = s(r.form, 'Filing');
      const url = s(r.primary_document_url || r.filing_url);
      return {
        id: `sec-f-${s(r.accession) || i}`,
        _filterVal: form,
        cells: {
          issuer: org ? normalizeDisplayName(org.canonicalName) : `Company name not listed (CIK ${padCik})`,
          cik: padCik,
          form,
          date: s(r.filing_date).slice(0, 10) || NOT_REPORTED,
          accession: s(r.accession) || NOT_REPORTED,
        },
        cellDestinations: org
          ? { issuer: { kind: 'archetype', archetype: 'corporate-family', key: org.orgId } }
          : undefined,
        cellHrefs: url.startsWith('http')
          ? { accession: { url, label: 'Open filing on SEC EDGAR', external: true } }
          : undefined,
        sortValues: reportedSortValues({ date: s(r.filing_date) }),
      };
    });
}

export function transformSecFactExplorerRows(
  factRows: Record<string, unknown>[],
  multi: Pick<ExplorerMultiCatalogData, 'orgIdByExternalId' | 'orgMetaById'>
): ExplorerRow[] {
  return factRows.map((r, i) => {
    const padCik = s(r.cik).replace(/^0+/, '').padStart(10, '0');
    const orgId = multi.orgIdByExternalId.get(`cik:${padCik}`);
    const org = orgId ? multi.orgMetaById.get(orgId) : undefined;
    const url = s(r.filing_url);
    const form = s(r.form, 'Filing');
    return {
      id: `sec-fact-${i}`,
      _filterVal: form,
      cells: {
        issuer: org ? normalizeDisplayName(org.canonicalName) : `Company name not listed (CIK ${padCik})`,
        metric: s(r.label || r.concept, NOT_REPORTED),
        value: s(r.value_text)
          ? formatSecReportedValue(s(r.value_text), s(r.unit), formatUsdCompact)
          : NOT_REPORTED,
        year: s(r.fiscal_year) || NOT_REPORTED,
        form,
      },
      cellDestinations: org
        ? { issuer: { kind: 'archetype', archetype: 'corporate-family', key: org.orgId } }
        : undefined,
      cellHrefs: url.startsWith('http')
        ? { form: { url, label: 'Open SEC filing', external: true } }
        : undefined,
      sortValues: reportedSortValues({
        value: asOptionalNumber(r.value_text),
        year: asOptionalNumber(r.fiscal_year),
      }),
    };
  });
}

/** The legal form that ends a company's name: "Acme Holdings, LLC", "Doe & Sons, Inc.". */
const COMPANY_ENDING =
  /[\s,](?:inc|incorporated|corp|corporation|company|co|ltd|limited|l\.?l\.?c|l\.?l\.?p|l\.?p|p\.?l\.?l\.?c|p\.?c|n\.?a)\.?(?:,? (?:et al\.?|debtors?))?$/i;
/** A person who traded under a company's name is still a person: "Jane Doe dba Doe Plumbing LLC". */
const PERSON_WITH_COMPANY = /\b(?:[adf]\W?[bk]\W?a|dba|aka|fka|fdba|formerly|individually|estate of)\b|\ba\/k\/a|\bd\/b\/a|\band\b(?!\s+(?:sons?|daughters?|company|co|associates|brothers|partners)\b)/i;

/**
 * Most people in bankruptcy court are private, so a case is listed only when its name is plainly
 * a company's. In "Jane Doe v. Acme, Inc." every side has to be one.
 */
export const isCompanyDebtor = (caseName: string): boolean =>
  !PERSON_WITH_COMPANY.test(caseName) &&
  caseName.split(/(?:^|\s+)vs?\.?\s+/i).every((side) => COMPANY_ENDING.test(side.trim()));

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
    const [filRows, multi] = await Promise.all([
      readExplorerSliceRows(
        ctx.manifest,
        'sec_filings',
        ['cik', 'accession', 'form', 'filing_date', 'filing_url', 'primary_document_url'],
        600,
        1000
      ),
      getMultiCatalogData(),
    ]);
    const rows = transformSecFilingExplorerRows(filRows, multi);
    return {
      title: 'Company bankruptcies and SEC reports',
      subtitle: `SEC filings such as annual (10-K) and quarterly (10-Q) reports. ${describeSecCompanies(rows)}`.trim(),
      searchPlaceholder: 'Search issuer name, CIK, or SEC form type (e.g. 10-K, 8-K)…',
      sourceTable: 'sec_filings',
      tabs: DISTRESS_TABS,
      activeTab,
      filterLabel: 'SEC form',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('sec_filings'),
      scannedRows: filRows.length,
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
    const [factRows, multi] = await Promise.all([
      readExplorerSliceRows(
        ctx.manifest,
        'sec_reported_facts',
        ['cik', 'label', 'concept', 'value_text', 'unit', 'fiscal_year', 'form', 'filing_url'],
        200,
        500
      ),
      getMultiCatalogData(),
    ]);
    const rows = transformSecFactExplorerRows(factRows, multi);
    return {
      title: 'Company bankruptcies and SEC reports',
      subtitle: `Figures that companies reported in their SEC filings. ${describeSecCompanies(rows)}`.trim(),
      searchPlaceholder: 'Search issuer, financial metric, or form…',
      sourceTable: 'sec_reported_facts',
      tabs: DISTRESS_TABS,
      activeTab,
      filterLabel: 'Form',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('sec_reported_facts'),
      scannedRows: factRows.length,
      columns: [
        { key: 'issuer', label: 'Issuer' },
        { key: 'metric', label: 'Reported metric' },
        { key: 'value', label: 'Value', align: 'right', mono: true },
        { key: 'year', label: 'Fiscal year', mono: true },
        { key: 'form', label: 'Form', mono: true },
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
