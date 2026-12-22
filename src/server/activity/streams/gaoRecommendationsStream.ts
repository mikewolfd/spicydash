import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

export function transformGaoRecommendationActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const valid = rows
    .map((r) => ({
      pub: str(r.publication_number),
      title: str(r.publication_title),
      date: parseStrictIsoDate(r.publication_date, maxIsoDate),
      agency: str(r.agency),
      status: str(r.status),
      priority: str(r.priority),
    }))
    .filter((r) => r.title && r.date)
    .sort((a, b) => compareDescDate(a.date, b.date));

  const items: LiveActivityItem[] = [];
  const seenPub = new Set<string>();
  let added = 0;
  for (const r of valid) {
    if (added >= 6) break;
    if (r.pub) {
      if (seenPub.has(r.pub)) continue;
      seenPub.add(r.pub);
    }
    const isOpen = r.status.toLowerCase().includes('open');
    const detailParts = [r.agency, r.status].filter(Boolean);
    const gaoUrl = r.pub
      ? composeOfficialSourceLink(r.pub, 'gaoReport')?.url ??
        `https://www.gao.gov/products/${encodeURIComponent(r.pub.toLowerCase())}`
      : undefined;
    items.push({
      id: `gao-${r.pub || `${r.date}-${added}`}`,
      date: r.date,
      branch: 'legislative',
      stream: 'oversight',
      title: r.pub
        ? `${r.pub}: ${clipActivityText(r.title, 90)}`
        : clipActivityText(r.title, 108),
      entityName: r.agency || 'Federal agency',
      entitySubtitle: 'GAO oversight recommendation',
      outcome: clipActivityText(r.status, 24),
      tone: isOpen ? 'caution' : 'positive',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `GAO ${r.pub || 'N/A'} | ${r.status}`,
      ddkTable: 'gao_recommendations',
      targetInsightId: 'gao-recommendations',
      externalUrl: gaoUrl,
      externalLabel: gaoUrl ? 'GAO.gov' : undefined,
    });
    added++;
  }
  return items;
}

export const gaoRecommendationsStream: ActivityStreamDefinition = {
  id: 'gao-recommendations',
  table: 'gao_recommendations',
  columns: [
    'publication_number',
    'publication_title',
    'publication_date',
    'agency',
    'status',
    'priority',
  ],
  maxRows: 10_000,
  hardCap: 10_000,
  fromHead: true,
  transform: transformGaoRecommendationActivityRows,
};
