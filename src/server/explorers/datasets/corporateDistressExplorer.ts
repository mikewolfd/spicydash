import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeCaseName,
  normalizeDisplayName,
  normalizeJudgeLookupName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCourtName,
} from '../../../utils/civicLabelFormatters.ts';
import {
  formatSecReportedValue,
} from '../../../utils/civicLabelFormatters.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { warnEmpty } from '../../logger.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  readExplorerSliceRows,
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

const DISTRESS_TABS: DashboardExplorerTab[] = [
  { id: 'bankruptcy', label: 'Named bankruptcy dockets (2022 snapshot)', sourceTable: 'courtlistener_bankruptcy_dockets' },
  { id: 'sec', label: 'SEC corporate filings', sourceTable: 'sec_filings' },
  { id: 'facts', label: 'SEC financial facts', sourceTable: 'sec_reported_facts' },
];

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
          issuer: org ? normalizeDisplayName(org.canonicalName) : `SEC issuer CIK ${padCik}`,
          cik: padCik,
          form,
          date: s(r.filing_date).slice(0, 10) || '—',
          accession: s(r.accession) || '—',
        },
        cellDestinations: org
          ? { issuer: { kind: 'archetype', archetype: 'corporate-family', key: org.orgId } }
          : undefined,
        cellHrefs: url.startsWith('http')
          ? { accession: { url, label: 'Open filing on SEC EDGAR', external: true } }
          : undefined,
        sortValues: { date: s(r.filing_date) },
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
        issuer: org ? normalizeDisplayName(org.canonicalName) : `CIK ${padCik}`,
        metric: s(r.label || r.concept),
        value: formatSecReportedValue(s(r.value_text), s(r.unit), formatUsdCompact),
        year: s(r.fiscal_year) || '—',
        form,
      },
      cellDestinations: org
        ? { issuer: { kind: 'archetype', archetype: 'corporate-family', key: org.orgId } }
        : undefined,
      cellHrefs: url.startsWith('http')
        ? { form: { url, label: 'Open SEC filing', external: true } }
        : undefined,
    };
  });
}

export function transformBankruptcyDocketRows(
  raw: Record<string, unknown>[],
  lookup?: Pick<ExplorerEntityLookup, 'resolveCourt' | 'resolveJudge'>
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.case_name))
    .sort((a, b) => s(b.date_filed).localeCompare(s(a.date_filed)))
    .map((r, i) => {
      const did = s(r.cl_docket_id);
      const rawCourt = s(r.court_id, 'Bankruptcy Court');
      const court = formatCourtName(rawCourt);
      const judge = normalizeJudgeLookupName(normalizeDisplayName(s(r.assigned_to_str))) || '—';
      const cellDestinations: Record<string, CivicDestination> = {};
      if (lookup) {
        const courtDest = lookup.resolveCourt(court) ?? lookup.resolveCourt(rawCourt);
        if (courtDest) cellDestinations.court = courtDest;
        if (judge !== '—') {
          const judgeDest = lookup.resolveJudge(judge);
          if (judgeDest) cellDestinations.judge = judgeDest;
        }
      }
      return {
        id: `bk-${did || i}`,
        _filterVal: court,
        cells: {
          caseName: normalizeCaseName(s(r.case_name)),
          court,
          docket: s(r.docket_number) || '—',
          judge,
          filed: s(r.date_filed).slice(0, 10) || '—',
          terminated: s(r.date_terminated).slice(0, 10) || 'Open or unlisted',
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
        sortValues: { filed: s(r.date_filed) },
      };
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
      ).catch(warnEmpty('dashboardExplorer', 'slice')),
      getMultiCatalogData(),
    ]);
    const rows = transformSecFilingExplorerRows(filRows, multi);
    return {
      title: 'Explore bankruptcy filings and SEC corporate reports',
      subtitle: 'Live SEC EDGAR filings (10-K, 10-Q, 8-K, Form 4) linked to parent company profiles.',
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
      ).catch(warnEmpty('dashboardExplorer', 'slice')),
      getMultiCatalogData(),
    ]);
    const rows = transformSecFactExplorerRows(factRows, multi);
    return {
      title: 'Explore bankruptcy filings and SEC corporate reports',
      subtitle: 'Structured XBRL financial facts reported in SEC filings.',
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
      ['cl_docket_id', 'court_id', 'docket_number', 'case_name', 'date_filed', 'date_terminated', 'assigned_to_str'],
      2000,
      3000
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
    getMultiCatalogData(),
  ]);
  const rows = transformBankruptcyDocketRows(raw, getExplorerEntityLookup(multi));
  return {
    title: 'Explore bankruptcy filings and SEC corporate reports',
    subtitle: 'Named federal bankruptcy dockets from the CourtListener archive snapshot alongside live SEC EDGAR filings.',
    searchPlaceholder: 'Search debtor or case name, court code (e.g. deb, nysb), or judge…',
    sourceTable: 'courtlistener_bankruptcy_dockets',
    tabs: DISTRESS_TABS,
    activeTab,
    filterLabel: 'Bankruptcy court',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
    sourceTotalRows: ctx.tableCount('courtlistener_bankruptcy_dockets'),
    scannedRows: raw.length,
    scopeNote: 'Archive note: CourtListener bulk bankruptcy dockets are a historical archive snapshot (through 2022); switch to the SEC tabs for current corporate filings.',
    columns: [
      { key: 'caseName', label: 'Debtor or case name' },
      { key: 'court', label: 'Court' },
      { key: 'docket', label: 'Docket number', mono: true },
      { key: 'judge', label: 'Judge' },
      { key: 'filed', label: 'Filed', mono: true },
      { key: 'terminated', label: 'Terminated', mono: true },
    ],
    rows,
  };
}
