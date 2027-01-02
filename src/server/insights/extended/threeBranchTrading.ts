import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { countOf, joinNames } from '../../../utils/joinNames.ts';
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
const CHARTED_ASSETS = 7;
const MAX_NAMED_LEADERS = 2;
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

/**
 * An amended report repeats the trades of the report it corrects. A trade that the same filer
 * lists in two reports counts once; equal lines inside one report are separate trades.
 */
function withoutRepeatedTrades(rows: SourceRow[], filers: ReadonlyMap<string, Filer>): SourceRow[] {
  const linesByTrade = new Map<string, Map<string, SourceRow[]>>();
  for (const row of rows) {
    const report = str(row.report_id);
    const trade = [
      filers.get(report)?.name ?? report, formatIsoDate(row.transaction_date), str(row.owner), str(row.ticker),
      str(row.asset_name), str(row.transaction_type), str(row.amount_raw),
    ].join('|');
    const byReport = linesByTrade.get(trade) ?? new Map<string, SourceRow[]>();
    byReport.set(report, [...(byReport.get(report) ?? []), row]);
    linesByTrade.set(trade, byReport);
  }
  return [...linesByTrade.values()].flatMap((byReport) =>
    [...byReport.values()].reduce((most, lines) => (lines.length > most.length ? lines : most))
  );
}

interface TradedAsset {
  ticker: string;
  label: string;
  senators: number;
  trades: number;
}

/** Stocks and funds by how many senators traded them, each under the name that filers use most. */
function assetsTradedByMostSenators(rows: SourceRow[], filers: ReadonlyMap<string, Filer>): TradedAsset[] {
  const byTicker = new Map<string, SourceRow[]>();
  for (const row of rows) {
    const ticker = str(row.ticker);
    if (NO_TICKER.has(ticker) || !filers.has(str(row.report_id))) continue;
    byTicker.set(ticker, [...(byTicker.get(ticker) ?? []), row]);
  }
  return [...byTicker]
    .map(([ticker, trades]) => {
      const [name] = topCounts(trades, 'asset_name', '');
      return {
        ticker,
        label: name ? `${name.key} (${ticker})` : ticker,
        senators: new Set(trades.map((r) => filers.get(str(r.report_id))?.name)).size,
        trades: trades.length,
      };
    })
    .sort((a, b) => b.senators - a.senators || b.trades - a.trades || a.label.localeCompare(b.label));
}

const during = (years: string): string => (years.includes(' to ') ? `from ${years}` : `in ${years}`);

/** The leading asset, or every leader when several were traded by the same number of senators. */
function tradingHeadline(assets: TradedAsset[], years: string): string | null {
  const [top] = assets;
  if (!top) return null;
  const leaders = assets.filter((a) => a.senators === top.senators);
  if (leaders.length > MAX_NAMED_LEADERS) {
    return `No single stock or fund stands out: ${leaders.length} were each in the reports of ${countOf(top.senators, 'senator', 'senators')}, ${years}`;
  }
  const names = joinNames(leaders.map((a) => a.label));
  const when = during(years);
  return leaders.length === 1
    ? `${countOf(top.senators, 'senator', 'senators')} reported trades in ${names} ${when}, more than any other stock or fund we could identify`
    : `${countOf(top.senators, 'senator', 'senators')} each reported trades in ${names} ${when}, more than any other stock or fund we could identify`;
}

