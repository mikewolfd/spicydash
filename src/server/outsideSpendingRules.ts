import { asOptionalNumber, asString as s } from '../utils/civicPrimitives.ts';

/**
 * Which lines of the FEC independent-expenditure file count. The dashboard summary and its
 * records table both use these rules, so their totals agree.
 */
export interface ExpenditureLine {
  spender_native_id?: unknown;
  source_cycle?: unknown;
  amount?: unknown;
  report_number?: unknown;
  /** The report that this one replaces, when it is an amendment. */
  previous_report_number?: unknown;
}

export interface FinanceReportLine {
  summary_type?: unknown;
  source_cycle?: unknown;
  committee_native_id?: unknown;
}

export interface CountedExpenditures<T extends ExpenditureLine> {
  lines: T[];
  /** Lines from reports that a later amendment replaced. */
  replacedLines: number;
  /** Filers left out because no committee finance report exists for the cycle. */
  unsupportedFilers: number;
}

/** "2024", whether the file gives the cycle as a number, a decimal or text; '' when it gives none. */
export function electionCycle(value: unknown): string {
  const year = asOptionalNumber(value);
  return year === null || year <= 0 ? '' : String(Math.round(year));
}

export function committeeCycleKey(cycle: unknown, committeeId: unknown): string {
  return `${electionCycle(cycle)}|${s(committeeId).toUpperCase()}`;
}

/** Committee and cycle pairs that filed a yearly finance report. */
export function committeesWithFinanceReports(reports: FinanceReportLine[]): Set<string> {
  return new Set(
    reports
      .filter((r) => s(r.summary_type).startsWith('committee-summary'))
      .map((r) => committeeCycleKey(r.source_cycle, r.committee_native_id))
  );
}

/** FEC IDs that start with C9 belong to people and groups that are not political committees. */
function filesFinanceReports(spenderId: string): boolean {
  return !/^C9/i.test(spenderId);
}

/**
 * The FEC file repeats money and holds filings nobody can stand behind, so three rules apply:
 * - An amended report replaces the one before it, so a report that a later one names as its
 *   predecessor is not counted.
 * - Lines without a cycle come from single filings that repeat the FEC's cycle file.
 * - A political committee must also file a finance report for the cycle. Filers without one
 *   (some claim billions of dollars) are left out, and their number is returned.
 */
export function countedExpenditures<T extends ExpenditureLine>(
  rows: T[],
  committeesWithReports: ReadonlySet<string>
): CountedExpenditures<T> {
  const inCycleFile = rows.filter((r) => electionCycle(r.source_cycle) && s(r.spender_native_id));
  const replaced = new Set<string>();
  for (const r of inCycleFile) {
    const previous = s(r.previous_report_number);
    if (previous) replaced.add(`${s(r.spender_native_id)}|${previous}`);
  }
  const current = inCycleFile.filter((r) => !replaced.has(`${s(r.spender_native_id)}|${s(r.report_number)}`));

  const unsupported = new Set<string>();
  const lines = current.filter((r) => {
    if (asOptionalNumber(r.amount) === null) return false;
    const key = committeeCycleKey(r.source_cycle, r.spender_native_id);
    if (!filesFinanceReports(s(r.spender_native_id)) || committeesWithReports.has(key)) return true;
    unsupported.add(key);
    return false;
  });
  return {
    lines,
    replacedLines: inCycleFile.length - current.length,
    unsupportedFilers: unsupported.size,
  };
}

/**
 * Groups the ways one candidate is written ("HARRIS, KAMALA", "Harris, Kamala D."), or returns
 * '' without a surname. The FEC candidate number cannot do this: one line in eight has none, and
 * in 2024 one number covers both Joe Biden and Kamala Harris, because the ticket changed.
 */
export function writtenNameKey(name: string): string {
  const letters = (part: string) => part.toLowerCase().replace(/[^a-z]/g, '');
  const [surname, given = ''] = name.split(',');
  return letters(surname) ? `${letters(surname)}|${letters(given.trim().split(/[\s.]+/)[0])}` : '';
}
