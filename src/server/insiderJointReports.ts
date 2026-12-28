/**
 * Finds the reports in which several insiders report one and the same trade. A fund, its managers
 * and the directors it appoints each report the fund's trades, and so do husband and wife. The SEC
 * does not link these reports, so they are matched by what they say.
 */
import type { InsiderTrade } from './insiderTrades.ts';

export const LARGE_OWNER = '10% owner';

/** One report's purchases or sales of one day, with what tells copies of a trade apart. */
export interface ReportedTrade extends InsiderTrade {
  /** Shares in the trade that the insider held in their own name. */
  heldDirectly: number;
  /** Shares left after each line. */
  left: Set<number>;
  /** Who or what held the other shares, as typed in the report. */
  heldThrough: Set<string>;
}

const countShared = <T>(a: ReadonlySet<T>, b: ReadonlySet<T>): number => [...a].filter((item) => b.has(item)).length;
const addUp = (numbers: Iterable<number>): number => [...numbers].reduce((total, n) => total + n, 0);

/**
 * Whether both reports leave the same shares. A couple's reports have some lines of their own, and a
 * fund's report splits by holder what its manager's report gives in one line.
 */
function leavesTheSame(a: ReportedTrade, b: ReportedTrade): boolean {
  if (a.left.size === 0 || b.left.size === 0) return false;
  return countShared(a.left, b.left) * 2 >= Math.min(a.left.size, b.left.size) || Math.round(addUp(a.left) - addUp(b.left)) === 0;
}

/** Whether two reports with the same company, day, shares and value are about one trade. */
function isSameTrade(a: ReportedTrade, b: ReportedTrade): boolean {
  if (a.shares === 0 || !leavesTheSame(a, b)) return false;
  if (a.ownerCik && a.ownerCik === b.ownerCik) return true;
  if (a.role.includes(LARGE_OWNER) || b.role.includes(LARGE_OWNER)) return true;
  // Shares in one person's own name are not in another's, so two officers who each sold theirs made two trades.
  if (a.heldDirectly + b.heldDirectly > a.shares) return false;
  // Many have nothing left after a sale, or only what they just bought. Then the holder must be the same too.
  const isTelling = [...a.left].some((left) => left !== 0 && left !== a.shares);
  return isTelling || countShared(a.heldThrough, b.heldThrough) > 0;
}

function mergeReports(reports: ReportedTrade[]): InsiderTrade {
  // One person can report a trade twice, for themselves and for a trust.
  const peopleByOwner = new Map<string, number>();
  for (const { ownerCik, who, alsoReportedBy } of reports) {
    const owner = ownerCik || who;
    peopleByOwner.set(owner, Math.max(peopleByOwner.get(owner) ?? 0, alsoReportedBy + 1));
  }
  const people = addUp(peopleByOwner.values());
  const main = reports.find((report) => report.role.includes(LARGE_OWNER)) ?? reports[0];
  return { ...main, alsoReportedBy: people - 1 };
}

/** The trades, each once, with the number of others who reported it. */
export function mergeJointReports(trades: Iterable<ReportedTrade>): InsiderTrade[] {
  const alike = new Map<string, ReportedTrade[][]>();
  for (const trade of trades) {
    const cents = trade.value === null ? null : Math.round(trade.value * 100);
    const key = [trade.cik, trade.traded, trade.bought, Math.round(trade.shares * 100), cents].join('|');
    const groups = alike.get(key);
    if (!groups) alike.set(key, [[trade]]);
    else {
      const same = groups.find((group) => group.some((other) => isSameTrade(trade, other)));
      if (same) same.push(trade);
      else groups.push([trade]);
    }
  }
  return [...alike.values()].flat().map(mergeReports);
}
