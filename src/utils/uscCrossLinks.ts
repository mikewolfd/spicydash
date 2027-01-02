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
 * Keeps only CRS reports, bills, and CFR parts that explicitly cite BOTH the requested
 * U.S. Code Title AND Section (canonical `5-usc-702`, `5 U.S.C. 702`, `5 U.S.C. § 702`,
 * or `Title 5 ... Section 702`), never falling back to bare section numbers like "Section 702".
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
  const escapedTitle = escapeRegExp(title);
  const escapedSection = escapeRegExp(section);
  const canonicalKeyPattern = new RegExp(
    `(?<![A-Za-z0-9-])${escapedTitle}${appendix ? 'a' : ''}-usc-${escapedSection}(?![A-Za-z0-9])`,
    'i'
  );
  const titleSectionPattern = new RegExp(
    `\\b${escapedTitle}\\s*U\\.?\\s*S\\.?\\s*C\\.?${appendix ? '\\s*App\\.?' : ''}\\s*(?:(?:§+|sec(?:tions?|\\.)?)\\s*)?${escapedSection}(?![A-Za-z0-9])`,
    'i'
  );
  const spelledTitleSectionPattern = new RegExp(
    `\\btitle\\s+${escapedTitle}${appendix ? '\\s+app(?:endix)?\\.?' : ''}\\b[^\\n.;]{0,36}(?:§+|\\bsec(?:tions?|\\.)?)\\s*${escapedSection}(?![A-Za-z0-9])`,
    'i'
  );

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
    const excerpt = (match as { excerpt?: string }).excerpt ?? '';
    const haystack = [match.title, match.subtitle, excerpt].filter(Boolean).join(' ');
    const explicit =
      canonicalKeyPattern.test(haystack) ||
      titleSectionPattern.test(haystack) ||
      spelledTitleSectionPattern.test(haystack);
    if (!explicit) continue;
    if (match.archetype === 'crs-report') add(empty.crsReports, match);
    else if (match.archetype === 'bill-diff') add(empty.bills, match);
    else if (match.archetype === 'cfr-part') add(empty.cfrParts, match);
  }
  return empty;
}
