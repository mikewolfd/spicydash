import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str, isPlaceholderEntityKey } from '../../../utils/civicPrimitives.ts';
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
      agency: str(r.agency_name || r.agency_code),
      title: str(r.title),
      stage: str(r.stage, 'Rulemaking review'),
      status: str(r.review_status),
      date: parseStrictIsoDate(r.received_date, maxIsoDate),
      major: reportedYes(r.major),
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
    const significance = r.major
      ? 'Major rule'
      : r.econ
        ? 'Economically significant'
        : '';
    const hasRuleProfile = !isPlaceholderEntityKey(r.rin);
    const detailParts = [
      r.agency,
      r.stage,
      r.status,
      significance,
    ].filter(Boolean);
    items.push({
      id: `oira-${r.rin || `${r.date}-${added}`}`,
      date: r.date,
      branch: 'executive',
      stream: 'rulemaking',
      title: clipActivityText(r.title, 112),
      entityName: r.agency,
      entitySubtitle: 'White House rule review',
      outcome: significance || clipActivityText(r.stage, 28),
      tone: significance ? 'caution' : 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `RIN ${r.rin || 'Unassigned'} | ${r.stage}${r.status ? ` | ${r.status}` : ''}`,
      ddkTable: 'oira_reviews',
      targetInsightId: 'federal-rulemaking',
      targetArchetype: hasRuleProfile ? 'federal-rule' : undefined,
      targetKey: hasRuleProfile ? r.rin : undefined,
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
  sourceName: 'White House rule reviews',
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
    'major',
  ],
  newestBy: 'received_date',
  maxRows: 600,
  transform: transformOiraActivityRows,
};