/** Most House reports are scans, so the count of trades must not pass for all of them. */
function describeUnread(reports: SourceRow[]): string {
  const unread = reports.filter((r) => str(r.extraction_status) === 'refused').length;
  return unread > 0
    ? `${unread.toLocaleString('en-US')} of ${reports.length.toLocaleString('en-US')} reports could not be read by computer, so their trades are missing.`
    : 'Only reports that could be read reliably. Many are scans, and their trades are missing.';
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
  const senateTrades = withoutRepeatedTrades(senateTx.rows, senators);
  const assets = assetsTradedByMostSenators(senateTrades, senators);
  const withoutTicker = senateTx.rows.filter((r) => NO_TICKER.has(str(r.ticker))).length;
  // Late reports hold trades of earlier years, so the trades' own dates would promise years that are not covered.
  const reportDates = (sources.senateReports ?? []).map((r) => str(r.submitted_date)).filter(Boolean);
  const reportYears = yearSpan(reportDates.length > 0 ? reportDates : senate.map((t) => t.date));
  const headline =
    tradingHeadline(assets, reportYears) ??
    `${senateTx.totalRows.toLocaleString('en-US')} trades by senators are on record, ${coverage(senate)}`;
  const tickerNote = `${withoutTicker.toLocaleString('en-US')} of ${countOf(senateTx.totalRows, 'Senate trade', 'Senate trades')} give no ticker symbol, such as bonds, and are not ranked.`;
  const officialCount = new Set(executive.map((t) => t.filer).filter((name) => name !== 'Not reported')).size;
  const coverageNote = [
    `Senate trades come from reports filed ${during(reportYears)}`,
    ...(house.length > 0 ? [`House trades are dated ${coverage(house)}`] : []),
    `executive branch trades are dated ${coverage(executive)}`,
  ].join('; ');

  const executiveCaveat =
    officialCount <= 1
      ? `Executive branch sample covers only ${officialCount > 0 ? countOf(officialCount, 'official', 'officials') : 'selected filings'} (${coverage(executive)}) and is omitted from the headline totals.`
      : `executive branch trades are dated ${coverage(executive)}`;

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}. ${coverageNote}.`,
    takeaways: officialCount <= 1 ? [executiveCaveat] : [],
    stats: [
      countStat({
        key: 'senate-trades',
        label: 'Senate transactions',
        value: senateTx.totalRows,
        plainNote: `Trades in reports that senators filed ${during(reportYears)}`,
        stafferNote: 'senate_disclosure_transactions · rows',
      }),
      ...(house.length > 0
        ? [
            countStat({
              key: 'house-trades',
              label: 'House transactions',
              value: house.length,
              plainNote: `Trades reported by House members, ${coverage(house)}`,
              scopeNote: describeUnread(sources.houseReports ?? []),
              stafferNote: 'house_disclosure_transactions · rows',
            }),
          ]
        : []),
      countStat({
        key: 'house-filings',
        label: 'House filings',
        value: houseFilingsTotal,
        plainNote: 'Financial filings of every type by House members, candidates and staff',
        stafferNote: 'house_disclosure_filings · rows',
      }),
      // Promote Executive branch counts to hero KPIs only when multiple officials are covered.
      ...(officialCount > 1
        ? [
            countStat({
              key: 'executive-trades',
              label: 'Executive transactions',
              value: execTx.totalRows,
              plainNote: `Trades reported by ${countOf(officialCount, 'executive official', 'executive officials')}, ${coverage(executive)}`,
              scopeNote: 'Not a full list for the executive branch',
              stafferNote: 'executive_disclosure_transactions · rows',
            }),
          ]
        : []),
    ],
    comparisonChart: {
      id: 'three-branch-top-tickers',
      sourceTable: 'senate_disclosure_transactions',
      title: 'Stocks and funds traded by the most senators',
      subtitle: `Number of senators who reported a trade, in reports filed ${during(reportYears)}. ${withoutTicker > 0 ? tickerNote : ''}`.trim(),
      primarySeriesName: 'Senators',
      unit: 'count',
      points: makeBars(
        assets.slice(0, CHARTED_ASSETS).map((asset) => ({
          label: asset.label,
          value: asset.senators,
          valueLabel: countOf(asset.senators, 'senator', 'senators'),
          meta: countOf(asset.trades, 'trade', 'trades'),
          tableFilter: { tab: 'senate', filter: asset.ticker },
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
        ['report_id', 'transaction_date', 'owner', 'ticker', 'asset_name', 'transaction_type', 'amount_raw', 'amount_upper_usd'],
        10_000
      ),
      ctx.read(
        'senate_disclosure_reports',
        ['report_id', 'first_name', 'last_name', 'source_url', 'submitted_date'],
        10_000
      ),
      ctx.read(
        'house_disclosure_transactions',
        ['report_id', 'asset_raw', 'action_raw', 'transaction_date', 'notification_date', 'amount_raw', 'amount_upper_usd'],
        60_000
      ),
      ctx.read('house_disclosure_reports', ['report_id', 'filer_name_raw', 'source_uri', 'extraction_status'], 30_000),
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
