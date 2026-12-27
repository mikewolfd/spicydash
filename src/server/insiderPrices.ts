/**
 * Which prices in insider reports can be multiplied by the shares. A few reports give the total
 * paid, or a mistyped number, as the price of one share, which would show a named person with a
 * trade many times its real size. So a price is compared with the company's other reports.
 */
import { asOptionalNumber, asString as s, formatIsoDate } from '../utils/civicPrimitives.ts';

type Row = Record<string, unknown>;

interface ReportPrice {
  accession: string;
  time: number;
  price: number;
}

/** Purchases, sales and shares withheld for taxes are priced at the market. Options and grants are not. */
const MARKET_PRICED: ReadonlySet<string> = new Set(['P', 'S', 'F']);
/** Prices this many times higher than usual are nearly always mistakes. Real jumps stay far below it. */
const MOST_TIMES_USUAL = 10;
/** A price moves over the years, and a stock split can move it in a day. */
const NEAR_MS = 180 * 86_400_000;

export const isMarketPriced = (row: Row): boolean => MARKET_PRICED.has(s(row.trade_code)) && row.is_restated !== true;

function middleOf(prices: number[]): number {
  const sorted = prices.sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/** Returns a rule that says whether a row's price fits the prices in the company's other reports. */
export function createPriceCheck(rows: readonly Row[]): (row: Row) => boolean {
  const byCompany = new Map<string, Map<string, ReportPrice>>();
  const idOf = (row: Row) => `${s(row.accession)}-${s(row.trade_date)}`;
  for (const row of rows) {
    const price = asOptionalNumber(row.price_per_share);
    if (!price || !isMarketPriced(row) || row.price_may_be_per_depositary_share === true) continue;
    const cik = s(row.issuer_cik);
    let reports = byCompany.get(cik);
    if (!reports) byCompany.set(cik, (reports = new Map()));
    // One price for each report and day, so that a sale in dozens of lines does not outweigh the others.
    if (!reports.has(idOf(row))) {
      const time = Date.parse(formatIsoDate(row.trade_date) || formatIsoDate(row.filing_date));
      reports.set(idOf(row), { accession: s(row.accession), time, price });
    }
  }

  const usual = new Map<string, number | null>();
  const usualPrice = (row: Row): number | null => {
    const id = idOf(row);
    const known = usual.get(id);
    if (known !== undefined) return known;
    const others = [...(byCompany.get(s(row.issuer_cik))?.values() ?? [])].filter((r) => r.accession !== s(row.accession));
    const time = Date.parse(formatIsoDate(row.trade_date) || formatIsoDate(row.filing_date));
    const near = others.filter((r) => Math.abs(r.time - time) <= NEAR_MS);
    const compared = near.length > 0 ? near : others;
    const found = compared.length > 0 ? middleOf(compared.map((r) => r.price)) : null;
    usual.set(id, found);
    return found;
  };

  return (row) => {
    const price = asOptionalNumber(row.price_per_share);
    const shares = asOptionalNumber(row.shares);
    if (!price || !shares || row.price_may_be_per_depositary_share === true) return false;
    // Only Berkshire Hathaway's Class A shares cost this much, and its insiders trade a few at a time.
    if (price >= 10_000 && shares >= 1_000) return false;
    const typical = usualPrice(row);
    return typical === null ? price !== shares || price <= 100 : price <= MOST_TIMES_USUAL * typical;
  };
}
