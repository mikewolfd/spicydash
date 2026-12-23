import type { DashboardExplorerTab } from '../../../types/entities.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import { asNumber as n, asOptionalNumber, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  readExplorerSliceRows,
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { transformHospitalCostReportRows } from './hospitalCostReports.ts';
import {
  getExplorerEntityLookup,
  type ExplorerEntityLookup,
} from '../explorerEntityLinking.ts';
import { NOT_REPORTED, fmtReportedCount, fmtReportedUsd } from '../../reportedText.ts';

const HEALTHCARE_TABS: DashboardExplorerTab[] = [
  { id: 'partd', label: 'Medicare Part D (by manufacturer)', sourceTable: 'cms_part_d_drug_spending' },
  { id: 'partd-totals', label: 'Medicare Part D (all manufacturers)', sourceTable: 'cms_part_d_drug_spending' },
  { id: 'medicaid', label: 'Medicaid drugs (by manufacturer)', sourceTable: 'cms_medicaid_drug_spending' },
  { id: 'medicaid-totals', label: 'Medicaid drugs (all manufacturers)', sourceTable: 'cms_medicaid_drug_spending' },
  { id: 'partb', label: 'Medicare Part B drugs', sourceTable: 'cms_part_b_drug_spending' },
  { id: 'hospitals', label: 'Hospital cost reports', sourceTable: 'hospital_cost_reports' },
];

function isAllManufacturerRow(rawMfg: unknown): boolean {
  return /^overall$/i.test(s(rawMfg));
}

interface DrugRowOptions {
  scope?: 'manufacturer' | 'totals' | 'all';
  lookup?: Pick<ExplorerEntityLookup, 'resolveCompany'>;
}

/**
 * Rows with spending, highest first. CMS lists each drug once for each manufacturer and once for
 * all of them together, so a list that holds both counts every dollar twice.
 */
function drugRowsInScope(
  raw: Record<string, unknown>[],
  scope: DrugRowOptions['scope']
): Record<string, unknown>[] {
  return raw
    .filter(
      (r) =>
        n(r.total_spending_usd) > 0 &&
        (scope === 'all' || isAllManufacturerRow(r.manufacturer_name) === (scope === 'totals'))
    )
    .sort((a, b) => n(b.total_spending_usd) - n(a.total_spending_usd));
}

/** CMS withholds small patient counts, so an empty count is unknown, and spending never comes with zero patients. */
function reportedPatients(value: unknown): number | null {
  const count = asOptionalNumber(value);
  return count !== null && count > 0 ? count : null;
}

export function transformPartBExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => n(r.total_spending_usd) > 0)
    .sort((a, b) => n(b.total_spending_usd) - n(a.total_spending_usd))
    .map((r, i) => {
      const spend = n(r.total_spending_usd);
      const patients = reportedPatients(r.beneficiaries);
      const yr = s(r.benefit_year);
      const brand = normalizeDisplayName(s(r.brand_name || r.generic_name));
      return {
        id: `partb-${s(r.hcpcs_code)}-${yr}-${i}`,
        _filterVal: yr || NOT_REPORTED,
        cells: {
          brand,
          generic: normalizeDisplayName(s(r.generic_name)) || NOT_REPORTED,
          hcpcs: s(r.hcpcs_code) || NOT_REPORTED,
          spending: fmtReportedUsd(spend),
          beneficiaries: fmtReportedCount(patients),
          year: yr || NOT_REPORTED,
        },
        sortValues: reportedSortValues({ spending: spend, beneficiaries: patients, year: asOptionalNumber(yr) }),
      };
    });
}

export function transformMedicaidDrugExplorerRows(
  raw: Record<string, unknown>[],
  { scope = 'all', lookup }: DrugRowOptions = {}
): ExplorerRow[] {
  return drugRowsInScope(raw, scope)
    .map((r, i) => {
      const spend = n(r.total_spending_usd);
      const yr = s(r.benefit_year);
      const isOverall = isAllManufacturerRow(r.manufacturer_name);
      const mfg = isOverall
        ? 'All manufacturers combined'
        : normalizeDisplayName(s(r.manufacturer_name)) || NOT_REPORTED;
      const dest: CivicDestination | undefined =
        !isOverall && lookup ? lookup.resolveCompany(mfg) : undefined;
      return {
        id: `medicaid-${scope}-${i}`,
        _filterVal: yr || NOT_REPORTED,
        cells: {
          brand: normalizeDisplayName(s(r.brand_name)),
          generic: normalizeDisplayName(s(r.generic_name)) || NOT_REPORTED,
          manufacturer: mfg,
          spending: fmtReportedUsd(spend),
          claims: fmtReportedCount(r.claims),
          year: yr || NOT_REPORTED,
        },
        ...(dest ? { cellDestinations: { manufacturer: dest } } : {}),
        sortValues: reportedSortValues({
          spending: spend,
          claims: asOptionalNumber(r.claims),
          year: asOptionalNumber(yr),
        }),
      };
    });
}

