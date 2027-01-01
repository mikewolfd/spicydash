import { SITE_NAME } from '../../../data/siteName.ts';
import { asOptionalNumber, asRawString, asString as s, truncateText } from '../../../utils/civicPrimitives.ts';
import { countOf } from '../../../utils/joinNames.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { logDegradedRead } from '../../logger.ts';
import { docketUrl, loadPublishedOpenDockets } from '../../openCommentPeriods.ts';
import { readRuleOfNumber } from '../archetypes/federalRuleDossier.ts';
import { rulePageLink } from '../archetypes/ruleDocuments.ts';
import { linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows, type KeyedRows } from '../keyedReads.ts';
import { isOrganizationParty } from '../../../utils/organizationNames.ts';
import { dayOf } from './buildDefinedRecord.ts';
import type { PageRecord, PageSpec } from './pageSpec.ts';

/** Agencies wrote these two by hand, in the order of the docket's number, so pages read them in place. */
const DOCKETS: LookupTable = {
  table: 'dockets',
  keyColumn: 'docket_id',
  columns: ['docket_id', 'title', 'docket_type', 'agency_code', 'rin', 'abstract', 'modify_date'],
  inKeyOrder: true,
  keysAsWritten: true,
  neverCopied: true,
};

const DOCUMENTS: LookupTable = {
  table: 'fr_docket_links',
  keyColumn: 'docket_id',
  columns: ['docket_id', 'document_number', 'title', 'document_type', 'publication_date'],
  inKeyOrder: true,
  keysAsWritten: true,
  neverCopied: true,
};

const COMMENT_COUNTS: LookupTable = {
  table: 'comments_index',
  keyColumn: 'docket_id',
  columns: ['docket_id', 'year', 'month', 'row_count'],
};

const MOST_COMMENTERS = 40;

/**
 * Organizations that commented, each once. Millions of comments are from private people, so the
 * build keeps only names that are an organization's (see publish/lookupJoins.ts).
 */
const COMMENTERS: LookupTable = {
  table: 'comments',
  keyColumn: 'docket_id',
  columns: ['comment_id', 'docket_id', 'organization', 'posted_date'],
  mostRowsPerKey: MOST_COMMENTERS,
  onlyFromLookup: true,
};

export const DOCKET_LOOKUPS = [DOCKETS, DOCUMENTS, COMMENT_COUNTS, COMMENTERS];

export const isCommentingOrganization = (name: string): boolean => name.length <= 150 && isOrganizationParty(name);

async function readOpenPeriod(key: string): Promise<KeyedRows> {
  try {
    const open = (await loadPublishedOpenDockets()).filter(({ id }) => id === key.toUpperCase());
    return { rows: open.map((docket): RawDossierRow => ({ ...docket })), coverage: { state: 'complete', count: open.length } };
  } catch (err) {
    logDegradedRead('docket', 'comment_periods', err);
    return { rows: [], coverage: { state: 'failed', reason: 'This source could not be read right now.' } };
  }
}

const commentsOf = ({ related }: PageRecord): number =>
  related.counts.rows.reduce((sum, row) => sum + (asOptionalNumber(row.row_count) ?? 0), 0);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function busiestMonth({ related }: PageRecord): string {
  const [most] = [...related.counts.rows].sort((a, b) => (asOptionalNumber(b.row_count) ?? 0) - (asOptionalNumber(a.row_count) ?? 0));
  const month = MONTHS[(asOptionalNumber(most?.month) ?? 0) - 1];
  return month && related.counts.rows.length > 1 ? `Most in ${month} ${s(most.year)}.` : '';
}

const newestFirst = (rows: RawDossierRow[], column: string): RawDossierRow[] => [...rows].sort((a, b) => s(b[column]).localeCompare(s(a[column])));

/** Agencies write "None" and the like where a docket has no rule number. */
const rinOf = (row: RawDossierRow): string => s(row.rin).match(/^\d{4}-[A-Z]{2}\d{2}$/i)?.[0].toUpperCase() ?? '';

/**
 * How far a rule has come, from the first proposal and the first rule after it in the Federal
 * Register. Later documents of the same type often only correct a rule or extend a deadline.
 */
function ruleProgress({ related }: PageRecord): string {
  const datesOf = (type: string) =>
    related.documents.rows.filter((row) => s(row.document_type).toLowerCase() === type).map((row) => s(row.publication_date)).filter(Boolean).sort();
  const [proposal] = datesOf('proposed rule');
  const rule = datesOf('rule').find((date) => !proposal || date >= proposal);
  if (proposal && rule) return `The agency proposed a rule in this docket on ${dayOf(proposal)} and published a final one on ${dayOf(rule)}.`;
  if (proposal) return `The agency proposed a rule in this docket on ${dayOf(proposal)}. ${SITE_NAME} has no final rule from it.`;
  return rule ? `The agency published a rule from this docket on ${dayOf(rule)}.` : '';
}

