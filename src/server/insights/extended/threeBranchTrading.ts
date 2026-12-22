import type {
  DataTableRow,
  DataTableSection,
  RangeBarItem,
} from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
  formatIsoDate,
  formatDisclosureAssetName,
  stripDisclosureAssetPrefix,
  truncateText,
} from '../../../utils/civicPrimitives.ts';
import { formatRowCount, formatUsdCompact } from '../../../utils/formatters.ts';
import { formatReadableDate } from '../../../utils/homepageFormatting.ts';
import {
  formatDateOrFallback,
  makeBars,
  spanOf,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { takeawayList } from '../findings.ts';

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

/** Senate trades ranked by the top of the reported range, drawn as range bars. */
function buildSenateTradesSection(
  senateTx: Record<string, unknown>[]
): DataTableSection | null {
  const topSenateTx = [...senateTx]
    .filter((t) => num(t.amount_upper_usd) > 0 && t.asset_name)
    .sort((a, b) => {
      const amtDiff = num(b.amount_upper_usd) - num(a.amount_upper_usd);
      if (amtDiff !== 0) return amtDiff;
      return formatIsoDate(b.transaction_date).localeCompare(
        formatIsoDate(a.transaction_date)
      );
    })
    .slice(0, 6);

  if (topSenateTx.length === 0) return null;

  const txRows: DataTableRow[] = topSenateTx.map((t, idx) => {
    const ticker = t.ticker && t.ticker !== '--' ? ` (${t.ticker})` : '';
    return {
      id: `live-stx-${idx}`,
      cells: {
        asset: `${t.asset_name}${ticker}`,
        action: String(t.transaction_type ?? 'Not listed'),
        owner: String(t.owner ?? 'Not listed'),
        amount: String(
          t.amount_raw ?? formatUsdCompact(num(t.amount_lower_usd))
        ),
        date: formatIsoDate(t.transaction_date) || '—',
      },
      sortValues: {
        amount: num(t.amount_upper_usd),
        date: formatIsoDate(t.transaction_date),
      },
      stafferNote: `senate_disclosure_transactions · filing year ${t.filing_year ?? 'Recent'}`,
    };
  });

  return {
    id: 'live-senate-stock-trades',
    title: 'Largest Senate trades by reported range',
    subtitle:
      'Senators report a range, not an exact amount. Trades are ranked by the top of the range, then by date. Ranges with no upper limit are left out.',
    sourceTable: 'senate_disclosure_transactions',
    columns: [
      { key: 'asset', label: 'Asset and ticker' },
      { key: 'action', label: 'Type' },
      { key: 'owner', label: 'Owner' },
      { key: 'amount', label: 'Disclosed range', align: 'right', mono: true },
      { key: 'date', label: 'Trade date', align: 'right', mono: true },
    ],
    rows: txRows,
    visual: {
      kind: 'range-bar',
      minBound: 10_000,
      maxBound: Math.max(
        10_000_000,
        ...topSenateTx.map((t) => num(t.amount_upper_usd) * 1.4)
      ),
      ticks: [
        { value: 15_000, label: '$15K' },
        { value: 100_000, label: '$100K' },
        { value: 1_000_000, label: '$1M' },
        { value: 5_000_000, label: '$5M' },
      ],
      legend: [
        { key: 'purchase', label: 'Purchase', color: 'var(--color-chart-1)' },
        { key: 'sale', label: 'Sale', color: 'var(--color-chart-4)' },
        { key: 'other', label: 'Exchange or other', color: 'var(--color-chart-2)' },
      ],
      items: topSenateTx.map((t, idx): RangeBarItem => {
        const ticker = t.ticker && t.ticker !== '--' ? ` (${t.ticker})` : '';
        const actRaw = String(t.transaction_type ?? 'Not listed');
        const actLower = actRaw.toLowerCase();
        const directionKey: RangeBarItem['directionKey'] = actLower.includes(
          'purchase'
        )
          ? 'purchase'
          : actLower.includes('sale')
            ? 'sale'
            : 'other';
        const color =
          directionKey === 'purchase'
            ? 'var(--color-chart-1)'
            : directionKey === 'sale'
              ? 'var(--color-chart-4)'
              : 'var(--color-chart-2)';
        const low = Math.max(10_000, num(t.amount_lower_usd) || 15_000);
        const high = Math.max(
          low * 1.3,
          num(t.amount_upper_usd) || low * 2
        );
        return {
          id: `live-stx-${idx}`,
          label: `${truncateText(stripDisclosureAssetPrefix(String(t.asset_name ?? '')), 38, '…')}${ticker}`,
          sublabel: String(t.owner ?? 'Not listed'),
          lowValue: low,
          highValue: high,
          rangeLabel: String(
            t.amount_raw ?? `${formatUsdCompact(low)} - ${formatUsdCompact(high)}`
          ),
          directionKey,
          directionLabel: actRaw,
          color,
          dateLabel: formatReadableDate(formatIsoDate(t.transaction_date)),
          detail: `Owner: ${String(t.owner ?? 'Not listed')} · Trade date ${formatReadableDate(formatIsoDate(t.transaction_date))}.`,
          stafferNote: `senate_disclosure_transactions · filing year ${t.filing_year ?? 'Recent'}`,
        };
      }),
    },
  };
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
  const senateTrades = buildSenateTradesSection(senateTx.rows);
  const largestTrade = senateTrades?.rows[0];

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${senateTx.totalRows.toLocaleString('en-US')} Senate transactions, ${execTx.totalRows} executive transactions, and ${formatRowCount(houseFilingsTotal)} House filings`,
    cardSummary: `Senate transactions cover ${senateDates}. Executive disclosures cover ${execDates}. House filings and judicial gifts are counted separately.`,
    takeaways: takeawayList(
      topAssets[0] &&
        `${topAssets[0].key} is the ticker named most often in Senate trades, with ${topAssets[0].count.toLocaleString('en-US')} transactions from ${senateDates}.`,
      largestTrade &&
        `The largest Senate trade by reported range is ${formatDisclosureAssetName(largestTrade.cells.asset)}: ${largestTrade.cells.amount} on ${formatReadableDate(largestTrade.cells.date)}.`
    ),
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
          explorerFilter: { tab: 'senate', filter: a.key },
        }))
      ),
    },
    tables: [
      ...(senateTrades ? [senateTrades] : []),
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
        'amount_lower_usd',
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
