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
