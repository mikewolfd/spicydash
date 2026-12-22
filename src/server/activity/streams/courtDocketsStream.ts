import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

export function transformCourtDocketActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const valid = rows
    .map((r) => ({
      docketId: str(r.cl_docket_id),
      caseName: str(r.case_name),
      court: str(r.court, 'Federal court'),
      docket: str(r.docket_number),
      date: parseStrictIsoDate(r.date_filed, maxIsoDate),
      suit: str(r.nature_of_suit),
    }))
    .filter((r) => r.caseName && r.date)
    .sort((a, b) => compareDescDate(a.date, b.date));

  const items: LiveActivityItem[] = [];
  const seenDockets = new Set<string>();
  let added = 0;
  for (const r of valid) {
    if (added >= 6) break;
    if (r.docketId) {
      if (seenDockets.has(r.docketId)) continue;
      seenDockets.add(r.docketId);
    }
    const detailParts = [
      r.court.toUpperCase(),
      r.docket ? `Docket ${r.docket}` : '',
      r.suit,
    ].filter(Boolean);
    items.push({
      id: `docket-${r.docketId || `${r.date}-${added}`}`,
      date: r.date,
      branch: 'judicial',
      stream: 'courts',
      title: clipActivityText(r.caseName, 108),
      entityName: r.court.toUpperCase(),
      entitySubtitle: r.suit || 'Federal court docket',
      outcome: '',
      tone: 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `Court: ${r.court} | Docket ${r.docket || 'N/A'} | Filed ${r.date}`,
      ddkTable: 'court_dockets',
      targetInsightId: 'agency-court-challenges',
      sourceBrowse: {
        url: 'https://www.courtlistener.com/',
        publisher: 'CourtListener',
        label: 'Browse CourtListener',
      },
    });
    added++;
  }
  return items;
}

export const courtDocketsStream: ActivityStreamDefinition = {
  id: 'court-dockets',
  table: 'court_dockets',
  columns: [
    'cl_docket_id',
    'case_name',
    'court',
    'docket_number',
    'date_filed',
    'nature_of_suit',
  ],
  maxRows: 500,
  fromHead: true,
  transform: transformCourtDocketActivityRows,
};
