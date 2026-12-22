import { asString as str } from '../../../utils/civicPrimitives.ts';

type Row = Record<string, unknown>;

/** Text a judge wrote to say there is nothing to report, or that the entry is exempt. */
function isBlankEntry(raw: string): boolean {
  return !raw || /^[-—–.\s]+$/.test(raw) || /^(?:n\/?a|none|blank|exempt|not\s+reported)\.?$/i.test(raw);
}

/** Two letters in a row make a name. A stray list number such as "5." does not. */
export function hasName(raw: string): boolean {
  return !isBlankEntry(raw) && /[a-z]{2}/i.test(raw);
}

/**
 * Entries of judges' forms that report something, each once. The forms are read from scans:
 * a list can come back twice, and blank and "exempt" lines come back as rows. The rules are
 * the ones of the records table on the same page, so the two counts agree.
 */
export function reportedEntries(
  rows: Row[],
  identityFields: string[],
  isReported: (row: Row) => boolean
): { entries: Row[]; repeated: number; blank: number } {
  const seen = new Set<string>();
  const distinct = rows.filter((row) => {
    const key = [row.financial_disclosure_id, ...identityFields.map((f) => row[f])].map((v) => str(v)).join('|');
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

export const reportedGifts = (rows: Row[]) =>
  reportedEntries(
    rows,
    ['source', 'description', 'value'],
    (row) => hasName(str(row.source)) || hasName(str(row.description)) || !isBlankEntry(str(row.value))
  );

export const reportedTrips = (rows: Row[]) =>
  reportedEntries(
    rows,
    ['source', 'location', 'purpose', 'date_raw', 'items_paid_or_provided'],
    (row) => [row.source, row.location, row.purpose].some((field) => hasName(str(field)))
  );