export const DOCKET: PageSpec = {
  source: DOCKETS,
  read: (key) => readKeyedRows(DOCKETS, [key]),
  role: 'Dockets on Regulations.gov, where agencies keep the papers of a rule or another matter',
  related: {
    documents: { table: 'fr_docket_links', role: 'Federal Register documents in each docket', read: (key) => readKeyedRows(DOCUMENTS, [key]) },
    counts: { table: 'comments_index', role: 'Public comments in each docket by month', read: (key) => readKeyedRows(COMMENT_COUNTS, [key]) },
    commenters: { table: 'comments', role: 'Public comments', read: (key) => readKeyedRows(COMMENTERS, [key]) },
    open: { table: 'comment_periods', role: 'When each comment period opens and closes', read: (key) => readOpenPeriod(key) },
    rule: { table: 'federal_register_documents', role: 'Documents published under the rule number', read: async (_key, row) => (await readRuleOfNumber(rinOf(row))).documents },
    reviews: { table: 'oira_reviews', role: 'White House reviews under the rule number', read: async (_key, row) => (await readRuleOfNumber(rinOf(row))).reviews },
  },
  title: ({ key, row }) => s(row.title) || `Docket ${key}`,
  subtitle: [
    { label: 'Number', value: (row) => `Docket ${s(row.docket_id)}` },
    { label: 'Agency', value: 'agency_code' },
  ],
  summary: (record) => {
    const { row, related } = record;
    const count = commentsOf(record);
    const [open] = related.open.rows;
    return [
      ruleProgress(record) || (s(row.docket_type) === 'Rulemaking'
        ? 'An agency keeps the papers of one rule in this docket on Regulations.gov.'
        : 'An agency keeps the papers of one matter, such as a petition or a notice, in this docket on Regulations.gov.'),
      open ? `You can comment on it until ${dayOf(open.closes)}.` : '',
      related.counts.coverage.state === 'failed' ? '' : count > 0 ? `${SITE_NAME} has ${countOf(count, 'public comment')} on it.` : `${SITE_NAME} has no public comments on it.`,
    ].filter(Boolean).join(' ');
  },
  passage: ({ row }) =>
    s(row.abstract) && s(row.abstract) !== s(row.title)
      ? { id: 'docket-abstract', title: 'What it is about', credit: 'The agency wrote this summary.', text: asRawString(row.abstract) }
      : undefined,
  factsHeading: 'Docket facts',
  facts: [
    { label: 'Docket number', value: 'docket_id', url: (row) => docketUrl(s(row.docket_id)) },
    { label: 'Agency', value: 'agency_code', page: (row) => (s(row.agency_code) ? linkTo('federal-agency', `regulations.gov:${s(row.agency_code)}`) : undefined) },
    { label: 'Type', value: (row) => ({ Rulemaking: 'Making a rule', Nonrulemaking: 'Another matter' })[s(row.docket_type)] ?? s(row.docket_type) },
    // "none" stops the page from guessing a link: every other rule number opens its rule.
    { label: 'Rule number (RIN)', value: rinOf, page: (row, related) => (related?.rule?.rows.length || related?.reviews?.rows.length ? linkTo('federal-rule', rinOf(row)) : { kind: 'none' }) },
    { label: 'Docket entry edited', value: 'modify_date', as: 'date' },
  ],
  stats: (record) => {
    const count = commentsOf(record);
    return count > 0
      ? [
          {
            label: 'Public comments',
            value: count.toLocaleString('en-US'),
            numericValue: count,
            targetSectionId: record.related.commenters.rows.length > 0 ? 'docket-commenters' : undefined,
            plainNote: `Many can come from one campaign. ${busiestMonth(record)}`.trim(),
            stafferNote: 'comments_index.row_count added up by docket_id.',
          },
        ]
      : [];
  },
  links: ({ key, related }) => [{ label: related.open.rows.length > 0 ? 'Comment on Regulations.gov' : 'See it on Regulations.gov', url: docketUrl(key) }],
  tables: [
    {
      id: 'docket-documents',
      title: 'Published in the Federal Register',
      subtitle: 'Rules, proposals and notices that name this docket, newest first.',
      rows: 'documents',
      arrange: (documents) => newestFirst(documents, 'publication_date'),
      fields: [
        {
          key: 'title',
          label: 'Document',
          value: 'title',
          page: (row) =>
            /^(?:proposed )?rule$/i.test(s(row.document_type)) ? rulePageLink(s(row.document_number), s(row.publication_date), truncateText(s(row.title), 100)) : undefined,
          url: (row) => `https://www.federalregister.gov/d/${encodeURIComponent(s(row.document_number))}`,
        },
        { key: 'type', label: 'Type', value: 'document_type' },
        { key: 'date', label: 'Published', value: 'publication_date', as: 'date', mono: true },
      ],
    },
    {
      id: 'docket-commenters',
      title: 'Organizations that commented',
      subtitle: 'Each opens its comment on Regulations.gov.',
      rows: 'commenters',
      scopeNote: ({ related }) =>
        `Names of people are left out, and so are names that do not show that they are an organization’s.${related.commenters.rows.length >= MOST_COMMENTERS ? ` Only ${MOST_COMMENTERS} are listed here.` : ''}`,
      fields: [
        { key: 'name', label: 'Organization', value: 'organization', url: (row) => `https://www.regulations.gov/comment/${encodeURIComponent(s(row.comment_id))}` },
        { key: 'date', label: 'Posted', value: 'posted_date', as: 'date', mono: true },
      ],
    },
  ],
  list: { order: 'Most public comments first', sortBy: 'comments', without: ['abstract'], detail: [{ label: 'Number', value: 'docket_id' }, { label: 'Comments', value: (row) => (asOptionalNumber(row.comments) ? countOf(asOptionalNumber(row.comments) ?? 0, 'comment') : '') }] },
};
