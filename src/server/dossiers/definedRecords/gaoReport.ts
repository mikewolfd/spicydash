import type { LookupTable } from '../../core/lookupFiles.ts';
import { asOptionalNumber, asString as s, formatIsoDate, truncateText } from '../../../utils/civicPrimitives.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { readTextList } from '../../topicRules.ts';
import { linkTo, stripDossierHtml, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows } from '../keyedReads.ts';
import { dayOf } from './buildDefinedRecord.ts';
import type { PageSpec } from './pageSpec.ts';

const ABSTRACT_LENGTH = 1500;
const PLAIN_COLUMNS = ['report_id', 'title', 'report_type', 'url', 'report_number', 'page_count', 'recommendation_count'];

const REPORTS: LookupTable = {
  table: 'gao_reports',
  keyColumn: 'report_id',
  columns: [...PLAIN_COLUMNS, 'published_date', 'abstract', 'agencies', 'topics', 'major_rule_rins'],
  shape: {
    columns: [...PLAIN_COLUMNS, 'date', 'abstract', 'agencies', 'topics', 'rins'],
    of: (row) => ({
      ...Object.fromEntries(PLAIN_COLUMNS.map((column) => [column, row[column]])),
      date: formatIsoDate(row.published_date),
      abstract: truncateText(stripDossierHtml(s(row.abstract)), ABSTRACT_LENGTH),
      agencies: readTextList(row.agencies),
      topics: readTextList(row.topics),
      rins: readTextList(row.major_rule_rins),
    }),
  },
};

const RECOMMENDATIONS: LookupTable = {
  table: 'gao_recommendations',
  keyColumn: 'report_id',
  columns: ['report_id', 'recommendation_number', 'recommendation_kind', 'agency', 'recommendation', 'comments', 'status', 'priority', 'listed_open'],
};

export const GAO_LOOKUPS = [REPORTS, RECOMMENDATIONS];

/** The source also keeps recommendations that GAO has since taken off its open list. */
const openAdvice = (rows: RawDossierRow[]): RawDossierRow[] =>
  rows
    .filter((row) => row.listed_open === true)
    .sort((a, b) => (asOptionalNumber(a.recommendation_number) ?? 0) - (asOptionalNumber(b.recommendation_number) ?? 0));

const STATUS_WORDS: Record<string, string> = { 'open--partially addressed': 'Open, partly addressed' };

const namesOf = (row: RawDossierRow, column: string, kind: string, archetype: 'federal-agency' | 'atlas-concept' | 'federal-rule') =>
  readTextList(row[column]).map((name) => ({ kind, name, archetype }));

/** "gao-26-107738" is GAO-26-107738. The oldest numbers have no letters. */
const numberOf = (row: RawDossierRow): string => (s(row.report_number) || s(row.report_id)).toUpperCase();

export const GAO_REPORT: PageSpec = {
  source: REPORTS,
  read: (key) => readKeyedRows(REPORTS, [key]),
  role: 'Reports and testimony by the Government Accountability Office',
  related: {
    advice: {
      table: 'gao_recommendations',
      role: 'Recommendations that GAO still lists as open',
      read: async (key) => {
        const read = await readKeyedRows(RECOMMENDATIONS, [key]);
        return { ...read, rows: openAdvice(read.rows) };
      },
    },
  },
  title: ({ row }) => s(row.title) || `GAO report ${numberOf(row)}`,
  subtitle: [
    { label: 'Number', value: numberOf },
    { label: 'Published', value: 'date', as: 'date' },
  ],
  summary: ({ row, related }) => {
    const kind = /testimony/i.test(s(row.report_type)) ? 'testimony to Congress' : 'report';
    const published = dayOf(row.date);
    const start = `The Government Accountability Office, which audits the government for Congress, published this ${kind}${published ? ` on ${published}` : ''}.`;
    if (related.advice.coverage.state === 'failed' || related.advice.coverage.state === 'not_loaded') return start;
    const open = related.advice.rows.length;
    return `${start} ${open > 0 ? `It still lists ${countOf(open, 'open recommendation')} from it.` : 'It lists no open recommendations from it.'}`;
  },
  factsHeading: 'Report facts',
  facts: [
    { label: 'Report number', value: numberOf, url: (row) => s(row.url) || undefined },
    { label: 'Type', value: 'report_type' },
    { label: 'Published', value: 'date', as: 'date' },
    { label: 'Pages', value: 'page_count', as: 'count' },
  ],
  links: ({ row }) => (s(row.url) ? [{ label: 'Read the full report on GAO.gov', url: s(row.url) }] : []),
  tables: [
    {
      id: 'gao-report-abstract',
      title: 'What the report says',
      subtitle: 'GAO’s own summary. A long one is cut short here.',
      rows: ({ row }) => (s(row.abstract) ? [row] : []),
      fields: [{ key: 'text', label: 'Summary', value: 'abstract', fullWidth: true }],
    },
    {
      id: 'gao-report-recommendations',
      title: 'Open recommendations',
      subtitle: 'What GAO told agencies or Congress to do, and has not yet marked as done.',
      rows: 'advice',
      scopeNote: () => 'Recommendations that GAO has closed are not in this data.',
      fields: [
        { key: 'agency', label: 'For', value: (row) => s(row.agency) || (s(row.recommendation_kind) === 'matter' ? 'Congress' : ''), page: (row) => (s(row.agency) ? linkTo('federal-agency', s(row.agency)) : undefined) },
        { key: 'recommendation', label: 'Recommendation', value: 'recommendation', fullWidth: true },
        {
          key: 'status',
          label: 'Status',
          value: (row) => STATUS_WORDS[s(row.status).toLowerCase()] ?? s(row.status),
          note: (row) => (row.priority === true ? 'GAO calls this a priority' : ''),
        },
        { key: 'progress', label: 'Progress so far', value: (row) => truncateText(stripDossierHtml(s(row.comments)), 600), fullWidth: true },
      ],
    },
    {
      id: 'gao-report-scope',
      title: 'Agencies, subjects and rules it covers',
      subtitle: 'As GAO labels the report.',
      rows: ({ row }) => [
        ...namesOf(row, 'agencies', 'Agency', 'federal-agency'),
        ...namesOf(row, 'topics', 'Subject', 'atlas-concept'),
        ...namesOf(row, 'rins', 'Major rule', 'federal-rule'),
      ],
      fields: [
        { key: 'name', label: 'Name', value: 'name', page: (row) => linkTo(row.archetype as 'federal-agency', s(row.name)) },
        { key: 'kind', label: 'Type', value: 'kind' },
      ],
    },
  ],
};
