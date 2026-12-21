import type { LiveActivityItem } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
} from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { formatFecMatterLabel, formatFecStatusLabel } from '../../fecMatters.ts';
import {
  clipActivityText,
  compareDescDate,
  isHttpUrl,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

export function transformFecMatterActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const valid = rows
    .map((r) => ({
      matterId: str(r.matter_id || r.native_matter_id),
      nativeId: str(r.native_matter_id),
      typeLabel: formatFecMatterLabel(str(r.matter_type)),
      title: str(r.title),
      statusLabel: formatFecStatusLabel(str(r.status)),
      penalty: num(r.final_determination_amount),
      date: parseStrictIsoDate(r.report_year, maxIsoDate),
      sourceUrl: str(r.source_url),
    }))
    .filter((r) => r.title && r.date)
    .sort((a, b) => compareDescDate(a.date, b.date) || b.penalty - a.penalty);

  const items: LiveActivityItem[] = [];
  const seenFec = new Set<string>();
  let added = 0;
  for (const r of valid) {
    if (added >= 4) break;
    if (r.matterId) {
      if (seenFec.has(r.matterId)) continue;
      seenFec.add(r.matterId);
    }
    const detailParts = [
      'Federal Election Commission',
      r.typeLabel,
      r.statusLabel,
      r.penalty > 0 ? `${formatUsdCompact(r.penalty)} civil penalty` : '',
    ].filter(Boolean);
    items.push({
      id: `fec-${r.matterId || added}`,
      date: r.date,
      branch: 'money',
      stream: 'money',
      title: r.nativeId
        ? `FEC ${r.typeLabel} ${r.nativeId}: ${clipActivityText(r.title, 78)}`
        : clipActivityText(r.title, 108),
      entityName: 'Federal Election Commission',
      entitySubtitle: r.typeLabel,
      outcome: r.penalty > 0 ? `${formatUsdCompact(r.penalty)} penalty` : '',
      tone: r.penalty > 0 ? 'negative' : 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `FEC ${r.typeLabel} ${r.nativeId} | ${r.statusLabel}`,
      ddkTable: 'fec_legal_matters',
      targetInsightId: 'lobbying-and-outside-spending',
      externalUrl: isHttpUrl(r.sourceUrl) ? r.sourceUrl : undefined,
      externalLabel: isHttpUrl(r.sourceUrl) ? 'FEC.gov' : undefined,
    });
    added++;
  }
  return items;
}

export const fecMattersStream: ActivityStreamDefinition = {
  id: 'fec-matters',
  table: 'fec_legal_matters',
  columns: [
    'matter_id',
    'native_matter_id',
    'matter_type',
    'title',
    'status',
    'final_determination_amount',
    'report_year',
    'source_url',
  ],
  maxRows: 400,
  transform: transformFecMatterActivityRows,
};
