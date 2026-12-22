import type { KeyStat } from '../types/visualizations.ts';
import { formatCatalogUpdatedLabel } from './formatters.ts';
import { formatReadableDate } from './homepageFormatting.ts';

/** Reads a plain number such as "1,204". Returns null for money, percentages and text. */
export function parseStatNumber(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '').trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Joins a count and its noun ("1 linked record", "25 linked records"). Returns null for zero or a blank. */
export function formatCountNoun(
  rawValue: string | number | undefined | null,
  singular: string,
  plural = `${singular}s`
): string | null {
  if (rawValue === undefined || rawValue === null) return null;
  const text =
    typeof rawValue === 'number' ? rawValue.toLocaleString('en-US') : String(rawValue).trim();
  if (!text || /^(?:0|0\.0+|n\/a|unknown|-|—)$/i.test(text)) return null;
  const n = typeof rawValue === 'number' ? rawValue : parseStatNumber(text);
  return `${text} ${n === 1 ? singular : plural}`;
}

/** Joins the parts that have text as "a", "a and b" or "a, b, and c". */
export function joinList(parts: Array<string | null | undefined>): string {
  const clean = parts.filter((p): p is string => Boolean(p && p.trim()));
  if (clean.length <= 2) return clean.join(' and ');
  return `${clean.slice(0, -1).join(', ')}, and ${clean[clean.length - 1]}`;
}

export function isUsableValue(raw: string | undefined | null): boolean {
  const val = String(raw ?? '').trim();
  return val !== '' && !/^(?:n\/a|not covered|unavailable|unknown|-|—|0(?:\.0+)?%?)$/i.test(val);
}

/** Returns a statistic's value by its label, but only when it covers the complete source. */
export function findCompleteStat(stats: KeyStat[], labelPattern: RegExp): string | null {
  const match = stats.find((s) => labelPattern.test(s.label));
  if (!match || (match.coverage && match.coverage.state !== 'complete')) return null;
  const val = String(match.value ?? '').trim();
  return isUsableValue(val) ? val : null;
}

/** Formats the date in a source value or catalog label for a sentence ("Dec 16, 2026"). */
export function formatSummaryDate(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const iso = trimmed.match(/\b(?:17|18|19|20)\d{2}-\d{2}-\d{2}\b/);
  if (iso) return formatReadableDate(iso[0]);
  const fromCatalog = formatCatalogUpdatedLabel(trimmed);
  return fromCatalog ? fromCatalog.replace(/^Catalog updated\s+/i, '') : null;
}
