import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
  formatBillCode as fmtBillCode,
} from '../../../utils/civicPrimitives.ts';
import { warnEmpty } from '../../logger.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

const BUDGET_TABS: DashboardExplorerTab[] = [
  { id: 'estimates', label: 'CBO cost estimates', sourceTable: 'cbo_cost_estimates' },
  { id: 'history', label: 'Historical budget (1962–present)', sourceTable: 'cbo_eval_actuals' },
];

export function transformBudgetHistoryRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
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
  return Array.from(byYear.entries())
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
}

export function transformBudgetEstimateRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.title))
    .sort((a, b) => s(b.pub_date).localeCompare(s(a.pub_date)))
    .map((r, i) => {
      const billId = s(r.bill_id);
      const billType = s(r.bill_type);
      const billNum = s(r.bill_number);
      const billLabel = billType && billNum ? fmtBillCode(billType, billNum) : billId || 'CBO estimate';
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
}

export async function loadBudgetExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = BUDGET_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'estimates';

  if (activeTab === 'history') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'cbo_eval_actuals',
      ['component', 'category', 'subcategory', 'fiscal_year', 'actual_value_billions', 'gdp_billions'],
      1000,
      1200
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformBudgetHistoryRows(raw);
    return {
      title: 'Explore federal budget history and CBO cost estimates',
      subtitle: 'CBO historical federal outlays, revenues, deficits, debt held by the public, and nominal GDP (in billions of dollars).',
      searchPlaceholder: 'Search by fiscal year (e.g. 2024, 1999, 2009)…',
      sourceTable: 'cbo_eval_actuals',
      tabs: BUDGET_TABS,
      activeTab,
      filterLabel: 'Decade',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('cbo_eval_actuals'),
      scannedRows: raw.length,
      columns: [
        { key: 'year', label: 'Fiscal year', mono: true },
        { key: 'outlays', label: 'Total outlays', align: 'right', mono: true },
        { key: 'revenues', label: 'Total revenues', align: 'right', mono: true },
        { key: 'deficit', label: 'Surplus or deficit', align: 'right', mono: true },
        { key: 'debt', label: 'Public debt', align: 'right', mono: true },
        { key: 'gdp', label: 'Nominal GDP', align: 'right', mono: true },
      ],
      rows,
    };
  }

  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'cbo_cost_estimates',
    ['bill_id', 'congress', 'bill_type', 'bill_number', 'publication_id', 'pub_date', 'title', 'description'],
    1500,
    2500
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformBudgetEstimateRows(raw);
  return {
    title: 'Explore CBO cost estimates and budget history',
    subtitle: 'Searchable Congressional Budget Office legislative cost scores with direct CBO publication links.',
    searchPlaceholder: 'Search bills, programs, or keywords (e.g. Medicare, defense, H.R.)…',
    sourceTable: 'cbo_cost_estimates',
    tabs: BUDGET_TABS,
    activeTab,
    filterLabel: 'Congress',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('cbo_cost_estimates'),
    scannedRows: raw.length,
    columns: [
      { key: 'bill', label: 'Bill or measure', mono: true },
      { key: 'title', label: 'Cost estimate title' },
      { key: 'congress', label: 'Congress', mono: true },
      { key: 'date', label: 'Published', mono: true },
    ],
    rows,
  };
}
