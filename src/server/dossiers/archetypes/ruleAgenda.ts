import type { CoverageState } from '../../../types/coverage.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { asString as s, sanitizeExternalUrl, truncateText } from '../../../utils/civicPrimitives.ts';
import type { FiledTable, LookupTable } from '../../core/lookupFiles.ts';
import {
  buildDocumentAbstractTable,
  buildRuleHistoryTable,
  type RuleDocument,
  type RuleHistoryItem,
} from './ruleDocuments.ts';
import { dossierIsoDay, stripDossierHtml, type RawDossierRow } from '../dossierHelpers.ts';

/** The agenda lists each rule once per edition, so a rule has at most a few dozen rows of 240,000. */
export const RULE_AGENDA: LookupTable = {
  table: 'unified_agenda',
  keyColumn: 'rin',
  columns: ['rin', 'abstract', 'agenda_edition'],
};

/** GAO reports by the major rules that they are about. Most reports are about none. */
export const MAJOR_RULE_REPORTS: FiledTable = {
  table: 'gao_reports',
  keyColumn: 'rin',
  columns: ['report_id', 'title', 'published_date', 'url', 'major_rule_rins'],
  keysOf: (row) => (Array.isArray(row.major_rule_rins) ? row.major_rule_rins.map((rin) => s(rin)) : []),
};

const ABSTRACT_LENGTH = 1500;

export interface RuleBackground {
  agenda: { rows: RawDossierRow[]; coverage: CoverageState };
  gaoReports: { rows: RawDossierRow[]; coverage: CoverageState };
  /** The published document that the page is about, when it is opened by a document number. */
  document?: RuleDocument;
  /** What was published under the rule number, newest first. */
  history?: RuleHistoryItem[];
}

/** The government publishes its rule agenda each spring and fall: "202404" is spring 2024. */
export function agendaEditionLabel(edition: string): string {
  const match = edition.match(/^(\d{4})(\d{2})$/);
  if (!match) return '';
  return `${Number(match[2]) < 8 ? 'spring' : 'fall'} ${match[1]}`;
}

/** What the agency says the rule does, in its own words, from the newest agenda that describes it. */
function buildAbstractTable(rows: RawDossierRow[], rin: string): DataTableSection[] {
  const [newest] = rows
    .filter((r) => s(r.rin).toUpperCase() === rin && stripDossierHtml(s(r.abstract)))
    .sort((a, b) => s(b.agenda_edition).localeCompare(s(a.agenda_edition)));
  if (!newest) return [];
  const edition = agendaEditionLabel(s(newest.agenda_edition));
  return [
    {
      id: 'rule-abstract',
      title: 'What the agency says it does',
      subtitle: `The agency’s own description, from the government’s ${edition ? `${edition} ` : ''}agenda of planned rules. The published rule may differ.`,
      sourceTable: 'unified_agenda',
      coverage: { state: 'complete', count: 1 },
      columns: [{ key: 'text', label: 'Description', fullWidth: true }],
      rows: [{ id: 'abstract-1', cells: { text: truncateText(stripDossierHtml(s(newest.abstract)), ABSTRACT_LENGTH) } }],
    },
  ];
}

function buildMajorRuleTable(rows: RawDossierRow[], rin: string): DataTableSection[] {
  const reports = rows
    .filter((r) => Array.isArray(r.major_rule_rins) && r.major_rule_rins.some((x) => s(x).toUpperCase() === rin))
    .sort((a, b) => dossierIsoDay(b.published_date).localeCompare(dossierIsoDay(a.published_date)));
  if (reports.length === 0) return [];
  return [
    {
      id: 'rule-gao-reports',
      title: 'GAO’s report to Congress on this rule',
      subtitle:
        'The Government Accountability Office (GAO) must report to Congress on every major rule, usually one worth $100 million or more a year. The report covers the steps the agency followed, not whether the rule is good.',
      sourceTable: 'gao_reports',
      coverage: { state: 'complete', count: reports.length },
      columns: [
        { key: 'date', label: 'Published', mono: true },
        { key: 'report', label: 'Report' },
      ],
      rows: reports.map((r) => {
        const url = sanitizeExternalUrl(s(r.url));
        return {
          id: `gao-${s(r.report_id)}`,
          cells: {
            date: dossierIsoDay(r.published_date) || 'Not reported',
            report: s(r.title) || s(r.report_id).toUpperCase(),
          },
          cellHrefs: url ? { report: { url, label: 'Read the report on gao.gov', external: true } } : undefined,
        };
      }),
    },
  ];
}

export function buildRuleBackgroundTables(
  rin: string,
  background: RuleBackground | undefined
): { first: DataTableSection[]; last: DataTableSection[] } {
  if (!background) return { first: [], last: [] };
  const { document, history = [] } = background;
  const published = document ? buildDocumentAbstractTable(document) : [];
  return {
    first: [
      ...(published.length > 0 ? published : buildAbstractTable(background.agenda.rows, rin)),
      ...buildRuleHistoryTable(history, document),
    ],
    last: buildMajorRuleTable(background.gaoReports.rows, rin),
  };
}
