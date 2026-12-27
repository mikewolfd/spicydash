/** The largest purchases and sales that company insiders reported in the newest 12 months. */
import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import { collectInsiderTrades, describeInsiderTrade, INSIDER_TRADES, readNewestYearOfTrades, type InsiderTrade } from '../../insiderTrades.ts';
import { NOT_REPORTED } from '../../reportedText.ts';
import { formatUtcShortDate } from '../../../utils/civicPrimitives.ts';
import {
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { describeIssuer, readSecNames, type Orgs } from './corporateDistressExplorer.ts';

/** Of each kind. Sales are larger and far more common, so one shared limit would leave few purchases. */
const LARGEST_OF_EACH = 2500;

export const INSIDER_TRADES_TAB: DashboardExplorerTab = {
  id: 'insiders',
  label: 'Insider trades',
  sourceTable: INSIDER_TRADES.table,
};

function largest(trades: readonly InsiderTrade[], bought: boolean): InsiderTrade[] {
  return trades
    .filter((trade) => trade.bought === bought && trade.value !== null)
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
    .slice(0, LARGEST_OF_EACH);
}

export function transformInsiderTradeRows(
  trades: readonly InsiderTrade[],
  multi: Orgs,
  names: ReadonlyMap<string, string> = new Map()
): ExplorerRow[] {
  return [...largest(trades, true), ...largest(trades, false)]
    .sort((a, b) => b.traded.localeCompare(a.traded) || (b.value ?? 0) - (a.value ?? 0))
    .map((trade): ExplorerRow => {
      const issuer = describeIssuer(trade.cik, multi, names);
      return {
        id: `insider-${trade.id}`,
        _filterVal: trade.bought ? 'Bought' : 'Sold',
        cells: {
          ...describeInsiderTrade(trade),
          issuer: issuer.name,
          date: trade.traded || NOT_REPORTED,
          filed: trade.filed || NOT_REPORTED,
        },
        cellDestinations: issuer.destinations,
        cellHrefs: { filed: { url: trade.url, label: 'Open the report at the SEC', external: true } },
        sortValues: reportedSortValues({ date: trade.traded, filed: trade.filed, shares: trade.shares, value: trade.value }),
      };
    });
}

export async function loadInsiderTradesExplorer(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [year, multi, names] = await Promise.all([
    readNewestYearOfTrades(ctx.manifest, INSIDER_TRADES.columns),
    getMultiCatalogData(),
    readSecNames(ctx.manifest),
  ]);
  const trades = collectInsiderTrades(year.rows);
  const rows = transformInsiderTradeRows(trades, multi, names);
  return {
    title: 'Company reports to the SEC and insider trades',
    subtitle: `The largest trades that directors, officers and owners of more than 10% reported in their own company’s shares, ${formatUtcShortDate(year.from)} to ${formatUtcShortDate(year.to)}.`,
    searchPlaceholder: 'Search company or insider…',
    sourceTable: INSIDER_TRADES.table,
    activeTab: INSIDER_TRADES_TAB.id,
    filterLabel: 'Bought or sold',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: trades.length,
    scannedRows: rows.length,
    scopeNote: `This list has the ${LARGEST_OF_EACH.toLocaleString('en-US')} largest purchases and the ${LARGEST_OF_EACH.toLocaleString('en-US')} largest sales of ${trades.length.toLocaleString('en-US')} trades. A company’s own page has its trades since 2023. Trades without a usable price, grants, gifts and options are left out.`,
    columns: [
      { key: 'date', label: 'Trade date', mono: true },
      { key: 'issuer', label: 'Company' },
      { key: 'who', label: 'Insider' },
      { key: 'role', label: 'Role' },
      { key: 'action', label: 'Bought or sold' },
      { key: 'shares', label: 'Shares', align: 'right', mono: true },
      { key: 'value', label: 'Value', align: 'right', mono: true },
      { key: 'filed', label: 'Reported', mono: true },
    ],
    rows,
  };
}
