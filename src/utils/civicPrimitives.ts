/**
 * Shared, dependency-free coercion and civic text primitives used across
 * browser formatters and server-side Parquet ingestion services.
 */

const BILL_TYPE_LABELS: Readonly<Record<string, string>> = {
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
 * Returns 0 for nullish, non-finite, or unparseable inputs.
 */
export function asNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string') {
    const cleaned = value.replace(/[$,%\s,]/g, '');
    if (!cleaned) return 0;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/**
 * Coerce numeric, bigint, or currency/percent-formatted string values into a finite number.
 * Returns null for nullish, empty, non-finite, or unparseable inputs so missing values
 * are never silently misrepresented as 0.
 */
export function asOptionalNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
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

const DISCLOSURE_DETAIL_RE =
  /\s+(?:Description|Rate\/Coupon|Matures|Option Type|Strike Price|Expires|Filer Comment|Comment)\s*:.*$/i;

/** Names a disclosed asset in a sentence, without the terms and notes that filings append to it. */
export function formatDisclosureAssetName(value: string): string {
  const name = stripDisclosureAssetPrefix(value);
  return truncateText(name.replace(DISCLOSURE_DETAIL_RE, '') || name, 80);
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

/** Names a Congress ("119th Congress"), as a label and as a filter value. */
export function formatCongressFilter(congress: number | string): string {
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

function parseBillId(billId: string): { congress: string; code: string } | null {
  const match = String(billId ?? '').trim().match(/^(\d+)-([a-z]+)-(\d+)$/i);
  return match ? { congress: match[1], code: formatBillCode(match[2], match[3]) } : null;
}

/**
 * Format a slug bill ID (e.g. "119-hr-8883") into a readable bill label ("H.R. 8883").
 */
export function formatBillIdLabel(billId: string): string {
  return parseBillId(billId)?.code ?? billId;
}

/** Format a slug bill ID for a table or chart ("H.R. 8883 (119th)"). */
export function formatBillIdWithCongress(billId: string): string {
  const bill = parseBillId(billId);
  return bill ? `${bill.code} (${formatOrdinal(bill.congress)})` : billId;
}

/** Format a slug bill ID for a sentence ("H.R. 8883 (119th Congress)"). */
export function formatBillIdForProse(billId: string): string {
  const bill = parseBillId(billId);
  return bill ? `${bill.code} (${formatCongressFilter(bill.congress)})` : billId.trim();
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

const MONTH_NAME_DATE_RE =
  /^(?:[a-z]+,\s+)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}|\d{1,2}[\s-](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\b.*\d{4}/i;

function joinIsoDate(year: string, month: string, day: string): string {
  const monthNum = Number(month);
  const dayNum = Number(day);
  if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) return '';
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/** Reads a two-digit year from 70 as 19xx and the others as 20xx. */
function expandYear(year: string): string {
  if (year.length !== 2) return year;
  return `${Number(year) >= 70 ? '19' : '20'}${year}`;
}

/**
 * Coerces a Date or a source date into a YYYY-MM-DD calendar date. Reads ISO,
 * YYYYMMDD, US (M/D/YYYY, M/D/YY) and month-name dates.
 * Returns `fallback` (default empty string) when the input is not a date.
 */
export function formatIsoDate(value: unknown, fallback = ''): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? fallback : value.toISOString().slice(0, 10);
  }
  const s = String(value ?? '').trim();
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?!\d)/) ?? s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (iso) return joinIsoDate(iso[1], iso[2], iso[3]) || fallback;
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?!\d)/);
  if (us) return joinIsoDate(expandYear(us[3]), us[1], us[2]) || fallback;
  // Date.parse finds a date in almost any text ("Form 10"), so it only gets these forms.
  if (!/^\d{4}(?:-\d{2})?$/.test(s) && !MONTH_NAME_DATE_RE.test(s)) return fallback;
  const parsed = Date.parse(s);
  return Number.isNaN(parsed) ? fallback : new Date(parsed).toISOString().slice(0, 10);
}

/**
 * Sorts the dates of past events newest first. Missing dates and dates that
 * haven't come yet (typing errors in filings) sort last.
 */
export function compareDatesNewestFirst(rawA: unknown, rawB: unknown): number {
  const today = new Date().toISOString().slice(0, 10);
  const a = formatIsoDate(rawA);
  const b = formatIsoDate(rawB);
  const aHappened = a !== '' && a <= today;
  const bHappened = b !== '' && b <= today;
  if (aHappened !== bHappened) return aHappened ? -1 : 1;
  return b.localeCompare(a);
}

/**
 * Formats a Date, timestamp, or date string into a short UTC display date
 * (e.g. "Dec 5, 2026"). Returns `fallback` (default empty string) if invalid.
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
    /* invalid URL input returns null */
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
