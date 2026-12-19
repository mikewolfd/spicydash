import type {
  DashboardExploreResponse,
  DashboardExplorerFilterOption,
  DashboardExplorerTab,
  DataTableColumn,
  DataTableRow,
  EntityArchetypeId,
} from '../types/civic.ts';
import {
  asNumber as n,
  asString as s,
  formatBillCode as fmtBillCode,
} from '../utils/civicPrimitives.ts';
import { getLiveManifest } from './manifestService.ts';
import { logDegradedRead, warnEmpty, warnNull } from './logger.ts';
import { TtlCache } from './ttlCache.ts';
import { readBoundedParquetSlice as _readBoundedParquetSlice } from './extendedLiveInsights.ts';
import {
  getMultiCatalogData,
  queryConflictTriangles,
  queryLifecycleTimeline,
  queryLivingLawLineage,
  queryAtlasBridge,
} from './multiCatalogGraphService.ts';
import { formatUsdCompact, formatRelationshipLabel, formatLifecycleEventKind } from '../utils/formatters.ts';
import {
  buildCsvDocument,
  cleanRoleDetail,
  formatAdministrationTag,
  formatBillVersionCode,
  formatCleanDateToken,
  formatCourtName,
  formatFecMatterType,
  formatInvertedDepartmentName,
  formatNatureOfSuit,
  formatSecReportedValue,
  formatStockAction,
  normalizeCaseName,
  normalizeDisplayName,
  normalizeHearingTitle,
  normalizeJudgeLookupName,
} from '../utils/displayNormalization.ts';

import { formatBillIdLabel, formatCongressFilter, formatCongressSession } from './topics.ts';
import { composeCongressBillUrl } from '../utils/officialUrlComposer.ts';

async function readBoundedParquetSlice(
  manifest: Parameters<typeof _readBoundedParquetSlice>[0],
  tableName: string,
  columns: string[],
  maxRows = 1500,
  hardCap = 1500,
  options?: { fromHead?: boolean }
): Promise<Record<string, unknown>[]> {
  const res = await _readBoundedParquetSlice(manifest, tableName, columns, maxRows, hardCap, options);
  return res.rows;
}

