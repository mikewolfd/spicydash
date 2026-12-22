import { formatReadableDate } from './homepageFormatting.ts';

/**
 * A date of a record as readers see it: "Sep 12, 2026", or only the year when the source
 * knows no more. Sources that know only the year store January 1, so without a stated
 * precision that day shows as the year.
 */
export function formatRecordDate(iso: string, precision?: string): string {
  const isYearOnly =
    precision === 'year' || (precision !== 'exact_day' && /^\d{4}-01-01/.test(iso));
  return isYearOnly && /^\d{4}/.test(iso) ? iso.slice(0, 4) : formatReadableDate(iso);
}

/** "1987–2026" for whole years, "Jan 3, 2025 to Jan 3, 2027" for days. */
export function formatRecordDateRange(from: string, through: string, precision?: string): string {
  const isWholeYears =
    precision === 'year' ||
    (precision !== 'exact_day' && /-01-01/.test(from) && /-(?:12-31|01-01)/.test(through));
  if (isWholeYears) {
    const [first, last] = [from.slice(0, 4), through.slice(0, 4)];
    return first === last ? first : `${first}–${last}`;
  }
  const [first, last] = [formatRecordDate(from, precision), formatRecordDate(through, precision)];
  return first === last ? first : `${first} to ${last}`;
}
