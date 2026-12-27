/**
 * Whether a connection may have ended, for the build's files and for live reads alike.
 *
 * Most sources list what holds today, or say when it ended. A few report only how a connection
 * began, and the release then counts it as current for ever: a Senate vote of 2005 made its nominee
 * a cabinet secretary of today. For those sources, a start before the current presidential term
 * no longer shows that the connection still holds.
 */
import { trimmedText } from './dossierHelpers.ts';

/** The sources that report only a start, with the word for it. */
const START_ONLY_SOURCES: Readonly<Record<string, string>> = {
  'congress:nominations': 'Confirmed',
};

/**
 * Judges who serve for life, by the post in their nomination, and the courts they serve on. Judges of
 * the tax, federal claims and veterans courts serve fixed terms.
 */
const LIFETIME_POST =
  /\b(?:(?:District|Circuit) Judge|(?:Chief )?Justice of the (?:Supreme Court|United States)|Court of International Trade)\b/;
const LIFETIME_COURT = /\b(?:Supreme Court|District Court|Court of International Trade|Court of Appeals(?!.*Veterans))\b/i;

/** The first day of the presidential term that a day falls in. Terms start on January 20 after an election year. */
export function presidentialTermStart(day: string): string {
  const year = Number(day.slice(0, 4));
  const start = `${year - ((year - 1) % 4)}-01-20`;
  return day >= start ? start : `${year - 4}-01-20`;
}

/** "Confirmed" for a date of a source that reports only starts, when no other source backs it. */
export const startOnlyWord = (assertedBy: string | null | undefined): string | undefined =>
  assertedBy ? START_ONLY_SOURCES[assertedBy.trim()] : undefined;

/**
 * What the first date of a connection says, for the sources where it is not the day it began. Insider reports
 * count from the oldest report held. A state registry's date is the company's, most often the day it was formed, not the manager's.
 * Mergers, sales and enforcement are events. The lists have one date for every row: the day of our copy.
 */
const FIRST_DATE_WORDS: Readonly<Record<string, string>> = {
  ...START_ONLY_SOURCES,
  'sec:forms345': 'First reported',
  'state-charter:corporate-officers': 'Company record dated',
  'state-charter:mergers': 'Dated',
  'cms:pecos-chow': 'Dated',
  'federal:agency-enforcement': 'Dated',
  'sec:foia-adv-schedule-ab': 'Listed as of',
  'openstates:committees': 'Listed as of',
  'openstates:organizations': 'Listed as of',
  'treasury:ofac-sdn': 'Listed as of',
  'fcc:bdc-provider-ids': 'Listed as of',
  'ror:relationships': 'Listed as of',
};

/** The word before a first date, or nothing when a source says when a connection began, or two sources differ. */
export function firstDateWord(assertedBy: string | null | undefined): string | undefined {
  const [word, ...others] = new Set(assertedBy?.split(';').map((source) => FIRST_DATE_WORDS[source.trim()]));
  return others.length === 0 ? word : undefined;
}

/**
 * The same doubt for a step of a search. The search files give neither a source nor a date, so it
 * covers every appointment but those to a court whose judges serve for life.
 */
export const isUndatedAppointment = (relationshipType: string, ...names: readonly string[]): boolean =>
  relationshipType === 'appointed_to' && !names.some((name) => LIFETIME_COURT.test(name));

/**
 * The release's own mark, or a current connection that rests on an old start alone. A fixed term that
 * still runs is no proof: many officials leave early, and only the text of a successor's nomination says so.
 */
export function mayHaveEnded(row: Record<string, unknown>): boolean {
  if (row.assumed_open) return true;
  const from = trimmedText(row.valid_from);
  const asOf = trimmedText(row.as_of);
  if (!row.is_current || trimmedText(row.valid_through) || !from || !asOf) return false;
  if (LIFETIME_POST.test(trimmedText(row.role_detail) ?? '')) return false;
  return startOnlyWord(trimmedText(row.asserted_by)) !== undefined && from < presidentialTermStart(asOf);
}
