import { SITE_NAME } from '../data/siteName.ts';
import type { SourceCoverage, SourceGuide, YearCount } from '../types/sources.ts';
import type { ComparisonChartSection } from '../types/visualizations.ts';
import { capitalize } from './civicPrimitives.ts';
import { formatReadableDate } from './homepageFormatting.ts';

/** A year with fewer records than this share of a typical recent year counts as thin. */
const THIN_SHARE = 0.1;
/** How many of the latest full years define a typical year. */
const TYPICAL_YEARS = 10;
/** Fewer full years in a row than this are too few to call steady. */
const STEADY_YEARS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Newer than this many days counts as current. */
export const CURRENT_WITHIN_DAYS = 30;
/** A source this far behind gets a warning on its own page. */
const BEHIND_AFTER_DAYS = 365;
const MAX_LISTED_RANGES = 4;
/** When this share of the years in a range is empty, the opening sentence says so. */
const NOTABLE_GAP_SHARE = 0.2;
const MAX_GAPS_IN_LEAD = 2;
/** More bars than this are too narrow to read or press. */
const MAX_CHART_YEARS = 25;

export type YearLevel = 'none' | 'thin' | 'regular';

function yearOf(day: string): number {
  return Number(day.slice(0, 4));
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
}

export function countRecords(guide: SourceGuide, count: number): string {
  return plural(count, guide.records.singular, guide.records.plural);
}

/** The middle count of the latest full years that hold records. The current year is not over yet. */
export function typicalYearCount(years: YearCount[], currentYear: number): number {
  const full = years.filter((y) => y.year < currentYear);
  const counts = (full.length > 0 ? full : years)
    .slice(-TYPICAL_YEARS)
    .map((y) => y.count)
    .sort((a, b) => a - b);
  return counts[Math.floor(counts.length / 2)] ?? 0;
}

/** How well each year in a range is covered, compared with a typical year of the same source. */
export function yearLevels(
  years: YearCount[],
  fromYear: number,
  toYear: number,
  currentYear: number
): { year: number; count: number; level: YearLevel }[] {
  const typical = typicalYearCount(years, currentYear);
  const counts = new Map(years.map((y) => [y.year, y.count]));
  return Array.from({ length: Math.max(0, toYear - fromYear + 1) }, (_, i) => {
    const year = fromYear + i;
    const count = counts.get(year) ?? 0;
    // The current year is not over, so a low count says nothing yet.
    const isThin = year !== currentYear && count < typical * THIN_SHARE;
    const level = count === 0 ? 'none' : isThin ? 'thin' : 'regular';
    return { year, count, level };
  });
}

/** The year from which every full year is well covered, or null when the latest ones are not. */
export function regularSince(years: YearCount[], currentYear: number): number | null {
  const first = years[0]?.year;
  if (first === undefined) return null;
  const last = Math.min(years[years.length - 1].year, currentYear - 1);
  let since: number | null = null;
  for (const { year, level } of yearLevels(years, first, last, currentYear).reverse()) {
    if (level !== 'regular') break;
    since = year;
  }
  return since;
}

/** Years without any record between the first and the last one, as ranges such as "1990 to 1992". */
export function missingYearRanges(years: YearCount[]): string[] {
  return years.slice(1).flatMap((current, i) => {
    const from = years[i].year + 1;
    const to = current.year - 1;
    if (from > to) return [];
    return [from === to ? String(from) : `${from} to ${to}`];
  });
}

/** The latest full years when they hold far fewer records than usual, such as "2021 to 2022". */
function thinLatestYears(years: YearCount[], currentYear: number): string | null {
  const full = years.filter((y) => y.year < currentYear);
  if (full.length === 0) return null;
  const last = full[full.length - 1].year;
  let from = last + 1;
  for (const { year, level } of yearLevels(years, full[0].year, last, currentYear).reverse()) {
    if (level !== 'thin') break;
    from = year;
  }
  if (from > last) return null;
  return from === last ? String(last) : `${from} to ${last}`;
}

/** Whole days from the newest record to `asOf`, or null when the source gives only years. */
export function daysBehind(newest: string | null, asOf: string): number | null {
  if (!newest || newest.length !== 10) return null;
  return Math.max(0, Math.round((Date.parse(asOf) - Date.parse(newest)) / DAY_MS));
}

export function isCurrent(coverage: SourceCoverage, asOf: string): boolean {
  const days = daysBehind(coverage.newest, asOf);
  return days !== null && days <= CURRENT_WITHIN_DAYS;
}

/** "1994 to Dec 21, 2026", or why there are no dates to show. */
export function describeSpan(coverage: SourceCoverage): string {
  const first = coverage.years[0];
  if (first && coverage.newest) {
    return String(first.year) === coverage.newest
      ? coverage.newest
      : `${first.year} to ${formatReadableDate(coverage.newest)}`;
  }
  if (coverage.dateState === 'too-large') return 'Too large to count by year';
  if (coverage.dateState === 'unreadable') return 'Could not be read just now';
  return 'No usable dates';
}

