import type { InsightDashboard } from '../types/entities';
import { getStableDashboardTitle } from '../data/dashboardDirectory.ts';
import { exportKeyFigures } from './ddkBridge.ts';
import { trackAction } from './telemetry.ts';

export interface CsvFilenameOptions {
  baseTitle: string;
  tabLabel?: string;
  filterValue?: string;
  queryText?: string;
  suffix?: string;
  date?: Date;
}

const DANGLING_SLUG_WORD_RE = /(?:-(?:a|an|and|by|for|from|in|of|on|or|the|to|via|with))+$/;

function slugifyCsvSegment(raw: string | undefined, maxLen = 56): string {
  if (!raw) return '';
  const cleaned = raw
    .trim()
    .replace(/^insight-/i, '')
    .replace(/&/g, ' and ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const trimmed =
    cleaned.length <= maxLen
      ? cleaned
      : (() => {
          const sliced = cleaned.slice(0, maxLen);
          const lastDash = sliced.lastIndexOf('-');
          return (lastDash >= 12 ? sliced.slice(0, lastDash) : sliced).replace(/-+$/g, '');
        })();
  return trimmed.replace(DANGLING_SLUG_WORD_RE, '').replace(/-+$/g, '');
}

/**
 * Formats a CSV `# Scope:` metadata line as a single RFC-4180 quoted cell
 * so commas inside the description never split across spreadsheet columns (CL-UX-1 F2).
 */
export function formatCsvScopeComment(scopeText: string): string {
  const safe = `# Scope: ${scopeText.replace(/[\r\n]+/g, ' ').trim()}`;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Produces a readable, dated GovData Atlas CSV filename with optional active
 * tab/filter slug (e.g. `govdata-atlas-bill-version-changes-2026-12-20.csv`) (CL-UX-1 F3).
 */
export function buildCivicCsvFilename(options: CsvFilenameOptions): string {
  const dateObj = options.date ?? new Date();
  const isoDate = dateObj.toISOString().slice(0, 10);
  const baseSlug = slugifyCsvSegment(options.baseTitle, 44) || 'records';
  const tabSlug = slugifyCsvSegment(options.tabLabel, 28);
  const filterPart =
    options.filterValue && options.filterValue !== 'all'
      ? slugifyCsvSegment(options.filterValue, 22)
      : '';
  const queryPart = slugifyCsvSegment(options.queryText, 24);
  const suffixPart = slugifyCsvSegment(options.suffix, 24);

  const segments = ['govdata-atlas', baseSlug];
  if (tabSlug && !baseSlug.includes(tabSlug)) segments.push(tabSlug);
  if (filterPart) segments.push(filterPart);
  if (queryPart && queryPart !== filterPart) segments.push(queryPart);
  if (suffixPart) segments.push(suffixPart);
  segments.push(isoDate);
  return `${segments.join('-')}.csv`;
}

export function downloadKeyFigures(
  insight: InsightDashboard
): { filename: string; rowCount: number } {
  const title = getStableDashboardTitle(insight.id, insight.title);
  const filename = buildCivicCsvFilename({
    baseTitle: title,
    suffix: 'key-figures',
  });
  triggerFileDownload(exportKeyFigures(insight), filename, 'text/csv;charset=utf-8');
  trackAction({
    surface: 'export',
    action_name: 'export_csv',
    item_id: insight.id,
    result_count: insight.stats.length,
  });
  return { filename, rowCount: insight.stats.length };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  triggerBlobDownload(blob, filename);
}
