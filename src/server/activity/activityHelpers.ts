import type { LiveActivityItem } from '../../types/entities.ts';
import { truncateText } from '../../utils/civicPrimitives.ts';

export type ActivityStreamId =
  | 'oira'
  | 'fcc'
  | 'executive-orders'
  | 'policy-statements'
  | 'court-dockets'
  | 'scdb-cases'
  | 'senate-disclosures'
  | 'fara-principals'
  | 'gao-recommendations'
  | 'committee-reports'
  | 'new-laws'
  | 'roll-call-votes'
  | 'crs-reports';

export interface ActivityStreamDefinition {
  readonly id: ActivityStreamId;
  /** Plain name of the source, as it reads inside the feed's scope sentence. */
  readonly sourceName: string;
  readonly table: string;
  readonly columns: string[];
  readonly maxRows: number;
  readonly hardCap?: number;
  /** Date column that finds the end of the table with the newest rows, however it is stored. */
  readonly newestBy: string;
  /** Small companion table, read in full and joined on an exact published ID. */
  readonly related?: { readonly table: string; readonly columns: string[] };
  readonly transform: (
    rows: Record<string, unknown>[],
    maxIsoDate?: string,
    relatedRows?: Record<string, unknown>[]
  ) => LiveActivityItem[];
}

export const RECENT_ACTIVITY_WINDOW_DAYS = 365;

/**
 * Parses a strict full ISO calendar date (YYYY-MM-DD) and caps it at maxIsoDate
 * (defaulting to today in UTC). Rejects year-only strings ("2024"), invalid dates,
 * and future dates.
 */
export function parseStrictIsoDate(
  v: unknown,
  maxIsoDate: string = new Date().toISOString().slice(0, 10)
): string {
  if (!v) return '';
  let iso = '';
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    iso = v.toISOString().slice(0, 10);
  } else {
    const s = String(v).trim();
    const match = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/);
    if (!match) return '';
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
      return '';
    }
    const verify = new Date(Date.UTC(year, month - 1, day));
    if (
      verify.getUTCFullYear() !== year ||
      verify.getUTCMonth() + 1 !== month ||
      verify.getUTCDate() !== day
    ) {
      return '';
    }
    iso = `${match[1]}-${match[2]}-${match[3]}`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  if (maxIsoDate && iso > maxIsoDate) return '';
  return iso;
}

export function subtractUtcDays(isoDate: string, days: number): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() - days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Filters candidate activity items to strictly dated records within a trailing
 * window relative to the latest actual dated record. Excludes historical/stale
 * rows (e.g. 1942 FARA, 1981 OIRA, 2013 CourtListener) and year-only entries.
 */
export function filterRecentActivityWindow(
  items: LiveActivityItem[],
  windowDays: number = RECENT_ACTIVITY_WINDOW_DAYS,
  maxIsoDate: string = new Date().toISOString().slice(0, 10)
): {
  items: LiveActivityItem[];
  windowStart: string;
  windowEnd: string;
  windowDays: number;
  excludedOlderCount: number;
} {
  const strictlyDated = items
    .map((item) => ({
      item,
      iso: parseStrictIsoDate(item.date, maxIsoDate),
    }))
    .filter((entry) => Boolean(entry.iso));

  if (strictlyDated.length === 0) {
    return {
      items: [],
      windowStart: '',
      windowEnd: '',
      windowDays,
      excludedOlderCount: items.length,
    };
  }

  let windowEnd = strictlyDated[0].iso;
  for (const entry of strictlyDated) {
    if (entry.iso > windowEnd) windowEnd = entry.iso;
  }
  const windowStart = subtractUtcDays(windowEnd, windowDays);

  const recent = strictlyDated
    .filter((entry) => entry.iso >= windowStart && entry.iso <= windowEnd)
    .sort((a, b) => b.iso.localeCompare(a.iso))
    .map((entry) => ({ ...entry.item, date: entry.iso }));

  return {
    items: recent,
    windowStart,
    windowEnd,
    windowDays,
    excludedOlderCount: items.length - recent.length,
  };
}

/**
 * Uses the real cleaned report title from house_activity_reports when present
 * instead of fabricating "<Committee> Activity Report".
 */
export function buildHouseActivityReportTitle(
  rawTitle: string,
  citation: string,
  maxLen = 112
): string {
  const cleanRaw = rawTitle.replace(/\s+/g, ' ').trim();
  if (cleanRaw) {
    const hasCitation =
      citation && cleanRaw.toLowerCase().includes(citation.toLowerCase());
    if (citation && !hasCitation) {
      const budget = Math.max(40, maxLen - citation.length - 3);
      return `${clipActivityText(cleanRaw, budget)} (${citation})`;
    }
    return clipActivityText(cleanRaw, maxLen);
  }
  return citation
    ? `Congressional committee report (${citation})`
    : 'Congressional committee report';
}

export function clipActivityText(text: string, maxLen = 112): string {
  return truncateText(text, maxLen, '…');
}

export function compareDescDate(a: string, b: string): number {
  return b.localeCompare(a);
}

export function isHttpUrl(v: string): boolean {
  return /^https?:\/\//i.test(v.trim());
}
