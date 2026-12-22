import type { LiveActivityItem } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
  formatUtcShortDate,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import {
  clipActivityText,
  compareDescDate,
  isHttpUrl,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

interface SenateTrade {
  key: string;
  date: string;
  asset: string;
  type: string;
  amount: string;
  amountFloorUsd: number;
}

function parseTrade(r: Record<string, unknown>, maxIsoDate?: string): SenateTrade {
  const ticker = str(r.ticker);
  const date = parseStrictIsoDate(r.transaction_date, maxIsoDate);
  const asset = str(r.asset_name);
  const type = str(r.transaction_type, 'Trade');
  const amount = str(r.amount_raw);
  return {
    // Without a row number, two rows are the same trade only when their contents match.
    key: str(r.row_number) || [date, str(r.owner), ticker, asset, type, amount].join('|'),
    date,
    asset: `${clipActivityText(asset, 72)}${ticker && ticker !== '--' ? ` (${ticker})` : ''}`,
    type,
    amount,
    amountFloorUsd: num(r.amount_lower_usd),
  };
}

function groupTradesByReport(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): Map<string, Map<string, SenateTrade>> {
  const byReport = new Map<string, Map<string, SenateTrade>>();
  for (const r of rows) {
    const reportId = str(r.report_id);
    if (!reportId || !str(r.asset_name)) continue;
    const trades = byReport.get(reportId) ?? new Map<string, SenateTrade>();
    const trade = parseTrade(r, maxIsoDate);
    trades.set(trade.key, trade);
    byReport.set(reportId, trades);
  }
  return byReport;
}

function describeFiler(report: Record<string, unknown>): string {
  const name = normalizeDisplayName(
    [str(report.first_name), str(report.last_name)].filter(Boolean).join(' ')
  );
  if (!name) return '';
  return /\bsenator\)?$/i.test(str(report.filer_label)) &&
    !/former senator/i.test(str(report.filer_label))
    ? `Sen. ${name}`
    : name;
}

function describeTradeDates(trades: SenateTrade[]): string {
  const dates = trades.map((t) => t.date).filter(Boolean).sort();
  if (dates.length === 0) return '';
  const first = formatUtcShortDate(dates[0]);
  const last = formatUtcShortDate(dates[dates.length - 1]);
  return first === last ? `Traded ${first}` : `Traded ${first} to ${last}`;
}

/**
 * One item per filed report, dated by when the senator filed it. The filer's
 * name comes from the report record that shares the trade's report ID.
 */
export function transformSenateDisclosureActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string,
  reportRows: Record<string, unknown>[] = []
): LiveActivityItem[] {
  const tradesByReport = groupTradesByReport(rows, maxIsoDate);
  const reports = reportRows
    .map((report) => ({
      reportId: str(report.report_id),
      filer: describeFiler(report),
      filedDate: parseStrictIsoDate(report.submitted_date, maxIsoDate),
      amended: str(report.amendment_status, 'none') !== 'none',
      sourceUrl: str(report.source_url),
    }))
    .filter((r) => r.filer && r.filedDate && tradesByReport.has(r.reportId))
    .sort((a, b) => compareDescDate(a.filedDate, b.filedDate));

  return reports.slice(0, 5).map((r): LiveActivityItem => {
    const trades = [...(tradesByReport.get(r.reportId)?.values() ?? [])];
    const largest = trades.reduce((a, b) => (b.amountFloorUsd > a.amountFloorUsd ? b : a));
    const countLabel = `${trades.length} ${trades.length === 1 ? 'trade' : 'trades'}`;
    const largestLabel = [largest.type, largest.asset, largest.amount]
      .filter(Boolean)
      .join(', ');
    return {
      id: `senate-report-${r.reportId}`,
      date: r.filedDate,
      branch: 'money',
      stream: 'money',
      title: `${r.filer} reported ${countLabel}`,
      entityName: r.filer,
      entitySubtitle: 'Senate stock trade report',
      outcome: countLabel,
      tone: 'neutral',
      plainDetail: [
        trades.length === 1 ? largestLabel : `Largest: ${largestLabel}`,
        describeTradeDates(trades),
        r.amended ? 'Amended report' : '',
      ]
        .filter(Boolean)
        .join(' · '),
      stafferCitation: `STOCK Act periodic transaction report | Filed ${r.filedDate}`,
      ddkTable: 'senate_disclosure_transactions',
      targetInsightId: 'official-financial-disclosures',
      externalUrl: isHttpUrl(r.sourceUrl) ? r.sourceUrl : undefined,
      externalLabel: isHttpUrl(r.sourceUrl)
        ? 'Senate eFD · access notice first'
        : undefined,
    };
  });
}

export const senateDisclosuresStream: ActivityStreamDefinition = {
  id: 'senate-disclosures',
  sourceName: 'Senate stock trade reports',
  table: 'senate_disclosure_transactions',
  columns: [
    'report_id',
    'row_number',
    'transaction_date',
    'owner',
    'ticker',
    'asset_name',
    'transaction_type',
    'amount_raw',
    'amount_lower_usd',
  ],
  related: {
    table: 'senate_disclosure_reports',
    columns: [
      'report_id',
      'first_name',
      'last_name',
      'filer_label',
      'submitted_date',
      'amendment_status',
      'source_url',
    ],
  },
  newestBy: 'transaction_date',
  maxRows: 10_000,
  hardCap: 10_000,
  transform: transformSenateDisclosureActivityRows,
};
