import { SITE_NAME } from '../data/siteName.ts';
import { findSourceGuideForTable } from '../data/sourceRegistry.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import { formatUtcShortDate } from './civicPrimitives.ts';
import { joinNames } from './joinNames.ts';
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
  /** Optional SHA-256 release or file digest for replication packages. */
  sha256?: string;
}

export type CitationFormatId = 'apa' | 'chicago' | 'bibtex';

export interface FormattedCitations {
  plain: string;
  apa: string;
  chicago: string;
  bibtex: string;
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

const GENERIC_GRAPH_TABLES = new Set([
  'projected_relationships',
  'organization_crosswalk',
  'organizations',
  'person_crosswalk',
  'people',
  'entity_labels',
  'entity_identifiers',
  'entity_redirects',
  'entity_lifecycle_events',
]);

function normalizeTableKey(tableName: string | undefined): string {
  return (tableName ?? '')
    .trim()
    .toLowerCase()
    .replace(/^(?:refspec|spicyentities|spicygov|spicyregs|congressional-tech)\./, '')
    .replace(/-/g, '_');
}

function publisherLabelForTable(tableName: string | undefined): string | null {
  if (!tableName) return null;
  const key = normalizeTableKey(tableName);
  if (!key || GENERIC_GRAPH_TABLES.has(key)) return null;
  const raw = findSourceTable(tableName)?.source ?? findSourceGuideForTable(tableName)?.publisher;
  if (!raw || raw.includes(`matched by ${SITE_NAME}`)) return null;
  return raw === 'SEC EDGAR' ? 'SEC' : raw;
}

const IDENTIFIER_SYSTEM_PUBLISHER: Readonly<Record<string, string>> = {
  sec_cik: 'SEC',
  fec_committee: 'FEC',
  fec_candidate: 'FEC',
  sam_uei: 'SAM.gov',
  ein: 'IRS',
  npi: 'CMS',
  bioguide: 'Congress.gov',
};

const RELATIONSHIP_TYPE_PUBLISHER: Readonly<Record<string, string>> = {
  witness_testimony: 'Congress.gov hearings',
  committee_member: 'Congress.gov',
  contributed_to: 'FEC',
  connected_organization: 'FEC',
  lobbied_for: 'Senate LDA',
  lobbied_by: 'Senate LDA',
  officer_of: 'SEC',
  director_of: 'SEC',
  ten_percent_owner_of: 'SEC',
};

/**
 * Derives citation source attribution dynamically from the tables, identifiers, and relationships
 * actually present on a dossier—avoiding hardcoded multi-agency claims (such as Medicare or SAM.gov)
 * on corporate or entity-graph dossiers that carry none of those records.
 */
export function citedSourceOfDossier(
  dossier: Pick<
    LiveArchetypeDossier,
    'archetype' | 'servingTable' | 'tables' | 'ddkTables' | 'identifiers' | 'relationships'
  >
): CitedSource | null {
  const servingKey = normalizeTableKey(dossier.servingTable);
  const isDynamicGraphDossier =
    dossier.archetype === 'corporate-family' || GENERIC_GRAPH_TABLES.has(servingKey);

  if (!isDynamicGraphDossier) {
    return (
      citedSourceOfTable(dossier.servingTable) ??
      citedSourceOfTable(dossier.ddkTables[0]?.tableName)
    );
  }

  const publishers = new Set<string>();
  const add = (label: string | null | undefined) => {
    const clean = label?.trim();
    if (clean) publishers.add(clean);
  };

  for (const tbl of dossier.tables) {
    if (tbl.rows.length > 0) add(publisherLabelForTable(tbl.sourceTable));
  }
  for (const ref of dossier.ddkTables) {
    add(publisherLabelForTable(ref.tableName));
  }
  for (const ident of dossier.identifiers) {
    if (ident.system) add(IDENTIFIER_SYSTEM_PUBLISHER[ident.system]);
  }
  for (const edge of dossier.relationships) {
    add(RELATIONSHIP_TYPE_PUBLISHER[edge.relationshipType]);
  }

  const list = [...publishers];
  if (list.length === 0) {
    return {
      publisher: `Public federal records, matched by ${SITE_NAME}`,
      title: 'Public-record profile',
    };
  }
  return {
    publisher: `${joinNames(list)} records, matched by ${SITE_NAME}`,
    title: 'Public-record profile',
  };
}

function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return formatUtcShortDate(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`);
}

const MONTH_LONG = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' });

function apaAccessedDate(date: Date): string {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  return `${MONTH_LONG.format(utc)} ${utc.getUTCDate()}, ${utc.getUTCFullYear()}`;
}

function bibtexKey(title: string, year: number): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || 'record';
  return `govdataatlas_${slug}_${year}`;
}

function escapeBibtex(value: string): string {
  return value.replace(/[\\{}]/g, (ch) => `\\${ch}`);
}

function shaSuffix(sha256?: string): string {
  const trimmed = sha256?.trim();
  return trimmed ? ` SHA-256: ${trimmed.slice(0, 12)}` : '';
}

/** Publisher, source, dates, page, site, link and the day it was read, in that order. */
export function buildCitation({ source, coverage, title, url, viewedOn, sha256 }: CitationInput): string {
  const digest = sha256?.trim();
  return `${[
    ...(source ? [source.publisher, source.title] : []),
    ...(coverage ? [coverage] : []),
    `“${title}”`,
    `via ${SITE_NAME}`,
    url,
    `viewed ${localDay(viewedOn)}`,
    ...(digest ? [`SHA-256 ${digest}`] : []),
  ].join(', ')}.`;
}

/** Builds APA 7, Chicago 17, and BibTeX citations strictly from known inputs. */
export function buildCitationFormats(input: CitationInput): FormattedCitations {
  const { source, coverage, title, url, viewedOn, sha256 } = input;
  const author = source?.publisher ?? SITE_NAME;
  const year = viewedOn.getFullYear();
  const accessed = apaAccessedDate(viewedOn);
  const fullTitle = source?.title ? `${title} (${source.title})` : title;
  const scope = coverage ? ` [${coverage}]` : '';
  const digest = sha256?.trim();

  const apa = `${author}. (n.d.). ${fullTitle}${scope}. ${SITE_NAME}. Retrieved ${accessed}, from ${url}${shaSuffix(digest) ? `.${shaSuffix(digest)}.` : ''}`;

  const chicagoParts = [
    `${author}.`,
    `“${title}.”`,
    ...(source?.title ? [`${source.title}.`] : []),
    ...(coverage ? [`${coverage}.`] : []),
    `${SITE_NAME}.`,
    `Accessed ${accessed}.`,
    `${url}.`,
    ...(digest ? [`SHA-256: ${digest.slice(0, 12)}.`] : []),
  ];
  const chicago = chicagoParts.join(' ');

  const noteParts = [
    ...(source?.title ? [`Source table: ${source.title}`] : []),
    ...(coverage ? [`Coverage: ${coverage}`] : []),
    `Accessed ${accessed}`,
    ...(digest ? [`SHA-256: ${digest}`] : []),
  ];
  const bibtex = [
    `@misc{${bibtexKey(title, year)},`,
    `  author = {{${escapeBibtex(author)}}},`,
    `  title = {{${escapeBibtex(title)}}},`,
    `  howpublished = {${escapeBibtex(SITE_NAME)}},`,
    `  year = {${year}},`,
    `  url = {${escapeBibtex(url)}},`,
    `  note = {${escapeBibtex(noteParts.join('; '))}}`,
    `}`,
  ].join('\n');

  return {
    plain: buildCitation(input),
    apa,
    chicago,
    bibtex,
  };
}
