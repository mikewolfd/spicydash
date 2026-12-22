import type { GraphEdgeRecord } from '../types/graph.ts';
import { formatReadableDate } from './homepageFormatting.ts';

/**
 * How much of a stored date the source knows. A committee roster that is known only by Congress is
 * stored with the first and last day of that Congress, so its days say no more than the years.
 */
function knownPart(iso: string, precision?: string): 'year' | 'month' | 'day' {
  if (precision === 'year' || precision === 'congress') return 'year';
  if (precision === 'month') return 'month';
  // Sources that know only the year store January 1, so without a stated precision that day is a year.
  return precision !== 'exact_day' && /^\d{4}-01-01/.test(iso) ? 'year' : 'day';
}

/** The stored date cut to what the source knows: "2019", "2019-05" or "2019-05-14". */
export function knownIsoDate(iso: string, precision?: string): string {
  return iso.slice(0, { year: 4, month: 7, day: 10 }[knownPart(iso, precision)]);
}

/** A date of a record as readers see it: "Sep 12, 2026", "Sep 2026" or "2026", as far as it is known. */
export function formatRecordDate(iso: string, precision?: string): string {
  const known = /^\d{4}/.test(iso) ? knownPart(iso, precision) : 'day';
  if (known === 'year') return iso.slice(0, 4);
  if (known === 'month') {
    const month = new Date(`${iso.slice(0, 7)}-01T00:00:00Z`);
    return Number.isNaN(month.getTime())
      ? iso.slice(0, 4)
      : month.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
  return formatReadableDate(iso);
}

/** "1987–2026" for whole years, "Jan 3, 2025 to Jan 3, 2027" for days, "Through 2027" without a start. */
export function formatRecordDateRange(from: string, through: string, precision?: string): string {
  if (!from) return through ? `Through ${formatRecordDate(through, precision)}` : 'Undated';
  if (!through) return formatRecordDate(from, precision);
  const isWholeYears =
    knownPart(from, precision) === 'year' &&
    (precision === 'year' || precision === 'congress' || /-(?:12-31|01-01)/.test(through));
  const [first, last] = isWholeYears
    ? [from.slice(0, 4), through.slice(0, 4)]
    : [formatRecordDate(from, precision), formatRecordDate(through, precision)];
  if (first === last) return first;
  return isWholeYears ? `${first}–${last}` : `${first} to ${last}`;
}

/** The link with the newest start date, so that its date can be shown as exactly as it is known. */
export function latestDatedLink(links: readonly GraphEdgeRecord[]): GraphEdgeRecord | null {
  return links.reduce<GraphEdgeRecord | null>(
    (latest, link) => (link.validFrom && link.validFrom > (latest?.validFrom ?? '') ? link : latest),
    null
  );
}
