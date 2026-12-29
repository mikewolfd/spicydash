/**
 * Shared, dependency-free coercion and civic text primitives used across
 * browser formatters and server-side Parquet ingestion services.
 */

export const BILL_TYPE_LABELS: Readonly<Record<string, string>> = {
  hr: 'H.R.',
  s: 'S.',
  hjres: 'H.J.Res.',
  sjres: 'S.J.Res.',
  hconres: 'H.Con.Res.',
  sconres: 'S.Con.Res.',
  hres: 'H.Res.',
  sres: 'S.Res.',
};

/**
 * Coerce arbitrary Parquet/JSON cell values into a whitespace-normalized string.
 * Dates are emitted as YYYY-MM-DD; bigints are serialized cleanly.
 */
export function asString(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text || fallback;
}

/**
 * Coerce a Parquet/JSON cell value to a string without normalizing whitespace
 * (preserves paragraph breaks in long-form document bodies and exact raw keys).
 */
export function asRawString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'bigint') return value.toString();
  return String(value);
}

/**
 * Coerce numeric, bigint, or currency/percent-formatted string values into a finite number.
 * Returns 0 for nullish, non-finite, or unparseable inputs, so use it only for sorting, paging
 * and sums where a gap cannot be seen. For any figure a reader sees, use `asOptionalNumber`
 * and show "Not reported" for null.
 */
export function asNumber(value: unknown): number {
  return asOptionalNumber(value) ?? 0;
}

/**
 * Coerce numeric, bigint, or currency/percent-formatted string values into a finite number.
 * Returns null for nullish, empty, non-finite, or unparseable inputs so missing values
 * are never silently misrepresented as 0.
 */
export function asOptionalNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string') {
    const cleaned = value.replace(/[$,%\s,]/g, '');
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Department of Energy" from "the Department of Energy". */
export const withoutThe = (name: string): string => name.replace(/^the /i, '');

/**
 * Truncate text cleanly at a word boundary when possible.
 */
