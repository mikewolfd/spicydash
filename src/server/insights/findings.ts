import type { ComparisonChartSection } from '../../types/visualizations.ts';

/** Sizes one figure against its total for a takeaway: "1,204 of 5,000 filings (24%)". */
export function partOf(part: number, whole: number, noun: string): string {
  const counts = `${part.toLocaleString('en-US')} of ${whole.toLocaleString('en-US')} ${noun}`;
  if (whole <= 0) return counts;
  const pct = (part / whole) * 100;
  if (pct > 0 && pct < 1) return `${counts} (less than 1%)`;
  if (pct > 99 && pct < 100) return `${counts} (more than 99%)`;
  return `${counts} (${Math.round(pct)}%)`;
}

/** A ranking leads the page when it has bars. Otherwise the record counts stand in for it. */
export function rankingOr(
  ranking: ComparisonChartSection,
  counts: ComparisonChartSection
): ComparisonChartSection {
  return ranking.points.length > 0 ? ranking : counts;
}

/** Drops sentences that a release has no data for. */
export function takeawayList(...sentences: Array<string | false | null | undefined>): string[] {
  return sentences.filter((s): s is string => Boolean(s));
}