/** The main finding on a source's own page. */
export function describeSourceLead(guide: SourceGuide, coverage: SourceCoverage, asOf: string): string {
  if (coverage.recordCount === null) {
    return `We could not load the ${guide.records.plural} just now, so there is nothing to count.`;
  }
  const held = `${SITE_NAME} has ${countRecords(guide, coverage.recordCount)}`;
  const limit = guide.mainLimit ? ` ${guide.mainLimit}` : '';
  const first = coverage.years[0];
  if (!first || !coverage.newest) return `${held}.${limit}`;
  if (first.year === Number(coverage.newest.slice(0, 4))) return `${held}, all from ${first.year}.${limit}`;

  const currentYear = yearOf(asOf);
  const since = regularSince(coverage.years, currentYear);
  const span = `from ${first.year} to ${formatReadableDate(coverage.newest)}`;
  // A range alone would read as complete, so a large hole in it is part of the same sentence.
  const missing = missingYearRanges(coverage.years);
  const last = coverage.years[coverage.years.length - 1].year;
  const missingYears = last - first.year + 1 - coverage.years.length;
  if (missingYears / (last - first.year + 1) >= NOTABLE_GAP_SHARE) {
    const where = missing.length <= MAX_GAPS_IN_LEAD
      ? `nothing for ${missing.join(' or ')}`
      : `nothing for ${missingYears.toLocaleString('en-US')} of those years`;
    return `${held}, ${span}, but ${where}.${limit}`;
  }
  const isSteady = since !== null && currentYear - since >= STEADY_YEARS;
  const thinStart = !guide.records.isComplete && isSteady && since > first.year
    ? ` The records are thin or missing in some years before ${since}.`
    : '';
  return `${held}, ${span}.${thinStart}${limit}`;
}

function listRanges(ranges: string[]): string {
  const shown = ranges.slice(0, MAX_LISTED_RANGES).join(', ');
  const more = ranges.length - MAX_LISTED_RANGES;
  return more > 0 ? `${shown}, and ${plural(more, 'other gap', 'other gaps')}` : shown;
}

/** Limits that the dates themselves show, as sentences. */
export function findDateGaps(guide: SourceGuide, coverage: SourceCoverage, asOf: string): string[] {
  const { years, newest, unusableDates, dateState } = coverage;
  if (dateState === 'too-large') {
    return ['This source is too large to count by year here, so gaps between years are not checked.'];
  }
  if (dateState === 'unreadable') return ['The dates could not be read just now, so gaps are not checked.'];
  if (!guide.records.dateColumn) return [`We don’t count these ${guide.records.plural} by year here.`];
  if (!newest || years.length === 0) {
    return ['The records carry no usable dates, so we cannot say how far back they go or how recent they are.'];
  }
  const gaps: string[] = [];
  const missing = missingYearRanges(years);
  if (missing.length > 0 && !guide.records.isComplete) gaps.push(`There are no ${guide.records.plural} for ${listRanges(missing)}.`);
  const days = daysBehind(newest, asOf);
  const isBehind = days === null ? Number(newest) < yearOf(asOf) - 1 : days > BEHIND_AFTER_DAYS;
  if (isBehind) {
    gaps.push(`Nothing here is newer than ${formatReadableDate(newest)}.`);
  }
  const thinEnd = thinLatestYears(years, yearOf(asOf));
  if (thinEnd) gaps.push(`Only a few ${guide.records.plural} are held for ${thinEnd}.`);
  if (unusableDates > 0) {
    gaps.push(
      `${countRecords(guide, unusableDates)} ${unusableDates === 1 ? 'has' : 'have'} a blank or impossible date and ${unusableDates === 1 ? 'is' : 'are'} not counted by year.`
    );
  }
  return gaps;
}

/** The main finding on the index: how many sources are current, the longest one, and the one furthest behind. */
export function describeSourcesLead(
  sources: SourceCoverage[],
  nameOf: (id: string) => string,
  asOf: string
): string | null {
  const dated = sources.filter((s) => s.newest !== null && s.years.length > 0);
  if (dated.length === 0) return null;
  const current = dated.filter((s) => isCurrent(s, asOf)).length;
  const oldest = dated.reduce((a, b) => (b.years[0].year < a.years[0].year ? b : a));
  // A bare year is compared as its last day, so 2025 is not taken for January 2025.
  const lastDay = (s: SourceCoverage) => (s.newest?.length === 4 ? `${s.newest}-12-31` : s.newest ?? '');
  const furthest = dated.reduce((a, b) => (lastDay(b) < lastDay(a) ? b : a));
  const isBehind = lastDay(furthest) < `${yearOf(asOf) - 1}-01-01`;
  return [
    `${current} of these ${sources.length} sources have a record from the last ${CURRENT_WITHIN_DAYS} days.`,
    ...(isBehind
      ? [`Of those we can count by year, ${nameOf(furthest.id)} stops earliest, in ${lastDay(furthest).slice(0, 4)}.`]
      : []),
    `${nameOf(oldest.id)} goes back the furthest, to ${oldest.years[0].year}.`,
  ].join(' ');
}

/** Records per year, or null when there are fewer than two years to compare. */
export function buildYearChart(
  guide: SourceGuide,
  coverage: SourceCoverage,
  asOf: string
): ComparisonChartSection | null {
  const { years } = coverage;
  if (years.length < 2) return null;
  const currentYear = yearOf(asOf);
  const last = years[years.length - 1].year;
  const from = Math.max(years[0].year, last - MAX_CHART_YEARS + 1);
  const earlier = years.filter((y) => y.year < from).reduce((sum, y) => sum + y.count, 0);
  const earlierNote =
    earlier > 0
      ? ` Another ${countRecords(guide, earlier)} from ${years[0].year} to ${from - 1} ${earlier === 1 ? 'is' : 'are'} not drawn.`
      : '';
  return {
    id: `source-years-${guide.id}`,
    title: `${capitalize(guide.records.plural)} held for each year`,
    subtitle: `Counts ${guide.records.countedBy ?? guide.records.plural}.${earlierNote}`,
    variant: 'bar-line-combo',
    unit: 'count',
    primarySeriesName: capitalize(guide.records.plural),
    sourceTable: guide.records.table,
    points: yearLevels(years, from, last, currentYear).map(({ year, count }) => ({
      label: String(year),
      primaryValue: count,
      primaryLabel: `${count.toLocaleString('en-US')}${year === currentYear ? ' so far' : ''}`,
    })),
  };
}
