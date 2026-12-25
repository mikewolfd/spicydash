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

/** Types that come from such a source. The search files give no source and no dates, so a search can't tell more. */
const START_ONLY_TYPES: ReadonlySet<string> = new Set(['appointed_to']);

/** The first day of the presidential term that a day falls in. Terms start on January 20 after an election year. */
export function presidentialTermStart(day: string): string {
  const year = Number(day.slice(0, 4));
  const start = `${year - ((year - 1) % 4)}-01-20`;
  return day >= start ? start : `${year - 4}-01-20`;
}

/** "Confirmed" for a date of a source that reports only starts, when no other source backs it. */
export const startOnlyWord = (assertedBy: string | null | undefined): string | undefined =>
  assertedBy ? START_ONLY_SOURCES[assertedBy.trim()] : undefined;

export const isStartOnlyType = (relationshipType: string): boolean => START_ONLY_TYPES.has(relationshipType);

/** The release's own mark, or a current connection that rests on an old start alone. */
export function mayHaveEnded(row: Record<string, unknown>): boolean {
  if (row.assumed_open) return true;
  const from = trimmedText(row.valid_from);
  const asOf = trimmedText(row.as_of);
  if (!row.is_current || trimmedText(row.valid_through) || !from || !asOf) return false;
  return startOnlyWord(trimmedText(row.asserted_by)) !== undefined && from < presidentialTermStart(asOf);
}
