import { RECORD_DEFINITIONS } from '../../../data/recordDefinitions.ts';
import { asString as s, sanitizeExternalUrl } from '../../../utils/civicPrimitives.ts';
import { stripSearchMarkup } from '../../../utils/searchDisplayHygiene.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { readKeyedRows } from '../keyedReads.ts';
import { dayOf } from './buildDefinedRecord.ts';
import type { PageSpec } from './pageSpec.ts';

const REPORTS: LookupTable = {
  table: 'crs_reports',
  keyColumn: 'report_id',
  columns: [
    'report_id',
    'title',
    'report_type',
    'status',
    'published_date',
    'update_date',
    'version',
    'summary',
    'formats_json',
    'url',
  ],
};

export const CRS_LOOKUPS = [REPORTS];

/** What Congress.gov calls each kind, as one item. */
const KINDS: Record<string, string> = {
  Reports: 'Report',
  Posts: 'Short post',
  Resources: 'Two-page brief',
  Infographics: 'Infographic',
  Testimony: 'Testimony',
};

function readPdfUrl(formatsJson: unknown): string | undefined {
  if (typeof formatsJson !== 'string' || !formatsJson.trim()) return undefined;
  try {
    const parsed: unknown = JSON.parse(formatsJson);
    if (!Array.isArray(parsed)) return undefined;
    for (const item of parsed) {
      if (
        typeof item === 'object' &&
        item !== null &&
        'format' in item &&
        'url' in item &&
        String((item as { format: unknown }).format).toLowerCase() === 'pdf'
      ) {
        const clean = sanitizeExternalUrl(String((item as { url: unknown }).url));
        if (clean) return clean;
      }
    }
  } catch {
    // Expected: malformed or truncated formats_json falls back to the main Congress.gov link.
    return undefined;
  }
  return undefined;
}

export const CRS_REPORT: PageSpec = {
  source: REPORTS,
  read: (key) => readKeyedRows(REPORTS, [key]),
  role: 'Reports by the Congressional Research Service',
  newestBy: 'update_date',
  title: ({ key, row }) => s(row.title) || `Congressional Research Service report ${key}`,
  subtitle: [
    { label: 'Number', value: 'report_id' },
    { label: 'Kind', value: (row) => KINDS[s(row.report_type)] ?? s(row.report_type) },
    { label: 'Dated', value: 'published_date', as: 'date' },
  ],
  summary: ({ row }) => {
    const cleanSummary = stripSearchMarkup(s(row.summary));
    if (cleanSummary) return cleanSummary;
    const day = dayOf(row.published_date);
    const version = Number(s(row.version)) > 1 ? `, version ${s(row.version)}` : '';
    const archived = s(row.status).toLowerCase() === 'archived' ? ' It is archived, so it is no longer updated.' : '';
    return `The Congressional Research Service writes reports for members of Congress.${day ? ` This one is dated ${day}${version}.` : ''}${archived} We have its title and dates, not its text, which is on Congress.gov.`;
  },
  links: ({ key, row }) => {
    const out: { label: string; url: string }[] = [];
    const pdfUrl = readPdfUrl(row.formats_json);
    if (pdfUrl) out.push({ label: 'Download official CRS PDF', url: pdfUrl });
    const official = RECORD_DEFINITIONS['crs-report'].officialPage(key);
    const rowUrl = sanitizeExternalUrl(s(row.url));
    if (official) out.push({ label: `Read the report on ${official.publisher}`, url: official.url });
    else if (rowUrl) out.push({ label: 'Read the report on Congress.gov', url: rowUrl });
    return out;
  },
  factsHeading: 'Report facts',
  facts: [
    { label: 'Report number', value: 'report_id' },
    { label: 'Kind', value: (row) => KINDS[s(row.report_type)] ?? s(row.report_type) },
    { label: 'Date of this version', value: 'published_date', as: 'date' },
    { label: 'Version', value: 'version', as: 'count' },
    { label: 'Status', value: 'status' },
  ],
  tables: [],
  list: { order: 'Newest first', sortBy: 'published_date' },
};
