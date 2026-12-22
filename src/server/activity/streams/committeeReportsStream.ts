import type { LiveActivityItem } from '../../../types/entities.ts';
import { committeeReports, REPORT_COLUMNS } from '../../committeeReports.ts';
import {
  buildHouseActivityReportTitle,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

export function transformCommitteeReportActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const valid = committeeReports(rows)
    .filter((r) => (r.rawTitle || r.committee) && parseStrictIsoDate(r.date, maxIsoDate))
    .slice(0, 3);

  const items: LiveActivityItem[] = [];
  for (const r of valid) {
    const { meta } = r;
    const displayTitle = buildHouseActivityReportTitle(
      r.rawTitle,
      meta.reportCitation
    );
    const detailParts = [
      meta.chamber && r.committee
        ? `${meta.chamber} ${r.committee}`
        : r.committee,
      meta.periodLabel ? `Covering ${meta.periodLabel}` : '',
      r.bills ? `${r.bills} bills cited` : '',
    ].filter(Boolean);
    items.push({
      id: `committee-report-${r.packageId}`,
      date: r.date,
      branch: 'legislative',
      stream: 'oversight',
      title: displayTitle,
      entityName:
        meta.chamber && r.committee
          ? `${meta.chamber} ${r.committee}`
          : r.committee || 'Congressional committee',
      entitySubtitle: [meta.chamber, meta.reportCitation]
        .filter(Boolean)
        .join(' · '),
      outcome: r.bills ? `${r.bills} bills cited` : '',
      tone: 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: [
        meta.reportCitation || r.packageId,
        r.committee,
        meta.periodLabel,
      ]
        .filter(Boolean)
        .join(' | '),
      ddkTable: 'house_activity_reports',
      targetInsightId: 'house-office-spending',
      targetExplorer: { tab: 'reports' },
      externalUrl: meta.govInfoUrl,
      externalLabel: meta.govInfoUrl ? 'GovInfo' : undefined,
    });
  }
  return items;
}

export const committeeReportsStream: ActivityStreamDefinition = {
  id: 'committee-reports',
  sourceName: 'committee activity reports',
  table: 'house_activity_reports',
  columns: REPORT_COLUMNS,
  newestBy: 'date_issued',
  maxRows: 300,
  transform: transformCommitteeReportActivityRows,
};
