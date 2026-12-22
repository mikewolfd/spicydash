import type { KeyStat } from '../../types/visualizations';
import {
  extractSourceTableFromNote,
  formatReadableDate,
  formatSourceAttributionLine,
} from '../../utils/homepageFormatting';

/**
 * Caption under a figure tile: where the number comes from and how old it is.
 * The tile's own typed date wins; otherwise the page's data date is shown. The
 * date is never dropped because of words that happen to be in the tile's text.
 */
export function buildStatSourceCaption(
  stat: Pick<KeyStat, 'stafferNote' | 'asOfDate'>,
  context: { fallbackSourceTable?: string; pageDateLabel?: string }
): string | undefined {
  return (
    formatSourceAttributionLine({
      sourceTable: extractSourceTableFromNote(stat.stafferNote),
      fallbackSourceTable: context.fallbackSourceTable,
      dataDateLabel: stat.asOfDate
        ? `As of ${formatReadableDate(stat.asOfDate)}`
        : context.pageDateLabel,
      includePrefix: false,
    }) ?? undefined
  );
}

/**
 * Address for a tile that scrolls within the page. The site keeps the page
 * address in the hash, so a bare "#section" opens nothing in a new tab; the
 * page's own address does. Undefined (a plain button) when there is none.
 */
export function currentPageHref(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const { hash } = window.location;
  return hash.startsWith('#/') ? hash : undefined;
}
