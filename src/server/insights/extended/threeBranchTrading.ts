import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asOptionalNumber,
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { formatStockAction } from '../../../utils/civicLabelFormatters.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { countStat } from '../insightStats.ts';
import {
  makeBars,
  readableSpan,
  topCounts,
  yearSpan,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

type BranchName = 'Senate' | 'House' | 'Executive';
type SourceRow = Record<string, unknown>;

/** One disclosed trade, in the same shape for all three disclosure systems. */
interface Trade {
  branch: BranchName;
  filer: string;
  filingUrl: string;
  /** Name with its ticker symbol, when the form gives one. */
  asset: string;
  action: string;
  amount: string;
  /** Top of the reported dollar range, or null when the source gives none. */
  amountUpper: number | null;
  date: string;
}

interface Filer {
  name: string;
  url: string;
}

const TRADES_PER_BRANCH = 6;
const NO_TICKER = new Set(['', '--', 'N/A']);

/** Filers by report ID. A trade is tied to its filer by that ID, never by name. */
function filersByReport(rows: SourceRow[], idColumn: string, name: (row: SourceRow) => string) {
  return new Map<string, Filer>(
    rows.map((row) => [
      str(row[idColumn]),
      { name: normalizeDisplayName(name(row)), url: str(row.source_url || row.source_uri) },
    ])
  );
}

/**
 * The date of a trade, or empty when it cannot be right. A few House forms have a
 * mistyped year, which puts the trade after the day it was reported.
 */
function tradeDate(row: SourceRow): string {
  const date = formatIsoDate(row.transaction_date);
  const notified = formatIsoDate(row.notification_date);
  return notified && date > notified ? '' : date;
}

function toTrade(branch: BranchName, row: SourceRow, filer: Filer | undefined): Trade {
  const ticker = str(row.ticker);
  const asset = str(row.asset_name || row.asset_raw || row.description_raw, 'Not reported');
  return {
    branch,
    filer: filer?.name || 'Not reported',
    filingUrl: filer?.url ?? '',
    asset: NO_TICKER.has(ticker) ? asset : `${asset} (${ticker})`,
    action: formatStockAction(
      str(row.transaction_type || row.action_raw || row.transaction_type_raw)
    ),
    amount: str(row.amount_raw, 'Not reported'),
    amountUpper: asOptionalNumber(row.amount_upper_usd ?? row.amount_upper),
    date: tradeDate(row),
  };
}

function newestTrades(trades: Trade[]): Trade[] {
  return trades
    .filter((t) => t.date)
    .sort((a, b) => b.date.localeCompare(a.date) || a.filer.localeCompare(b.filer))
    .slice(0, TRADES_PER_BRANCH);
}

function toTradeRow(trade: Trade, idx: number): DataTableRow {
  return {
    id: `trade-${trade.branch.toLowerCase()}-${idx}`,
    cells: {
      filer: trade.filer,
      branch: trade.branch,
      asset: trade.asset,
      action: trade.action,
      amount: trade.amount,
      date: trade.date,
    },
    sortValues: {
      date: trade.date,
      ...(trade.amountUpper == null ? {} : { amount: trade.amountUpper }),
    },
    cellHrefs: trade.filingUrl.startsWith('https://')
      ? {
          filer: {
            url: trade.filingUrl,
            label: `Open the filing by ${trade.filer}`,
            external: true,
          },
        }
      : undefined,
  };
}

/** Source rows for the House and the filer names. All are optional so that old callers work. */
export interface TradeFilerSources {
  houseTrades?: SourceRow[];
  houseReports?: SourceRow[];
  senateReports?: SourceRow[];
  executiveFilings?: SourceRow[];
}

/** The most traded tickers, each with the asset name that filers use most. */
function mostTradedAssets(rows: SourceRow[]): { label: string; count: number }[] {
  return topCounts(rows, 'ticker', '')
    .filter((t) => !NO_TICKER.has(t.key))
    .slice(0, 7)
    .map(({ key, count }) => {
      const [name] = topCounts(rows.filter((r) => str(r.ticker) === key), 'asset_name', '');
      return { label: name ? `${name.key} (${key})` : key, count };
    });
}

export function transformThreeBranchTrading(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  execTx: ExtendedTableSlice,
  senateTx: ExtendedTableSlice,
  houseFilingsTotal: number,
  sources: TradeFilerSources = {}
): InsightDashboard {
  const senators = filersByReport(sources.senateReports ?? [], 'report_id', (r) =>
    [str(r.first_name), str(r.last_name)].filter(Boolean).join(' ')
  );
  const representatives = filersByReport(sources.houseReports ?? [], 'report_id', (r) =>
    str(r.filer_name_raw).replace(/^Hon\.?\s+/i, '')
  );
  const officials = filersByReport(sources.executiveFilings ?? [], 'filing_id', (r) =>
    str(r.official_name)
  );
  const senate = senateTx.rows.map((r) => toTrade('Senate', r, senators.get(str(r.report_id))));
  const house = (sources.houseTrades ?? []).map((r) =>
    toTrade('House', r, representatives.get(str(r.report_id)))
  );
  const executive = execTx.rows.map((r) =>
    toTrade('Executive', r, officials.get(str(r.filing_id)))
  );

  const coverage = (trades: Trade[]) => readableSpan(trades.map((t) => t.date));
  const assets = mostTradedAssets(senateTx.rows);
  const [top] = assets;
  const headline = top
    ? `${top.label} is the stock or fund senators traded most often: ${top.count.toLocaleString('en-US')} of ${senateTx.totalRows.toLocaleString('en-US')} reported trades, ${yearSpan(senate.map((t) => t.date))}`
    : `${senateTx.totalRows.toLocaleString('en-US')} trades by senators are on record, ${coverage(senate)}`;
  const coverageNote = [
    `Senate trades run ${coverage(senate)}`,
    ...(house.length > 0 ? [`House trades ${coverage(house)}`] : []),
    `executive branch trades ${coverage(executive)}`,
  ].join('; ');

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}. ${coverageNote}.`,
    takeaways: [`${coverageNote}.`],
    stats: [
      countStat({
        key: 'senate-trades',
        label: 'Senate transactions',
        value: senateTx.totalRows,
        plainNote: `Trades reported by senators, ${coverage(senate)}`,
        stafferNote: 'senate_disclosure_transactions · rows',
      }),
      ...(house.length > 0
        ? [
            countStat({
              key: 'house-trades',
              label: 'House transactions',
              value: house.length,
              plainNote: `Trades reported by House members, ${coverage(house)}`,
              scopeNote: 'Only reports that could be read reliably. Many are scans.',
              stafferNote: 'house_disclosure_transactions · rows',
            }),
          ]
        : []),
      countStat({
        key: 'executive-trades',
        label: 'Executive transactions',
        value: execTx.totalRows,
        plainNote: `Trades by top executive officials, ${coverage(executive)}`,
        scopeNote: 'A selection of public filings, not every official',
        stafferNote: 'executive_disclosure_transactions · rows',
      }),
      countStat({
        key: 'house-filings',
        label: 'House filings',
        value: houseFilingsTotal,
        plainNote: 'Financial filings of every type by House members, candidates and staff',
        stafferNote: 'house_disclosure_filings · rows',
      }),
    ],
    comparisonChart: {
      id: 'three-branch-top-tickers',
      sourceTable: 'senate_disclosure_transactions',
      title: 'Stocks and funds senators traded most often',
      subtitle: `Number of trades reported by senators, ${coverage(senate)}. Trades without a ticker symbol, such as bonds, are not counted.`,
      primarySeriesName: 'Reported trades',
      unit: 'count',
      points: makeBars(
        assets.map((asset) => ({
          label: asset.label,
          value: asset.count,
          valueLabel: `${asset.count.toLocaleString('en-US')} trades`,
        }))
      ),
    },
    tables: [
      {
        id: 'three-branch-recent-tx',
        title: 'Newest trades in each branch',
        subtitle: `Up to ${TRADES_PER_BRANCH} per branch. The sources cover different dates: ${coverageNote}.`,
        sourceTable: 'senate_disclosure_transactions',
        columns: [
          { key: 'filer', label: 'Reported by' },
          { key: 'branch', label: 'Branch' },
          { key: 'asset', label: 'Asset or security' },
          { key: 'action', label: 'Type' },
          { key: 'amount', label: 'Reported range', align: 'right', mono: true },
          { key: 'date', label: 'Date', mono: true },
        ],
        rows: [...newestTrades(senate), ...newestTrades(house), ...newestTrades(executive)]
          .sort((a, b) => b.date.localeCompare(a.date))
          .map(toTradeRow),
      },
    ],
  };
}

export async function buildThreeBranchTradingInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const houseFilings = ctx.count('house_disclosure_filings');
  const [execTx, executiveFilings, senateTx, senateReports, houseTx, houseReports] =
    await Promise.all([
      ctx.read(
        'executive_disclosure_transactions',
        ['filing_id', 'description_raw', 'transaction_type_raw', 'transaction_date', 'amount_raw', 'amount_upper'],
        10_000
      ),
      ctx.read('executive_disclosure_filings', ['filing_id', 'official_name', 'source_url'], 10_000),
      ctx.read(
        'senate_disclosure_transactions',
        ['report_id', 'transaction_date', 'ticker', 'asset_name', 'transaction_type', 'amount_raw', 'amount_upper_usd'],
        10_000
      ),
      ctx.read(
        'senate_disclosure_reports',
        ['report_id', 'first_name', 'last_name', 'source_url'],
        10_000
      ),
      ctx.read(
        'house_disclosure_transactions',
        ['report_id', 'asset_raw', 'action_raw', 'transaction_date', 'notification_date', 'amount_raw', 'amount_upper_usd'],
        60_000
      ),
      ctx.read('house_disclosure_reports', ['report_id', 'filer_name_raw', 'source_uri'], 30_000),
    ]);
  return transformThreeBranchTrading(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    execTx,
    senateTx,
    houseFilings.totalRows,
    {
      houseTrades: houseTx.rows,
      houseReports: houseReports.rows,
      senateReports: senateReports.rows,
      executiveFilings: executiveFilings.rows,
    }
  );
}
