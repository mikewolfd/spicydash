import type { DashboardExplorerTab } from '../../../types/entities.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import { warnEmpty } from '../../logger.ts';
import {
  fmtExplorerUsd,
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import {
  getExplorerEntityLookup,
  type ExplorerEntityLookup,
} from '../explorerEntityLinking.ts';

const HEALTHCARE_TABS: DashboardExplorerTab[] = [
  { id: 'partd', label: 'Medicare Part D (by manufacturer)', sourceTable: 'cms_part_d_drug_spending' },
  { id: 'partd-totals', label: 'Medicare Part D (all manufacturers)', sourceTable: 'cms_part_d_drug_spending' },
  { id: 'medicaid', label: 'Medicaid drugs', sourceTable: 'cms_medicaid_drug_spending' },
  { id: 'partb', label: 'Medicare Part B biologics', sourceTable: 'cms_part_b_drug_spending' },
  { id: 'hospitals', label: 'Hospital cost reports (2010)', sourceTable: 'hospital_cost_reports' },
];

function isAllManufacturerRow(rawMfg: unknown): boolean {
  const cleaned = s(rawMfg).trim();
  return !cleaned || /^overall$/i.test(cleaned);
}

export function transformHospitalCostReportRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw.map((r, i) => {
    const ccn = s(r.ccn);
    const status = s(r.report_status_raw, 'Submitted');
    return {
      id: `hosp-${s(r.report_id) || i}`,
      _filterVal: status,
      cells: {
        ccn: ccn || '—',
        form: s(r.form, 'CMS-2552'),
        cohort: s(r.cohort_year, '2010'),
        period: `${s(r.fiscal_begin).slice(0, 10)} to ${s(r.fiscal_end).slice(0, 10)}`,
        status,
      },
      cellDestinations: ccn
        ? { ccn: { kind: 'archetype', archetype: 'hospital-research', key: ccn } }
        : undefined,
    };
  });
}

export function transformPartBExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => n(r.total_spending_usd) > 0)
    .sort((a, b) => n(b.total_spending_usd) - n(a.total_spending_usd))
    .map((r, i) => {
      const spend = n(r.total_spending_usd);
      const yr = s(r.benefit_year);
      const brand = normalizeDisplayName(s(r.brand_name || r.generic_name));
      return {
        id: `partb-${s(r.hcpcs_code)}-${yr}-${i}`,
        _filterVal: yr || 'Latest',
        cells: {
          brand,
          generic: normalizeDisplayName(s(r.generic_name)) || '—',
          hcpcs: s(r.hcpcs_code) || '—',
          spending: fmtExplorerUsd(spend),
          beneficiaries: n(r.beneficiaries) > 0 ? n(r.beneficiaries).toLocaleString('en-US') : 'Not reported',
          year: yr || '—',
        },
        sortValues: { spending: spend, beneficiaries: n(r.beneficiaries) },
      };
    });
}

export function transformMedicaidDrugExplorerRows(
  raw: Record<string, unknown>[],
  lookup?: Pick<ExplorerEntityLookup, 'resolveCompany'>
): ExplorerRow[] {
  return raw
    .filter((r) => n(r.total_spending_usd) > 0)
    .sort((a, b) => n(b.total_spending_usd) - n(a.total_spending_usd))
    .map((r, i) => {
      const spend = n(r.total_spending_usd);
      const yr = s(r.benefit_year);
      const isOverall = isAllManufacturerRow(r.manufacturer_name);
      const mfg = isOverall
        ? 'All manufacturers combined'
        : normalizeDisplayName(s(r.manufacturer_name));
      const dest: CivicDestination | undefined =
        !isOverall && lookup ? lookup.resolveCompany(mfg) : undefined;
      return {
        id: `medicaid-${i}`,
        _filterVal: yr || 'Latest',
        cells: {
          brand: normalizeDisplayName(s(r.brand_name)),
          generic: normalizeDisplayName(s(r.generic_name)) || '—',
          manufacturer: mfg,
          spending: fmtExplorerUsd(spend),
          claims: n(r.claims).toLocaleString('en-US'),
          year: yr || '—',
        },
        ...(dest ? { cellDestinations: { manufacturer: dest } } : {}),
        sortValues: { spending: spend, claims: n(r.claims) },
      };
    });
}