export function truncateText(
  text: string,
  maxLength = 160,
  ellipsis = '…'
): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  const budget = Math.max(1, maxLength - ellipsis.length);
  const slice = clean.slice(0, budget);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLength * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,;:\-–]+$/, '').trimEnd()}${ellipsis}`;
}

const DISCLOSURE_FORM_PREFIX_RE =
  /^(?:(?:Business Entity|Non-Public Stock|Corporate Securities|Real Estate|Other Securities|Investment Fund|Private Equity|Limited Partnership|Venture Capital|Closely Held Business|Privately Held Company)\s+(?:Company|Name|Provider|Institution|Fund)|(?:Business Entity|Entity Name|Company))\s*:\s*/i;

/**
 * Strips boilerplate Senate eFD filing-form category prefixes (such as
 * "Business Entity Company: Sweetgrass Land Co. LLC ...") so the underlying
 * entity name survives chart-label truncation.
 */
export function stripDisclosureAssetPrefix(value: string): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  const stripped = clean.replace(DISCLOSURE_FORM_PREFIX_RE, '').trim();
  return stripped || clean;
}


/**
 * Format positive integers with English ordinal suffixes (e.g. 119 -> "119th").
 */
export function formatOrdinal(value: number | string): string {
  const parsed = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return String(value);
  const n = Math.trunc(parsed);
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function formatCongressFilter(congress: number): string {
  return `${formatOrdinal(congress)} Congress`;
}

export function formatCongressSession(congress: number): string {
  const startYear = 1789 + (congress - 1) * 2;
  const endYear = startYear + 1;
  return `${formatOrdinal(congress)} Congress (${startYear}–${endYear})`;
}

/**
 * Format a bill type + number pair into a canonical citation (e.g. ("hr", "8883") -> "H.R. 8883").
 */
export function formatBillCode(billType: string, billNumber: string | number): string {
  const cleanType = billType.replace(/\./g, '').trim().toLowerCase();
  const cleanNum = String(billNumber ?? '').trim();
  if (!cleanType && !cleanNum) return '';
  const prefix = BILL_TYPE_LABELS[cleanType] ?? billType.trim().toUpperCase();
  return `${prefix} ${cleanNum}`.trim();
}

/**
 * Format a slug bill ID (e.g. "119-hr-8883") into a readable bill label ("H.R. 8883").
 */
export function formatBillIdLabel(billId: string): string {
  const match = String(billId ?? '').trim().match(/^(\d+)-([a-z]+)-(\d+)$/i);
  if (!match) return billId;
  return formatBillCode(match[2], match[3]);
}

const GENUINE_NEGATIVE_NUMBER_RE = /^-(?:\d+(?:\.\d+)?|\.\d+)$/;

/**
 * Escapes a single CSV field per RFC 4180 and neutralizes leading spreadsheet
 * formula-injection characters (=, +, -, @, tab, CR) while preserving genuine
 * negative numbers (e.g. -42, -12.5) as numeric values.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str) && !GENUINE_NEGATIVE_NUMBER_RE.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Escapes all RegExp metacharacters in a literal string.
 */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Coerces a Date or date-like string into a YYYY-MM-DD ISO calendar date.
 * Returns `fallback` (default empty string) when the input cannot be parsed.
 */
export function formatIsoDate(value: unknown, fallback = ''): string {
  if (value === null || value === undefined || value === '') return fallback;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const s = String(value).trim();
  if (!s) return fallback;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  return fallback;
}

/**
 * Formats a Date, timestamp, or date string into a short UTC display date
 * (e.g. "Dec 6, 2026"). Returns `fallback` (default empty string) if invalid.
 */
export function formatUtcShortDate(
  value: string | number | Date | null | undefined,
  fallback = ''
): string {
  if (value === null || value === undefined || value === '') return fallback;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return fallback;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Validates that an external link uses an http: or https: URL scheme.
 * Returns the normalized URL string or null for unsafe/malformed values.
 */
export function sanitizeExternalUrl(raw: string | null | undefined): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    /* Expected: invalid URL input returns null */
    return null;
  }
}

const PLACEHOLDER_ENTITY_KEYS = new Set([
  'unknown',
  'n/a',
  'na',
  'none',
  'null',
  'undefined',
  'tbd',
  'pending',
  'missing',
  'unspecified',
  'unassigned',
  'unregistered',
  'not available',
  'not applicable',
  'not provided',
  'not reported',
  // reader-copy-ok: a placeholder in source data, compared and never shown
  'none reported',
  'redacted',
  'anonymous',
  'other',
  '-',
  '--',
  '—',
  '–',
]);

/**
 * Returns true when an identifier/lookup key is blank, punctuation-only,
 * all-zero (e.g. "0", "00000", "0000-0000"), or a placeholder token such as
 * "Unknown" or "N/A". Placeholder keys must never resolve to a profile page
 * or receive an entity profile link in lists.
 */
export function isPlaceholderEntityKey(raw: unknown): boolean {
  const clean = asString(raw).toLowerCase();
  if (!clean) return true;
  if (PLACEHOLDER_ENTITY_KEYS.has(clean)) return true;
  const compact = clean.replace(/[\s.\-_/]+/g, '');
  if (!compact) return true;
  if (/^0+$/.test(compact)) return true;
  return false;
}

/** "116-hr-133" becomes "H.R. 133 (116th Congress)". */
export function billWithCongress(billId: string): string {
  const congress = Number(billId.split('-')[0]);
  const label = formatBillIdLabel(billId);
  return congress > 0 && label !== billId ? `${label} (${formatCongressFilter(congress)})` : billId;
}

/** "Voting Rights Act of 1965" is searched for as "voting rights act", and few people name the amendments. */
export const withoutYear = (name: string): string => name.replace(/(?: amendments)? of \d{4}$/i, '');

/** The middle of at least one value, which must be in order from smallest to largest. */
export function median(sortedValues: number[]): number {
  const last = sortedValues.length - 1;
  return (sortedValues[Math.floor(last / 2)] + sortedValues[Math.ceil(last / 2)]) / 2;
}
