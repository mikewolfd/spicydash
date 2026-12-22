import type { KeyStat } from '../../types/visualizations';
import {
  extractSourceTablesFromNote,
  formatHumanSourceTableName,
  formatReadableDate,
} from '../../utils/homepageFormatting';

/**
 * Caption under a figure tile: where the number comes from. The page states its data date
 * once, so a tile gives a date only when its own differs and its text does not say it.
 */
export function buildStatSourceCaption(
  stat: Pick<KeyStat, 'stafferNote' | 'asOfDate'> &
    Partial<Pick<KeyStat, 'value' | 'plainNote' | 'scopeNote'>>,
  context: { fallbackSourceTable?: string; pageDateLabel?: string }
): string | undefined {
  const ownDate = stat.asOfDate ? formatReadableDate(stat.asOfDate) : '';
  const alreadyShown = [context.pageDateLabel, stat.value, stat.plainNote, stat.scopeNote].some(
    (text) => ownDate && text?.includes(ownDate)
  );
  // A note that names no known table says that the figure comes from somewhere else, so the
  // page's first table is not credited with it. Only a figure without a note belongs to the page.
  const named = extractSourceTablesFromNote(stat.stafferNote);
  const fallback = stat.stafferNote?.trim() ? undefined : context.fallbackSourceTable;
  const tables = named.length > 0 ? named : fallback ? [fallback] : [];
  const sources = [...new Set(tables.map((table) => formatHumanSourceTableName(table)))].join(' and ');
  const date = ownDate && !alreadyShown ? `As of ${ownDate}` : '';
  return [sources, date].filter(Boolean).join(' · ') || undefined;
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
