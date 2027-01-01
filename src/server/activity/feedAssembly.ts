import type {
  ActivitySourceStatus,
  LiveActivityItem,
} from '../../types/entities.ts';
import { SITE_NAME } from '../../data/siteName.ts';
import { joinNames } from '../../utils/joinNames.ts';
import {
  filterRecentActivityWindow,
  parseStrictIsoDate,
  RECENT_ACTIVITY_WINDOW_DAYS,
  type ActivityStreamId,
} from './activityHelpers.ts';

export interface ActivityStreamResult {
  id: ActivityStreamId;
  sourceName: string;
  /** Items the stream produced, or null when its table could not be read. */
  items: LiveActivityItem[] | null;
  /** False when only the newest rows of a longer table were read. */
  readWholeTable: boolean;
}

/** A source with nothing recent in the rows that were read, and whether those were all rows. */
type CheckedSource = ActivitySourceStatus & { readWholeTable: boolean };

export interface AssembledActivityFeed {
  items: LiveActivityItem[];
  sources: CheckedSource[];
  windowStart: string;
  windowEnd: string;
  windowDays: number;
  excludedOlderCount: number;
}

function withUniqueIds(items: LiveActivityItem[]): LiveActivityItem[] {
  const usedIds = new Set<string>();
  return items.map((item, i) => {
    const id = usedIds.has(item.id) ? `${item.id}-${i}` : item.id;
    usedIds.add(id);
    return id === item.id ? item : { ...item, id };
  });
}

/**
 * Merges the streams into one dated window and records, for each source, how
 * many items it contributed and how many were dropped, so a source that
 * contributes nothing is reported instead of silently vanishing.
 */
export function assembleActivityFeed(
  streams: ActivityStreamResult[],
  maxIsoDate: string = new Date().toISOString().slice(0, 10),
  windowDays: number = RECENT_ACTIVITY_WINDOW_DAYS
): AssembledActivityFeed {
  const windowed = filterRecentActivityWindow(
    streams.flatMap((s) => s.items ?? []),
    windowDays,
    maxIsoDate
  );
  const inWindow = (item: LiveActivityItem): boolean => {
    const iso = parseStrictIsoDate(item.date, maxIsoDate);
    return iso !== '' && iso >= windowed.windowStart && iso <= windowed.windowEnd;
  };
  const sources = streams.map((s): CheckedSource => {
    const base = { id: s.id, name: s.sourceName, readWholeTable: s.readWholeTable };
    if (s.items === null) return { ...base, state: 'failed', itemCount: 0, excludedCount: 0 };
    const itemCount = s.items.filter(inWindow).length;
    return {
      ...base,
      state: itemCount > 0 ? 'included' : 'none_recent',
      itemCount,
      excludedCount: s.items.length - itemCount,
    };
  });
  return { ...windowed, items: withUniqueIds(windowed.items), sources };
}

/**
 * Logs the sources that were read but have nothing in the window. That is not a failed read, which
 * would stop the whole site from publishing: the page names these sources itself.
 */
export function reportQuietSources({ sources, windowStart, windowEnd }: AssembledActivityFeed): void {
  for (const { id, state, excludedCount } of sources) {
    if (state !== 'none_recent') continue;
    console.warn(`[activity] ${id}: no item from ${windowStart} to ${windowEnd}, ${excludedCount} older or undated`);
  }
}

/** Says that the feed is a sample, and names the sources that are missing from it. */
export function describeActivityScope(
  sources: CheckedSource[],
  windowDays: number
): string {
  const namesIn = (state: ActivitySourceStatus['state']) =>
    sources.filter((s) => s.state === state).map((s) => s.name);
  const noneRecentIn = (readWholeTable: boolean) =>
    sources.filter((s) => s.state === 'none_recent' && s.readWholeTable === readWholeTable).map((s) => s.name);
  const noneRecent = noneRecentIn(true);
  const noneRecentInNewestRows = noneRecentIn(false);
  const failed = namesIn('failed');
  return [
    'We’ve included the newest records from a sampling of sources. This is not a full list of updates to all the data.',
    noneRecent.length > 0
      ? `${SITE_NAME} has nothing from the latest ${windowDays} days for ${joinNames(noneRecent)}.`
      : '',
    noneRecentInNewestRows.length > 0
      ? `The newest rows we read have nothing from the latest ${windowDays} days for ${joinNames(noneRecentInNewestRows)}.`
      : '',
    failed.length > 0
      ? `Could not be loaded just now: ${joinNames(failed)}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
}
