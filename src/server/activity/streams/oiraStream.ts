import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import { reportedYes } from '../../dashboardSources.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

export function transformOiraActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const valid = rows
    .map((r) => ({
      rin: str(r.rin),
      agencyCode: str(r.agency_code).toUpperCase(),
      agency: str(r.agency_name || r.agency_code),
      title: str(r.title),
      stage: str(r.stage, 'Rulemaking review'),
      status: str(r.review_status),
      date: parseStrictIsoDate(r.received_date, maxIsoDate),
      econ: reportedYes(r.economically_significant),
    }))
    .filter((r) => r.title && r.agency && r.date)
    .sort((a, b) => compareDescDate(a.date, b.date));

  const items: LiveActivityItem[] = [];
  const seenRins = new Set<string>();
  let added = 0;
  for (const r of valid) {
    if (added >= 6) break;
    if (r.rin) {
      if (seenRins.has(r.rin)) continue;
      seenRins.add(r.rin);
    }
    const detailParts = [
      r.agency,
      r.rin ? `RIN ${r.rin}` : '',
      r.status,
    ].filter(Boolean);
    items.push({
      id: `oira-${r.rin || `${r.date}-${added}`}`,
      date: r.date,
      branch: 'executive',
      stream: 'rulemaking',
      title: clipActivityText(r.title, 112),
      entityName: r.agency,
      entitySubtitle: 'OIRA rulemaking review',
      outcome: r.econ ? 'Major rule' : clipActivityText(r.stage, 28),
      tone: r.econ ? 'caution' : 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `RIN ${r.rin || 'Unassigned'} | ${r.stage}${r.status ? ` | ${r.status}` : ''}`,
      ddkTable: 'oira_reviews',
      targetInsightId: 'federal-rulemaking',
      targetArchetype: r.agencyCode ? 'federal-agency' : undefined,
      targetKey: r.agencyCode || undefined,
      sourceBrowse: {
        url: 'https://www.reginfo.gov/public/do/eoPackageMain',
        publisher: 'RegInfo.gov',
        label: 'Browse OIRA RegInfo.gov',
      },
    });
    added++;
  }
  return items;
}

export const oiraStream: ActivityStreamDefinition = {
  id: 'oira',
  table: 'oira_reviews',
  columns: [
    'rin',
    'agency_code',
    'agency_name',
    'title',
    'stage',
    'review_status',
    'received_date',
    'economically_significant',
  ],
  maxRows: 600,
  fromHead: true,
  transform: transformOiraActivityRows,
};
