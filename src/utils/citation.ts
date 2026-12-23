import { SITE_NAME } from '../data/siteName.ts';
import { findSourceGuideForTable } from '../data/sourceRegistry.ts';
import { formatUtcShortDate } from './civicPrimitives.ts';
import { findSourceTable } from './sourceTableNames.ts';

interface CitedSource {
  publisher: string;
  title: string;
}

export interface CitationInput {
  source: CitedSource | null;
  /** What the records cover, such as "1961 to Dec 9, 2026", or the date of the data. */
  coverage?: string;
  /** Title of the page or record. */
  title: string;
  url: string;
  viewedOn: Date;
}

/** Who published the records in a table, and what the records are. Null for a table with no known source. */
export function citedSourceOfTable(tableName: string | undefined): CitedSource | null {
  if (!tableName) return null;
  const table = findSourceTable(tableName);
  const guide = findSourceGuideForTable(tableName);
  const publisher = guide?.publisher ?? table?.source;
  const title = table?.title ?? guide?.name;
  return publisher && title ? { publisher, title } : null;
}

function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return formatUtcShortDate(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`);
}

/** Publisher, source, dates, page, site, link and the day it was read, in that order. */
export function buildCitation({ source, coverage, title, url, viewedOn }: CitationInput): string {
  return `${[
    ...(source ? [source.publisher, source.title] : []),
    ...(coverage ? [coverage] : []),
    `“${title}”`,
    `via ${SITE_NAME}`,
    url,
    `viewed ${localDay(viewedOn)}`,
  ].join(', ')}.`;
}