export function transformPartDExplorerRows(
  raw: Record<string, unknown>[],
  options?: {
    scope?: 'manufacturer' | 'totals' | 'all';
    lookup?: Pick<ExplorerEntityLookup, 'resolveCompany'>;
  }
): ExplorerRow[] {
  const scope = options?.scope ?? 'all';
  const lookup = options?.lookup;
  return raw
    .filter((r) => {
      if (n(r.total_spending_usd) <= 0) return false;
      const isOverall = isAllManufacturerRow(r.manufacturer_name);
      if (scope === 'manufacturer') return !isOverall;
      if (scope === 'totals') return isOverall;
      return true;
    })
    .sort((a, b) => n(b.total_spending_usd) - n(a.total_spending_usd))
    .map((r, i) => {
      const spend = n(r.total_spending_usd);
      const perBene = n(r.spending_per_beneficiary_usd);
      const yr = s(r.benefit_year);
      const isOverall = isAllManufacturerRow(r.manufacturer_name);
      const mfg = isOverall
        ? 'All manufacturers combined'
        : normalizeDisplayName(s(r.manufacturer_name));
      const dest: CivicDestination | undefined =
        !isOverall && lookup ? lookup.resolveCompany(mfg) : undefined;
      return {
        id: `partd-${scope}-${i}`,
        _filterVal: yr || 'Latest',
        cells: {
          brand: normalizeDisplayName(s(r.brand_name)),
          generic: normalizeDisplayName(s(r.generic_name)) || '—',
          manufacturer: mfg,
          spending: fmtExplorerUsd(spend),
          beneficiaries: n(r.beneficiaries) > 0 ? n(r.beneficiaries).toLocaleString('en-US') : 'Not reported',
          perBene: perBene > 0 ? `$${Math.round(perBene).toLocaleString('en-US')}` : '—',
          year: yr || '—',
        },
        ...(dest ? { cellDestinations: { manufacturer: dest } } : {}),
        sortValues: { spending: spend, beneficiaries: n(r.beneficiaries), perBene },
      };
    });
}

