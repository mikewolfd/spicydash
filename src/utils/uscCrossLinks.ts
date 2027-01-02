import type { LiveSearchMatch } from '../types/entities.ts';
import { escapeRegExp } from './civicPrimitives.ts';
import { buildDestinationHref } from './destinationModel.ts';

export type UscCrossLinkKind = 'crs-report' | 'bill-diff' | 'cfr-part';

export interface UscCrossLinkItem {
  kind: UscCrossLinkKind;
  key: string;
  title: string;
  subtitle?: string;
  href: string;
}

export interface UscCrossLinksResult {
  crsReports: UscCrossLinkItem[];
  bills: UscCrossLinkItem[];
  cfrParts: UscCrossLinkItem[];
}

const ALLOWED_KINDS = new Set<UscCrossLinkKind>(['crs-report', 'bill-diff', 'cfr-part']);

/**
 * Keeps only CRS reports, bills, and CFR parts that explicitly reference the requested
 * U.S. Code title/section number (blocking partial matches like `199` for `199A` or `1260` for `12601`).
 */
export function filterUscCrossLinks(
  uscKey: string,
  matches: readonly LiveSearchMatch[],
  limitPerKind = 8
): UscCrossLinksResult {
  const empty: UscCrossLinksResult = { crsReports: [], bills: [], cfrParts: [] };
  const parsed = uscKey.trim().match(/^(\d{1,2})(a?)-usc-(.+)$/i);
  if (!parsed) return empty;
  const [, title, appendix, section] = parsed;
  const escapedSection = escapeRegExp(section);
  const titleSectionPattern = new RegExp(
    `\\b${escapeRegExp(title)}\\s+U\\.?\\s*S\\.?\\s*C\\.?${appendix ? '\\s*App\\.?' : ''}\\s*(?:§+\\s*)?${escapedSection}(?![A-Za-z0-9])`,
    'i'
  );
  const sectionClausePattern = new RegExp(
    `(?:§+|\\bsec(?:tions?|\\.)?)\\s*${escapedSection}(?![A-Za-z0-9])`,
    'i'
  );
  const hasDistinctAlphanumeric = /[A-Za-z]/.test(section) && /\d/.test(section);
  const distinctTokenPattern = hasDistinctAlphanumeric
    ? new RegExp(`(?<![A-Za-z0-9-])${escapedSection}(?![A-Za-z0-9-])`, 'i')
    : null;

  const seen = new Set<string>();
  const add = (bucket: UscCrossLinkItem[], match: LiveSearchMatch) => {
    if (bucket.length >= limitPerKind) return;
    const href = buildDestinationHref({ kind: 'archetype', archetype: match.archetype, key: match.key });
    if (!href) return;
    const dedupeKey = `${match.archetype}:${match.key.toLowerCase()}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    bucket.push({
      kind: match.archetype as UscCrossLinkKind,
      key: match.key,
      title: match.title,
      subtitle: match.subtitle || undefined,
      href,
    });
  };

  for (const match of matches) {
    if (!ALLOWED_KINDS.has(match.archetype as UscCrossLinkKind)) continue;
    const haystack = [match.title, match.subtitle].join(' ');
    const explicit =
      titleSectionPattern.test(haystack) ||
      sectionClausePattern.test(haystack) ||
      (distinctTokenPattern !== null && distinctTokenPattern.test(haystack));
    if (!explicit) continue;
    if (match.archetype === 'crs-report') add(empty.crsReports, match);
    else if (match.archetype === 'bill-diff') add(empty.bills, match);
    else if (match.archetype === 'cfr-part') add(empty.cfrParts, match);
  }
  return empty;
}
