import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { formatRowCount } from '../../../utils/formatters.ts';
import {
  formatDateOrFallback,
  makeBars,
  spanOf,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

function buildLatestBranchEntries(
  branch: 'Senate' | 'Executive',
  data: Record<string, unknown>[]
): DataTableRow[] {
  return data
    .filter((r) => formatIsoDate(r.transaction_date))
    .sort((a, b) =>
      formatIsoDate(b.transaction_date).localeCompare(
        formatIsoDate(a.transaction_date)
      )
    )
    .slice(0, 6)
    .map((r, idx): DataTableRow => ({
      id: `${branch}-${idx}`,
      cells: {
        branch,
        asset: str(r.asset_name || r.description_raw, 'Not listed'),
        ticker: str(r.ticker, 'Not listed'),
        action: str(r.transaction_type || r.transaction_type_raw, 'Not listed'),
        amount: str(r.amount_raw, 'Not listed'),
        date: formatDateOrFallback(r.transaction_date),
      },
    }));
}

export function transformThreeBranchTrading(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  execTx: ExtendedTableSlice,
  senateTx: ExtendedTableSlice,
  houseFilingsTotal: number,
  courtGiftsTotal: number
): InsightDashboard {
  const topAssets = topCounts(senateTx.rows, 'ticker', 'Non-Public Asset')
    .filter(
      (a) => a.key !== '--' && a.key !== 'N/A' && a.key !== 'Non-Public Asset'
    )
    .slice(0, 7);

  const senateDates = spanOf(
    senateTx.rows.map((r) => formatIsoDate(r.transaction_date))
  );
  const execDates = spanOf(
    execTx.rows.map((r) => formatIsoDate(r.transaction_date))
  );
  const combinedRows = [
    ...buildLatestBranchEntries('Senate', senateTx.rows),
    ...buildLatestBranchEntries('Executive', execTx.rows),
  ].sort((a, b) => b.cells.date.localeCompare(a.cells.date));

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${senateTx.totalRows.toLocaleString('en-US')} Senate transactions, ${execTx.totalRows} executive transactions, and ${formatRowCount(houseFilingsTotal)} House filings`,
    cardSummary: `Senate transactions cover ${senateDates}. Executive disclosures cover ${execDates}. House filings and judicial gifts are counted separately.`,
    stats: [
      {
        label: 'Senate transactions',
        value: senateTx.totalRows.toLocaleString('en-US'),
        numericValue: senateTx.totalRows,
        unitKind: 'count' as const,
        plainNote: senateDates,
        stafferNote: 'Total rows in senate_disclosure_transactions',
      },
      {
        label: 'Executive transactions',
        value: execTx.totalRows.toLocaleString('en-US'),
        numericValue: execTx.totalRows,
        unitKind: 'count' as const,
        plainNote: execDates,
        stafferNote: 'Total rows in executive_disclosure_transactions',
      },
      {
        label: 'House filings',
        value: houseFilingsTotal.toLocaleString('en-US'),
        numericValue: houseFilingsTotal,
        unitKind: 'count' as const,
        plainNote:
          'House financial disclosure index entries across filing types',
        stafferNote: 'Total rows in house_disclosure_filings',
      },
      {
        label: 'Judicial gifts',
        value: courtGiftsTotal.toLocaleString('en-US'),
        numericValue: courtGiftsTotal,
        unitKind: 'count' as const,
        plainNote: 'Reported court gifts',
        stafferNote: 'Total rows in court_financial_disclosure_gifts',
      },
    ],
    comparisonChart: {
      id: 'three-branch-top-tickers',
      sourceTable: 'senate_disclosure_transactions',
      title: 'Most frequent tickers in Senate disclosures',
      subtitle: `Transactions dated ${senateDates}. Rows without a ticker are excluded from this chart.`,
      primarySeriesName: 'Disclosed trades',
      unit: 'count',
      points: makeBars(
        topAssets.map((a) => ({
          label: a.key,
          value: a.count,
          valueLabel: `${a.count} trades`,
        }))
      ),
    },
    tables: [
      {
        id: 'three-branch-recent-tx',
        title: 'Latest transactions from each disclosure system',
        subtitle:
          'Up to six dated entries per source. A missing ticker does not establish private ownership.',
        sourceTable: 'senate_disclosure_transactions',
        columns: [
          { key: 'branch', label: 'Branch' },
          { key: 'asset', label: 'Asset or security' },
          { key: 'ticker', label: 'Ticker', mono: true },
          { key: 'action', label: 'Type' },
          {
            key: 'amount',
            label: 'Reported range',
            align: 'right',
            mono: true,
          },
          { key: 'date', label: 'Date', mono: true },
        ],
        rows: combinedRows,
      },
    ],
  };
}

export async function buildThreeBranchTradingInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [execTx, senateTx, houseFilings, courtGifts] = await Promise.all([
    ctx.read(
      'executive_disclosure_transactions',
      [
        'description_raw',
        'transaction_type_raw',
        'transaction_date',
        'amount_raw',
        'notification_over_30_days_raw',
      ],
      10_000
    ),
    ctx.read(
      'senate_disclosure_transactions',
      [
        'filing_year',
        'transaction_date',
        'owner',
        'ticker',
        'asset_name',
        'transaction_type',
        'amount_raw',
        'amount_upper_usd',
      ],
      10_000
    ),
    ctx.count('house_disclosure_filings'),
    ctx.count('court_financial_disclosure_gifts'),
  ]);
  return transformThreeBranchTrading(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    execTx,
    senateTx,
    houseFilings.totalRows,
    courtGifts.totalRows
  );
}
