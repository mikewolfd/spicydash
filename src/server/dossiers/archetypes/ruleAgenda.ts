import type { CoverageState } from '../../../types/coverage.ts';
import type { RecordPassage } from '../../../types/entities.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { asRawString, asString as s, sanitizeExternalUrl } from '../../../utils/civicPrimitives.ts';
import type { FiledTable, LookupTable } from '../../core/lookupFiles.ts';
import {
  buildRuleHistoryTable,
  readDocumentPassage,
  type RuleDocument,
  type RuleHistoryItem,
} from './ruleDocuments.ts';
import { readPassage } from '../definedRecords/passages.ts';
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
  columns: ['report_id', 'title', 'published_date', 'url', 'major_rule_rins', 'major_rule_fr_citations'],
  keysOf: (row) => (Array.isArray(row.major_rule_rins) ? row.major_rule_rins.map((rin) => s(rin)) : []),
};

export interface RuleBackground {
  agenda: { rows: RawDossierRow[]; coverage: CoverageState };
  gaoReports: { rows: RawDossierRow[]; coverage: CoverageState };
  /** The published document that the page is about, when it is opened by a document number. */
  document?: RuleDocument;
  /** What was published under the rule number, newest first. */
  history?: RuleHistoryItem[];
  /** The agency uses the number for many separate rules, so nothing under it is about one rule. */
  isSharedNumber?: boolean;
}

/** The government publishes its rule agenda each spring and fall: "202404" is spring 2024. */
export function agendaEditionLabel(edition: string): string {
  const match = edition.match(/^(\d{4})(\d{2})$/);
  if (!match) return '';
  return `${Number(match[2]) < 8 ? 'spring' : 'fall'} ${match[1]}`;
}

/** What the agency says the rule does, in its own words, from the newest agenda that describes it. */
function readAgendaPassage(rows: RawDossierRow[], rin: string): RecordPassage | undefined {
  const [newest] = rows
    .filter((r) => s(r.rin).toUpperCase() === rin && stripDossierHtml(s(r.abstract)))
    .sort((a, b) => s(b.agenda_edition).localeCompare(s(a.agenda_edition)));
  if (!newest) return undefined;
  const edition = agendaEditionLabel(s(newest.agenda_edition));
  return {
    id: 'rule-abstract',
    title: 'What the agency says it does',
    credit: `This is the agency’s own description, from the government’s ${edition ? `${edition} ` : ''}agenda of planned rules. The published rule may differ.`,
    ...readPassage(asRawString(newest.abstract)),
  };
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
        'Under the Congressional Review Act (5 U.S.C. § 801), Congress generally has 60 session or legislative days after receipt and Federal Register publication to consider a joint resolution of disapproval. This site shows the verified GAO report date only and does not estimate session-day deadlines.',
      sourceTable: 'gao_reports',
      coverage: { state: 'complete', count: reports.length },
      columns: [
        { key: 'date', label: 'Published', mono: true },
        { key: 'report', label: 'Report' },
      ],
      rows: reports.map((r) => {
        const url = sanitizeExternalUrl(s(r.url));
        const frCites = Array.isArray(r.major_rule_fr_citations)
          ? r.major_rule_fr_citations.map((c) => s(c)).filter(Boolean).join(', ')
          : '';
        return {
          id: `gao-${s(r.report_id)}`,
          cells: {
            date: dossierIsoDay(r.published_date) || 'Not reported',
            report: s(r.title) || s(r.report_id).toUpperCase(),
          },
          ...(frCites ? { cellSubtext: { report: `FR citation: ${frCites}` } } : {}),
          cellHrefs: url ? { report: { url, label: 'Read the report on gao.gov', external: true } } : undefined,
        };
      }),
    },
  ];
}

export function buildRuleBackground(
  rin: string,
  background: RuleBackground | undefined
): { passage?: RecordPassage; first: DataTableSection[]; last: DataTableSection[] } {
  if (!background) return { first: [], last: [] };
  const { document, history = [] } = background;
  return {
    passage: (document && readDocumentPassage(document)) ?? readAgendaPassage(background.agenda.rows, rin),
    first: buildRuleHistoryTable(history, document),
    last: buildMajorRuleTable(background.gaoReports.rows, rin),
  };
}
