/**
 * Company shares that insiders bought or sold, as they reported to the SEC (Forms 4 and 5). One
 * sale is often reported in dozens of lines, one for each price, so the lines are added up here.
 */
import { asOptionalNumber, asString as s, formatIsoDate } from '../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../utils/displayNormalization.ts';
import { composeSecFilingUrl } from '../utils/secFilingUrl.ts';
import { formatUsdCompact } from '../utils/formatters.ts';
import type { LookupTable } from './core/lookupFiles.ts';
import { createPriceCheck, isMarketPriced } from './insiderPrices.ts';
import { scanReleaseTable } from './core/parquetSlice.ts';
import { NOT_AVAILABLE, NOT_REPORTED } from './reportedText.ts';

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
    'shares_owned_after',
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
  /** In dollars, or null when the report gives no usable price (see insiderPrices.ts). */
  value: number | null;
  /** The report says that a trade in it followed a plan made in advance. */
  planned: boolean;
  url: string;
}

/** With the shares that the owner had left after the first line, which tells copies of a report apart. */
type GroupedTrade = InsiderTrade & { firstLeft: number | null };

const PURCHASE = 'P';
const SALE = 'S';
const isPurchaseOrSale = (row: Record<string, unknown>): boolean =>
  (row.trade_code === PURCHASE || row.trade_code === SALE) && row.is_restated !== true;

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
 * Funds under one roof, and the directors they appoint, often report the same trade in separate
 * reports. Reports are taken to be such copies when the day, shares, price and shares left are the
 * same and one of them is from a large owner. Two officers alone are not, because both can buy the
 * same number of shares in one offering.
 */
function mergeJointOwners(trades: Iterable<GroupedTrade>): InsiderTrade[] {
  const groups = new Map<string, GroupedTrade[]>();
  for (const trade of trades) {
    const key = [trade.cik, trade.traded, trade.bought, trade.shares, trade.value, trade.firstLeft].join('|');
    const group = groups.get(key);
    if (group) group.push(trade);
    else groups.set(key, [trade]);
  }
  return [...groups.values()].flatMap((group) => {
    const owner = group.find((trade) => trade.role.includes(LARGE_OWNER));
    if (!owner || group.length === 1) return group;
    const people = group.reduce((sum, trade) => sum + trade.alsoReportedBy + 1, 0);
    return [{ ...owner, alsoReportedBy: people - 1 }];
  });
}

/** Purchases and sales, one for each person, day and report, newest first. */
export function collectInsiderTrades(rows: readonly Record<string, unknown>[]): InsiderTrade[] {
  const trades = new Map<string, GroupedTrade>();
  const isUsablePrice = createPriceCheck(rows);
  for (const row of rows) {
    if (!isPurchaseOrSale(row)) continue;
    const shares = asOptionalNumber(row.shares) ?? 0;
    const value = isUsablePrice(row) ? shares * (asOptionalNumber(row.price_per_share) ?? 0) : null;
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
      firstLeft: asOptionalNumber(row.shares_owned_after),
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
    value: trade.value === null ? NOT_AVAILABLE : formatUsdCompact(trade.value),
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

/** Trades at the market price, in the reports of the newest 12 months. */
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
    for (const row of read) if (isMarketPriced(row) && isInYear(row)) rows.push(row);
  });
  return { rows, from, to };
}
