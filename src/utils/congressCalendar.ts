/**
 * When each Congress begins and ends. Every term of office ends at noon on January 3 of an odd
 * year (20th Amendment), whether or not our sources have caught up with the new Congress.
 */
import { formatOrdinal } from './civicPrimitives.ts';
import { formatReadableDate } from './homepageFormatting.ts';

const FIRST_YEAR = 1789;

const todayIso = (): string => new Date().toISOString().slice(0, 10);

/** The Congress of a calendar year. The first two days of an odd year still belong to the one before. */
export const congressOfYear = (year: number): number => Math.floor((year - FIRST_YEAR) / 2) + 1;

const firstYearOf = (congress: number): number => FIRST_YEAR + (congress - 1) * 2;

/** "2027-01-03" for the 120th. */
export const congressStart = (congress: number): string => `${firstYearOf(congress)}-01-03`;

/** The Congress that sits on a day given as YYYY-MM-DD. */
export function congressOn(day: string = todayIso()): number {
  const congress = congressOfYear(Number(day.slice(0, 4)));
  return day < congressStart(congress) ? congress - 1 : congress;
}

export const hasCongressEnded = (congress: number, today?: string): boolean => congress < congressOn(today);

/** " so far" after a count of a Congress that still sits, and nothing after a final one. */
export const soFar = (congress: number, today?: string): string => (hasCongressEnded(congress, today) ? '' : ' so far');

/** Committees are set and first bills move in the first weeks. Until then the sources lag or are nearly empty. */
const SETTLING_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export const isCongressSettling = (today: string = todayIso()): boolean =>
  Date.parse(today) - Date.parse(congressStart(congressOn(today))) < SETTLING_DAYS * DAY_MS;

/** The last full day of the Congress before the one that sits on `today`. */
export function lastDayBeforeCongress(today: string): string {
  const start = Date.parse(congressStart(congressOn(today)));
  return new Date(start - DAY_MS).toISOString().slice(0, 10);
}

/** "the 119th Congress, which ended on Jan 3, 2027" */
export const describeEndedCongress = (congress: number): string =>
  `the ${formatOrdinal(congress)} Congress, which ended on ${formatReadableDate(congressStart(congress + 1))}`;

/** True for a term that ran to the end of the last Congress, in a list from before the new one began. */
export const awaitsNewMemberList = (termEnd: string, listedOn: string, today: string = todayIso()): boolean =>
  termEnd !== '' && termEnd === congressStart(congressOn(today)) && listedOn !== '' && listedOn < termEnd;

export const NO_NEW_MEMBER_LIST = 'SpicyGov does not have the new Congress’s list of members yet.';