export async function loadHealthcareExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = HEALTHCARE_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'partd';

  if (activeTab === 'hospitals') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'hospital_cost_reports',
      ['report_id', 'ccn', 'form', 'cohort_year', 'report_status_raw', 'fiscal_begin', 'fiscal_end', 'period_days'],
      2400,
      2500
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformHospitalCostReportRows(raw);
    return {
      title: 'Explore Medicare and Medicaid drug spending and hospital reports',
      subtitle: 'CMS HCRIS hospital cost report filings (note: available archive reflects the 2010 reporting cohort).',
      searchPlaceholder: 'Search CMS Certification Number (CCN) or status…',
      sourceTable: 'hospital_cost_reports',
      tabs: HEALTHCARE_TABS,
      activeTab,
      filterLabel: 'Report status',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('hospital_cost_reports'),
      scannedRows: raw.length,
      scopeNote: 'Historical cohort note: CMS hospital cost report extract currently covers FY 2010 reports.',
      columns: [
        { key: 'ccn', label: 'Hospital CCN', mono: true },
        { key: 'form', label: 'CMS form', mono: true },
        { key: 'cohort', label: 'Cohort year', mono: true },
        { key: 'period', label: 'Fiscal period', mono: true },
        { key: 'status', label: 'Status' },
      ],
      rows,
    };
  }

  if (activeTab === 'partb') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'cms_part_b_drug_spending',
      ['hcpcs_code', 'brand_name', 'generic_name', 'benefit_year', 'total_spending_usd', 'beneficiaries', 'spending_per_beneficiary_usd'],
      850,
      1000
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformPartBExplorerRows(raw);
    return {
      title: 'Explore Medicare and Medicaid drug spending and hospital reports',
      subtitle: 'Physician-administered biologics and clinic drugs billed under Medicare Part B.',
      searchPlaceholder: 'Search drug name, generic name, or HCPCS code (e.g. Keytruda, Eylea)…',
      sourceTable: 'cms_part_b_drug_spending',
      tabs: HEALTHCARE_TABS,
      activeTab,
      filterLabel: 'Benefit year',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('cms_part_b_drug_spending'),
      scannedRows: raw.length,
      columns: [
        { key: 'brand', label: 'Brand name' },
        { key: 'generic', label: 'Generic name' },
        { key: 'hcpcs', label: 'HCPCS', mono: true },
        { key: 'spending', label: 'Total spending', align: 'right', mono: true },
        { key: 'beneficiaries', label: 'Beneficiaries', align: 'right', mono: true },
        { key: 'year', label: 'Year', align: 'right', mono: true },
      ],
      rows,
    };
  }

  if (activeTab === 'medicaid') {
    const [raw, multi] = await Promise.all([
      readExplorerSliceRows(
        ctx.manifest,
        'cms_medicaid_drug_spending',
        ['brand_name', 'generic_name', 'manufacturer_name', 'benefit_year', 'total_spending_usd', 'claims'],
        2500,
        4000
      ).catch(warnEmpty('dashboardExplorer', 'slice')),
      getMultiCatalogData(),
    ]);
    const rows = transformMedicaidDrugExplorerRows(raw, getExplorerEntityLookup(multi));
    return {
      title: 'Explore Medicare and Medicaid drug spending and hospital reports',
      subtitle: 'Gross Medicaid prescription drug spending before statutory rebates.',
      searchPlaceholder: 'Search drug brand, generic, or manufacturer (e.g. Humira, Biktarvy)…',
      sourceTable: 'cms_medicaid_drug_spending',
      tabs: HEALTHCARE_TABS,
      activeTab,
      filterLabel: 'Benefit year',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('cms_medicaid_drug_spending'),
      scannedRows: raw.length,
      columns: [
        { key: 'brand', label: 'Brand name' },
        { key: 'generic', label: 'Generic name' },
        { key: 'manufacturer', label: 'Manufacturer' },
        { key: 'spending', label: 'Gross spending', align: 'right', mono: true },
        { key: 'claims', label: 'Claims', align: 'right', mono: true },
        { key: 'year', label: 'Year', align: 'right', mono: true },
      ],
      rows,
    };
  }

  const [raw, multi] = await Promise.all([
    readExplorerSliceRows(
      ctx.manifest,
      'cms_part_d_drug_spending',
      ['brand_name', 'generic_name', 'manufacturer_name', 'benefit_year', 'total_spending_usd', 'beneficiaries', 'spending_per_beneficiary_usd'],
      2500,
      4000
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
    getMultiCatalogData(),
  ]);
  const isTotals = activeTab === 'partd-totals';
  const rows = transformPartDExplorerRows(raw, {
    scope: isTotals ? 'totals' : 'manufacturer',
    lookup: getExplorerEntityLookup(multi),
  });
  return {
    title: 'Explore Medicare and Medicaid drug spending and hospital reports',
    subtitle: isTotals
      ? 'All-manufacturer combined Medicare Part D totals for each brand drug. Switch to “Medicare Part D (by manufacturer)” for company-level rows.'
      : 'Gross Medicare Part D spending broken out by manufacturer before rebates. Switch to “Medicare Part D (all manufacturers)” for combined drug totals.',
    searchPlaceholder: isTotals
      ? 'Search drug name or generic (e.g. Eliquis, Ozempic, Jardiance)…'
      : 'Search drug name or manufacturer (e.g. Eliquis, Ozempic, Eli Lilly, Pfizer)…',
    sourceTable: 'cms_part_d_drug_spending',
    tabs: HEALTHCARE_TABS,
    activeTab,
    filterLabel: 'Benefit year',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: rows.length,
    scannedRows: raw.length,
    columns: [
      { key: 'brand', label: 'Brand name' },
      { key: 'generic', label: 'Generic' },
      { key: 'manufacturer', label: isTotals ? 'Scope' : 'Manufacturer' },
      { key: 'spending', label: 'Total spending', align: 'right', mono: true },
      { key: 'beneficiaries', label: 'Beneficiaries', align: 'right', mono: true },
      { key: 'perBene', label: 'Per patient', align: 'right', mono: true },
      { key: 'year', label: 'Year', align: 'right', mono: true },
    ],
    rows,
  };
}
