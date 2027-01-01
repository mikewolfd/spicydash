/**
 * When each Congress begins and ends. Every term of office ends at noon on January 3 of an odd
 * year (20th Amendment), whether or not our sources have caught up with the new Congress.
 */
import { SITE_NAME } from '../data/siteName.ts';
import { formatOrdinal } from './civicPrimitives.ts';
import { formatReadableDate } from './homepageFormatting.ts';

const FIRST_YEAR = 1789;
/** January 3 is always EST (UTC-5), so noon EST is 17:00 UTC. */
const NOON_EST_UTC_MS = 17 * 60 * 60 * 1000;

/**
 * The congressional day (YYYY-MM-DD), flipping at noon EST on January 3 (20th Amendment)
 * rather than UTC midnight (7:00 PM EST on January 2).
 */
export function congressionalDay(at: Date | number | string = Date.now()): string {
  const ms = typeof at === 'number' ? at : typeof at === 'string' ? Date.parse(at) : at.getTime();
  return new Date(ms - NOON_EST_UTC_MS).toISOString().slice(0, 10);
}

const EASTERN_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });

/** The calendar day in Washington (YYYY-MM-DD). Comment periods close at the end of that day. */
export const washingtonDay = (at: Date = new Date()): string => EASTERN_DAY.format(at);

const toCongressDay = (day?: string): string =>
  day === undefined ? congressionalDay() : day.includes('T') ? congressionalDay(day) : day;

/** The Congress of a calendar year. The first two days of an odd year still belong to the one before. */
export const congressOfYear = (year: number): number => Math.floor((year - FIRST_YEAR) / 2) + 1;

const firstYearOf = (congress: number): number => FIRST_YEAR + (congress - 1) * 2;

/** "2027-01-03" for the 120th. */
export const congressStart = (congress: number): string => `${firstYearOf(congress)}-01-03`;

/** The Congress that sits on a day (YYYY-MM-DD) or ISO timestamp. */
export function congressOn(day?: string): number {
  const resolved = toCongressDay(day);
  const congress = congressOfYear(Number(resolved.slice(0, 4)));
  return resolved < congressStart(congress) ? congress - 1 : congress;
}

export const hasCongressEnded = (congress: number, today?: string): boolean => congress < congressOn(today);

/** " so far" after a count of a Congress that still sits, and nothing after a final one. */
export const soFar = (congress: number, today?: string): string => (hasCongressEnded(congress, today) ? '' : ' so far');

/** Committees are set and first bills move in the first weeks. Until then the sources lag or are nearly empty. */
const SETTLING_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export const isCongressSettling = (today?: string): boolean => {
  const resolved = toCongressDay(today);
  return Date.parse(resolved) - Date.parse(congressStart(congressOn(resolved))) < SETTLING_DAYS * DAY_MS;
};

/** The last full day of the Congress before the one that sits on `today`. */
export function lastDayBeforeCongress(today: string): string {
  const start = Date.parse(congressStart(congressOn(today)));
  return new Date(start - DAY_MS).toISOString().slice(0, 10);
}

/** "the 119th Congress, which ended on Jan 3, 2027" */
export const describeEndedCongress = (congress: number): string =>
  `the ${formatOrdinal(congress)} Congress, which ended on ${formatReadableDate(congressStart(congress + 1))}`;

/** True for a term that ran to the end of the last Congress, in a list from before the new one began. */
export const awaitsNewMemberList = (termEnd: string, listedOn: string, today?: string): boolean =>
  termEnd !== '' && termEnd === congressStart(congressOn(today)) && listedOn !== '' && listedOn < termEnd;

export const NO_NEW_MEMBER_LIST = `${SITE_NAME} does not have the new Congress’s list of members yet.`;
