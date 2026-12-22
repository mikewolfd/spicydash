import { asString as s } from '../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../utils/displayNormalization.ts';

/**
 * Which lines of judges' financial disclosure forms count as a gift or a trip. The forms are
 * read from scans: a list can come back twice, and blank and "exempt" lines come back as rows.
 * The dashboard summary, its records table and the judge pages all count with these rules.
 */
type Row = Record<string, unknown>;

/** Text a judge wrote to say there is nothing to report, or that the entry is exempt. */
export function isBlankEntry(raw: string): boolean {
  return !raw || /^[-—–.\s]+$/.test(raw) || /^(?:n\/?a|none|blank|exempt|not\s+reported)\.?$/i.test(raw);
}

/** A name needs two letters in a row; a stray list number such as "5." is not one. */
export function hasReadableName(raw: string): boolean {
  return !isBlankEntry(raw) && /[a-z]{2}/i.test(raw);
}

/** Who paid, written one way however the judge typed it, or null when the line names nobody. */
export function readableSourceName(raw: unknown): string | null {
  const source = s(raw);
  return hasReadableName(source) ? normalizeDisplayName(source) : null;
}

export interface ReportedEntries<T extends Row> {
  entries: T[];
  /** Lines that repeat another line of the same filing word for word. */
  repeated: number;
  /** Lines that report nothing. */
  blank: number;
}

function reportedEntries<T extends Row>(
  rows: T[],
  identityFields: string[],
  isReported: (row: T) => boolean
): ReportedEntries<T> {
  const seen = new Set<string>();
  const distinct = rows.filter((row) => {
    const key = [row.financial_disclosure_id, ...identityFields.map((f) => row[f])].map((v) => s(v)).join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const entries = distinct.filter(isReported);
  return {
    entries,
    repeated: rows.length - distinct.length,
    blank: distinct.length - entries.length,
  };
}

/** Columns that the two rules below read. */
export const JUDICIAL_GIFT_COLUMNS = ['financial_disclosure_id', 'source', 'description', 'value'];
export const JUDICIAL_TRIP_COLUMNS = [
  'financial_disclosure_id',
  'source',
  'location',
  'purpose',
  'date_raw',
  'items_paid_or_provided',
];

/** A gift counts when it names a source, a gift or a value. */
export function reportedJudicialGifts<T extends Row>(rows: T[]): ReportedEntries<T> {
  return reportedEntries(
    rows,
    ['source', 'description', 'value'],
    (row) =>
      hasReadableName(s(row.source)) || hasReadableName(s(row.description)) || !isBlankEntry(s(row.value))
  );
}

/** A trip counts when it names who paid, where it was or what it was for. */
export function reportedJudicialTrips<T extends Row>(rows: T[]): ReportedEntries<T> {
  return reportedEntries(
    rows,
    ['source', 'location', 'purpose', 'date_raw', 'items_paid_or_provided'],
    (row) => [row.source, row.location, row.purpose].some((field) => hasReadableName(s(field)))
  );
}
