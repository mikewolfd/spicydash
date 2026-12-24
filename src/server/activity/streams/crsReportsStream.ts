import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

const REPORTS_SHOWN = 6;

/**
 * The newest reports. Only first versions count as new: the source dates every later version by the
 * day it was updated, and a report can have dozens.
 */
export function transformCrsReportActivityRows(rows: Record<string, unknown>[], maxIsoDate?: string): LiveActivityItem[] {
  const seen = new Set<string>();
  return rows
    .map((r) => ({
      id: str(r.report_id),
      title: str(r.title),
      version: Number(str(r.version)),
      date: parseStrictIsoDate(r.published_date, maxIsoDate),
    }))
    .filter((r) => r.version === 1 && r.id && r.title && r.date)
    .sort((a, b) => compareDescDate(a.date, b.date))
    .filter(({ id }) => !seen.has(id) && seen.add(id))
    .slice(0, REPORTS_SHOWN)
    .map(({ id, title, date }): LiveActivityItem => ({
      id: `crs-${id}`,
      date,
      branch: 'legislative',
      stream: 'legislation',
      title: clipActivityText(title, 112),
      entityName: 'Congressional Research Service',
      entitySubtitle: 'Report for Congress',
      outcome: 'New report',
      tone: 'neutral',
      plainDetail: `Congressional Research Service report ${id}`,
      stafferCitation: `CRS ${id} | ${date}`,
      ddkTable: 'crs_reports',
      targetArchetype: 'crs-report',
      targetKey: id,
      externalUrl: composeOfficialSourceLink(`CRS-${id}`)?.url,
      externalLabel: 'Congress.gov',
    }));
}

export const crsReportsStream: ActivityStreamDefinition = {
  id: 'crs-reports',
  sourceName: 'Congressional Research Service reports',
  table: 'crs_reports',
  columns: ['report_id', 'title', 'version', 'published_date'],
  newestBy: 'published_date',
  // The table keeps many copies of a report and is not in date order
  maxRows: 50_000,
  hardCap: 50_000,
  transform: transformCrsReportActivityRows,
};