export interface DashboardExploreParams {
  insightId: string;
  query?: string;
  filter?: string;
  tab?: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

type ExplorerRow = DataTableRow & { _filterVal?: string; _searchBlob?: string };

interface ExplorerDataset {
  title: string;
  subtitle: string;
  searchPlaceholder: string;
  sourceTable: string;
  tabs?: DashboardExplorerTab[];
  activeTab: string;
  filterLabel?: string;
  filterOptions?: DashboardExplorerFilterOption[];
  sourceTotalRows?: number;
  scannedRows?: number;
  scopeNote?: string;
  columns: DataTableColumn[];
  rows: ExplorerRow[];
}

const DATASET_CACHE = new TtlCache<ExplorerDataset>({
  ttlMs: 10 * 60 * 1000,
  maxEntries: 64,
});
const collator = new Intl.Collator('en-US', { numeric: true, sensitivity: 'base' });

function fmtUsd(v: number): string {
  if (!Number.isFinite(v) || v === 0) return '—';
  return formatUsdCompact(v);
}

function topFilterOptions(
  values: string[],
  limit = 18
): DashboardExplorerFilterOption[] {
  const counts = new Map<string, number>();
  for (const raw of values) {
    const val = raw.trim();
    if (!val || val === '—') continue;
    counts.set(val, (counts.get(val) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([value, count]) => ({ value, label: `${value} (${count})`, count }));
}

function buildSearchBlob(row: DataTableRow): string {
  return [
    ...Object.values(row.cells),
    ...Object.values(row.cellSubtext ?? {}),
  ]
    .join(' ')
    .toLowerCase();
}

async function loadExplorerDataset(
  insightId: string,
  requestedTab?: string
): Promise<ExplorerDataset> {
  const cacheKey = `${insightId}::${requestedTab || 'default'}`;
  const cached = DATASET_CACHE.get(cacheKey);
  if (cached) {
    return cached;
  }

  const manifest = await getLiveManifest();
  const tableCount = (name: string) => manifest.tableRowCounts[name];

  let dataset: ExplorerDataset;

  switch (insightId) {
    // ------------------------------------------------------------------
    // 1. FISCAL
    // ------------------------------------------------------------------
    case 'insight-budget': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'estimates', label: 'CBO Cost Estimates', sourceTable: 'cbo_cost_estimates' },
        { id: 'history', label: 'Historical Budget (1962–Present)', sourceTable: 'cbo_eval_actuals' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'estimates';

      if (activeTab === 'history') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'cbo_eval_actuals',
          ['component', 'category', 'subcategory', 'fiscal_year', 'actual_value_billions', 'gdp_billions'],
          1000,
          1200
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const byYear = new Map<
          number,
          { outlays: number; revenues: number; deficit: number; debt: number; gdp: number }
        >();
        for (const r of raw) {
          const yr = Math.round(n(r.fiscal_year));
          if (yr < 1950) continue;
          const cat = s(r.category).toLowerCase();
          const sub = s(r.subcategory).toLowerCase();
          const comp = s(r.component).toLowerCase();
          if (cat !== 'total' || (sub && sub !== 'total')) continue;
          const cur = byYear.get(yr) ?? { outlays: 0, revenues: 0, deficit: 0, debt: 0, gdp: 0 };
          const val = n(r.actual_value_billions);
          const gdp = n(r.gdp_billions);
          if (gdp > 0) cur.gdp = gdp;
          if (comp.includes('outlay')) cur.outlays = val;
          else if (comp.includes('revenue')) cur.revenues = val;
          else if (comp.includes('deficit') || comp.includes('surplus')) cur.deficit = val;
          else if (comp.includes('debt')) cur.debt = val;
          byYear.set(yr, cur);
        }
        const rows: ExplorerRow[] = Array.from(byYear.entries())
          .sort((a, b) => b[0] - a[0])
          .map(([yr, d], i) => {
            const def = d.deficit || (d.revenues && d.outlays ? d.revenues - d.outlays : 0);
            const decade = `${Math.floor(yr / 10) * 10}s`;
            return {
              id: `cbo-yr-${yr}-${i}`,
              _filterVal: decade,
              cells: {
                year: `FY ${yr}`,
                outlays: d.outlays ? `$${d.outlays.toLocaleString('en-US', { maximumFractionDigits: 1 })}B` : '—',
                revenues: d.revenues ? `$${d.revenues.toLocaleString('en-US', { maximumFractionDigits: 1 })}B` : '—',
                deficit: def ? `${def < 0 ? '-' : '+'}$${Math.abs(def).toLocaleString('en-US', { maximumFractionDigits: 1 })}B` : '—',
                debt: d.debt ? `$${d.debt.toLocaleString('en-US', { maximumFractionDigits: 1 })}B` : '—',
                gdp: d.gdp ? `$${d.gdp.toLocaleString('en-US', { maximumFractionDigits: 0 })}B` : '—',
              },
              sortValues: { year: yr, outlays: d.outlays, revenues: d.revenues, deficit: def, debt: d.debt, gdp: d.gdp },
            };
          });
        dataset = {
          title: 'Explore Federal Budget History & CBO Cost Estimates',
          subtitle: 'CBO historical federal outlays, revenues, deficits, debt held by the public, and nominal GDP (in billions of dollars).',
          searchPlaceholder: 'Search by fiscal year (e.g. 2024, 1999, 2009)...',
          sourceTable: 'cbo_eval_actuals',
          tabs,
          activeTab,
          filterLabel: 'Decade',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('cbo_eval_actuals'),
          scannedRows: raw.length,
          columns: [
            { key: 'year', label: 'Fiscal Year', mono: true },
            { key: 'outlays', label: 'Total Outlays', align: 'right', mono: true },
            { key: 'revenues', label: 'Total Revenues', align: 'right', mono: true },
            { key: 'deficit', label: 'Surplus / Deficit', align: 'right', mono: true },
            { key: 'debt', label: 'Public Debt', align: 'right', mono: true },
            { key: 'gdp', label: 'Nominal GDP', align: 'right', mono: true },
          ],
          rows,
        };
      } else {
        const raw = await readBoundedParquetSlice(
          manifest,
          'cbo_cost_estimates',
          ['bill_id', 'congress', 'bill_type', 'bill_number', 'publication_id', 'pub_date', 'title', 'description'],
          1500,
          2500
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .filter((r) => s(r.title))
          .sort((a, b) => s(b.pub_date).localeCompare(s(a.pub_date)))
          .map((r, i) => {
            const billId = s(r.bill_id);
            const billType = s(r.bill_type);
            const billNum = s(r.bill_number);
            const billLabel = billType && billNum ? fmtBillCode(billType, billNum) : billId || 'CBO Estimate';
            const congress = s(r.congress);
            const pubId = s(r.publication_id);
            const cboUrl = /^\d+$/.test(pubId) ? `https://www.cbo.gov/publication/${pubId}` : '';
            const desc = s(r.description);
            return {
              id: `cbo-est-${pubId || billId || i}`,
              _filterVal: congress ? `${congress}th Congress` : 'Other',
              cells: {
                bill: billLabel,
                title: s(r.title),
                congress: congress ? `${congress}th` : '—',
                date: s(r.pub_date).slice(0, 10) || '—',
              },
              cellSubtext: desc ? { title: desc.slice(0, 120) } : undefined,
              cellDestinations: billId
                ? { bill: { kind: 'archetype', archetype: 'bill-diff', key: billId } }
                : undefined,
              cellHrefs: cboUrl
                ? { title: { url: cboUrl, label: `Read CBO publication #${pubId}`, external: true } }
                : undefined,
              sortValues: { date: s(r.pub_date), congress: n(r.congress) },
            };
          });
        dataset = {
          title: 'Explore CBO Cost Estimates & Budget History',
          subtitle: 'Searchable Congressional Budget Office legislative cost scores with direct CBO publication links.',
          searchPlaceholder: 'Search bills, programs, or keywords (e.g. Medicare, defense, H.R.)...',
          sourceTable: 'cbo_cost_estimates',
          tabs,
          activeTab,
          filterLabel: 'Congress',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('cbo_cost_estimates'),
          scannedRows: raw.length,
          columns: [
            { key: 'bill', label: 'Bill / Measure', mono: true },
            { key: 'title', label: 'Cost Estimate Title' },
            { key: 'congress', label: 'Congress', mono: true },
            { key: 'date', label: 'Published', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    case 'insight-contracting-atlas': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'leases', label: 'GSA Leased Buildings', sourceTable: 'gsa_iolp_leases' },
        { id: 'exclusions', label: 'SAM.gov Exclusions', sourceTable: 'sam_exclusion_observations' },
        { id: 'opportunities', label: 'SAM.gov Opportunities', sourceTable: 'sam_opportunity_observations' },
        { id: 'awards', label: 'USAspending Awards', sourceTable: 'usaspending_awards' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'leases';

      if (activeTab === 'exclusions') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'sam_exclusion_observations',
          ['native_id', 'name_raw', 'first_name_raw', 'last_name_raw', 'classification_raw', 'uei', 'snapshot_date'],
          1500,
          2500
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .map((r, i) => {
            const name = normalizeDisplayName(
              s(r.name_raw) || `${s(r.first_name_raw)} ${s(r.last_name_raw)}`.trim()
            );
            const cls = s(r.classification_raw, 'Entity');
            const uei = s(r.uei);
            return {
              id: `sam-ex-${s(r.native_id) || i}`,
              _filterVal: cls,
              cells: {
                name: name || 'Unnamed Entity',
                classification: cls,
                uei: uei || '—',
                snapshot: s(r.snapshot_date).slice(0, 10) || '—',
              },
              cellHrefs: uei
                ? {
                    uei: {
                      url: `https://sam.gov/search/?index=ex&q=${encodeURIComponent(uei)}`,
                      label: `Verify UEI ${uei} on SAM.gov`,
                      external: true,
                    },
                  }
                : undefined,
            };
          })
          .filter((r) => r.cells.name !== 'Unnamed Entity');
        dataset = {
          title: 'Explore Federal Awards, Exclusions & GSA Leases',
          subtitle: 'Entities and individuals listed on the federal SAM.gov exclusion and debarment register.',
          searchPlaceholder: 'Search excluded entity name, individual, or UEI...',
          sourceTable: 'sam_exclusion_observations',
          tabs,
          activeTab,
          filterLabel: 'Classification',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('sam_exclusion_observations'),
          scannedRows: raw.length,
          columns: [
            { key: 'name', label: 'Excluded Name / Firm' },
            { key: 'classification', label: 'Classification' },
            { key: 'uei', label: 'SAM.gov UEI', mono: true },
            { key: 'snapshot', label: 'Snapshot Date', mono: true },
          ],
          rows,
        };
      } else if (activeTab === 'opportunities') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'sam_opportunity_observations',
          ['native_id', 'title_raw', 'solicitation_number', 'department_raw', 'sub_tier_raw', 'office_raw', 'posted_date_raw'],
          2000,
          3000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const parseDateKey = (v: unknown): string => {
          const txt = s(v);
          const iso = txt.match(/(\d{4})-(\d{2})-(\d{2})/);
          if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
          const mdy = txt.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
          if (mdy) return `${mdy[3]}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
          return '';
        };
        const rows: ExplorerRow[] = raw
          .filter((r) => s(r.title_raw))
          .sort((a, b) => parseDateKey(b.posted_date_raw).localeCompare(parseDateKey(a.posted_date_raw)))
          .map((r, i) => {
            const dept = formatInvertedDepartmentName(s(r.department_raw || r.sub_tier_raw));
            const sol = s(r.solicitation_number);
            const posted = parseDateKey(r.posted_date_raw) || s(r.posted_date_raw).slice(0, 10) || '—';
            return {
              id: `sam-opp-${s(r.native_id) || i}`,
              _filterVal: dept || 'Other',
              cells: {
                title: normalizeDisplayName(s(r.title_raw)),
                department: dept || 'Federal Agency',
                solicitation: sol || '—',
                posted,
              },
              cellSubtext: s(r.office_raw)
                ? { department: formatInvertedDepartmentName(s(r.office_raw)) }
                : undefined,
              cellHrefs: sol
                ? {
                    solicitation: {
                      url: `https://sam.gov/search/?index=opp&q=${encodeURIComponent(sol)}`,
                      label: `Search ${sol} on SAM.gov`,
                      external: true,
                    },
                  }
                : undefined,
              sortValues: { posted },
            };
          });
        dataset = {
          title: 'Explore Federal Awards, Exclusions & GSA Leases',
          subtitle: 'Federal contract solicitations and procurement opportunities posted to SAM.gov.',
          searchPlaceholder: 'Search solicitation title, agency, or solicitation number...',
          sourceTable: 'sam_opportunity_observations',
          tabs,
          activeTab,
          filterLabel: 'Department',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('sam_opportunity_observations'),
          scannedRows: raw.length,
          columns: [
            { key: 'title', label: 'Opportunity Title' },
            { key: 'department', label: 'Department / Office' },
            { key: 'solicitation', label: 'Solicitation #', mono: true },
            { key: 'posted', label: 'Posted', mono: true },
          ],
          rows,
        };
      } else if (activeTab === 'awards') {
        const [raw, multi] = await Promise.all([
          readBoundedParquetSlice(
            manifest,
            'usaspending_transactions',
            [
              'recipient_name',
              'recipient_uei',
              'recipient_state_code',
              'awarding_agency_code',
              'award_family',
              'fiscal_year',
              'federal_action_obligation',
              'action_date',
              'award_key',
            ],
            1500,
            2500
          ).catch(warnEmpty('dashboardExplorer', 'slice')),
          getMultiCatalogData().catch(warnNull('dashboardExplorer', 'multiCatalogData')),
        ]);
        const CGAC_AGENCY_NAMES: Record<string, string> = {
          '012': 'Department of Agriculture',
          '013': 'Department of Commerce',
          '014': 'Department of the Interior',
          '015': 'Department of Justice',
          '016': 'Department of Labor',
          '017': 'Department of the Navy',
          '019': 'Department of State',
          '020': 'Department of the Treasury',
          '021': 'Department of the Army',
          '024': 'Office of Personnel Management',
          '027': 'Federal Communications Commission',
          '028': 'Social Security Administration',
          '036': 'Department of Veterans Affairs',
          '047': 'General Services Administration',
          '049': 'National Science Foundation',
          '057': 'Department of the Air Force',
          '068': 'Environmental Protection Agency',
          '069': 'Department of Transportation',
          '070': 'Department of Homeland Security',
          '072': 'U.S. Agency for International Development',
          '073': 'Small Business Administration',
          '075': 'Department of Health and Human Services',
          '080': 'National Aeronautics and Space Administration',
          '086': 'Department of Housing and Urban Development',
          '089': 'Department of Energy',
          '091': 'Department of Education',
          '097': 'Department of Defense',
          '513': 'Denali Commission',
        };
        const agencyByName = new Map<string, { name: string; key: string }>();
        if (multi) {
          for (const ag of multi.agencies) {
            const k = ag.resource_iri || ag.name;
            agencyByName.set(ag.name.toLowerCase(), { name: ag.name, key: k });
            if (ag.short_name) agencyByName.set(ag.short_name.toLowerCase(), { name: ag.name, key: k });
          }
        }
        const agencyByCgac = new Map<string, { name: string; key: string }>();
        for (const [cgac, name] of Object.entries(CGAC_AGENCY_NAMES)) {
          const hit = agencyByName.get(name.toLowerCase());
          const entry = { name: hit?.name || name, key: hit?.key || name };
          agencyByCgac.set(cgac, entry);
          agencyByCgac.set(String(Number(cgac)), entry);
        }
        const rows: ExplorerRow[] = raw
          .sort((a, b) => Math.abs(n(b.federal_action_obligation)) - Math.abs(n(a.federal_action_obligation)))
          .map((r, i) => {
            const agCode = s(r.awarding_agency_code);
            const agHit = agencyByCgac.get(agCode) || agencyByCgac.get(agCode.padStart(3, '0'));
            const agencyLabel = agHit?.name || (agCode ? `Federal Agency (CGAC ${agCode})` : 'Federal Agency');
            const amt = n(r.federal_action_obligation);
            const recip = normalizeDisplayName(s(r.recipient_name, 'Recipient'));
            const uei = s(r.recipient_uei);
            const state = s(r.recipient_state_code).toUpperCase();
            return {
              id: `usa-aw-${s(r.award_key) || i}-${i}`,
              _filterVal: agencyLabel,
              cells: {
                recipient: recip,
                agency: agencyLabel,
                type: normalizeDisplayName(s(r.award_family, 'Assistance')),
                amount: amt !== 0 ? (amt < 0 ? `-${formatUsdCompact(Math.abs(amt))}` : formatUsdCompact(amt)) : '—',
                date: s(r.action_date).slice(0, 10) || (s(r.fiscal_year) ? `FY ${s(r.fiscal_year)}` : '—'),
              },
              cellSubtext: [state, uei ? `UEI ${uei}` : ''].filter(Boolean).length
                ? { recipient: [state, uei ? `UEI ${uei}` : ''].filter(Boolean).join(' · ') }
                : undefined,
              cellDestinations: {
                ...(agHit ? { agency: { kind: 'archetype', archetype: 'federal-agency', key: agHit.key } } : {}),
                recipient: { kind: 'search', query: recip },
              },
              sortValues: { amount: amt, date: s(r.action_date) },
            };
          });
        dataset = {
          title: 'Explore Federal Awards, Exclusions & GSA Leases',
          subtitle: 'Federal assistance award transactions and obligations tracked in USAspending.',
          searchPlaceholder: 'Search recipient, agency, UEI, or state...',
          sourceTable: 'usaspending_transactions',
          tabs,
          activeTab,
          filterLabel: 'Awarding Agency',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('usaspending_transactions'),
          scannedRows: raw.length,
          columns: [
            { key: 'recipient', label: 'Recipient' },
            { key: 'agency', label: 'Awarding Agency' },
            { key: 'type', label: 'Award Family' },
            { key: 'amount', label: 'Obligated', align: 'right', mono: true },
            { key: 'date', label: 'Action Date', mono: true },
          ],
          rows,
        };
      } else {
        const raw = await readBoundedParquetSlice(
          manifest,
          'gsa_iolp_leases',
          ['location_code', 'asset_name', 'street_address', 'city', 'state', 'zip_code', 'rentable_square_feet_raw', 'congressional_district', 'asset_type'],
          2500,
          4000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .sort((a, b) => n(b.rentable_square_feet_raw) - n(a.rentable_square_feet_raw))
          .map((r, i) => {
            const st = s(r.state).toUpperCase();
            const sqft = n(r.rentable_square_feet_raw);
            const dist = s(r.congressional_district);
            return {
              id: `gsa-lease-${s(r.location_code) || i}`,
              _filterVal: st || 'Other',
              cells: {
                asset: normalizeDisplayName(s(r.asset_name || r.street_address || r.location_code)),
                location: [normalizeDisplayName(s(r.city)), st, s(r.zip_code)].filter(Boolean).join(', '),
                type: normalizeDisplayName(s(r.asset_type, 'Office Lease')),
                sqft: sqft > 0 ? `${Math.round(sqft).toLocaleString('en-US')} sq ft` : '—',
                district: dist ? `${st}-${dist}` : '—',
              },
              cellSubtext: s(r.street_address)
                ? { asset: normalizeDisplayName(s(r.street_address)) }
                : undefined,
              cellDestinations: dist && st
                ? { district: { kind: 'archetype', archetype: 'place-district', key: `${st}-${dist}` } }
                : undefined,
              sortValues: { sqft },
            };
          });
        dataset = {
          title: 'Explore Federal Awards, Exclusions & GSA Leases',
          subtitle: 'Federal leased properties tracked in the GSA Inventory of Owned and Leased Properties (IOLP).',
          searchPlaceholder: 'Search building name, city, state, or ZIP code...',
          sourceTable: 'gsa_iolp_leases',
          tabs,
          activeTab,
          filterLabel: 'State',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 25),
          sourceTotalRows: tableCount('gsa_iolp_leases'),
          scannedRows: raw.length,
          columns: [
            { key: 'asset', label: 'Facility / Address' },
            { key: 'location', label: 'City & State' },
            { key: 'type', label: 'Asset Type' },
            { key: 'sqft', label: 'Rentable Area', align: 'right', mono: true },
            { key: 'district', label: 'District', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    case 'insight-office-spending': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'reports', label: 'House Committee Reports', sourceTable: 'house_activity_reports' },
        { id: 'senate', label: 'Senate Office Disbursements', sourceTable: 'senate_expenditures' },
        { id: 'allowances', label: 'House Allowance Pages', sourceTable: 'house_allowance_summary_pages' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'reports';

      if (activeTab === 'senate') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'senate_expenditures',
          ['package_id', 'office', 'appropriation_title', 'account_title', 'section_heading', 'row_kind', 'period_start', 'period_end', 'funding_year', 'amounts', 'cells', 'printed_page'],
          2000,
          3500
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const extractMaxAmount = (amountsCol: unknown): number => {
          let best = 0;
          const walk = (node: unknown) => {
            if (!node) return;
            if (Array.isArray(node)) {
              for (const item of node) walk(item);
            } else if (typeof node === 'object') {
              const rec = node as Record<string, unknown>;
              if (rec.amount !== undefined && rec.amount !== null) {
                const v = Number(rec.amount);
                if (Number.isFinite(v) && Math.abs(v) > Math.abs(best)) best = v;
              }
            }
          };
          walk(amountsCol);
          return best;
        };
        const cleanCellText = (val: unknown): string =>
          String(val ?? '').replace(/\s+/g, ' ').trim();
        const rows: ExplorerRow[] = raw
          .filter((r) => s(r.row_kind).toLowerCase() !== 'header')
          .map((r, i) => {
            const cellArr = Array.isArray(r.cells) ? (r.cells as unknown[]).map(cleanCellText).filter(Boolean) : [];
            const rawOffice = cleanCellText(r.office) || cleanCellText(r.section_heading) || cleanCellText(r.appropriation_title) || cellArr[0] || '';
            const rawAccount = cleanCellText(r.account_title) || cleanCellText(r.appropriation_title) || cellArr[0] || '';
            const amt = extractMaxAmount(r.amounts);
            return { r, i, rawOffice, rawAccount, amt };
          })
          .filter((x) => (x.rawOffice || x.rawAccount) && (x.amt !== 0 || x.rawAccount.length >= 4))
          .sort((a, b) => Math.abs(b.amt) - Math.abs(a.amt))
          .map(({ r, i, rawOffice, rawAccount, amt }) => {
            const office = normalizeDisplayName(rawOffice || rawAccount || 'Senate Office');
            const account = normalizeDisplayName(rawAccount || rawOffice || 'Office Account');
            const yr = s(r.funding_year) || s(r.period_end).slice(0, 4);
            const pkg = s(r.package_id);
            const period = [s(r.period_start).slice(0, 10), s(r.period_end).slice(0, 10)].filter(Boolean).join(' to ') || yr || '—';
            return {
              id: `sen-disb-${pkg || i}-${i}`,
              _filterVal: yr || 'Other',
              cells: {
                office,
                account,
                amount: amt !== 0 ? fmtUsd(Math.abs(amt)) : '—',
                period,
                page: s(r.printed_page) ? `p. ${s(r.printed_page)}` : '—',
              },
              cellHrefs: pkg
                ? {
                    office: {
                      url: `https://www.govinfo.gov/app/details/${encodeURIComponent(pkg)}`,
                      label: `Open ${pkg} on GovInfo.gov`,
                      external: true,
                    },
                  }
                : undefined,
              sortValues: { amount: amt, year: n(yr) },
            };
          });
        dataset = {
          title: 'Explore Congressional Office Spending & Committee Reports',
          subtitle: 'Published Report of the Secretary of the Senate expenditure accounts and appropriation totals.',
          searchPlaceholder: 'Search Senator office, committee, appropriation, or account...',
          sourceTable: 'senate_expenditures',
          tabs,
          activeTab,
          filterLabel: 'Funding Year',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('senate_expenditures'),
          scannedRows: raw.length,
          columns: [
            { key: 'office', label: 'Senate Office / Committee' },
            { key: 'account', label: 'Account / Appropriation' },
            { key: 'amount', label: 'Amount', align: 'right', mono: true },
            { key: 'period', label: 'Reporting Period', mono: true },
            { key: 'page', label: 'Page', mono: true },
          ],
          rows,
        };
      } else if (activeTab === 'allowances') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'house_allowance_summary_pages',
          ['package_id', 'report_year', 'report_period_start', 'report_period_end', 'printed_page', 'record_count', 'source_url'],
          1100,
          1200
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .sort(
            (a, b) =>
              (n(b.record_count) > 0 ? 1 : 0) - (n(a.record_count) > 0 ? 1 : 0) ||
              s(b.report_period_end).localeCompare(s(a.report_period_end)) ||
              n(b.record_count) - n(a.record_count)
          )
          .map((r, i) => {
            const yr = s(r.report_year);
            const url = s(r.source_url);
            return {
              id: `house-all-${i}`,
              _filterVal: yr || 'Other',
              cells: {
                period: [s(r.report_period_start).slice(0, 10), s(r.report_period_end).slice(0, 10)].filter(Boolean).join(' to ') || yr,
                page: `Page ${s(r.printed_page, String(i + 1))}`,
                records: n(r.record_count).toLocaleString('en-US'),
                year: yr || '—',
              },
              cellHrefs: url.startsWith('http')
                ? { period: { url, label: 'Open House Statement of Disbursements', external: true } }
                : undefined,
              sortValues: { records: n(r.record_count), year: n(r.report_year) },
            };
          });
        dataset = {
          title: 'Explore Congressional Office Spending & Committee Reports',
          subtitle: 'Indexed pages from the U.S. House Statement of Disbursements allowance summaries.',
          searchPlaceholder: 'Search year or reporting period...',
          sourceTable: 'house_allowance_summary_pages',
          tabs,
          activeTab,
          filterLabel: 'Report Year',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('house_allowance_summary_pages'),
          scannedRows: raw.length,
          columns: [
            { key: 'period', label: 'Reporting Period' },
            { key: 'page', label: 'Printed Page', mono: true },
            { key: 'records', label: 'Extracted Lines', align: 'right', mono: true },
            { key: 'year', label: 'Year', align: 'right', mono: true },
          ],
          rows,
        };
      } else {
        const raw = await readBoundedParquetSlice(
          manifest,
          'house_activity_reports',
          ['package_id', 'congress', 'title', 'committee_name', 'committee_system_code', 'date_issued', 'associated_bill_count', 'associated_law_count'],
          200,
          300
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .sort((a, b) => s(b.date_issued).localeCompare(s(a.date_issued)))
          .map((r, i) => {
            const committee = s(r.committee_name || r.title);
            const code = s(r.committee_system_code);
            const cong = s(r.congress);
            return {
              id: `house-act-${s(r.package_id) || i}`,
              _filterVal: cong ? `${cong}th Congress` : 'Other',
              cells: {
                committee: committee || 'House Committee',
                title: s(r.title),
                congress: cong ? `${cong}th` : '—',
                bills: n(r.associated_bill_count).toLocaleString('en-US'),
                laws: n(r.associated_law_count).toLocaleString('en-US'),
                date: s(r.date_issued).slice(0, 10) || '—',
              },
              cellDestinations: code
                ? { committee: { kind: 'archetype', archetype: 'congressional-committee', key: code } }
                : undefined,
              sortValues: { bills: n(r.associated_bill_count), laws: n(r.associated_law_count) },
            };
          });
        dataset = {
          title: 'Explore Congressional Office Spending & Committee Reports',
          subtitle: 'Biennial House committee oversight and legislative activity reports.',
          searchPlaceholder: 'Search committee name or report title...',
          sourceTable: 'house_activity_reports',
          tabs,
          activeTab,
          filterLabel: 'Congress',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('house_activity_reports'),
          scannedRows: raw.length,
          columns: [
            { key: 'committee', label: 'Committee' },
            { key: 'title', label: 'Report Title' },
            { key: 'congress', label: 'Congress', mono: true },
            { key: 'bills', label: 'Bills', align: 'right', mono: true },
            { key: 'laws', label: 'Laws', align: 'right', mono: true },
            { key: 'date', label: 'Issued', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    // ------------------------------------------------------------------
    // 2. MONEY & INFLUENCE
    // ------------------------------------------------------------------
    case 'insight-money-influence': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'issues', label: 'Lobbying by Policy Issue', sourceTable: 'lobbying_issue_financial_observations' },
        { id: 'spenders', label: 'FEC Outside Spenders', sourceTable: 'fec_outside_spending_spenders' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'issues';

      if (activeTab === 'spenders') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'fec_outside_spending_spenders',
          ['spender_id', 'spender_name', 'candidate_name', 'support_oppose', 'total', 'source_cycle', 'reported_transaction_count'],
          2401,
          2500
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const grouped = new Map<
          string,
          {
            id: string;
            name: string;
            cycle: string;
            total: number;
            support: number;
            oppose: number;
            topTarget: string;
            topTargetAmt: number;
          }
        >();
        for (const r of raw) {
          const cid = s(r.spender_id);
          const name = normalizeDisplayName(s(r.spender_name, cid || 'Outside Spender'));
          const cycle = s(r.source_cycle) || 'Current';
          const amt = n(r.total);
          const so = s(r.support_oppose).toUpperCase();
          const cand = normalizeDisplayName(s(r.candidate_name));
          const key = `${cid || name.toLowerCase()}::${cycle}`;
          const cur = grouped.get(key) ?? {
            id: cid,
            name,
            cycle,
            total: 0,
            support: 0,
            oppose: 0,
            topTarget: '',
            topTargetAmt: 0,
          };
          cur.total += amt;
          if (so === 'S') cur.support += amt;
          else if (so === 'O') cur.oppose += amt;
          if (cand && amt > cur.topTargetAmt) {
            cur.topTargetAmt = amt;
            cur.topTarget = cand;
          }
          grouped.set(key, cur);
        }
        const rows: ExplorerRow[] = Array.from(grouped.values())
          .sort((a, b) => b.total - a.total)
          .map((g, i) => {
            const isFecCommittee = /^C\d{8}$/i.test(g.id);
            return {
              id: `fec-sp-${g.id || i}-${g.cycle}`,
              _filterVal: g.cycle,
              cells: {
                committee: g.name,
                id: g.id || '—',
                cycle: g.cycle,
                total: fmtUsd(g.total),
                support: fmtUsd(g.support),
                oppose: fmtUsd(g.oppose),
              },
              cellSubtext: g.topTarget ? { committee: `Top target: ${g.topTarget}` } : undefined,
              cellDestinations: isFecCommittee
                ? { committee: { kind: 'archetype', archetype: 'pac-committee', key: g.id.toUpperCase() } }
                : { committee: { kind: 'search', query: g.name } },
              sortValues: { total: g.total, support: g.support, oppose: g.oppose },
            };
          });
        dataset = {
          title: 'Explore Lobbying Spending & FEC Outside Spenders',
          subtitle: 'Super PACs and committees reporting independent expenditures to the FEC, aggregated by committee and cycle.',
          searchPlaceholder: 'Search PAC or committee name, candidate, or FEC ID...',
          sourceTable: 'fec_outside_spending_spenders',
          tabs,
          activeTab,
          filterLabel: 'Election Cycle',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('fec_outside_spending_spenders'),
          scannedRows: raw.length,
          columns: [
            { key: 'committee', label: 'Committee / Super PAC' },
            { key: 'id', label: 'FEC ID', mono: true, officialIdType: 'fec' },
            { key: 'cycle', label: 'Cycle', mono: true },
            { key: 'total', label: 'Total Spent', align: 'right', mono: true },
            { key: 'support', label: 'Support', align: 'right', mono: true },
            { key: 'oppose', label: 'Oppose', align: 'right', mono: true },
          ],
          rows,
        };
      } else {
        const raw = await readBoundedParquetSlice(
          manifest,
          'lobbying_issue_financial_observations',
          ['issue_code', 'income', 'expenses', 'period_start', 'period_end'],
          3000,
          4500
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const issueNames: Record<string, string> = {
          HCR: 'Health Issues', MMM: 'Medicare & Medicaid', PHA: 'Pharmacy',
          TAX: 'Taxation', BUD: 'Budget & Appropriations', ENG: 'Energy & Nuclear',
          ENV: 'Environment & Superfund', DEF: 'Defense', FIN: 'Financial Institutions',
          TEC: 'Telecommunications', TRD: 'Trade', TRA: 'Transportation',
          CPI: 'Computer Industry', EDU: 'Education', AGR: 'Agriculture',
          BAN: 'Banking', FUE: 'Fuel, Gas & Oil', UTI: 'Utilities',
          HOU: 'Housing', IMM: 'Immigration', LAW: 'Law Enforcement',
          LBR: 'Labor & Workplace', RET: 'Retirement', VET: 'Veterans',
        };
        const grouped = new Map<string, { code: string; name: string; yr: string; inc: number; exp: number; count: number }>();
        for (const r of raw) {
          const code = s(r.issue_code).toUpperCase() || 'OTHER';
          const yr = s(r.period_end || r.period_start).slice(0, 4) || '—';
          const key = `${code}::${yr}`;
          const cur = grouped.get(key) ?? {
            code,
            name: issueNames[code] || code,
            yr,
            inc: 0,
            exp: 0,
            count: 0,
          };
          cur.inc += n(r.income);
          cur.exp += n(r.expenses);
          cur.count += 1;
          grouped.set(key, cur);
        }
        const rows: ExplorerRow[] = Array.from(grouped.values())
          .sort((a, b) => Math.max(b.inc, b.exp) - Math.max(a.inc, a.exp))
          .map((g, i) => ({
            id: `lda-iss-${g.code}-${g.yr}-${i}`,
            _filterVal: g.yr,
            cells: {
              code: g.code,
              issue: g.name,
              year: g.yr,
              income: fmtUsd(g.inc),
              expenses: fmtUsd(g.exp),
              filings: g.count.toLocaleString('en-US'),
            },
            cellDestinations: {
              issue: { kind: 'archetype', archetype: 'atlas-concept', key: g.name },
            },
            sortValues: { income: g.inc, expenses: g.exp, filings: g.count, year: n(g.yr) },
          }));
        dataset = {
          title: 'Explore Lobbying Spending & FEC Outside Spenders',
          subtitle: 'Senate LDA lobbying income (outside firms) and in-house expenses grouped by policy issue.',
          searchPlaceholder: 'Search policy issue or LDA code (e.g. Health, Energy, TAX, HCR)...',
          sourceTable: 'lobbying_issue_financial_observations',
          tabs,
          activeTab,
          filterLabel: 'Filing Year',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('lobbying_issue_financial_observations'),
          scannedRows: raw.length,
          columns: [
            { key: 'code', label: 'Code', mono: true },
            { key: 'issue', label: 'Policy Issue' },
            { key: 'year', label: 'Year', mono: true },
            { key: 'income', label: 'Firm Income', align: 'right', mono: true },
            { key: 'expenses', label: 'In-House Expenses', align: 'right', mono: true },
            { key: 'filings', label: 'Filings', align: 'right', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    case 'insight-corporate-shadow-footprint':
    case 'insight-ownership-interlocks': {
      const multi = await getMultiCatalogData();
      const targetRelTypes =
        insightId === 'insight-corporate-shadow-footprint'
          ? new Set(['ultimate_parent', 'connected_organization', 'subsidiary_of'])
          : new Set(['ten_percent_owner_of', 'director_of', 'officer_of']);
      const matched = multi.edges.filter((e) => targetRelTypes.has(e.relationshipType));
      const rows: ExplorerRow[] = matched.slice(0, 2500).map((e, i) => {
        const relLabel = formatRelationshipLabel(e.relationshipType);
        const subj = normalizeDisplayName(e.subjectLabel);
        const obj = normalizeDisplayName(e.objectLabel);
        return {
          id: `corp-edge-${i}`,
          _filterVal: relLabel,
          cells: {
            subject: subj,
            relation: relLabel,
            object: obj,
            detail: cleanRoleDetail(e.roleDetail, subj) || '—',
            dates: formatCleanDateToken(e.validFrom) || (e.isCurrent ? 'Current' : '—'),
          },
          cellDestinations: {
            subject: {
              kind: 'archetype' as const,
              archetype: (e.subjectKind === 'person'
                ? 'corporate-insider'
                : e.relationshipType === 'connected_organization'
                  ? 'pac-committee'
                  : 'corporate-family') as EntityArchetypeId,
              key: e.subjectId,
            },
            object: {
              kind: 'archetype' as const,
              archetype: 'corporate-family' as EntityArchetypeId,
              key: e.objectId,
            },
          },
        };
      });
      dataset = {
        title:
          insightId === 'insight-corporate-shadow-footprint'
            ? 'Explore Corporate Parent & Connected PAC Links'
            : 'Explore 10% Ownership & Corporate Board Interlocks',
        subtitle:
          insightId === 'insight-corporate-shadow-footprint'
            ? 'Searchable parent-company hierarchies and corporate-sponsored political action committees.'
            : 'Searchable SEC Form 4 / 13D 10% beneficial owners, corporate officers, and board directors.',
        searchPlaceholder: 'Search company, executive, investor, or PAC name...',
        sourceTable: 'spicyentities.projected_relationships',
        activeTab: 'default',
        filterLabel: 'Relationship Type',
        filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
        sourceTotalRows: matched.length,
        scannedRows: rows.length,
        columns: [
          { key: 'subject', label: 'Person or Organization' },
          { key: 'relation', label: 'Relationship' },
          { key: 'object', label: 'Company / Parent' },
          { key: 'detail', label: 'Role Detail' },
          { key: 'dates', label: 'Filed / Status', mono: true },
        ],
        rows,
      };
      break;
    }

    case 'insight-nonprofit-grant-flow': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'orgs', label: 'IRS 527 Organizations', sourceTable: 'irs527_form8871' },
        { id: 'contributions', label: 'Contributions (Sched. A)', sourceTable: 'irs527_contributions' },
        { id: 'expenditures', label: 'Expenditures (Sched. B)', sourceTable: 'irs527_expenditures' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'orgs';

      if (activeTab === 'contributions') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'irs527_contributions',
          ['org_name', 'ein', 'contributor_name', 'contributor_employer', 'contributor_address_state', 'contribution_amount', 'contribution_date'],
          1500,
          2500
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .sort((a, b) => n(b.contribution_amount) - n(a.contribution_amount))
          .map((r, i) => {
            const amt = n(r.contribution_amount);
            const ein = s(r.ein);
            const st = s(r.contributor_address_state).toUpperCase();
            return {
              id: `527-c-${i}`,
              _filterVal: st || 'Other',
              cells: {
                org: normalizeDisplayName(s(r.org_name)),
                contributor: normalizeDisplayName(s(r.contributor_name, 'Donor')),
                employer: normalizeDisplayName(s(r.contributor_employer)) || '—',
                amount: fmtUsd(amt),
                date: s(r.contribution_date).slice(0, 10) || '—',
              },
              cellDestinations: ein
                ? { org: { kind: 'archetype', archetype: 'nonprofit-527', key: ein } }
                : undefined,
              sortValues: { amount: amt },
            };
          });
        dataset = {
          title: 'Explore IRS Section 527 Political Organizations',
          subtitle: 'Itemized Schedule A contributions disclosed to the IRS by Section 527 political organizations.',
          searchPlaceholder: 'Search organization, donor, or employer...',
          sourceTable: 'irs527_contributions',
          tabs,
          activeTab,
          filterLabel: 'Donor State',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 25),
          sourceTotalRows: tableCount('irs527_contributions'),
          scannedRows: raw.length,
          columns: [
            { key: 'org', label: '527 Organization' },
            { key: 'contributor', label: 'Contributor' },
            { key: 'employer', label: 'Employer' },
            { key: 'amount', label: 'Amount', align: 'right', mono: true },
            { key: 'date', label: 'Date', mono: true },
          ],
          rows,
        };
      } else if (activeTab === 'expenditures') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'irs527_expenditures',
          ['org_name', 'ein', 'recipient_name', 'expenditure_purpose', 'expenditure_amount', 'expenditure_date'],
          1500,
          2500
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .sort((a, b) => n(b.expenditure_amount) - n(a.expenditure_amount))
          .map((r, i) => {
            const amt = n(r.expenditure_amount);
            const ein = s(r.ein);
            const purpose = normalizeDisplayName(s(r.expenditure_purpose, 'Expenditure'));
            return {
              id: `527-e-${i}`,
              _filterVal: purpose.slice(0, 32),
              cells: {
                org: normalizeDisplayName(s(r.org_name)),
                recipient: normalizeDisplayName(s(r.recipient_name, 'Recipient')),
                purpose,
                amount: fmtUsd(amt),
                date: s(r.expenditure_date).slice(0, 10) || '—',
              },
              cellDestinations: ein
                ? { org: { kind: 'archetype', archetype: 'nonprofit-527', key: ein } }
                : undefined,
              sortValues: { amount: amt },
            };
          });
        dataset = {
          title: 'Explore IRS Section 527 Political Organizations',
          subtitle: 'Itemized Schedule B disbursements reported by Section 527 political organizations.',
          searchPlaceholder: 'Search organization, recipient, or purpose...',
          sourceTable: 'irs527_expenditures',
          tabs,
          activeTab,
          sourceTotalRows: tableCount('irs527_expenditures'),
          scannedRows: raw.length,
          columns: [
            { key: 'org', label: '527 Organization' },
            { key: 'recipient', label: 'Recipient' },
            { key: 'purpose', label: 'Purpose' },
            { key: 'amount', label: 'Amount', align: 'right', mono: true },
            { key: 'date', label: 'Date', mono: true },
          ],
          rows,
        };
      } else {
        const raw = await readBoundedParquetSlice(
          manifest,
          'irs527_form8871',
          ['ein', 'organization_name', 'mailing_address_city', 'mailing_address_state', 'custodian_name', 'established_date'],
          2000,
          3000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const seen = new Set<string>();
        const rows: (DataTableRow & { _filterVal?: string })[] = [];
        for (const r of raw) {
          const ein = s(r.ein);
          const name = normalizeDisplayName(s(r.organization_name));
          if (!ein || !name || seen.has(ein)) continue;
          seen.add(ein);
          const st = s(r.mailing_address_state).toUpperCase();
          rows.push({
            id: `527-org-${ein}`,
            _filterVal: st || 'Other',
            cells: {
              name,
              ein,
              location: [normalizeDisplayName(s(r.mailing_address_city)), st].filter(Boolean).join(', ') || '—',
              custodian: normalizeDisplayName(s(r.custodian_name)) || '—',
              established: s(r.established_date).slice(0, 10) || '—',
            },
            cellDestinations: {
              name: { kind: 'archetype', archetype: 'nonprofit-527', key: ein },
            },
          });
        }
        dataset = {
          title: 'Explore IRS Section 527 Political Organizations',
          subtitle: 'Registered Section 527 political organizations from IRS Form 8871 filings.',
          searchPlaceholder: 'Search organization name, EIN, city, or custodian...',
          sourceTable: 'irs527_form8871',
          tabs,
          activeTab,
          filterLabel: 'State',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 25),
          sourceTotalRows: tableCount('irs527_form8871'),
          scannedRows: raw.length,
          columns: [
            { key: 'name', label: 'Organization Name' },
            { key: 'ein', label: 'IRS EIN', mono: true, officialIdType: 'ein' },
            { key: 'location', label: 'Location' },
            { key: 'custodian', label: 'Custodian' },
            { key: 'established', label: 'Established', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    case 'insight-jfc-coalitions': {
      const raw = await readBoundedParquetSlice(
        manifest,
        'fec_committees',
        ['committee_id', 'name', 'committee_type_full', 'designation_full', 'party_full', 'state', 'treasurer_name', 'last_file_date'],
        2000,
        3000
      ).catch(warnEmpty('dashboardExplorer', 'slice'));
      const rows: ExplorerRow[] = raw
        .filter((r) => s(r.committee_id) && s(r.name))
        .map((r) => {
          const cid = s(r.committee_id);
          const desig = s(r.designation_full || r.committee_type_full, 'Committee');
          return {
            id: `fec-c-${cid}`,
            _filterVal: desig,
            cells: {
              name: normalizeDisplayName(s(r.name)),
              id: cid,
              designation: desig,
              party: normalizeDisplayName(s(r.party_full)) || '—',
              state: s(r.state).toUpperCase() || '—',
              lastFiled: s(r.last_file_date).slice(0, 10) || '—',
            },
            cellSubtext: s(r.treasurer_name)
              ? { name: `Treasurer: ${normalizeDisplayName(s(r.treasurer_name))}` }
              : undefined,
            cellDestinations: {
              name: { kind: 'archetype', archetype: 'pac-committee', key: cid },
            },
          };
        });
      dataset = {
        title: 'Explore FEC Committees, Joint Fundraisers & Leadership PACs',
        subtitle: 'Searchable federal political committees, joint fundraising coalitions, and party committees.',
        searchPlaceholder: 'Search committee name, FEC ID, treasurer, or state...',
        sourceTable: 'fec_committees',
        activeTab: 'default',
        filterLabel: 'Designation',
        filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
        sourceTotalRows: tableCount('fec_committees'),
        scannedRows: raw.length,
        columns: [
          { key: 'name', label: 'Committee Name' },
          { key: 'id', label: 'FEC ID', mono: true, officialIdType: 'fec' },
          { key: 'designation', label: 'Designation' },
          { key: 'party', label: 'Party' },
          { key: 'state', label: 'State', mono: true },
          { key: 'lastFiled', label: 'Last Filed', mono: true },
        ],
        rows,
      };
      break;
    }

    case 'insight-fec-fara-enforcement': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'fec', label: 'FEC Legal Matters', sourceTable: 'fec_legal_matters' },
        { id: 'ld203', label: 'LD-203 Conviction Disclosures', sourceTable: 'lobbying_conviction_disclosures' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'fec';

      if (activeTab === 'ld203') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'lobbying_conviction_disclosures',
          ['filing_uuid', 'first_name', 'middle_name', 'last_name', 'suffix', 'date', 'description'],
          1700,
          2000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .sort((a, b) => s(b.date).localeCompare(s(a.date)))
          .map((r, i) => {
            const name = normalizeDisplayName(
              [s(r.first_name), s(r.middle_name), s(r.last_name), s(r.suffix)].filter(Boolean).join(' ')
            );
            const yr = s(r.date).slice(0, 4);
            const uuid = s(r.filing_uuid);
            return {
              id: `ld203-${uuid}-${i}`,
              _filterVal: yr || 'Undated',
              cells: {
                lobbyist: name || 'Lobbyist',
                date: s(r.date).slice(0, 10) || '—',
                description: s(r.description, 'Conviction disclosure filed under 2 U.S.C. § 1604(d)'),
                filing: uuid ? 'View LD-203 Filing' : '—',
              },
              cellDestinations: name
                ? { lobbyist: { kind: 'search', query: name } }
                : undefined,
              cellHrefs: uuid
                ? {
                    filing: {
                      url: `https://lda.senate.gov/filings/public/contribution/${encodeURIComponent(uuid)}/print/`,
                      label: 'Open official Senate LD-203 disclosure',
                      external: true,
                    },
                  }
                : undefined,
              sortValues: { date: s(r.date) },
            };
          });
        dataset = {
          title: 'Explore FEC Enforcement & LD-203 Conviction Disclosures',
          subtitle: 'Federal lobbyist conviction disclosures filed under the Honest Leadership and Open Government Act (LD-203).',
          searchPlaceholder: 'Search lobbyist name, offense, or year...',
          sourceTable: 'lobbying_conviction_disclosures',
          tabs,
          activeTab,
          filterLabel: 'Year',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('lobbying_conviction_disclosures'),
          scannedRows: raw.length,
          columns: [
            { key: 'lobbyist', label: 'Disclosed Lobbyist' },
            { key: 'date', label: 'Conviction Date', mono: true },
            { key: 'description', label: 'Reported Description' },
            { key: 'filing', label: 'Senate Filing' },
          ],
          rows,
        };
      } else {
        const raw = await readBoundedParquetSlice(
          manifest,
          'fec_legal_matters',
          ['matter_id', 'native_matter_id', 'matter_type', 'title', 'description'],
          300,
          500
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .filter((r) => s(r.title) || s(r.native_matter_id))
          .map((r, i) => {
            const mt = formatFecMatterType(s(r.matter_type, 'Matter'));
            const nid = s(r.native_matter_id || r.matter_id);
            return {
              id: `fec-m-${nid || i}`,
              _filterVal: mt,
              cells: {
                matter: nid || '—',
                type: mt,
                title: normalizeDisplayName(s(r.title || nid)),
                description: s(r.description).slice(0, 160) || '—',
              },
              cellHrefs: nid
                ? {
                    matter: {
                      url: `https://www.fec.gov/data/legal/search/?search=${encodeURIComponent(nid)}`,
                      label: `Inspect ${nid} on FEC.gov`,
                      external: true,
                    },
                  }
                : undefined,
            };
          });
        dataset = {
          title: 'Explore FEC Enforcement & LD-203 Conviction Disclosures',
          subtitle: 'Published FEC enforcement matters (MURs, ADRs, Advisory Opinions, and Administrative Fines) with direct FEC.gov lookup links.',
          searchPlaceholder: 'Search case title, committee, or MUR number...',
          sourceTable: 'fec_legal_matters',
          tabs,
          activeTab,
          filterLabel: 'Matter Type',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('fec_legal_matters'),
          scannedRows: raw.length,
          columns: [
            { key: 'matter', label: 'Matter ID', mono: true },
            { key: 'type', label: 'Type' },
            { key: 'title', label: 'Case / Respondent' },
            { key: 'description', label: 'Summary' },
          ],
          rows,
        };
      }
      break;
    }

    // ------------------------------------------------------------------
    // 3. ETHICS & TRADING
    // ------------------------------------------------------------------
    case 'insight-three-branch-trading': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'senate', label: 'Senate Stock Trades', sourceTable: 'senate_disclosure_transactions' },
        { id: 'house', label: 'House Stock Trades', sourceTable: 'house_disclosure_transactions' },
        { id: 'executive', label: 'Executive Branch Trades', sourceTable: 'executive_disclosure_transactions' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'senate';

      if (activeTab === 'house') {
        const [txRows, repRows] = await Promise.all([
          readBoundedParquetSlice(
            manifest,
            'house_disclosure_transactions',
            ['transaction_id', 'report_id', 'asset_raw', 'action_raw', 'transaction_date_raw', 'amount_raw', 'owner_raw', 'source_uri'],
            2000,
            3000
          ).catch(warnEmpty('dashboardExplorer', 'slice')),
          readBoundedParquetSlice(
            manifest,
            'house_disclosure_reports',
            ['report_id', 'filer_name_raw', 'state_district_raw', 'signed_date_raw', 'source_uri'],
            8500,
            9000
          ).catch(warnEmpty('dashboardExplorer', 'slice')),
        ]);
        const repMap = new Map<string, { filer: string; district: string; url: string }>();
        for (const r of repRows) {
          const rid = s(r.report_id);
          if (!rid) continue;
          repMap.set(rid, {
            filer: normalizeDisplayName(s(r.filer_name_raw)),
            district: s(r.state_district_raw).toUpperCase(),
            url: s(r.source_uri),
          });
        }
        const rows: ExplorerRow[] = txRows
          .sort((a, b) => s(b.transaction_date_raw).localeCompare(s(a.transaction_date_raw)))
          .map((r, i) => {
            const rep = repMap.get(s(r.report_id));
            const action = formatStockAction(s(r.action_raw, 'Transaction'));
            const url = s(r.source_uri) || rep?.url || '';
            const dist = rep?.district || '';
            return {
              id: `h-tx-${s(r.transaction_id) || i}`,
              _filterVal: action,
              cells: {
                filer: rep?.filer || 'House Filer',
                district: dist || '—',
                asset: s(r.asset_raw, 'Asset'),
                action,
                amount: s(r.amount_raw, '—'),
                date: s(r.transaction_date_raw).slice(0, 10) || '—',
              },
              cellDestinations: dist
                ? { district: { kind: 'archetype', archetype: 'place-district', key: dist } }
                : undefined,
              cellHrefs: url.startsWith('http')
                ? { filer: { url, label: 'Open House Clerk disclosure PDF', external: true } }
                : undefined,
              sortValues: { date: s(r.transaction_date_raw) },
            };
          });
        dataset = {
          title: 'Explore Official Stock Trades Across Three Branches',
          subtitle: 'House STOCK Act periodic transaction reports joined with member filer names and districts.',
          searchPlaceholder: 'Search Representative name, ticker, stock, or state (e.g. NVDA, CA)...',
          sourceTable: 'house_disclosure_transactions',
          tabs,
          activeTab,
          filterLabel: 'Action',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('house_disclosure_transactions'),
          scannedRows: txRows.length,
          columns: [
            { key: 'filer', label: 'Representative' },
            { key: 'district', label: 'District', mono: true },
            { key: 'asset', label: 'Asset / Security' },
            { key: 'action', label: 'Action' },
            { key: 'amount', label: 'Amount Range', align: 'right', mono: true },
            { key: 'date', label: 'Trade Date', mono: true },
          ],
          rows,
        };
      } else if (activeTab === 'executive') {
        const [txRows, filRows] = await Promise.all([
          readBoundedParquetSlice(
            manifest,
            'executive_disclosure_transactions',
            ['transaction_id', 'filing_id', 'description_raw', 'transaction_type_raw', 'transaction_date_raw', 'amount_raw', 'source_url'],
            500,
            1000
          ).catch(warnEmpty('dashboardExplorer', 'slice')),
          readBoundedParquetSlice(
            manifest,
            'executive_disclosure_filings',
            ['filing_id', 'official_name', 'position_raw', 'agency_raw', 'source_url'],
            100,
            200
          ).catch(warnEmpty('dashboardExplorer', 'slice')),
        ]);
        const inferAgencyFromPosition = (pos: string, official: string): string => {
          const p = pos.toLowerCase();
          if (p.includes('president') || official.toLowerCase().includes('biden') || official.toLowerCase().includes('harris') || official.toLowerCase().includes('trump')) {
            return 'Executive Office of the President';
          }
          const secMatch = pos.match(/Secretary of (?:the )?(.+)/i);
          if (secMatch) return `Department of ${secMatch[1].trim()}`;
          if (p.includes('attorney general')) return 'Department of Justice';
          return 'Executive Branch';
        };
        const filMap = new Map<string, { official: string; position: string; agency: string; url: string }>();
        for (const f of filRows) {
          const fid = s(f.filing_id);
          if (!fid) continue;
          const official = normalizeDisplayName(s(f.official_name));
          const position = s(f.position_raw);
          const agency = normalizeDisplayName(s(f.agency_raw)) || inferAgencyFromPosition(position, official);
          filMap.set(fid, {
            official,
            position,
            agency,
            url: s(f.source_url),
          });
        }
        const rows: ExplorerRow[] = txRows
          .sort((a, b) => s(b.transaction_date_raw).localeCompare(s(a.transaction_date_raw)))
          .map((r, i) => {
            const fil = filMap.get(s(r.filing_id));
            const ttype = formatStockAction(s(r.transaction_type_raw, 'Transaction'));
            const url = s(r.source_url) || fil?.url || '';
            return {
              id: `ex-tx-${s(r.transaction_id) || i}`,
              _filterVal: fil?.agency || ttype,
              cells: {
                official: fil?.official || 'Executive Official',
                agency: fil?.agency || 'Executive Branch',
                asset: s(r.description_raw, 'Asset'),
                type: ttype,
                amount: s(r.amount_raw, '—'),
                date: s(r.transaction_date_raw).slice(0, 10) || '—',
              },
              cellSubtext: fil?.position
                ? { official: fil.position }
                : undefined,
              cellHrefs: url.startsWith('http')
                ? { official: { url, label: 'Open OGE Form 278-T', external: true } }
                : undefined,
              sortValues: { date: s(r.transaction_date_raw) },
            };
          });
        dataset = {
          title: 'Explore Official Stock Trades Across Three Branches',
          subtitle: 'Executive Branch OGE Form 278-T transactions joined with senior official names and agencies.',
          searchPlaceholder: 'Search official name, agency, or asset...',
          sourceTable: 'executive_disclosure_transactions',
          tabs,
          activeTab,
          filterLabel: 'Agency',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('executive_disclosure_transactions'),
          scannedRows: txRows.length,
          columns: [
            { key: 'official', label: 'Senior Official' },
            { key: 'agency', label: 'Agency' },
            { key: 'asset', label: 'Asset Description' },
            { key: 'type', label: 'Type' },
            { key: 'amount', label: 'Amount Range', align: 'right', mono: true },
            { key: 'date', label: 'Date', mono: true },
          ],
          rows,
        };
      } else {
        const [txRows, repRows] = await Promise.all([
          readBoundedParquetSlice(
            manifest,
            'senate_disclosure_transactions',
            ['report_id', 'row_number', 'transaction_date', 'asset_name', 'ticker', 'transaction_type', 'amount_raw', 'owner', 'source_url'],
            1200,
            2000
          ).catch(warnEmpty('dashboardExplorer', 'slice')),
          readBoundedParquetSlice(
            manifest,
            'senate_disclosure_reports',
            ['report_id', 'first_name', 'last_name', 'filer_label', 'source_url'],
            300,
            500
          ).catch(warnEmpty('dashboardExplorer', 'slice')),
        ]);
        const repMap = new Map<string, { senator: string; url: string }>();
        for (const r of repRows) {
          const rid = s(r.report_id);
          if (!rid) continue;
          const senator = normalizeDisplayName(
            `${s(r.first_name)} ${s(r.last_name)}`.trim() || s(r.filer_label)
          );
          repMap.set(rid, { senator, url: s(r.source_url) });
        }
        const rows: ExplorerRow[] = txRows
          .sort((a, b) => s(b.transaction_date).localeCompare(s(a.transaction_date)))
          .map((r, i) => {
            const rep = repMap.get(s(r.report_id));
            const txType = normalizeDisplayName(s(r.transaction_type, 'Transaction'));
            const ticker = s(r.ticker);
            const url = s(r.source_url) || rep?.url || '';
            return {
              id: `s-tx-${s(r.report_id)}-${s(r.row_number) || i}`,
              _filterVal: txType,
              cells: {
                senator: rep?.senator || 'U.S. Senator',
                asset: ticker && ticker !== '--' ? `${s(r.asset_name)} (${ticker})` : s(r.asset_name),
                type: txType,
                owner: s(r.owner, 'Self'),
                amount: s(r.amount_raw, '—'),
                date: s(r.transaction_date).slice(0, 10) || '—',
              },
              cellHrefs: url.startsWith('http')
                ? { senator: { url, label: 'Open Senate eFD filing', external: true } }
                : undefined,
              sortValues: { date: s(r.transaction_date) },
            };
          });
        dataset = {
          title: 'Explore Official Stock Trades Across Three Branches',
          subtitle: 'Senate eFD periodic transaction reports joined with Senator names and filing links.',
          searchPlaceholder: 'Search Senator name, company, ticker, or amount...',
          sourceTable: 'senate_disclosure_transactions',
          tabs,
          activeTab,
          filterLabel: 'Transaction Type',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('senate_disclosure_transactions'),
          scannedRows: txRows.length,
          columns: [
            { key: 'senator', label: 'Senator' },
            { key: 'asset', label: 'Asset & Ticker' },
            { key: 'type', label: 'Type' },
            { key: 'owner', label: 'Owner' },
            { key: 'amount', label: 'Amount Range', align: 'right', mono: true },
            { key: 'date', label: 'Trade Date', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    case 'insight-judicial-recusal': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'reimbursements', label: 'Travel & Seminar Reimbursements', sourceTable: 'court_financial_disclosure_reimbursements' },
        { id: 'gifts', label: 'Reported Gifts', sourceTable: 'court_financial_disclosure_gifts' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'reimbursements';

      const [discRows, peopleRows] = await Promise.all([
        readBoundedParquetSlice(
          manifest,
          'court_financial_disclosures',
          ['financial_disclosure_id', 'person_id', 'year', 'download_filepath'],
          33000,
          35000
        ).catch(warnEmpty('dashboardExplorer', 'slice')),
        readBoundedParquetSlice(
          manifest,
          'court_people',
          ['person_id', 'name_first', 'name_middle', 'name_last', 'name_suffix', 'slug', 'fjc_id'],
          16500,
          17000
        ).catch(warnEmpty('dashboardExplorer', 'slice')),
      ]);
      const personMap = new Map<string, { name: string; slug: string; fjcId: string }>();
      for (const p of peopleRows) {
        const pid = s(p.person_id);
        if (!pid) continue;
        const name = normalizeJudgeLookupName(
          normalizeDisplayName(
            [s(p.name_first), s(p.name_middle), s(p.name_last), s(p.name_suffix)].filter(Boolean).join(' ')
          )
        );
        personMap.set(pid, { name, slug: s(p.slug), fjcId: s(p.fjc_id) });
      }
      const discMap = new Map<string, { personId: string; year: string }>();
      for (const d of discRows) {
        const did = s(d.financial_disclosure_id);
        if (!did) continue;
        discMap.set(did, { personId: s(d.person_id), year: s(d.year) });
      }

      if (activeTab === 'gifts') {
        const giftRows = await readBoundedParquetSlice(
          manifest,
          'court_financial_disclosure_gifts',
          ['gift_id', 'financial_disclosure_id', 'source', 'description', 'value'],
          2100,
          2500
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = giftRows
          .map((r, i) => {
            const disc = discMap.get(s(r.financial_disclosure_id));
            const person = disc ? personMap.get(disc.personId) : undefined;
            const yr = disc?.year || '—';
            const src = normalizeDisplayName(s(r.source));
            const val = s(r.value);
            const desc = s(r.description);
            const completeness = (src ? 2 : 0) + (val ? 2 : 0) + (desc && desc.length > 12 ? 1 : 0);
            return {
              completeness,
              yrNum: n(yr),
              row: {
                id: `j-gift-${s(r.gift_id) || i}`,
                _filterVal: yr,
                cells: {
                  judge: person?.name || 'Federal Judge',
                  source: src || 'Unspecified source',
                  description: desc || '—',
                  value: val || '—',
                  year: yr,
                },
                cellDestinations: person?.fjcId
                  ? { judge: { kind: 'archetype' as const, archetype: 'federal-judge' as EntityArchetypeId, key: person.fjcId } }
                  : person?.name
                    ? { judge: { kind: 'archetype' as const, archetype: 'federal-judge' as EntityArchetypeId, key: person.name } }
                    : undefined,
                sortValues: { year: n(yr) },
              } as ExplorerRow,
            };
          })
          .sort((a, b) => b.completeness - a.completeness || b.yrNum - a.yrNum)
          .map((x) => x.row);
        dataset = {
          title: 'Explore Federal Judge Travel & Gift Disclosures',
          subtitle: 'Judicial gift disclosures joined with federal judge identities from CourtListener.',
          searchPlaceholder: 'Search judge name, gift source, or description...',
          sourceTable: 'court_financial_disclosure_gifts',
          tabs,
          activeTab,
          filterLabel: 'Filing Year',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('court_financial_disclosure_gifts'),
          scannedRows: giftRows.length,
          columns: [
            { key: 'judge', label: 'Federal Judge' },
            { key: 'source', label: 'Gift Source' },
            { key: 'description', label: 'Description' },
            { key: 'value', label: 'Reported Value', align: 'right', mono: true },
            { key: 'year', label: 'Year', align: 'right', mono: true },
          ],
          rows,
        };
      } else {
        const reimbRows = await readBoundedParquetSlice(
          manifest,
          'court_financial_disclosure_reimbursements',
          ['reimbursement_id', 'financial_disclosure_id', 'source', 'location', 'purpose', 'date_raw'],
          2000,
          3000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = reimbRows
          .map((r, i) => {
            const disc = discMap.get(s(r.financial_disclosure_id));
            const person = disc ? personMap.get(disc.personId) : undefined;
            const yr = disc?.year || '—';
            return {
              yrNum: n(yr),
              row: {
                id: `j-reimb-${s(r.reimbursement_id) || i}`,
                _filterVal: yr,
                cells: {
                  judge: person?.name || 'Federal Judge',
                  source: normalizeDisplayName(s(r.source, 'Sponsor')),
                  location: normalizeDisplayName(s(r.location)) || '—',
                  purpose: s(r.purpose, '—').slice(0, 120),
                  year: yr,
                },
                cellDestinations: person?.fjcId
                  ? { judge: { kind: 'archetype' as const, archetype: 'federal-judge' as EntityArchetypeId, key: person.fjcId } }
                  : person?.name
                    ? { judge: { kind: 'archetype' as const, archetype: 'federal-judge' as EntityArchetypeId, key: person.name } }
                    : undefined,
                sortValues: { year: n(yr) },
              } as ExplorerRow,
            };
          })
          .sort((a, b) => b.yrNum - a.yrNum)
          .map((x) => x.row);
        dataset = {
          title: 'Explore Federal Judge Travel & Gift Disclosures',
          subtitle: 'Privately funded judicial travel and seminar reimbursements joined with judge names.',
          searchPlaceholder: 'Search judge name, law school, sponsor, or location...',
          sourceTable: 'court_financial_disclosure_reimbursements',
          tabs,
          activeTab,
          filterLabel: 'Filing Year',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('court_financial_disclosure_reimbursements'),
          scannedRows: reimbRows.length,
          columns: [
            { key: 'judge', label: 'Federal Judge' },
            { key: 'source', label: 'Funding Source' },
            { key: 'location', label: 'Location' },
            { key: 'purpose', label: 'Purpose' },
            { key: 'year', label: 'Year', align: 'right', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    case 'insight-foreign-footprint': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'fara', label: 'DOJ FARA Foreign Principals', sourceTable: 'fara_foreign_principals' },
        { id: 'lda', label: 'Foreign Entities in Senate LDA', sourceTable: 'lobbying_foreign_entities' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'fara';

      if (activeTab === 'lda') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'lobbying_foreign_entities',
          ['filing_uuid', 'name', 'country_display', 'country', 'contribution', 'ownership_percentage'],
          2000,
          3000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .filter((r) => s(r.name))
          .sort((a, b) => n(b.contribution) - n(a.contribution))
          .map((r, i) => {
            const country = normalizeDisplayName(s(r.country_display || r.country, 'Foreign'));
            const contrib = n(r.contribution);
            const entityName = normalizeDisplayName(s(r.name));
            const uuid = s(r.filing_uuid);
            return {
              id: `lda-fe-${i}`,
              _filterVal: country,
              cells: {
                entity: entityName,
                country,
                contribution: fmtUsd(contrib),
                ownership: n(r.ownership_percentage) > 0 ? `${n(r.ownership_percentage)}%` : '—',
                filing: uuid ? 'View LDA Filing' : '—',
              },
              cellDestinations: {
                entity: { kind: 'search', query: entityName },
              },
              cellHrefs: uuid
                ? {
                    filing: {
                      url: `https://lda.senate.gov/filings/public/filing/${encodeURIComponent(uuid)}/print/`,
                      label: 'Open official Senate LDA filing',
                      external: true,
                    },
                  }
                : undefined,
              sortValues: { contribution: contrib, ownership: n(r.ownership_percentage) },
            };
          });
        dataset = {
          title: 'Explore Foreign Agent Registrations (FARA & LDA)',
          subtitle: 'Foreign parent companies and affiliates disclosed on domestic Senate lobbying filings.',
          searchPlaceholder: 'Search foreign company or country...',
          sourceTable: 'lobbying_foreign_entities',
          tabs,
          activeTab,
          filterLabel: 'Country',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
          sourceTotalRows: tableCount('lobbying_foreign_entities'),
          scannedRows: raw.length,
          columns: [
            { key: 'entity', label: 'Foreign Entity' },
            { key: 'country', label: 'Country' },
            { key: 'contribution', label: 'Contribution', align: 'right', mono: true },
            { key: 'ownership', label: 'Ownership %', align: 'right', mono: true },
            { key: 'filing', label: 'Senate Filing' },
          ],
          rows,
        };
      } else {
        const [fpRows, regRows] = await Promise.all([
          readBoundedParquetSlice(
            manifest,
            'fara_foreign_principals',
            ['registration_number', 'principal_name', 'country', 'registration_date', 'termination_date', 'relationship_status'],
            3500,
            5000
          ).catch(warnEmpty('dashboardExplorer', 'slice')),
          readBoundedParquetSlice(
            manifest,
            'fara_registrants',
            ['registration_number', 'registrant_name'],
            7200,
            7500
          ).catch(warnEmpty('dashboardExplorer', 'slice')),
        ]);
        const regMap = new Map<string, string>();
        for (const r of regRows) {
          const rn = s(r.registration_number);
          if (rn) regMap.set(rn, normalizeDisplayName(s(r.registrant_name)));
        }
        const parseIso = (v: unknown): string => {
          const t = s(v);
          const iso = t.match(/(\d{4})-(\d{2})-(\d{2})/);
          if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
          const mdy = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
          if (mdy) return `${mdy[3]}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
          return '';
        };
        const rows: ExplorerRow[] = fpRows
          .filter((r) => s(r.principal_name))
          .sort((a, b) => {
            const aActive = s(a.termination_date) ? 0 : 1;
            const bActive = s(b.termination_date) ? 0 : 1;
            if (bActive !== aActive) return bActive - aActive;
            return parseIso(b.registration_date).localeCompare(parseIso(a.registration_date));
          })
          .map((r, i) => {
            const regNum = s(r.registration_number);
            const country = normalizeDisplayName(s(r.country, 'Unspecified'));
            const status = s(r.termination_date) ? 'Terminated' : 'Active';
            const regIso = parseIso(r.registration_date) || s(r.registration_date).slice(0, 10) || '—';
            return {
              id: `fara-fp-${regNum}-${i}`,
              _filterVal: country,
              cells: {
                principal: normalizeDisplayName(s(r.principal_name)),
                country,
                registrant: regMap.get(regNum) || `Reg. #${regNum}`,
                regNum: regNum ? `#${regNum}` : '—',
                registered: regIso,
                status,
              },
              cellDestinations: regNum
                ? { principal: { kind: 'archetype', archetype: 'foreign-principal', key: regNum } }
                : undefined,
              sortValues: { registered: regIso },
            };
          });
        dataset = {
          title: 'Explore Foreign Agent Registrations (FARA & LDA)',
          subtitle: 'DOJ Foreign Agents Registration Act principals joined with registered U.S. agents (active registrations sorted first).',
          searchPlaceholder: 'Search foreign principal, country, or U.S. lobbying firm...',
          sourceTable: 'fara_foreign_principals',
          tabs,
          activeTab,
          filterLabel: 'Country',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
          sourceTotalRows: tableCount('fara_foreign_principals'),
          scannedRows: fpRows.length,
          columns: [
            { key: 'principal', label: 'Foreign Principal' },
            { key: 'country', label: 'Country' },
            { key: 'registrant', label: 'U.S. Registrant' },
            { key: 'regNum', label: 'Reg. #', mono: true },
            { key: 'registered', label: 'Registered', mono: true },
            { key: 'status', label: 'Status' },
          ],
          rows,
        };
      }
      break;
    }

    case 'insight-revolving-door': {
      const multi = await getMultiCatalogData();
      const tabs: DashboardExplorerTab[] = [
        { id: 'former', label: 'Former Federal Officials', sourceTable: 'spicyentities.projected_relationships' },
        { id: 'witnesses', label: 'Congressional Witnesses', sourceTable: 'spicyentities.projected_relationships' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'former';
      const targetRel = activeTab === 'witnesses' ? 'testified_representing' : 'former_official_of';
      const matched = multi.edges
        .filter((e) => e.relationshipType === targetRel)
        .sort((a, b) => (b.validFrom || '').localeCompare(a.validFrom || ''));
      const rows: ExplorerRow[] = matched.slice(0, 2500).map((e, i) => {
        const subj = normalizeDisplayName(e.subjectLabel);
        const obj = normalizeDisplayName(e.objectLabel);
        const dateStr = formatCleanDateToken(e.validFrom) || '—';
        return {
          id: `rev-${activeTab}-${i}`,
          _filterVal: obj,
          cells: {
            person: subj,
            org: obj,
            role: cleanRoleDetail(e.roleDetail, subj) || (activeTab === 'witnesses' ? 'Congressional witness' : 'Former official'),
            date: dateStr,
          },
          cellDestinations: {
            person: {
              kind: 'archetype' as const,
              archetype: 'lobbyist-witness' as EntityArchetypeId,
              key: e.subjectId,
            },
            org: {
              kind: 'archetype' as const,
              archetype: (activeTab === 'former' ? 'federal-agency' : 'corporate-family') as EntityArchetypeId,
              key: e.objectId,
            },
          },
          sortValues: { date: e.validFrom || '' },
        };
      });
      dataset = {
        title: 'Explore Revolving-Door Officials & Congressional Witnesses',
        subtitle:
          activeTab === 'witnesses'
            ? 'Individuals who testified before Congress representing companies, trade groups, or agencies.'
            : 'Former federal officials disclosed on Lobbying Disclosure Act filings.',
        searchPlaceholder: 'Search person, agency, company, or role...',
        sourceTable: 'spicyentities.projected_relationships',
        tabs,
        activeTab,
        filterLabel: activeTab === 'former' ? 'Agency / Body' : 'Organization',
        filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
        sourceTotalRows: matched.length,
        scannedRows: rows.length,
        columns: [
          { key: 'person', label: 'Person' },
          { key: 'org', label: activeTab === 'former' ? 'Former Agency / Body' : 'Represented Organization' },
          { key: 'role', label: 'Disclosed Role' },
          { key: 'date', label: 'Date / Filed', mono: true },
        ],
        rows,
      };
      break;
    }

    case 'insight-pre-flagged-conflicts': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'relationship-conflict', label: 'Source Data Discrepancy Flags', sourceTable: 'spicyentities.projected_relationships' },
        { id: 'revolving-door', label: 'Former Federal Officials', sourceTable: 'spicyentities.projected_relationships' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'relationship-conflict';
      const res = await queryConflictTriangles(activeTab, 80);
      const rows: ExplorerRow[] = res.items.map((item, i) => ({
        id: `conf-${item.id}-${i}`,
        _filterVal: formatRelationshipLabel(item.relationshipType),
        cells: {
          person: normalizeDisplayName(item.officialName),
          relation: formatRelationshipLabel(item.relationshipType),
          org: normalizeDisplayName(item.organizationName),
          detail: cleanRoleDetail(item.roleDetail, item.officialName) || '—',
          category: item.conflictKind === 'relationship-conflict' ? 'Data discrepancy flag' : 'Former official',
        },
        cellDestinations: {
          ...(item.subjectDestination ? { person: item.subjectDestination } : {}),
          ...(item.objectDestination ? { org: item.objectDestination } : {}),
        },
      }));
      dataset = {
        title: 'Explore Source Data Conflict Flags & Former Officials',
        subtitle: 'Data discrepancy flags highlight disagreements between federal registries (not findings of misconduct); former official rows are kept in a separate tab.',
        searchPlaceholder: 'Search person, organization, or role...',
        sourceTable: 'spicyentities.projected_relationships',
        tabs,
        activeTab,
        filterLabel: 'Relationship',
        filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
        sourceTotalRows: res.totalConflicts,
        scannedRows: rows.length,
        columns: [
          { key: 'person', label: 'Person or Organization' },
          { key: 'relation', label: 'Relationship' },
          { key: 'org', label: 'Connected Entity' },
          { key: 'detail', label: 'Detail' },
          { key: 'category', label: 'Category' },
        ],
        rows,
      };
      break;
    }

    // ------------------------------------------------------------------
    // 4. LEGISLATION
    // ------------------------------------------------------------------
    case 'insight-bill-diffs': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'diffs', label: 'Bill Version Comparisons', sourceTable: 'section_diffs' },
        { id: 'sections', label: 'Section-Level Changes', sourceTable: 'section_diff_items' },
        { id: 'bills', label: 'Bills & Resolutions', sourceTable: 'bill_subjects' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'diffs';

      const billRows = await readBoundedParquetSlice(
        manifest,
        'congress_bills',
        ['bill_id', 'congress', 'bill_type', 'bill_number', 'title', 'policy_area'],
        10000,
        15000,
        { fromHead: true }
      ).catch(warnEmpty('dashboardExplorer', 'slice'));
      const billMap = new Map<string, { code: string; title: string; policy: string; congress: string }>();
      for (const b of billRows) {
        const bid = s(b.bill_id);
        if (!bid) continue;
        billMap.set(bid, {
          code: fmtBillCode(s(b.bill_type), s(b.bill_number)),
          title: s(b.title),
          policy: s(b.policy_area),
          congress: s(b.congress),
        });
      }

      const parseBillIdLabel = (bid: string): string => {
        const m = bid.match(/^(\d+)-([a-z]+)-(\d+)$/i);
        if (!m) return bid;
        return `${fmtBillCode(m[2], m[3])} (${m[1]}th)`;
      };

      if (activeTab === 'sections') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'section_diff_items',
          ['bill_id', 'from_version_code', 'to_version_code', 'op', 'section_number', 'heading', 'financial_amounts_changed'],
          2500,
          3500
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .map((r, i) => {
            const bid = s(r.bill_id);
            const b = billMap.get(bid);
            const rawOp = s(r.op, 'modified').toLowerCase();
            const op = normalizeDisplayName(rawOp);
            const heading = s(r.heading);
            const secNum = s(r.section_number);
            const isSubstantive = rawOp !== 'unchanged' && rawOp !== 'equal' ? 2 : 0;
            const hasHeading = heading && heading !== '0' ? 2 : 0;
            const hasDollar = r.financial_amounts_changed ? 1 : 0;
            return {
              score: isSubstantive + hasHeading + hasDollar,
              row: {
                id: `sdi-${bid}-${i}`,
                _filterVal: op,
                cells: {
                  bill: b ? `${b.code} (${b.congress}th)` : parseBillIdLabel(bid),
                  section:
                    [secNum && secNum !== '0' ? `Sec. ${secNum}` : '', heading].filter(Boolean).join(' — ') ||
                    (rawOp === 'unchanged' ? 'Unchanged statutory provision' : 'Statutory text revision'),
                  versions: `${formatBillVersionCode(s(r.from_version_code))} → ${formatBillVersionCode(s(r.to_version_code))}`,
                  op,
                  dollarFlag: r.financial_amounts_changed ? 'Dollar figures changed' : '—',
                },
                cellSubtext: b?.title
                  ? { bill: b.title.slice(0, 96) }
                  : undefined,
                cellDestinations: bid
                  ? { bill: { kind: 'archetype' as const, archetype: 'bill-diff' as EntityArchetypeId, key: bid } }
                  : undefined,
              } as ExplorerRow,
            };
          })
          .sort((a, b) => b.score - a.score)
          .map((x) => x.row);
        dataset = {
          title: 'Explore Bill Version Changes & Section Diffs',
          subtitle: 'Individual statutory sections added, modified, or removed between sequential versions of congressional bills.',
          searchPlaceholder: 'Search bill number, section heading, or policy topic...',
          sourceTable: 'section_diff_items',
          tabs,
          activeTab,
          filterLabel: 'Change Type',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('section_diff_items'),
          scannedRows: raw.length,
          columns: [
            { key: 'bill', label: 'Bill' },
            { key: 'section', label: 'Section & Heading' },
            { key: 'versions', label: 'Versions' },
            { key: 'op', label: 'Change' },
            { key: 'dollarFlag', label: 'Fiscal Flag' },
          ],
          rows,
        };
      } else {
        const raw = await readBoundedParquetSlice(
          manifest,
          'section_diffs',
          ['bill_id', 'from_version_code', 'to_version_code', 'to_version_date', 'added_count', 'modified_count', 'removed_count', 'item_count'],
          2000,
          3000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .sort((a, b) => {
            const aHasTitle = billMap.has(s(a.bill_id)) ? 1 : 0;
            const bHasTitle = billMap.has(s(b.bill_id)) ? 1 : 0;
            if (bHasTitle !== aHasTitle) return bHasTitle - aHasTitle;
            return (
              n(b.added_count) + n(b.modified_count) + n(b.removed_count) -
              (n(a.added_count) + n(a.modified_count) + n(a.removed_count))
            );
          })
          .map((r, i) => {
            const bid = s(r.bill_id);
            const b = billMap.get(bid);
            const added = n(r.added_count);
            const mod = n(r.modified_count);
            const rem = n(r.removed_count);
            const changed = added + mod + rem;
            const billCode = b ? `${b.code} (${b.congress}th)` : parseBillIdLabel(bid);
            const toStage = formatBillVersionCode(s(r.to_version_code));
            return {
              id: `sd-${bid}-${i}`,
              _filterVal: b?.policy || toStage || 'Other',
              cells: {
                bill: billCode,
                title: b?.title || `${billCode} — Version Revision`,
                versions: `${formatBillVersionCode(s(r.from_version_code))} → ${toStage}`,
                changes: `+${added} / ~${mod} / -${rem}`,
                date: s(r.to_version_date).slice(0, 10) || '—',
              },
              cellDestinations: bid
                ? {
                    bill: { kind: 'archetype', archetype: 'bill-diff', key: bid },
                    title: { kind: 'archetype', archetype: 'bill-diff', key: bid },
                  }
                : undefined,
              sortValues: { changes: changed, date: s(r.to_version_date) },
            };
          });
        dataset = {
          title: 'Explore Bill Version Changes & Section Diffs',
          subtitle: 'Congressional bill version pairs joined with full bill titles — click any bill to inspect section-by-section diffs.',
          searchPlaceholder: 'Search bill number, title, or version stage (e.g. H.R., Appropriations, Enrolled)...',
          sourceTable: 'section_diffs',
          tabs,
          activeTab,
          filterLabel: 'Policy Area / Stage',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('section_diffs'),
          scannedRows: raw.length,
          columns: [
            { key: 'bill', label: 'Bill', mono: true },
            { key: 'title', label: 'Bill Title' },
            { key: 'versions', label: 'Version Transition' },
            { key: 'changes', label: 'Add / Mod / Rem', align: 'right', mono: true },
            { key: 'date', label: 'Version Date', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    case 'insight-scorecards': {
      const [ratingRows, linkRows, scorecardRows, memberRows] = await Promise.all([
        readBoundedParquetSlice(
          manifest,
          'scorecard_member_ratings',
          ['scorecard_id', 'metric_id', 'publisher_member_key', 'value_text', 'value_number', 'value_status_text', 'source_url'],
          6000,
          8000
        ).catch(warnEmpty('dashboardExplorer', 'slice')),
        readBoundedParquetSlice(
          manifest,
          'scorecard_member_links',
          ['scorecard_id', 'publisher_member_key', 'bioguide_id'],
          220000,
          250000
        ).catch(warnEmpty('dashboardExplorer', 'slice')),
        readBoundedParquetSlice(
          manifest,
          'scorecards',
          ['scorecard_id', 'publisher_name_text', 'title', 'congress_text', 'year_text', 'source_url'],
          500,
          600
        ).catch(warnEmpty('dashboardExplorer', 'slice')),
        readBoundedParquetSlice(
          manifest,
          'members',
          ['bioguide_id', 'name_official_full', 'name_first', 'name_last', 'current_term_party', 'current_term_state'],
          15000,
          20000
        ).catch(warnEmpty('dashboardExplorer', 'slice')),
      ]);
      const memberByBio = new Map<string, { name: string; meta: string }>();
      for (const m of memberRows) {
        const bio = s(m.bioguide_id);
        if (!bio) continue;
        const name = normalizeDisplayName(
          s(m.name_official_full) || `${s(m.name_first)} ${s(m.name_last)}`.trim()
        );
        const party = s(m.current_term_party);
        const state = s(m.current_term_state);
        memberByBio.set(bio, {
          name,
          meta: [party ? party.charAt(0) : '', state].filter(Boolean).join('-'),
        });
      }
      const linkMap = new Map<string, string>();
      for (const l of linkRows) {
        const sc = s(l.scorecard_id);
        const mk = s(l.publisher_member_key);
        const bio = s(l.bioguide_id);
        if (sc && mk && bio) linkMap.set(`${sc}::${mk}`, bio);
      }
      const scMeta = new Map<string, { label: string; publisher: string; url: string }>();
      for (const sc of scorecardRows) {
        const id = s(sc.scorecard_id);
        if (!id) continue;
        const pub = s(sc.publisher_name_text);
        const title = s(sc.title);
        const period = s(sc.year_text) || (s(sc.congress_text) ? `${s(sc.congress_text)}th Congress` : '');
        const label = [pub, title || period].filter(Boolean).join(' — ') || normalizeDisplayName(id.replace(/[:_-]+/g, ' '));
        scMeta.set(id, { label, publisher: pub || label, url: s(sc.source_url) });
      }
      const seenPair = new Set<string>();
      const rows: ExplorerRow[] = [];
      for (let i = 0; i < ratingRows.length; i++) {
        const r = ratingRows[i];
        const metric = s(r.metric_id).toLowerCase();
        if (metric === 'possible_score' || metric === 'votes_possible' || metric === 'total_votes') continue;
        const scId = s(r.scorecard_id);
        const mkey = s(r.publisher_member_key);
        const bio = linkMap.get(`${scId}::${mkey}`) || (memberByBio.has(mkey) ? mkey : '');
        const member = bio ? memberByBio.get(bio) : undefined;
        // Skip unresolved raw URI / opaque numeric publisher keys so zero technical IDs leak into the table
        if (!member) continue;
        const dedupeKey = `${scId}::${bio}`;
        if (seenPair.has(dedupeKey)) continue;
        seenPair.add(dedupeKey);
        const meta = scMeta.get(scId);
        const scLabel = meta?.label || normalizeDisplayName(scId.replace(/[:_-]+/g, ' '));
        const url = s(r.source_url) || meta?.url || '';
        const valNum = n(r.value_number);
        const scoreText = s(r.value_text) || (Number.isFinite(valNum) ? `${valNum}%` : '—');
        rows.push({
          id: `sc-rat-${scId}-${bio}-${i}`,
          _filterVal: meta?.publisher || scLabel,
          cells: {
            member: member.meta ? `${member.name} (${member.meta})` : member.name,
            scorecard: scLabel,
            score: scoreText,
            status: normalizeDisplayName(s(r.value_status_text, 'Rated')),
          },
          cellDestinations: {
            member: { kind: 'archetype', archetype: 'member-of-congress', key: bio },
          },
          cellHrefs: url.startsWith('http')
            ? { scorecard: { url, label: 'Open published scorecard', external: true } }
            : undefined,
          sortValues: { score: valNum },
        });
      }
      dataset = {
        title: 'Explore Lawmaker Advocacy Scorecard Ratings',
        subtitle: 'Published individual lawmaker scores across advocacy scorecards, matched to official Congressional Bioguide profiles.',
        searchPlaceholder: 'Search lawmaker name, state, or advocacy group...',
        sourceTable: 'scorecard_member_ratings',
        activeTab: 'default',
        filterLabel: 'Publisher',
        filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
        sourceTotalRows: tableCount('scorecard_member_ratings'),
        scannedRows: ratingRows.length,
        columns: [
          { key: 'member', label: 'Lawmaker' },
          { key: 'scorecard', label: 'Scorecard Edition' },
          { key: 'score', label: 'Score', align: 'right', mono: true },
          { key: 'status', label: 'Status' },
        ],
        rows,
      };
      break;
    }

    case 'insight-hearing-intelligence': {
      const raw = await readBoundedParquetSlice(
        manifest,
        'hearing_transcripts',
        ['package_id', 'congress', 'chamber', 'title', 'held_date', 'date_issued', 'jacket_number', 'detail_source_url'],
        2000,
        3000
      ).catch(warnEmpty('dashboardExplorer', 'slice'));
      const rows: ExplorerRow[] = raw
        .filter((r) => s(r.title))
        .sort((a, b) => s(b.held_date || b.date_issued).localeCompare(s(a.held_date || a.date_issued)))
        .map((r, i) => {
          const pid = s(r.package_id);
          const chamber = normalizeDisplayName(s(r.chamber, 'Congress'));
          const date = s(r.held_date || r.date_issued).slice(0, 10);
          return {
            id: `hear-${pid || i}`,
            _filterVal: chamber,
            cells: {
              title: normalizeHearingTitle(s(r.title)),
              chamber,
              congress: s(r.congress) ? `${s(r.congress)}th` : '—',
              date: date || '—',
              jacket: s(r.jacket_number) || pid || '—',
            },
            cellDestinations: pid
              ? { title: { kind: 'archetype', archetype: 'hearing-video', key: pid } }
              : undefined,
            cellHrefs: pid
              ? {
                  jacket: {
                    url: `https://www.govinfo.gov/app/details/${encodeURIComponent(pid)}`,
                    label: `Open ${pid} on GovInfo.gov`,
                    external: true,
                  },
                }
              : undefined,
            sortValues: { date },
          };
        });
      dataset = {
        title: 'Explore Congressional Hearing Transcripts',
        subtitle: 'Searchable House, Senate, and Joint committee hearing transcripts with GovInfo links.',
        searchPlaceholder: 'Search hearing title, topic, committee, or package ID...',
        sourceTable: 'hearing_transcripts',
        activeTab: 'default',
        filterLabel: 'Chamber',
        filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
        sourceTotalRows: tableCount('hearing_transcripts'),
        scannedRows: raw.length,
        columns: [
          { key: 'title', label: 'Hearing Title' },
          { key: 'chamber', label: 'Chamber' },
          { key: 'congress', label: 'Congress', mono: true },
          { key: 'date', label: 'Held Date', mono: true },
          { key: 'jacket', label: 'GovInfo / Jacket', mono: true },
        ],
        rows,
      };
      break;
    }

    case 'insight-exec-leg-friction': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'orders', label: 'Executive Orders', sourceTable: 'executive_order_observations' },
        { id: 'saps', label: 'White House Bill Statements (SAPs)', sourceTable: 'administration_policy_statements' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'orders';

      if (activeTab === 'saps') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'administration_policy_statements',
          ['statement_id', 'administration', 'congress', 'document_title', 'date_issued', 'archived_pdf_url'],
          2000,
          3000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .filter((r) => s(r.document_title))
          .sort((a, b) => s(b.date_issued).localeCompare(s(a.date_issued)))
          .map((r, i) => {
            const admin = formatAdministrationTag(s(r.administration, 'Administration'));
            const url = s(r.archived_pdf_url);
            return {
              id: `sap-${s(r.statement_id) || i}`,
              _filterVal: admin,
              cells: {
                title: s(r.document_title),
                admin,
                congress: s(r.congress) ? `${s(r.congress)}th` : '—',
                date: s(r.date_issued).slice(0, 10) || '—',
              },
              cellHrefs: url.startsWith('http')
                ? { title: { url, label: 'Read official SAP PDF', external: true } }
                : undefined,
              sortValues: { date: s(r.date_issued) },
            };
          });
        dataset = {
          title: 'Explore Executive Orders & White House Bill Statements',
          subtitle: 'Official OMB Statements of Administration Policy announcing White House positions and veto threats on legislation.',
          searchPlaceholder: 'Search bill number, policy topic, or administration...',
          sourceTable: 'administration_policy_statements',
          tabs,
          activeTab,
          filterLabel: 'Administration',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('administration_policy_statements'),
          scannedRows: raw.length,
          columns: [
            { key: 'title', label: 'Statement Title & Bill' },
            { key: 'admin', label: 'Administration' },
            { key: 'congress', label: 'Congress', mono: true },
            { key: 'date', label: 'Issued', mono: true },
          ],
          rows,
        };
      } else {
        const raw = await readBoundedParquetSlice(
          manifest,
          'executive_order_observations',
          ['executive_order_number', 'document_number', 'title', 'president_name', 'signing_date'],
          1600,
          2000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .filter((r) => s(r.title))
          .sort((a, b) => s(b.signing_date).localeCompare(s(a.signing_date)))
          .map((r, i) => {
            const eo = s(r.executive_order_number);
            const pres = normalizeDisplayName(s(r.president_name, 'President'));
            return {
              id: `eo-${eo || s(r.document_number) || i}`,
              _filterVal: pres,
              cells: {
                eo: eo ? `EO ${eo}` : s(r.document_number) || 'Order',
                title: s(r.title),
                president: pres,
                signed: s(r.signing_date).slice(0, 10) || '—',
              },
              cellDestinations: eo || s(r.document_number)
                ? {
                    eo: { kind: 'archetype', archetype: 'executive-order', key: eo || s(r.document_number) },
                    title: { kind: 'archetype', archetype: 'executive-order', key: eo || s(r.document_number) },
                  }
                : undefined,
              sortValues: { signed: s(r.signing_date), eo: n(eo) },
            };
          });
        dataset = {
          title: 'Explore Executive Orders & White House Bill Statements',
          subtitle: 'Full searchable archive of Presidential Executive Orders — click any order to read full text and legal references.',
          searchPlaceholder: 'Search EO number, title, topic, or President...',
          sourceTable: 'executive_order_observations',
          tabs,
          activeTab,
          filterLabel: 'President',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('executive_order_observations'),
          scannedRows: raw.length,
          columns: [
            { key: 'eo', label: 'Order #', mono: true },
            { key: 'title', label: 'Executive Order Title' },
            { key: 'president', label: 'President' },
            { key: 'signed', label: 'Signed Date', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    case 'insight-popular-act-churn': {
      const res = await queryLivingLawLineage('', 60);
      const rows: ExplorerRow[] = res.items.map((item, i) => ({
        id: `law-${i}`,
        _filterVal: item.uscTitle ? `Title ${item.uscTitle}` : 'Other',
        cells: {
          name: item.name,
          usc: item.uscTitle && item.uscSection ? `${item.uscTitle} U.S.C. § ${item.uscSection}` : item.uscTitle ? `Title ${item.uscTitle}` : '—',
          stat: item.statutesAtLarge || '—',
          table3: item.table3Key || '—',
        },
        cellDestinations: {
          name: {
            kind: 'archetype' as const,
            archetype: 'popular-act' as EntityArchetypeId,
            key: item.name,
          },
        },
      }));
      dataset = {
        title: 'Look Up Federal Laws by Popular Name',
        subtitle: 'Search federal statutes by popular name, U.S. Code title, or Statutes at Large citation.',
        searchPlaceholder: 'Search any law (e.g. Clean Water Act, Social Security, Title 42)...',
        sourceTable: 'refspec.popular_acts',
        activeTab: 'default',
        filterLabel: 'U.S. Code Title',
        filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
        sourceTotalRows: res.totalPopularActs,
        scannedRows: rows.length,
        columns: [
          { key: 'name', label: 'Popular Act Name' },
          { key: 'usc', label: 'U.S. Code Citation', mono: true, officialIdType: 'usc' },
          { key: 'stat', label: 'Statutes at Large', mono: true, officialIdType: 'stat' },
          { key: 'table3', label: 'Public Law / Table III', mono: true, officialIdType: 'plaw' },
        ],
        rows,
      };
      break;
    }

    // ------------------------------------------------------------------
    // 5. RULEMAKING & OVERSIGHT
    // ------------------------------------------------------------------
    case 'insight-rulemaking': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'reviews', label: 'OIRA Regulatory Reviews', sourceTable: 'oira_reviews' },
        { id: 'meetings', label: 'Outside Stakeholder Meetings', sourceTable: 'oira_meetings' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'reviews';

      if (activeTab === 'meetings') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'oira_meetings',
          ['meeting_id', 'rin', 'agency_name', 'agency_code', 'title', 'meeting_date', 'requestor_organization', 'requestor_name', 'url'],
          1200,
          1500
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .sort((a, b) => s(b.meeting_date).localeCompare(s(a.meeting_date)))
          .map((r, i) => {
            const agency = s(r.agency_name || r.agency_code, 'Agency');
            const rin = s(r.rin);
            const url = s(r.url);
            return {
              id: `oira-m-${s(r.meeting_id) || i}`,
              _filterVal: agency,
              cells: {
                org: normalizeDisplayName(s(r.requestor_organization || r.requestor_name, 'Stakeholder')),
                title: s(r.title, rin || 'Regulatory Meeting'),
                agency,
                rin: rin || '—',
                date: s(r.meeting_date).slice(0, 10) || '—',
              },
              cellDestinations: {
                ...(rin ? { title: { kind: 'archetype', archetype: 'federal-rule', key: rin } } : {}),
                agency: { kind: 'archetype', archetype: 'federal-agency', key: s(r.agency_code) || agency },
              },
              cellHrefs: url.startsWith('http')
                ? { date: { url, label: 'Open OIRA meeting log', external: true } }
                : undefined,
              sortValues: { date: s(r.meeting_date) },
            };
          });
        dataset = {
          title: 'Explore Federal Rulemaking & OIRA Stakeholder Meetings',
          subtitle: 'Outside lobbyists, companies, and advocacy groups meeting with White House OIRA officials on pending rules.',
          searchPlaceholder: 'Search organization, rule title, agency, or RIN...',
          sourceTable: 'oira_meetings',
          tabs,
          activeTab,
          filterLabel: 'Agency',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('oira_meetings'),
          scannedRows: raw.length,
          columns: [
            { key: 'org', label: 'Requesting Organization' },
            { key: 'title', label: 'Rule Title' },
            { key: 'agency', label: 'Agency' },
            { key: 'rin', label: 'RIN', mono: true, officialIdType: 'rin' },
            { key: 'date', label: 'Meeting Date', mono: true },
          ],
          rows,
        };
      } else {
        const raw = await readBoundedParquetSlice(
          manifest,
          'oira_reviews',
          ['rin', 'agency_code', 'agency_name', 'title', 'stage', 'review_status', 'received_date', 'review_days', 'economically_significant'],
          2500,
          4000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .filter((r) => s(r.title))
          .sort((a, b) => s(b.received_date).localeCompare(s(a.received_date)))
          .map((r, i) => {
            const agency = s(r.agency_name || r.agency_code, 'Agency');
            const rin = s(r.rin);
            const days = n(r.review_days);
            return {
              id: `oira-r-${rin || i}`,
              _filterVal: agency,
              cells: {
                title: s(r.title),
                agency,
                rin: rin || '—',
                stage: s(r.stage, 'Review'),
                status: s(r.review_status, '—'),
                days: days > 0 ? `${Math.round(days)}d` : '—',
                received: s(r.received_date).slice(0, 10) || '—',
              },
              cellDestinations: {
                ...(rin ? { title: { kind: 'archetype', archetype: 'federal-rule', key: rin } } : {}),
                agency: { kind: 'archetype', archetype: 'federal-agency', key: s(r.agency_code) || agency },
              },
              sortValues: { days, received: s(r.received_date) },
            };
          });
        dataset = {
          title: 'Explore Federal Rulemaking & OIRA Stakeholder Meetings',
          subtitle: 'Active and concluded White House OIRA regulatory reviews with agency links and review clocks.',
          searchPlaceholder: 'Search rule title, agency, RIN, or stage...',
          sourceTable: 'oira_reviews',
          tabs,
          activeTab,
          filterLabel: 'Agency',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('oira_reviews'),
          scannedRows: raw.length,
          columns: [
            { key: 'title', label: 'Regulation Title' },
            { key: 'agency', label: 'Agency' },
            { key: 'rin', label: 'RIN', mono: true, officialIdType: 'rin' },
            { key: 'stage', label: 'Stage' },
            { key: 'days', label: 'Days', align: 'right', mono: true },
            { key: 'received', label: 'Received', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    case 'insight-loper-bright-risk': {
      const raw = await readBoundedParquetSlice(
        manifest,
        'court_dockets',
        ['cl_docket_id', 'case_name', 'court', 'docket_number', 'date_filed', 'nature_of_suit', 'cause', 'assigned_to'],
        2500,
        4000
      ).catch(warnEmpty('dashboardExplorer', 'slice'));
      const rows: ExplorerRow[] = raw
        .filter((r) => s(r.case_name))
        .sort((a, b) => s(b.date_filed).localeCompare(s(a.date_filed)))
        .map((r, i) => {
          const did = s(r.cl_docket_id);
          const court = formatCourtName(s(r.court, 'Federal Court'));
          return {
            id: `apa-dock-${did || i}`,
            _filterVal: court,
            cells: {
              caseName: normalizeCaseName(s(r.case_name)),
              court,
              docket: s(r.docket_number) || '—',
              suit: formatNatureOfSuit(s(r.nature_of_suit || r.cause, 'Administrative Review')),
              judge: normalizeJudgeLookupName(normalizeDisplayName(s(r.assigned_to))) || '—',
              filed: s(r.date_filed).slice(0, 10) || '—',
            },
            cellHrefs: {
              caseName: {
                url: did
                  ? `https://www.courtlistener.com/docket/${encodeURIComponent(did)}/`
                  : `https://www.courtlistener.com/?q=${encodeURIComponent(s(r.case_name))}`,
                label: 'Inspect docket on CourtListener',
                external: true,
              },
            },
            sortValues: { filed: s(r.date_filed) },
          };
        });
      dataset = {
        title: 'Explore Administrative Law Court Challenges (APA)',
        subtitle: 'Federal court dockets challenging agency actions under the Administrative Procedure Act, linked directly to CourtListener.',
        searchPlaceholder: 'Search case name, agency defendant (e.g. EPA, HHS, SEC), court, or docket...',
        sourceTable: 'court_dockets',
        activeTab: 'default',
        filterLabel: 'Federal Court',
        filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
        sourceTotalRows: tableCount('court_dockets'),
        scannedRows: raw.length,
        columns: [
          { key: 'caseName', label: 'Case Name' },
          { key: 'court', label: 'Court' },
          { key: 'docket', label: 'Docket #', mono: true },
          { key: 'suit', label: 'Nature of Suit' },
          { key: 'judge', label: 'Assigned Judge' },
          { key: 'filed', label: 'Filed', mono: true },
        ],
        rows,
      };
      break;
    }

    case 'insight-telecom-independent': {
      const raw = await readBoundedParquetSlice(
        manifest,
        'fcc_filings',
        ['id_submission', 'bureaus', 'date_received', 'submission_type', 'proceedings', 'filers'],
        2000,
        3000
      ).catch(warnEmpty('dashboardExplorer', 'slice'));
      const rows: ExplorerRow[] = raw
        .sort((a, b) => s(b.date_received).localeCompare(s(a.date_received)))
        .map((r, i) => {
          const procs = Array.isArray(r.proceedings) ? (r.proceedings as Record<string, unknown>[]) : [];
          const filers = Array.isArray(r.filers) ? (r.filers as Record<string, unknown>[]) : [];
          const bureaus = Array.isArray(r.bureaus) ? (r.bureaus as Record<string, unknown>[]) : [];
          const p0 = procs[0] ?? {};
          const f0 = filers[0] ?? {};
          const b0 = bureaus[0] ?? {};
          const subId = s(r.id_submission);
          const procNum = s(p0.name || p0.id_proceeding);
          const procDesc = s(p0.description_display || p0.description);
          const bureau = s(b0.name || p0.bureau_name, 'FCC')
            .replace(/\s+&\s+/g, ' and ')
            .replace(/\s+/g, ' ');
          const filer = normalizeDisplayName(s(f0.name, 'Public Filer'));
          return {
            id: `fcc-f-${subId || i}`,
            _filterVal: bureau,
            cells: {
              proceeding: procDesc || (procNum ? `Proceeding ${procNum}` : 'FCC Filing'),
              docket: procNum || '—',
              filer,
              bureau,
              received: s(r.date_received).slice(0, 10) || '—',
            },
            cellHrefs: subId
              ? {
                  docket: {
                    url: `https://www.fcc.gov/ecfs/document/${encodeURIComponent(subId)}/1`,
                    label: 'Open FCC ECFS filing',
                    external: true,
                  },
                }
              : undefined,
            sortValues: { received: s(r.date_received) },
          };
        });
      dataset = {
        title: 'Explore FCC ECFS Proceedings & Filings',
        subtitle: 'Public comments, orders, and ex parte submissions filed at the Federal Communications Commission.',
        searchPlaceholder: 'Search proceeding topic, docket number, filer, or bureau...',
        sourceTable: 'fcc_filings',
        activeTab: 'default',
        filterLabel: 'FCC Bureau',
        filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
        sourceTotalRows: tableCount('fcc_filings'),
        scannedRows: raw.length,
        columns: [
          { key: 'proceeding', label: 'Proceeding Subject' },
          { key: 'docket', label: 'Docket', mono: true },
          { key: 'filer', label: 'Filer' },
          { key: 'bureau', label: 'Bureau' },
          { key: 'received', label: 'Received', mono: true },
        ],
        rows,
      };
      break;
    }

    case 'insight-gao-oversight': {
      const raw = await readBoundedParquetSlice(
        manifest,
        'gao_recommendations',
        ['recommendation_id', 'publication_number', 'publication_title', 'publication_date', 'agency', 'status', 'priority', 'recommendation'],
        3000,
        5000
      ).catch(warnEmpty('dashboardExplorer', 'slice'));
      const rows: ExplorerRow[] = raw
        .filter((r) => s(r.publication_title))
        .sort((a, b) => s(b.publication_date).localeCompare(s(a.publication_date)))
        .map((r, i) => {
          const pub = s(r.publication_number);
          const agency = s(r.agency, 'Federal Agency');
          const status = s(r.status, 'Open');
          return {
            id: `gao-r-${s(r.recommendation_id) || i}`,
            _filterVal: status,
            cells: {
              report: pub || 'GAO Report',
              title: s(r.publication_title),
              agency,
              status: s(r.priority).toLowerCase().includes('priority') ? `${status} (Priority)` : status,
              date: s(r.publication_date).slice(0, 10) || '—',
            },
            cellSubtext: s(r.recommendation)
              ? { title: s(r.recommendation).slice(0, 140) }
              : undefined,
            cellDestinations: {
              agency: { kind: 'archetype', archetype: 'federal-agency', key: agency },
            },
            cellHrefs: pub
              ? {
                  report: {
                    url: `https://www.gao.gov/products/${encodeURIComponent(pub.toLowerCase())}`,
                    label: `Read ${pub} on GAO.gov`,
                    external: true,
                  },
                }
              : undefined,
            sortValues: { date: s(r.publication_date) },
          };
        });
      dataset = {
        title: 'Explore GAO Watchdog Audits & Open Recommendations',
        subtitle: 'Searchable Government Accountability Office recommendations by agency, status, and priority.',
        searchPlaceholder: 'Search GAO report number, agency, or oversight topic...',
        sourceTable: 'gao_recommendations',
        activeTab: 'default',
        filterLabel: 'Recommendation Status',
        filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
        sourceTotalRows: tableCount('gao_recommendations'),
        scannedRows: raw.length,
        columns: [
          { key: 'report', label: 'Report #', mono: true, officialIdType: 'gao' },
          { key: 'title', label: 'Audit Title & Recommendation' },
          { key: 'agency', label: 'Agency' },
          { key: 'status', label: 'Status' },
          { key: 'date', label: 'Published', mono: true },
        ],
        rows,
      };
      break;
    }

    // ------------------------------------------------------------------
    // 6. HEALTHCARE
    // ------------------------------------------------------------------
    case 'insight-healthcare': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'partd', label: 'Medicare Part D Drugs', sourceTable: 'cms_part_d_drug_spending' },
        { id: 'medicaid', label: 'Medicaid Drugs', sourceTable: 'cms_medicaid_drug_spending' },
        { id: 'partb', label: 'Medicare Part B Biologics', sourceTable: 'cms_part_b_drug_spending' },
        { id: 'hospitals', label: 'Hospital Cost Reports (2010)', sourceTable: 'hospital_cost_reports' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'partd';

      if (activeTab === 'hospitals') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'hospital_cost_reports',
          ['report_id', 'ccn', 'form', 'cohort_year', 'report_status_raw', 'fiscal_begin', 'fiscal_end', 'period_days'],
          2400,
          2500
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw.map((r, i) => {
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
        dataset = {
          title: 'Explore Medicare/Medicaid Drug Spending & Hospital Reports',
          subtitle: 'CMS HCRIS hospital cost report filings (note: available archive reflects the 2010 reporting cohort).',
          searchPlaceholder: 'Search CMS Certification Number (CCN) or status...',
          sourceTable: 'hospital_cost_reports',
          tabs,
          activeTab,
          filterLabel: 'Report Status',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('hospital_cost_reports'),
          scannedRows: raw.length,
          scopeNote: 'Historical cohort note: CMS hospital cost report extract currently covers FY 2010 reports.',
          columns: [
            { key: 'ccn', label: 'Hospital CCN', mono: true },
            { key: 'form', label: 'CMS Form', mono: true },
            { key: 'cohort', label: 'Cohort Year', mono: true },
            { key: 'period', label: 'Fiscal Period', mono: true },
            { key: 'status', label: 'Status' },
          ],
          rows,
        };
      } else if (activeTab === 'partb') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'cms_part_b_drug_spending',
          ['hcpcs_code', 'brand_name', 'generic_name', 'benefit_year', 'total_spending_usd', 'beneficiaries', 'spending_per_beneficiary_usd'],
          850,
          1000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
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
                spending: fmtUsd(spend),
                beneficiaries: n(r.beneficiaries).toLocaleString('en-US'),
                year: yr || '—',
              },
              cellDestinations: brand
                ? { brand: { kind: 'search', query: brand } }
                : undefined,
              sortValues: { spending: spend, beneficiaries: n(r.beneficiaries) },
            };
          });
        dataset = {
          title: 'Explore Medicare/Medicaid Drug Spending & Hospital Reports',
          subtitle: 'Physician-administered biologics and clinic drugs billed under Medicare Part B.',
          searchPlaceholder: 'Search drug name, generic name, or HCPCS code (e.g. Keytruda, Eylea)...',
          sourceTable: 'cms_part_b_drug_spending',
          tabs,
          activeTab,
          filterLabel: 'Benefit Year',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('cms_part_b_drug_spending'),
          scannedRows: raw.length,
          columns: [
            { key: 'brand', label: 'Brand Name' },
            { key: 'generic', label: 'Generic Name' },
            { key: 'hcpcs', label: 'HCPCS', mono: true },
            { key: 'spending', label: 'Total Spending', align: 'right', mono: true },
            { key: 'beneficiaries', label: 'Beneficiaries', align: 'right', mono: true },
            { key: 'year', label: 'Year', align: 'right', mono: true },
          ],
          rows,
        };
      } else if (activeTab === 'medicaid') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'cms_medicaid_drug_spending',
          ['brand_name', 'generic_name', 'manufacturer_name', 'benefit_year', 'total_spending_usd', 'claims'],
          2500,
          4000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .filter((r) => n(r.total_spending_usd) > 0)
          .sort((a, b) => n(b.total_spending_usd) - n(a.total_spending_usd))
          .map((r, i) => {
            const spend = n(r.total_spending_usd);
            const yr = s(r.benefit_year);
            const mfg = normalizeDisplayName(s(r.manufacturer_name, 'Overall'));
            return {
              id: `medicaid-${i}`,
              _filterVal: yr || 'Latest',
              cells: {
                brand: normalizeDisplayName(s(r.brand_name)),
                generic: normalizeDisplayName(s(r.generic_name)) || '—',
                manufacturer: mfg,
                spending: fmtUsd(spend),
                claims: n(r.claims).toLocaleString('en-US'),
                year: yr || '—',
              },
              cellDestinations: mfg && mfg !== 'Overall'
                ? { manufacturer: { kind: 'search', query: mfg } }
                : undefined,
              sortValues: { spending: spend, claims: n(r.claims) },
            };
          });
        dataset = {
          title: 'Explore Medicare/Medicaid Drug Spending & Hospital Reports',
          subtitle: 'Gross Medicaid prescription drug spending before statutory rebates.',
          searchPlaceholder: 'Search drug brand, generic, or manufacturer (e.g. Humira, Biktarvy)...',
          sourceTable: 'cms_medicaid_drug_spending',
          tabs,
          activeTab,
          filterLabel: 'Benefit Year',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('cms_medicaid_drug_spending'),
          scannedRows: raw.length,
          columns: [
            { key: 'brand', label: 'Brand Name' },
            { key: 'generic', label: 'Generic Name' },
            { key: 'manufacturer', label: 'Manufacturer' },
            { key: 'spending', label: 'Gross Spending', align: 'right', mono: true },
            { key: 'claims', label: 'Claims', align: 'right', mono: true },
            { key: 'year', label: 'Year', align: 'right', mono: true },
          ],
          rows,
        };
      } else {
        const raw = await readBoundedParquetSlice(
          manifest,
          'cms_part_d_drug_spending',
          ['brand_name', 'generic_name', 'manufacturer_name', 'benefit_year', 'total_spending_usd', 'beneficiaries', 'spending_per_beneficiary_usd'],
          2500,
          4000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .filter((r) => n(r.total_spending_usd) > 0)
          .sort((a, b) => n(b.total_spending_usd) - n(a.total_spending_usd))
          .map((r, i) => {
            const spend = n(r.total_spending_usd);
            const perBene = n(r.spending_per_beneficiary_usd);
            const yr = s(r.benefit_year);
            const mfg = normalizeDisplayName(s(r.manufacturer_name, 'Overall'));
            return {
              id: `partd-${i}`,
              _filterVal: yr || 'Latest',
              cells: {
                brand: normalizeDisplayName(s(r.brand_name)),
                generic: normalizeDisplayName(s(r.generic_name)) || '—',
                manufacturer: mfg,
                spending: fmtUsd(spend),
                beneficiaries: n(r.beneficiaries).toLocaleString('en-US'),
                perBene: perBene > 0 ? `$${Math.round(perBene).toLocaleString('en-US')}` : '—',
                year: yr || '—',
              },
              cellDestinations: mfg && mfg !== 'Overall'
                ? { manufacturer: { kind: 'search', query: mfg } }
                : undefined,
              sortValues: { spending: spend, beneficiaries: n(r.beneficiaries), perBene },
            };
          });
        dataset = {
          title: 'Explore Medicare/Medicaid Drug Spending & Hospital Reports',
          subtitle: 'Gross Medicare Part D prescription spending before manufacturer rebates — search any drug or pharmaceutical company.',
          searchPlaceholder: 'Search drug name or manufacturer (e.g. Eliquis, Ozempic, Eli Lilly, Pfizer)...',
          sourceTable: 'cms_part_d_drug_spending',
          tabs,
          activeTab,
          filterLabel: 'Benefit Year',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('cms_part_d_drug_spending'),
          scannedRows: raw.length,
          columns: [
            { key: 'brand', label: 'Brand Name' },
            { key: 'generic', label: 'Generic' },
            { key: 'manufacturer', label: 'Manufacturer' },
            { key: 'spending', label: 'Total Spending', align: 'right', mono: true },
            { key: 'beneficiaries', label: 'Beneficiaries', align: 'right', mono: true },
            { key: 'perBene', label: 'Per Patient', align: 'right', mono: true },
            { key: 'year', label: 'Year', align: 'right', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    case 'insight-provider-integrity': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'providers', label: 'Medicare Providers (NPI)', sourceTable: 'cms_medicare_provider' },
        { id: 'payments', label: 'Open Payments Summaries', sourceTable: 'cms_open_payments_summaries' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'providers';

      if (activeTab === 'payments') {
        const raw = await readBoundedParquetSlice(
          manifest,
          'cms_open_payments_summaries',
          ['observation_id', 'program_year', 'name', 'recipient_type', 'npi', 'state', 'general_amount_usd', 'research_amount_usd', 'category_amount_usd'],
          2000,
          3000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .sort((a, b) => (n(b.general_amount_usd) + n(b.research_amount_usd)) - (n(a.general_amount_usd) + n(a.research_amount_usd)))
          .map((r, i) => {
            const gen = n(r.general_amount_usd);
            const res = n(r.research_amount_usd);
            const tot = Math.max(gen + res, n(r.category_amount_usd));
            const npi = s(r.npi);
            const st = s(r.state).toUpperCase();
            return {
              id: `op-sum-${s(r.observation_id) || i}`,
              _filterVal: st || 'Other',
              cells: {
                recipient: normalizeDisplayName(s(r.name, npi || 'Recipient')),
                type: normalizeDisplayName(s(r.recipient_type, 'Clinician / Entity')),
                state: st || '—',
                general: fmtUsd(gen),
                research: fmtUsd(res),
                year: s(r.program_year) || '—',
              },
              cellDestinations: npi
                ? { recipient: { kind: 'archetype', archetype: 'healthcare-provider', key: npi } }
                : undefined,
              sortValues: { general: gen, research: res, total: tot },
            };
          });
        dataset = {
          title: 'Explore Medicare Clinicians & Industry Open Payments',
          subtitle: 'General and research payments from drug and device makers disclosed in CMS Open Payments.',
          searchPlaceholder: 'Search clinician, hospital, NPI, or state...',
          sourceTable: 'cms_open_payments_summaries',
          tabs,
          activeTab,
          filterLabel: 'State',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 25),
          sourceTotalRows: tableCount('cms_open_payments_summaries'),
          scannedRows: raw.length,
          columns: [
            { key: 'recipient', label: 'Clinician / Recipient' },
            { key: 'type', label: 'Recipient Type' },
            { key: 'state', label: 'State', mono: true },
            { key: 'general', label: 'General Payments', align: 'right', mono: true },
            { key: 'research', label: 'Research Payments', align: 'right', mono: true },
            { key: 'year', label: 'Year', align: 'right', mono: true },
          ],
          rows,
        };
      } else {
        const raw = await readBoundedParquetSlice(
          manifest,
          'cms_medicare_provider',
          ['npi', 'last_or_organization_name', 'first_name', 'specialty', 'city', 'state', 'beneficiaries', 'services', 'medicare_payment_usd'],
          2000,
          3000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .filter((r) => s(r.npi))
          .sort((a, b) => n(b.medicare_payment_usd) - n(a.medicare_payment_usd))
          .map((r) => {
            const npi = s(r.npi);
            const name = normalizeDisplayName(
              [s(r.first_name), s(r.last_or_organization_name)].filter(Boolean).join(' ')
            );
            const st = s(r.state).toUpperCase();
            const pay = n(r.medicare_payment_usd);
            return {
              id: `med-prov-${npi}`,
              _filterVal: st || 'Other',
              cells: {
                provider: name || `NPI ${npi}`,
                npi,
                specialty: normalizeDisplayName(s(r.specialty, 'Provider')),
                location: [normalizeDisplayName(s(r.city)), st].filter(Boolean).join(', ') || '—',
                beneficiaries: n(r.beneficiaries).toLocaleString('en-US'),
                payment: fmtUsd(pay),
              },
              cellDestinations: {
                provider: { kind: 'archetype', archetype: 'healthcare-provider', key: npi },
              },
              sortValues: { payment: pay, beneficiaries: n(r.beneficiaries) },
            };
          });
        dataset = {
          title: 'Explore Medicare Clinicians & Industry Open Payments',
          subtitle: 'Named Medicare billing clinicians and medical practices by NPI, specialty, and Medicare reimbursement.',
          searchPlaceholder: 'Search clinician name, NPI, specialty, city, or state...',
          sourceTable: 'cms_medicare_provider',
          tabs,
          activeTab,
          filterLabel: 'State',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 25),
          sourceTotalRows: tableCount('cms_medicare_provider'),
          scannedRows: raw.length,
          columns: [
            { key: 'provider', label: 'Clinician / Practice' },
            { key: 'npi', label: 'NPI', mono: true },
            { key: 'specialty', label: 'Specialty' },
            { key: 'location', label: 'Location' },
            { key: 'beneficiaries', label: 'Patients', align: 'right', mono: true },
            { key: 'payment', label: 'Medicare Paid', align: 'right', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    // ------------------------------------------------------------------
    // 7. COURTS
    // ------------------------------------------------------------------
    case 'insight-judiciary-precedent': {
      const raw = await readBoundedParquetSlice(
        manifest,
        'scdb_cases',
        ['case_id', 'term', 'chief', 'case_name', 'date_decision', 'us_cite', 'maj_votes', 'min_votes', 'precedent_alteration'],
        3000,
        5000
      ).catch(warnEmpty('dashboardExplorer', 'slice'));
      const seen = new Set<string>();
      const rows: (DataTableRow & { _filterVal?: string })[] = [];
      for (const r of raw) {
        const cid = s(r.case_id);
        const name = normalizeCaseName(s(r.case_name));
        if (!cid || !name || seen.has(cid)) continue;
        seen.add(cid);
        const altered = n(r.precedent_alteration) === 1;
        const chief = normalizeDisplayName(s(r.chief, 'Court'));
        rows.push({
          id: `scdb-${cid}`,
          _filterVal: altered ? 'Precedent-Altering' : `${chief} Court`,
          cells: {
            caseName: name,
            term: s(r.term) ? `OT ${s(r.term)}` : '—',
            chief,
            cite: s(r.us_cite) || '—',
            vote: n(r.maj_votes) > 0 ? `${n(r.maj_votes)}–${n(r.min_votes)}` : '—',
            precedent: altered ? 'Altered precedent' : 'Standard ruling',
            date: s(r.date_decision).slice(0, 10) || '—',
          },
          cellDestinations: {
            caseName: { kind: 'archetype', archetype: 'court-case', key: cid },
          },
          sortValues: { term: n(r.term), date: s(r.date_decision) },
        });
      }
      rows.sort((a, b) => Number(b.sortValues?.term ?? 0) - Number(a.sortValues?.term ?? 0));
      dataset = {
        title: 'Explore Supreme Court Decisions & Precedent Alterations',
        subtitle: 'Searchable U.S. Supreme Court Database rulings with vote splits, Chief Justice era, and precedent-alteration flags.',
        searchPlaceholder: 'Search case name, U.S. Reports citation, term, or Chief Justice...',
        sourceTable: 'scdb_cases',
        activeTab: 'default',
        filterLabel: 'Era / Precedent',
        filterOptions: [
          { value: 'Precedent-Altering', label: `Precedent-Altering (${rows.filter((r) => r._filterVal === 'Precedent-Altering').length})` },
          ...topFilterOptions(rows.filter((r) => r._filterVal !== 'Precedent-Altering').map((r) => r._filterVal || ''), 12),
        ],
        sourceTotalRows: tableCount('scdb_cases'),
        scannedRows: raw.length,
        columns: [
          { key: 'caseName', label: 'Case Name' },
          { key: 'term', label: 'Term', mono: true },
          { key: 'chief', label: 'Chief Justice' },
          { key: 'cite', label: 'U.S. Cite', mono: true },
          { key: 'vote', label: 'Vote', align: 'right', mono: true },
          { key: 'precedent', label: 'Precedent' },
        ],
        rows,
      };
      break;
    }

    case 'insight-corporate-distress': {
      const tabs: DashboardExplorerTab[] = [
        { id: 'bankruptcy', label: 'Named Bankruptcy Dockets (2022 Snapshot)', sourceTable: 'courtlistener_bankruptcy_dockets' },
        { id: 'sec', label: 'SEC Corporate Filings', sourceTable: 'sec_filings' },
        { id: 'facts', label: 'SEC Financial Facts', sourceTable: 'sec_reported_facts' },
      ];
      const activeTab = tabs.some((t) => t.id === requestedTab) ? requestedTab! : 'bankruptcy';

      if (activeTab === 'sec') {
        const [filRows, multi] = await Promise.all([
          readBoundedParquetSlice(
            manifest,
            'sec_filings',
            ['cik', 'accession', 'form', 'filing_date', 'filing_url', 'primary_document_url'],
            600,
            1000
          ).catch(warnEmpty('dashboardExplorer', 'slice')),
          getMultiCatalogData(),
        ]);
        const rows: ExplorerRow[] = filRows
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
                issuer: org ? normalizeDisplayName(org.canonicalName) : `SEC Issuer CIK ${padCik}`,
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
        dataset = {
          title: 'Explore Bankruptcy Filings & SEC Corporate Reports',
          subtitle: 'Live SEC EDGAR filings (10-K, 10-Q, 8-K, Form 4) resolved to canonical corporate profiles.',
          searchPlaceholder: 'Search issuer name, CIK, or SEC form type (e.g. 10-K, 8-K)...',
          sourceTable: 'sec_filings',
          tabs,
          activeTab,
          filterLabel: 'SEC Form',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('sec_filings'),
          scannedRows: filRows.length,
          columns: [
            { key: 'issuer', label: 'Company / Issuer' },
            { key: 'cik', label: 'SEC CIK', mono: true, officialIdType: 'cik' },
            { key: 'form', label: 'Form', mono: true },
            { key: 'date', label: 'Filed Date', mono: true },
            { key: 'accession', label: 'EDGAR Filing', mono: true },
          ],
          rows,
        };
      } else if (activeTab === 'facts') {
        const [factRows, multi] = await Promise.all([
          readBoundedParquetSlice(
            manifest,
            'sec_reported_facts',
            ['cik', 'label', 'concept', 'value_text', 'unit', 'fiscal_year', 'form', 'filing_url'],
            200,
            500
          ).catch(warnEmpty('dashboardExplorer', 'slice')),
          getMultiCatalogData(),
        ]);
        const rows: ExplorerRow[] = factRows.map((r, i) => {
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
        dataset = {
          title: 'Explore Bankruptcy Filings & SEC Corporate Reports',
          subtitle: 'Structured XBRL financial facts reported in SEC filings.',
          searchPlaceholder: 'Search issuer, financial metric, or form...',
          sourceTable: 'sec_reported_facts',
          tabs,
          activeTab,
          filterLabel: 'Form',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
          sourceTotalRows: tableCount('sec_reported_facts'),
          scannedRows: factRows.length,
          columns: [
            { key: 'issuer', label: 'Issuer' },
            { key: 'metric', label: 'Reported Metric' },
            { key: 'value', label: 'Value', align: 'right', mono: true },
            { key: 'year', label: 'FY', mono: true },
            { key: 'form', label: 'Form', mono: true },
          ],
          rows,
        };
      } else {
        const raw = await readBoundedParquetSlice(
          manifest,
          'courtlistener_bankruptcy_dockets',
          ['cl_docket_id', 'court_id', 'docket_number', 'case_name', 'date_filed', 'date_terminated', 'assigned_to_str'],
          2000,
          3000
        ).catch(warnEmpty('dashboardExplorer', 'slice'));
        const rows: ExplorerRow[] = raw
          .filter((r) => s(r.case_name))
          .sort((a, b) => s(b.date_filed).localeCompare(s(a.date_filed)))
          .map((r, i) => {
            const did = s(r.cl_docket_id);
            const court = formatCourtName(s(r.court_id, 'Bankruptcy Court'));
            return {
              id: `bk-${did || i}`,
              _filterVal: court,
              cells: {
                caseName: normalizeCaseName(s(r.case_name)),
                court,
                docket: s(r.docket_number) || '—',
                judge: normalizeJudgeLookupName(normalizeDisplayName(s(r.assigned_to_str))) || '—',
                filed: s(r.date_filed).slice(0, 10) || '—',
                terminated: s(r.date_terminated).slice(0, 10) || 'Open / Unlisted',
              },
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
        dataset = {
          title: 'Explore Bankruptcy Filings & SEC Corporate Reports',
          subtitle: 'Named federal bankruptcy dockets from the CourtListener archive snapshot alongside live SEC EDGAR filings.',
          searchPlaceholder: 'Search debtor / case name, court code (e.g. deb, nysb), or judge...',
          sourceTable: 'courtlistener_bankruptcy_dockets',
          tabs,
          activeTab,
          filterLabel: 'Bankruptcy Court',
          filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
          sourceTotalRows: tableCount('courtlistener_bankruptcy_dockets'),
          scannedRows: raw.length,
          scopeNote: 'Archive note: CourtListener bulk bankruptcy dockets are a historical archive snapshot (through 2022); switch to the SEC tabs for current corporate filings.',
          columns: [
            { key: 'caseName', label: 'Debtor / Case Name' },
            { key: 'court', label: 'Court', mono: true },
            { key: 'docket', label: 'Docket #', mono: true },
            { key: 'judge', label: 'Judge' },
            { key: 'filed', label: 'Filed', mono: true },
            { key: 'terminated', label: 'Terminated', mono: true },
          ],
          rows,
        };
      }
      break;
    }

    // ------------------------------------------------------------------
    // 8. REFERENCE
    // ------------------------------------------------------------------
    case 'insight-agency-lineage':
    case 'insight-catalog-integrity': {
      const scope = insightId === 'insight-agency-lineage' ? 'agencies' : 'entities';
      const res = await queryLifecycleTimeline('', 250, scope);
      const rows: ExplorerRow[] = res.items.map((ev, i) => ({
        id: `life-${ev.id}-${i}`,
        _filterVal: formatLifecycleEventKind(ev.eventKind),
        cells: {
          date: ev.date || 'Undated',
          entity: normalizeDisplayName(ev.entityName),
          change: formatLifecycleEventKind(ev.eventKind),
          related: ev.relatedName ? normalizeDisplayName(ev.relatedName) : '—',
          evidence: ev.evidence ? ev.evidence.slice(0, 140) : '—',
        },
        cellDestinations: {
          ...(ev.entityDestination ? { entity: ev.entityDestination } : {}),
          ...(ev.relatedDestination ? { related: ev.relatedDestination } : {}),
        },
        sortValues: { date: ev.date || '' },
      }));
      dataset = {
        title:
          scope === 'agencies'
            ? 'Explore Federal Agency Reorganizations & Lineage'
            : 'Explore Organization Name & Identifier Changes',
        subtitle:
          scope === 'agencies'
            ? 'Searchable federal agency splits, mergers, renamings, and statutory successor transitions.'
            : 'Searchable organization renames, mergers, and identifier redirects across public registries.',
        searchPlaceholder:
          scope === 'agencies'
            ? 'Search agency or predecessor (e.g. INS, DHS, Energy, Commerce)...'
            : 'Search organization name, change type, or ID...',
        sourceTable: scope === 'agencies' ? 'refspec.agency_events' : 'spicyentities.lifecycle_events',
        activeTab: 'default',
        filterLabel: 'Change Type',
        filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
        sourceTotalRows: scope === 'agencies' ? res.totalAgencyEvents : res.totalLifecycleEvents,
        scannedRows: rows.length,
        columns: [
          { key: 'date', label: 'Effective Date', mono: true },
          { key: 'entity', label: scope === 'agencies' ? 'Successor Agency' : 'Organization' },
          { key: 'change', label: 'Transition' },
          { key: 'related', label: scope === 'agencies' ? 'Predecessor' : 'Related Entity' },
          { key: 'evidence', label: 'Statutory / Source Note' },
        ],
        rows,
      };
      break;
    }

    case 'insight-topic-atlas': {
      const res = await queryAtlasBridge('', 'all', 250);
      const rows: ExplorerRow[] = res.hits.map((hit, i) => ({
        id: `atlas-${i}`,
        _filterVal: hit.schemeShortName,
        cells: {
          term: hit.label,
          scheme: hit.schemeShortName,
          codes: hit.codes.join(', ') || '—',
          related: hit.related.slice(0, 2).map((r) => r.targetLabel).join('; ') || '—',
        },
        cellDestinations: {
          term: {
            kind: 'archetype' as const,
            archetype: 'atlas-concept' as EntityArchetypeId,
            key: hit.label,
          },
        },
      }));
      dataset = {
        title: 'Explore Federal Policy Topic Vocabularies',
        subtitle: 'Search official subject classifications across CRS Legislative Subjects, CFR parts, and federal agency taxonomies.',
        searchPlaceholder: 'Search any policy term (e.g. Energy, Medicare, Antitrust, Water)...',
        sourceTable: 'refspec.atlas_concepts',
        activeTab: 'default',
        filterLabel: 'Vocabulary Scheme',
        filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
        sourceTotalRows: res.totalConcepts,
        scannedRows: rows.length,
        columns: [
          { key: 'term', label: 'Policy Term' },
          { key: 'scheme', label: 'Classification Scheme' },
          { key: 'codes', label: 'Codes', mono: true },
          { key: 'related', label: 'Related Terms' },
        ],
        rows,
      };
      break;
    }

    default: {
      dataset = {
        title: 'Explore Records',
        subtitle: 'No explorer dataset configured for this dashboard.',
        searchPlaceholder: 'Search records...',
        sourceTable: 'spicygov',
        activeTab: 'default',
        columns: [],
        rows: [],
      };
    }
  }

  for (const row of dataset.rows) {
    if (!row._searchBlob) row._searchBlob = buildSearchBlob(row);
  }

  DATASET_CACHE.set(cacheKey, dataset);
  return dataset;
}

/**
 * Pure filtering, sorting, and pagination helper (also unit-tested directly).
 */
export function filterSortPaginateExplorerRows<
  T extends DataTableRow & { _filterVal?: string; _searchBlob?: string },
>(
  rows: T[],
  params: {
    query?: string;
    filter?: string;
    sort?: string;
    dir?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }
): {
  matchingRows: T[];
  pageRows: T[];
  totalRows: number;
  page: number;
  pageSize: number;
  totalPages: number;
} {
  const q = (params.query ?? '').trim().toLowerCase();
  const terms = q ? q.split(/\s+/).filter(Boolean) : [];
  const filter = (params.filter ?? 'all').trim();
  const pageSize = Math.max(5, Math.min(100, params.pageSize ?? 25));

  let matching = rows;
  if (filter && filter !== 'all') {
    const fLower = filter.toLowerCase();
    matching = matching.filter(
      (r) => (r._filterVal ?? '').toLowerCase() === fLower
    );
  }
  if (terms.length > 0) {
    matching = matching.filter((r) => {
      const blob = r._searchBlob ?? buildSearchBlob(r);
      return terms.every((t) => blob.includes(t));
    });
  }

  if (params.sort) {
    const sortCol = params.sort;
    const dir = params.dir === 'asc' ? 'asc' : 'desc';
    matching = [...matching].sort((a, b) => {
      const av = a.sortValues?.[sortCol] ?? a.cells[sortCol] ?? '';
      const bv = b.sortValues?.[sortCol] ?? b.cells[sortCol] ?? '';
      if (typeof av === 'number' && typeof bv === 'number') {
        return dir === 'asc' ? av - bv : bv - av;
      }
      const order = collator.compare(String(av), String(bv));
      return dir === 'asc' ? order : -order;
    });
  }

  const totalRows = matching.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const page = Math.max(1, Math.min(totalPages, params.page ?? 1));
  const start = (page - 1) * pageSize;
  const pageRows = matching.slice(start, start + pageSize);

  return { matchingRows: matching, pageRows, totalRows, page, pageSize, totalPages };
}

async function buildCongressBillsDataset(
  queryRaw: string | undefined,
  filterRaw: string | undefined
): Promise<ExplorerDataset> {
  const manifest = await getLiveManifest();
  const tableCount = (tbl: string): number => manifest.tableRowCounts[tbl] ?? 0;

  const [subjectsRes, recentBillsRes] = await Promise.all([
    _readBoundedParquetSlice(
      manifest,
      'bill_subjects',
      ['bill_id', 'subjects'],
      250000,
      250000,
      { fromHead: true }
    ).catch((err) => {
      logDegradedRead('dashboardExplorer', 'bill_subjects', err);
      return { rows: [] as Record<string, unknown>[], totalRows: 0, sampled: false };
    }),
    _readBoundedParquetSlice(
      manifest,
      'congress_bills',
      ['bill_id', 'congress', 'bill_type', 'bill_number', 'title', 'sponsor_full_name', 'latest_action_date', 'policy_area'],
      12000,
      15000,
      { fromHead: true }
    ).catch((err) => {
      logDegradedRead('dashboardExplorer', 'congress_bills', err);
      return { rows: [] as Record<string, unknown>[], totalRows: 0, sampled: false };
    }),
  ]);

  const billMeta = new Map<
    string,
    { title: string; sponsor: string; date: string; policy: string; congress: number }
  >();
  for (const r of recentBillsRes.rows) {
    const bid = s(r.bill_id);
    if (!bid) continue;
    billMeta.set(bid, {
      title: s(r.title),
      sponsor: s(r.sponsor_full_name) ? normalizeDisplayName(s(r.sponsor_full_name)) : '',
      date: s(r.latest_action_date).slice(0, 10),
      policy: s(r.policy_area),
      congress: Math.round(n(r.congress)),
    });
  }

  const congressCounts = new Map<number, number>();
  const q = (queryRaw ?? '').trim().toLowerCase();
  const qTerms = q ? q.split(/\s+/).filter(Boolean) : [];
  const filter = (filterRaw ?? 'all').trim();
  const filterCongressMatch = filter !== 'all' ? filter.match(/(\d{2,3})/) : null;
  const targetCongress = filterCongressMatch ? Number(filterCongressMatch[1]) : null;

  const seenIds = new Set<string>();
  const matched: Array<{
    billId: string;
    congress: number;
    subjects: string[];
    meta?: { title: string; sponsor: string; date: string; policy: string; congress: number };
    exactSubjectHit: boolean;
  }> = [];

  for (const r of subjectsRes.rows) {
    const bid = s(r.bill_id);
    if (!bid || seenIds.has(bid)) continue;
    seenIds.add(bid);
    const congress = Number(bid.split('-')[0]);
    if (!Number.isInteger(congress) || congress < 90) continue;
    congressCounts.set(congress, (congressCounts.get(congress) ?? 0) + 1);

    if (targetCongress !== null && congress !== targetCongress) continue;

    const rawSubs = Array.isArray(r.subjects)
      ? Array.from(new Set((r.subjects as unknown[]).map((x) => s(x)).filter(Boolean)))
      : [];
    const meta = billMeta.get(bid);

    let exactSubjectHit = false;
    if (qTerms.length > 0) {
      exactSubjectHit = rawSubs.some((sub) => sub.toLowerCase() === q);
      if (!exactSubjectHit) {
        const hay = [
          bid,
          formatBillIdLabel(bid),
          meta?.title ?? '',
          meta?.sponsor ?? '',
          meta?.policy ?? '',
          rawSubs.join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!qTerms.every((t) => hay.includes(t))) continue;
      }
    }

    matched.push({ billId: bid, congress, subjects: rawSubs, meta, exactSubjectHit });
  }

  // Also include recent 119th Congress bills not yet indexed in bill_subjects
  for (const [bid, meta] of billMeta.entries()) {
    if (seenIds.has(bid)) continue;
    const congress = meta.congress || Number(bid.split('-')[0]);
    if (!Number.isInteger(congress) || congress < 90) continue;
    congressCounts.set(congress, (congressCounts.get(congress) ?? 0) + 1);
    if (targetCongress !== null && congress !== targetCongress) continue;
    if (qTerms.length > 0) {
      const hay = [bid, formatBillIdLabel(bid), meta.title, meta.sponsor, meta.policy].join(' ').toLowerCase();
      if (!qTerms.every((t) => hay.includes(t))) continue;
    }
    matched.push({ billId: bid, congress, subjects: meta.policy ? [meta.policy] : [], meta, exactSubjectHit: false });
  }

  matched.sort((a, b) => {
    if (a.exactSubjectHit !== b.exactSubjectHit) return a.exactSubjectHit ? -1 : 1;
    if (b.congress !== a.congress) return b.congress - a.congress;
    const aTitled = a.meta?.title ? 1 : 0;
    const bTitled = b.meta?.title ? 1 : 0;
    if (bTitled !== aTitled) return bTitled - aTitled;
    const dateCmp = (b.meta?.date ?? '').localeCompare(a.meta?.date ?? '');
    if (dateCmp !== 0) return dateCmp;
    return b.billId.localeCompare(a.billId);
  });

  const filterOptions: DashboardExplorerFilterOption[] = Array.from(congressCounts.entries())
    .sort(([a], [b]) => b - a)
    .slice(0, 20)
    .map(([cong, count]) => ({
      value: formatCongressFilter(cong),
      label: formatCongressSession(cong),
      count,
    }));

  const rows: ExplorerRow[] = matched.slice(0, 3000).map((item) => {
    const billLabel = formatBillIdLabel(item.billId);
    const filterVal = formatCongressFilter(item.congress);
    const subjectLine = item.subjects.slice(0, 3).join(' · ') || item.meta?.policy || 'Federal Legislation';
    const titleText = item.meta?.title || `${billLabel} — ${subjectLine}`;
    const ext = composeCongressBillUrl(item.billId);
    return {
      id: `bill-${item.billId}`,
      _filterVal: filterVal,
      _searchBlob: [item.billId, billLabel, titleText, item.meta?.sponsor ?? '', item.subjects.join(' '), filterVal]
        .join(' ')
        .toLowerCase(),
      cells: {
        bill: billLabel,
        title: titleText,
        congress: formatCongressSession(item.congress),
        subjects: subjectLine,
        action: item.meta?.date || 'Congress.gov',
      },
      cellSubtext: item.meta?.sponsor ? { title: `Sponsor: ${item.meta.sponsor}` } : undefined,
      cellDestinations: {
        bill: { kind: 'archetype', archetype: 'bill-diff', key: item.billId, label: `Open bill profile for ${billLabel}` },
        title: { kind: 'archetype', archetype: 'bill-diff', key: item.billId, label: `Open bill profile for ${billLabel}` },
      },
      cellHrefs: !item.meta?.date && ext
        ? { action: { url: ext.url, label: ext.label, external: true } }
        : undefined,
      sortValues: { congress: item.congress, action: item.meta?.date || String(item.congress) },
    };
  });

  return {
    title: 'Explore Congressional Bills & Resolutions',
    subtitle: 'Browse legislation across Congresses (103rd–119th) by policy subject, bill number, or Congress session — select any bill to open its legislative profile.',
    searchPlaceholder: 'Search policy subject, bill number, title, or sponsor (e.g. Medicare, H.R. 1, Energy)...',
    sourceTable: 'bill_subjects',
    tabs: [
      { id: 'diffs', label: 'Bill Version Comparisons', sourceTable: 'section_diffs' },
      { id: 'sections', label: 'Section-Level Changes', sourceTable: 'section_diff_items' },
      { id: 'bills', label: 'Bills & Resolutions', sourceTable: 'bill_subjects' },
    ],
    activeTab: 'bills',
    filterLabel: 'Congress',
    filterOptions,
    sourceTotalRows: Math.max(tableCount('congress_bills'), tableCount('bill_subjects')),
    scannedRows: subjectsRes.rows.length + recentBillsRes.rows.length,
    scopeNote: matched.length > 3000
      ? `Showing top 3,000 of ${matched.length.toLocaleString('en-US')} matching bills. Narrow by Congress or subject.`
      : undefined,
    columns: [
      { key: 'bill', label: 'Bill', mono: true },
      { key: 'title', label: 'Title & Sponsor' },
      { key: 'congress', label: 'Congress' },
      { key: 'subjects', label: 'CRS Subjects' },
      { key: 'action', label: 'Latest Action', mono: true },
    ],
    rows,
  };
}

export async function queryDashboardExplorer(
  params: DashboardExploreParams
): Promise<DashboardExploreResponse> {
  const isFullBillsTab = params.insightId === 'insight-bill-diffs' && params.tab === 'bills';
  const dataset = isFullBillsTab
    ? await buildCongressBillsDataset(params.query, params.filter)
    : await loadExplorerDataset(params.insightId, params.tab);
  const { pageRows, totalRows, page, pageSize, totalPages } =
    filterSortPaginateExplorerRows(dataset.rows, {
      query: isFullBillsTab ? '' : params.query,
      filter: isFullBillsTab ? 'all' : params.filter,
      sort: params.sort,
      dir: params.dir,
      page: params.page,
      pageSize: params.pageSize,
    });

  // Strip internal _filterVal / _searchBlob before sending over wire
  const cleanRows: DataTableRow[] = pageRows.map(
    ({ _filterVal: _f, _searchBlob: _b, ...rest }) => rest
  );

  return {
    insightId: params.insightId,
    title: dataset.title,
    subtitle: dataset.subtitle,
    searchPlaceholder: dataset.searchPlaceholder,
    sourceTable: dataset.sourceTable,
    tabs: dataset.tabs,
    activeTab: dataset.activeTab,
    filterLabel: dataset.filterLabel,
    filterOptions: dataset.filterOptions,
    activeFilter: params.filter || 'all',
    query: params.query || '',
    sort: params.sort,
    dir: params.dir === 'asc' ? 'asc' : 'desc',
    page,
    pageSize,
    totalRows,
    totalPages,
    scannedRows: dataset.scannedRows,
    sourceTotalRows: dataset.sourceTotalRows,
    scopeNote: dataset.scopeNote,
    columns: dataset.columns,
    rows: cleanRows,
  };
}

export async function exportDashboardExplorerCsv(
  params: DashboardExploreParams
): Promise<{ filename: string; csv: string }> {
  const isFullBillsTab = params.insightId === 'insight-bill-diffs' && params.tab === 'bills';
  const dataset = isFullBillsTab
    ? await buildCongressBillsDataset(params.query, params.filter)
    : await loadExplorerDataset(params.insightId, params.tab);
  const { matchingRows } = filterSortPaginateExplorerRows(dataset.rows, {
    query: isFullBillsTab ? '' : params.query,
    filter: isFullBillsTab ? 'all' : params.filter,
    sort: params.sort,
    dir: params.dir,
    page: 1,
    pageSize: 5000,
  });

  const csv = buildCsvDocument(
    dataset.columns.map((c) => ({ key: c.key, label: c.label })),
    matchingRows.slice(0, 5000).map((r) => r.cells)
  );
  const safeId = `${params.insightId}-${dataset.activeTab}`.replace(/[^a-z0-9_-]/gi, '');
  return { filename: `${safeId}.csv`, csv };
}
