import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asOptionalNumber,
  asString as s,
  formatBillCode as fmtBillCode,
  formatCongressFilter,
  formatOrdinal,
  truncateText,
} from '../../../utils/civicPrimitives.ts';
import { formatUsdBillions } from '../../../utils/formatters.ts';
import {
  readExplorerSliceRows,
  reportedSortValues,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { newestFirstFilterOptions } from './explorerDatasetHelpers.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

const BUDGET_TABS: DashboardExplorerTab[] = [
  { id: 'estimates', label: 'CBO cost estimates', sourceTable: 'cbo_cost_estimates' },
  { id: 'history', label: 'Budget totals by year', sourceTable: 'cbo_historical_budget' },
];

const HISTORY_MEASURES: Record<string, 'outlays' | 'revenues' | 'deficit' | 'debt'> = {
  outlays: 'outlays',
  revenues: 'revenues',
  deficit_total: 'deficit',
  debt_held_by_public: 'debt',
};

/** Whole dollars. The source counts in billions. */
type BudgetYear = Partial<Record<'outlays' | 'revenues' | 'deficit' | 'debt', number>>;

function formatTotal(amount: number | undefined, signed = false): string {
  if (amount === undefined) return NOT_REPORTED;
  return `${signed && amount > 0 ? '+' : ''}${formatUsdBillions(amount)}`;
}

/** One row per fiscal year from the latest edition of CBO's historical budget data. */
export function transformBudgetHistoryRows(raw: Record<string, unknown>[]): ExplorerRow[] {
  const latestVintage = raw.map((r) => s(r.vintage)).sort().at(-1) ?? '';
  const byYear = new Map<number, BudgetYear>();
  for (const r of raw) {
    if (s(r.vintage) !== latestVintage) continue;
    if (s(r.unit).toLowerCase() !== 'billions_of_dollars') continue;
    const year = Number(s(r.date).match(/^FY(\d{4})$/i)?.[1]);
    const measure = HISTORY_MEASURES[s(r.variable).toLowerCase()];
    const value = asOptionalNumber(r.value);
    if (!year || !measure || value === null) continue;
    byYear.set(year, { ...byYear.get(year), [measure]: value * 1e9 });
  }

  return [...byYear]
    .sort(([a], [b]) => b - a)
    .map(([year, d]) => ({
      id: `cbo-yr-${year}`,
      _filterVal: `${Math.floor(year / 10) * 10}s`,
      cells: {
        year: `FY ${year}`,
        outlays: formatTotal(d.outlays),
        revenues: formatTotal(d.revenues),
        deficit: formatTotal(d.deficit, true),
        debt: formatTotal(d.debt),
      },
      sortValues: reportedSortValues({ year, ...d }),
    }));
}

/** "fiscal years 1962 to 2025", taken from the rows themselves. */
export function describeBudgetYears(rows: ExplorerRow[]): string {
  const years = rows.map((r) => r.sortValues?.year).filter((y): y is number => typeof y === 'number');
  if (years.length === 0) return 'by fiscal year';
  const first = Math.min(...years);
  const last = Math.max(...years);
  return first === last ? `fiscal year ${first}` : `fiscal years ${first} to ${last}`;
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
      const congress = asOptionalNumber(r.congress);
      const pubId = s(r.publication_id);
      const cboUrl = /^\d+$/.test(pubId) ? `https://www.cbo.gov/publication/${pubId}` : '';
      const desc = s(r.description);
      return {
        id: `cbo-est-${pubId || billId}-${i}`,
        _filterVal: congress ? formatCongressFilter(congress) : NOT_REPORTED,
        cells: {
          bill: billLabel,
          title: s(r.title),
          congress: congress ? formatOrdinal(congress) : NOT_REPORTED,
          date: s(r.pub_date).slice(0, 10) || NOT_REPORTED,
        },
        cellSubtext: desc ? { title: truncateText(desc, 140) } : undefined,
        cellDestinations: billId
          ? { bill: { kind: 'archetype', archetype: 'bill-diff', key: billId } }
          : undefined,
        cellHrefs: cboUrl
          ? { title: { url: cboUrl, label: 'Read this estimate at CBO', external: true } }
          : undefined,
        sortValues: reportedSortValues({ date: s(r.pub_date), congress }),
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
      'cbo_historical_budget',
      ['vintage', 'date', 'variable', 'value', 'unit'],
      20000,
      20000,
      { requireComplete: true }
    );
    const rows = transformBudgetHistoryRows(raw);
    return {
      title: 'Budget history and cost estimates',
      subtitle: `Actual federal spending, revenue, deficits, and debt held by the public for ${describeBudgetYears(rows)}, in billions of dollars, from the Congressional Budget Office.`,
      searchPlaceholder: 'Search by fiscal year (e.g. 2024, 1999, 2009)…',
      sourceTable: 'cbo_historical_budget',
      tabs: BUDGET_TABS,
      activeTab,
      filterLabel: 'Decade',
      filterOptions: newestFirstFilterOptions(rows.map((r) => r._filterVal || '')),
      // Counted in fiscal years, like the rows; the whole table was read.
      sourceTotalRows: rows.length,
      scannedRows: rows.length,
      columns: [
        { key: 'year', label: 'Fiscal year', mono: true },
        { key: 'outlays', label: 'Total outlays', align: 'right', mono: true },
        { key: 'revenues', label: 'Total revenues', align: 'right', mono: true },
        { key: 'deficit', label: 'Surplus or deficit', align: 'right', mono: true },
        { key: 'debt', label: 'Debt held by the public', align: 'right', mono: true },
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
  );
  const rows = transformBudgetEstimateRows(raw);
  return {
    title: 'Budget history and cost estimates',
    subtitle: 'Index of Congressional Budget Office cost-estimate publications linked to bills. Dollar scores are on each linked CBO.gov report, not stored as a column here.',
    searchPlaceholder: 'Search bills, programs, or keywords (e.g. Medicare, defense, H.R.)…',
    sourceTable: 'cbo_cost_estimates',
    tabs: BUDGET_TABS,
    activeTab,
    filterLabel: 'Congress',
    filterOptions: newestFirstFilterOptions(rows.map((r) => r._filterVal || '')),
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
