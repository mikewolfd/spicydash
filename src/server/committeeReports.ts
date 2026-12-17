import { parseCommitteeActivityReportMeta } from '../utils/homepageFormatting.ts';

export const REPORT_COLUMNS = [
  'package_id', 'covered_congress', 'title', 'committee_name', 'date_issued', 'distinct_bills',
];

// GovInfo packages can have several text extractions. A package identifies
// the report. Citation counts are properties of the individual extractions.
export function committeeReports(rows: Record<string, unknown>[]) {
  const packages = new Map<string, { row: Record<string, unknown>; counts: number[] }>();
  for (const row of rows) {
    const id = String(row.package_id ?? '').trim();
    if (!id) continue;
    const group = packages.get(id) ?? { row, counts: [] as number[] };
    const raw = String(row.distinct_bills ?? '').trim();
    if (/^\d+$/.test(raw)) group.counts.push(Number(raw));
    packages.set(id, group);
  }

  return Array.from(packages, ([packageId, { row, counts }]) => {
    const rawTitle = String(row.title ?? '').trim();
    const meta = parseCommitteeActivityReportMeta({
      packageId, title: rawTitle, coveredCongress: String(row.covered_congress ?? ''),
    });
    const date = row.date_issued;
    const min = Math.min(...counts);
    const max = Math.max(...counts);
    return {
      packageId, meta, rawTitle,
      committee: String(row.committee_name ?? '').trim(),
      date: date instanceof Date ? date.toISOString().slice(0, 10) : String(date ?? '').slice(0, 10),
      bills: !counts.length ? '' : min === max ? String(min) : `${min}–${max}`,
      differingCounts: counts.length > 0 && min !== max,
    };
  }).sort((a, b) => b.date.localeCompare(a.date) || a.packageId.localeCompare(b.packageId));
}
