/**
 * Company shares that insiders bought or sold, as they reported to the SEC (Forms 4 and 5). One
 * sale is often reported in dozens of lines, one for each price, so the lines are added up here.
 */
import { asOptionalNumber, asString as s, formatIsoDate } from '../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../utils/displayNormalization.ts';
import { composeSecFilingUrl } from '../utils/secFilingUrl.ts';
import { formatUsdCompact } from '../utils/formatters.ts';
import type { LookupTable } from './core/lookupFiles.ts';
import { scanReleaseTable } from './core/parquetSlice.ts';
import { NOT_REPORTED } from './reportedText.ts';

export const INSIDER_TRADES: LookupTable = {
  table: 'sec_insider_trades',
  keyColumn: 'issuer_cik',
  inKeyOrder: true,
  columns: [
    'issuer_cik',
    'accession',
    'filing_date',
    'trade_date',
    'trade_code',
    'shares',
    'price_per_share',
    'price_may_be_per_depositary_share',
    'is_planned_10b5_1',
    'is_restated',
    'owner_cik',
    'owner_name',
    'owner_relationship',
    'owner_title',
    'owner_count',
  ],
};

export interface InsiderTrade {
  id: string;
  cik: string;
  bought: boolean;
  /** ISO dates. The trade date is empty when the report gives an impossible one. */
  traded: string;
  filed: string;
  ownerCik: string;
  who: string;
  role: string;
  /** Others who reported the same trade. */
  alsoReportedBy: number;
  shares: number;
  /** In dollars, or null when the report gives no usable price. */
  value: number | null;
  /** The report says that a trade in it followed a plan made in advance. */
  planned: boolean;
  url: string;
}

const PURCHASE = 'P';
const SALE = 'S';
const isPurchaseOrSale = (row: Record<string, unknown>): boolean =>
  (row.trade_code === PURCHASE || row.trade_code === SALE) && row.is_restated !== true;

/**
 * Some reports give the total paid as the price of one share, which would show a small trade as
 * billions of dollars. Only Berkshire Hathaway's Class A shares really cost this much, and its
 * insiders trade a few at a time.
 */
function isTotalInPriceField(price: number, shares: number): boolean {
  return (price >= 10_000 && shares >= 1_000) || (price === shares && price > 100);
}

function tradeValue(row: Record<string, unknown>): number | null {
  const price = asOptionalNumber(row.price_per_share);
  const shares = asOptionalNumber(row.shares);
  if (!price || !shares || row.price_may_be_per_depositary_share === true || isTotalInPriceField(price, shares)) return null;
  return price * shares;
}

const LARGE_OWNER = '10% owner';
/** Titles that only point to another part of the report. */
const NO_TITLE = /^(?:\(?see\b.*|officer|other|n\/?a|none|-+)$/i;

function describeRole(row: Record<string, unknown>): string {
  const ties = s(row.owner_relationship).split(',').map((tie) => tie.trim());
  const title = s(row.owner_title).trim();
  const roles = [
    ties.includes('Officer') ? (title && !NO_TITLE.test(title) ? normalizeDisplayName(title) : 'Officer') : '',
    ties.includes('Director') ? 'Director' : '',
    ties.includes('TenPercentOwner') ? LARGE_OWNER : '',
  ].filter(Boolean);
  return roles.join(', ') || 'Other insider';
}

/**
 * Funds under one roof often report the same trade in separate reports. Two large owners with the
 * same shares on the same day at the same price are taken to be such a pair. Officers are not,
 * because several can really buy the same number of shares in one offering.
 */
function mergeJointOwners(trades: Iterable<InsiderTrade>): InsiderTrade[] {
  const kept = new Map<string, InsiderTrade>();
  for (const trade of trades) {
    const key = trade.role.includes(LARGE_OWNER)
      ? [trade.cik, trade.traded, trade.bought, trade.shares, trade.value].join('|')
      : trade.id;
    const same = kept.get(key);
    if (same) same.alsoReportedBy += trade.alsoReportedBy + 1;
    else kept.set(key, trade);
  }
  return [...kept.values()];
}

/** Purchases and sales, one for each person, day and report, newest first. */
export function collectInsiderTrades(rows: readonly Record<string, unknown>[]): InsiderTrade[] {
  const trades = new Map<string, InsiderTrade>();
  for (const row of rows) {
    if (!isPurchaseOrSale(row)) continue;
    const shares = asOptionalNumber(row.shares) ?? 0;
    const value = tradeValue(row);
    const accession = s(row.accession);
    const traded = formatIsoDate(row.trade_date);
    const id = `${accession}-${traded}-${s(row.trade_code)}`;
    const known = trades.get(id);
    if (known) {
      known.shares += shares;
      known.value = known.value === null || value === null ? null : known.value + value;
      continue;
    }
    const cik = s(row.issuer_cik);
    trades.set(id, {
      id,
      cik,
      bought: row.trade_code === PURCHASE,
      traded,
      filed: formatIsoDate(row.filing_date),
      ownerCik: s(row.owner_cik),
      who: normalizeDisplayName(s(row.owner_name)),
      role: describeRole(row),
      alsoReportedBy: Math.max(0, (asOptionalNumber(row.owner_count) ?? 1) - 1),
      shares,
      value,
      planned: row.is_planned_10b5_1 === true,
      url: composeSecFilingUrl(cik, accession),
    });
  }
  return mergeJointOwners(trades.values()).sort(
    (a, b) => (b.traded || b.filed).localeCompare(a.traded || a.filed) || (b.value ?? 0) - (a.value ?? 0)
  );
}

/** The parts of a trade that a company's page and the dashboard show in the same words. */
export function describeInsiderTrade(trade: InsiderTrade): Record<'who' | 'role' | 'action' | 'shares' | 'value', string> {
  const others = trade.alsoReportedBy;
  return {
    who: others > 0 ? `${trade.who} and ${others} other${others === 1 ? '' : 's'}` : trade.who || NOT_REPORTED,
    role: trade.role,
    action: `${trade.bought ? 'Bought' : 'Sold'}${trade.planned ? ', planned in advance' : ''}`,
    shares: Math.round(trade.shares).toLocaleString('en-US'),
    value: trade.value === null ? NOT_REPORTED : formatUsdCompact(trade.value),
  };
}

/** The day after the same day a year earlier, so that both ends together make 12 months. */
function startOfYearTo(day: string): string {
  const start = new Date(`${day}T00:00:00Z`);
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  start.setUTCDate(start.getUTCDate() + 1);
  return start.toISOString().slice(0, 10);
}

export interface YearOfTrades {
  rows: Record<string, unknown>[];
  /** ISO dates of the first and the last day, by when the reports were filed. */
  from: string;
  to: string;
}

/** Purchases and sales in the reports of the newest 12 months. */
export async function readNewestYearOfTrades(
  manifest: Parameters<typeof scanReleaseTable>[0],
  columns: string[]
): Promise<YearOfTrades> {
  let rows: Record<string, unknown>[] = [];
  let to = '';
  let from = '';
  const isInYear = (row: Record<string, unknown>) => s(row.filing_date) >= from;
  await scanReleaseTable(manifest, INSIDER_TRADES.table, columns, (read) => {
    const newest = read.reduce((day, row) => (s(row.filing_date) > day ? s(row.filing_date) : day), to);
    if (newest > to) {
      to = newest;
      from = startOfYearTo(to);
      rows = rows.filter(isInYear);
    }
    for (const row of read) if (isPurchaseOrSale(row) && isInYear(row)) rows.push(row);
  });
  return { rows, from, to };
}
