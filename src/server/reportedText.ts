import { asOptionalNumber } from '../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../utils/formatters.ts';

export const NOT_REPORTED = 'Not reported';
/** The source may still have the value, in a form we do not read or cannot trust. */
export const NOT_AVAILABLE = 'Not available';

/** The name of a record whose source gives it none: "Unnamed case 1882-022". */
export function unnamedRecord(noun: string, id: string): string {
  return `Unnamed ${noun} ${id}`;
}

/** Formats a dollar amount as reported: a missing amount is not $0, and $0 is not missing. */
export function fmtReportedUsd(value: unknown): string {
  const amount = asOptionalNumber(value);
  return amount === null ? NOT_REPORTED : formatUsdCompact(amount);
}

/**
 * The full amounts behind a row's shown ones. Sorting and CSV files read them, since "$3.30B" is
 * rounded. An amount the source does not give is left out.
 */
export function reportedAmounts(values: Record<string, unknown>): Record<string, number> {
  const amounts: Record<string, number> = {};
  for (const [key, value] of Object.entries(values)) {
    const amount = asOptionalNumber(value);
    if (amount !== null) amounts[key] = amount;
  }
  return amounts;
}

/** Formats a count as reported, with the same rule for missing values. */
export function fmtReportedCount(value: unknown): string {
  const count = asOptionalNumber(value);
  return count === null ? NOT_REPORTED : count.toLocaleString('en-US');
}

/** "7–2" for a Supreme Court case, when the source gives both vote counts. */
export function fmtCourtVote(row: Record<string, unknown>): string {
  const majority = asOptionalNumber(row.maj_votes);
  const minority = asOptionalNumber(row.min_votes);
  return majority === null || minority === null ? NOT_REPORTED : `${majority}–${minority}`;
}