export function transformPartDExplorerRows(
  raw: Record<string, unknown>[],
  { scope = 'all', lookup }: DrugRowOptions = {}
): ExplorerRow[] {
  return drugRowsInScope(raw, scope)
    .map((r, i) => {
      const spend = n(r.total_spending_usd);
      const patients = reportedPatients(r.beneficiaries);
      const perPatient = asOptionalNumber(r.spending_per_beneficiary_usd);
      const yr = s(r.benefit_year);
      const isOverall = isAllManufacturerRow(r.manufacturer_name);
      const mfg = isOverall
        ? 'All manufacturers combined'
        : normalizeDisplayName(s(r.manufacturer_name)) || NOT_REPORTED;
      const dest: CivicDestination | undefined =
        !isOverall && lookup ? lookup.resolveCompany(mfg) : undefined;
      return {
        id: `partd-${scope}-${i}`,
        _filterVal: yr || NOT_REPORTED,
        cells: {
          brand: normalizeDisplayName(s(r.brand_name)),
          generic: normalizeDisplayName(s(r.generic_name)) || NOT_REPORTED,
          manufacturer: mfg,
          spending: fmtReportedUsd(spend),
          beneficiaries: fmtReportedCount(patients),
          perBene:
            perPatient === null ? NOT_REPORTED : `$${Math.round(perPatient).toLocaleString('en-US')}`,
          year: yr || NOT_REPORTED,
        },
        ...(dest ? { cellDestinations: { manufacturer: dest } } : {}),
        sortValues: reportedSortValues({
          spending: spend,
          beneficiaries: patients,
          perBene: perPatient,
          year: asOptionalNumber(yr),
        }),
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
    const [reports, measures] = await Promise.all([
      readExplorerSliceRows(
        ctx.manifest,
        'hospital_cost_reports',
        ['report_id', 'ccn', 'cohort_year', 'report_status_raw', 'fiscal_begin', 'fiscal_end'],
        2400,
        2500
      ),
      readExplorerSliceRows(
        ctx.manifest,
        'hospital_cost_report_measures',
        ['report_id', 'measure', 'value'],
        10_000,
        10_000,
        { requireComplete: true }
      ),
    ]);
    const rows = transformHospitalCostReportRows(reports, measures);
    const years = [...new Set(reports.map((r) => s(r.cohort_year)).filter(Boolean))].sort();
    return {
      title: 'Explore Medicare and Medicaid drug spending and hospital reports',
      subtitle: `What hospitals told Medicare they cost to run${years.length ? ` for reporting year ${years.join(', ')}` : ''}, highest total cost first.`,
      searchPlaceholder: 'Search by state or Medicare hospital number (CCN)…',
      sourceTable: 'hospital_cost_reports',
      tabs: HEALTHCARE_TABS,
      activeTab,
      filterLabel: 'State',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 60),
      sourceTotalRows: ctx.tableCount('hospital_cost_reports'),
      scannedRows: reports.length,
      scopeNote: 'The source lists hospitals by Medicare number (CCN) and gives no names.',
      columns: [
        { key: 'ccn', label: 'Medicare hospital number', mono: true },
        { key: 'state', label: 'State' },
        { key: 'costs', label: 'Total costs', align: 'right', mono: true },
        { key: 'revenue', label: 'Net patient revenue', align: 'right', mono: true },
        { key: 'beds', label: 'Beds', align: 'right', mono: true },
        { key: 'period', label: 'Fiscal period', mono: true },
        { key: 'status', label: 'Report status' },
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
    );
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

  const isTotals = activeTab.endsWith('-totals');
  if (activeTab.startsWith('medicaid')) {
    const [raw, multi] = await Promise.all([
      readExplorerSliceRows(
        ctx.manifest,
        'cms_medicaid_drug_spending',
        ['brand_name', 'generic_name', 'manufacturer_name', 'benefit_year', 'total_spending_usd', 'claims'],
        2500,
        4000
      ),
      getMultiCatalogData(),
    ]);
    const rows = transformMedicaidDrugExplorerRows(raw, {
      scope: isTotals ? 'totals' : 'manufacturer',
      lookup: getExplorerEntityLookup(multi),
    });
    return {
      title: 'Explore Medicare and Medicaid drug spending and hospital reports',
      subtitle: isTotals
        ? 'Gross Medicaid spending on each drug, all manufacturers together, before rebates. Switch to “Medicaid drugs (by manufacturer)” for company-level rows.'
        : 'Gross Medicaid spending on each drug by manufacturer, before rebates. Switch to “Medicaid drugs (all manufacturers)” for combined drug totals.',
      searchPlaceholder: isTotals
        ? 'Search drug brand or generic name (e.g. Humira, Biktarvy)…'
        : 'Search drug brand, generic, or manufacturer (e.g. Humira, Biktarvy)…',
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
        { key: 'manufacturer', label: isTotals ? 'Scope' : 'Manufacturer' },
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
    ),
    getMultiCatalogData(),
  ]);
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
    sourceTotalRows: ctx.tableCount('cms_part_d_drug_spending'),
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
