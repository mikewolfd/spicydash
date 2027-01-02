/**
 * Pure export builders (Weekly Brief text, CSV, and RSS 2.0 XML) for zero-login
 * Agency and Sector Watchlists (`ss-ht23`).
 */
import type { WatchlistDefinition } from '../data/watchlists.ts';
import { writeCsv } from './tableCsv.ts';

export interface WatchlistItem {
  id: string;
  tab: 'oira' | 'comments' | 'recent';
  title: string;
  agency: string;
  date: string;
  status: string;
  url: string;
  detail?: string;
  /** Numeric age in days for OIRA reviews or days remaining for comment periods. */
  ageDays?: number;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function rfc822Date(iso: string): string {
  const parsed = Date.parse(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (!Number.isFinite(parsed)) return new Date().toUTCString();
  return new Date(parsed).toUTCString();
}

export function buildWatchlistWeeklyBrief(
  watchlist: WatchlistDefinition,
  items: readonly WatchlistItem[],
  permalink: string,
  asOfDate: string
): string {
  const oira = items.filter((item) => item.tab === 'oira');
  const comments = items.filter((item) => item.tab === 'comments');
  const recent = items.filter((item) => item.tab === 'recent');
  const lines: string[] = [
    `${watchlist.title} — Weekly Brief (${asOfDate})`,
    `Permalink: ${permalink}`,
    '',
    `Open for public comment (${comments.length}):`,
    ...(comments.length
      ? comments.slice(0, 8).map((item) => `- ${item.title} (${item.agency || 'Federal'}) — closes ${item.date || 'TBD'} · ${item.url}`)
      : ['- None currently listed in the published open-comments snapshot.']),
    '',
    `Pending at OIRA (${oira.length}):`,
    ...(oira.length
      ? oira.slice(0, 8).map((item) => `- ${item.title} (${item.agency || 'Federal'})${item.ageDays !== undefined ? ` — ${item.ageDays}d pending` : ''} · ${item.url}`)
      : ['- None currently matched in the recent review queue.']),
    '',
    `Published rules & corrections, last 30 days (${recent.length}):`,
    ...(recent.length
      ? recent.slice(0, 8).map((item) => `- ${item.title} (${item.agency || 'Federal'}, ${item.date || 'recent'}) · ${item.url}`)
      : ['- None matched in the recent 30-day window.']),
  ];
  return lines.join('\n');
}

export function buildWatchlistCsv(items: readonly WatchlistItem[]): string {
  return writeCsv([
    ['Section', 'ID', 'Title', 'Agency', 'Date', 'Status', 'Age / Days', 'Detail', 'URL'],
    ...items.map((item) => [
      item.tab === 'oira'
        ? 'Pending at OIRA'
        : item.tab === 'comments'
          ? 'Open for public comment'
          : 'Published rules & corrections (last 30 days)',
      item.id,
      item.title,
      item.agency,
      item.date,
      item.status,
      item.ageDays !== undefined ? String(item.ageDays) : '',
      item.detail ?? '',
      item.url,
    ]),
  ]);
}

export function buildWatchlistRssXml(
  watchlist: WatchlistDefinition,
  items: readonly WatchlistItem[],
  permalink: string
): string {
  const entries = items
    .map(
      (item) => `    <item>
      <guid isPermaLink="false">${escapeXml(`${watchlist.slug}:${item.tab}:${item.id}`)}</guid>
      <title>${escapeXml(`[${item.tab === 'comments' ? 'Open Comment' : item.tab === 'oira' ? 'OIRA Review' : 'Published Rule'}] ${item.title}`)}</title>
      <link>${escapeXml(item.url)}</link>
      <description>${escapeXml([item.agency, item.status, item.detail].filter(Boolean).join(' · '))}</description>
      <pubDate>${escapeXml(rfc822Date(item.date))}</pubDate>
    </item>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(watchlist.title)}</title>
    <link>${escapeXml(permalink)}</link>
    <description>${escapeXml(watchlist.description)}</description>
    <language>en-us</language>
${entries}
  </channel>
</rss>
`;
}
