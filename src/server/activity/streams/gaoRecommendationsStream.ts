import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import { reportedYes } from '../../dashboardSources.ts';
import { joinNamesUpTo } from '../../../utils/joinNames.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

interface GaoReport {
  pub: string;
  title: string;
  date: string;
  agencies: Set<string>;
  recommendations: number;
  open: number;
  priority: number;
}

/** The table holds one row per recommendation; a report can address many agencies. */
function groupByReport(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): GaoReport[] {
  const reports = new Map<string, GaoReport>();
  for (const r of rows) {
    const pub = str(r.publication_number);
    const title = str(r.publication_title);
    const date = parseStrictIsoDate(r.publication_date, maxIsoDate);
    if (!title || !date) continue;
    const key = pub || `${date}:${title}`;
    const report = reports.get(key) ?? {
      pub,
      title,
      date,
      agencies: new Set<string>(),
      recommendations: 0,
      open: 0,
      priority: 0,
    };
    const agency = str(r.agency);
    if (agency) report.agencies.add(agency);
    report.recommendations += 1;
    // The status text stays "Open" after GAO delists an item; listed_open is current.
    if (reportedYes(r.listed_open)) {
      report.open += 1;
      if (reportedYes(r.priority)) report.priority += 1;
    }
    reports.set(key, report);
  }
  return Array.from(reports.values()).sort((a, b) => compareDescDate(a.date, b.date));
}

function describeRecommendations(report: GaoReport): string {
  const allOpen = report.open === report.recommendations;
  const noun = report.recommendations === 1 ? 'recommendation' : 'recommendations';
  if (allOpen) return `${report.open} open ${noun}`;
  return `${report.recommendations} ${noun}, ${report.open} open`;
}

export function transformGaoRecommendationActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  return groupByReport(rows, maxIsoDate)
    .slice(0, 6)
    .map((report): LiveActivityItem => {
      const agencies = joinNamesUpTo(
        [...report.agencies].sort((a, b) => a.localeCompare(b)),
        3,
        'agencies'
      );
      const counts = describeRecommendations(report);
      const priority =
        report.priority > 0 ? `${report.priority} marked priority by GAO` : '';
      const gaoUrl = report.pub
        ? composeOfficialSourceLink(report.pub, 'gaoReport')?.url ??
          `https://www.gao.gov/products/${encodeURIComponent(report.pub.toLowerCase())}`
        : undefined;
      return {
        id: `gao-${report.pub || `${report.date}-${report.title}`}`,
        date: report.date,
        branch: 'legislative',
        stream: 'oversight',
        title: report.pub
          ? `${report.pub}: ${clipActivityText(report.title, 90)}`
          : clipActivityText(report.title, 108),
        entityName: agencies || 'Agency not listed',
        entitySubtitle: 'GAO audit report',
        outcome: counts,
        tone: report.open > 0 ? 'caution' : 'positive',
        plainDetail: [agencies, counts, priority].filter(Boolean).join(' · '),
        stafferCitation: `GAO ${report.pub || 'N/A'} | ${counts}`,
        ddkTable: 'gao_recommendations',
        targetInsightId: 'gao-recommendations',
        targetArchetype: report.pub ? 'gao-report' : undefined,
        targetKey: report.pub ? report.pub.toLowerCase() : undefined,
        externalUrl: gaoUrl,
        externalLabel: gaoUrl ? 'GAO.gov' : undefined,
      };
    });
}

export const gaoRecommendationsStream: ActivityStreamDefinition = {
  id: 'gao-recommendations',
  sourceName: 'GAO audit reports',
  table: 'gao_recommendations',
  columns: [
    'publication_number',
    'publication_title',
    'publication_date',
    'agency',
    'listed_open',
    'priority',
  ],
  newestBy: 'publication_date',
  maxRows: 10_000,
  hardCap: 10_000,
  transform: transformGaoRecommendationActivityRows,
};
