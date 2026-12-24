/** Rules as they were published in the Federal Register, by document number and by rule number (RIN). */
import type { RecordPassage } from '../../../types/entities.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { asString as s, formatIsoDate, formatUtcShortDate, sanitizeExternalUrl, truncateText } from '../../../utils/civicPrimitives.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import type { OpenDocket } from '../../openCommentPeriods.ts';
import { leadAgencyOf, parseRegisterAgency, readRuleKind, readTextList, type RuleKind } from '../../topicRules.ts';
import { readPassage } from '../definedRecords/passages.ts';
import { stripDossierHtml, type RawDossierRow } from '../dossierHelpers.ts';

const TABLE = 'federal_register_documents';
/** Rules from this day on have a page of their own. Earlier ones would take some 100 MB more. */
const FIRST_DAY = '2021-01-01';
const DOCUMENT_NUMBER = /^(?:[A-Z]\d-)?\d{4}-\d{1,5}$/i;
const ABSTRACT_LENGTH = 1500;
const TITLE_LENGTH = 300;
/**
 * Agencies use some rule numbers for every rule of a kind: one stands for 23,000 airworthiness directives.
 * A number with this many documents does not name one rule, so pages do not treat it as one.
 */
const SHARED_NUMBER_DOCUMENTS = 60;
/** The table has a million rows, most of them notices, so these are rows of the source and not of a file. */
const SOURCE_ROWS_PER_FILE = 1000;

/** Whether a published rule has a page. Links and the build both ask this, so no link leads nowhere. */
export function hasRulePage(documentNumber: string, publishedOn: string): boolean {
  return publishedOn >= FIRST_DAY && DOCUMENT_NUMBER.test(documentNumber);
}

const agenciesOf = (row: RawDossierRow) => readTextList(row.agencies).flatMap(parseRegisterAgency);

/** "49 CFR Part 232", the part of the federal rule book that a rule changes. */
export function cfrPartsOf(row: RawDossierRow): string[] {
  const parts = readTextList(row.cfr_references).flatMap((raw) => {
    try {
      const { title, part } = JSON.parse(raw) as Record<string, unknown>;
      return s(title) && s(part) ? [`${s(title)} CFR Part ${s(part)}`] : [];
    } catch {
      // Expected: a reference that is not in the usual form cannot be named.
      return [];
    }
  });
  return [...new Set(parts)];
}

const SYMBOLS: Readonly<Record<string, string>> = {
  deg: '°', sect: '§', reg: '®', supreg: '®', trade: '™', mu: 'µ', micro: 'µ', ge: '≥', le: '≤',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', atilde: 'ã', ccedil: 'ç',
  agrave: 'à', egrave: 'è', auml: 'ä', euml: 'ë', iuml: 'ï', ouml: 'ö', uuml: 'ü', ocirc: 'ô', ecirc: 'ê',
};

/** The Register's plain text writes "é" as "[eacute]". */
const readSymbols = (text: string): string => text.replace(/\[([a-z]+)\]/g, (whole, name: string) => SYMBOLS[name] ?? whole);

export const RULE_DOCUMENTS: LookupTable = {
  table: TABLE,
  keyColumn: 'document_number',
  columns: [
    'document_number', 'type', 'publication_date', 'title', 'abstract', 'action', 'effective_on', 'comments_close_on',
    'html_url', 'regulation_id_numbers', 'docket_ids', 'cfr_references', 'agencies',
  ],
  keysOf: (row) => {
    const number = s(row.document_number).trim();
    return readRuleKind(row.type) && hasRulePage(number, formatIsoDate(row.publication_date)) ? [number] : [];
  },
  shape: {
    columns: ['number', 'type', 'date', 'title', 'abstract', 'action', 'effective', 'commentsClose', 'url', 'rins', 'dockets', 'cfr', 'cfrPages', 'agency'],
    of: (row) => ({
      number: s(row.document_number).trim(),
      type: s(row.type).trim(),
      date: formatIsoDate(row.publication_date),
      title: s(row.title).trim(),
      abstract: truncateText(readSymbols(stripDossierHtml(s(row.abstract))), ABSTRACT_LENGTH),
      action: s(row.action).trim(),
      effective: formatIsoDate(row.effective_on),
      commentsClose: formatIsoDate(row.comments_close_on),
      url: s(row.html_url),
      rins: readTextList(row.regulation_id_numbers),
      dockets: readTextList(row.docket_ids),
      cfr: cfrPartsOf(row),
      // The build knows which parts have a page (see publish/lookupJoins.ts).
      cfrPages: readTextList(row.known_parts),
      agency: leadAgencyOf(agenciesOf(row))?.name ?? '',
    }),
  },
  rowsPerFile: SOURCE_ROWS_PER_FILE,
};

/** Every document under a rule number, newest first as in the source. */
export const RULE_HISTORY: LookupTable = {
  table: TABLE,
  keyColumn: 'regulation_id_numbers',
  columns: ['regulation_id_numbers', 'document_number', 'type', 'publication_date', 'title', 'action', 'agencies'],
  keysOf: (row) => readTextList(row.regulation_id_numbers),
  shape: {
    columns: ['number', 'type', 'date', 'title', 'action', 'agency'],
    of: (row) => ({
      number: s(row.document_number).trim(),
      type: s(row.type).trim(),
      date: formatIsoDate(row.publication_date),
      title: truncateText(s(row.title), TITLE_LENGTH),
      action: truncateText(s(row.action), 100),
      agency: leadAgencyOf(agenciesOf(row))?.name ?? '',
    }),
  },
  rowsPerFile: SOURCE_ROWS_PER_FILE,
  mostRowsPerKey: SHARED_NUMBER_DOCUMENTS,
  onlyFromLookup: true,
};

export interface RuleHistoryItem {
  number: string;
  kind: RuleKind | null;
  date: string;
  title: string;
  action: string;
  agency: string;
}

export interface RuleDocument extends RuleHistoryItem {
  kind: RuleKind;
  abstract: string;
  effective: string;
  commentsClose: string;
  url: string;
  rins: string[];
  dockets: string[];
  cfr: string[];
  /** The parts among them that have a page here, by key. */
  cfrPages: string[];
}

const readItem = (row: RawDossierRow): RuleHistoryItem => ({
  number: s(row.number),
  kind: readRuleKind(row.type),
  date: s(row.date),
  title: s(row.title),
  action: s(row.action).replace(/\.$/, '') || s(row.type),
  agency: s(row.agency),
});

export function readRuleDocument(rows: RawDossierRow[], number: string): RuleDocument | undefined {
  const row = rows.find((r) => s(r.number).toUpperCase() === number.toUpperCase());
  const item = row && readItem(row);
  if (!row || !item?.kind) return undefined;
  return {
    ...item,
    kind: item.kind,
    abstract: s(row.abstract),
    effective: s(row.effective),
    commentsClose: s(row.commentsClose),
    url: sanitizeExternalUrl(s(row.url)) ?? '',
    rins: readTextList(row.rins),
    dockets: readTextList(row.dockets),
    cfr: readTextList(row.cfr),
    cfrPages: readTextList(row.cfrPages),
  };
}

/** Undefined when the number stands for many unrelated rules. */
export function readRuleHistory(rows: RawDossierRow[]): RuleHistoryItem[] | undefined {
  if (rows.length >= SHARED_NUMBER_DOCUMENTS) return undefined;
  return rows.map(readItem).sort((a, b) => b.date.localeCompare(a.date));
}

/** The docket where this document takes comments. A rule can have closed while another in its docket is open. */
export function openDocketOfDocument(dockets: OpenDocket[], document: RuleDocument, today: string): OpenDocket | undefined {
  if (document.commentsClose < today) return undefined;
  // The Register writes "Docket No. FAA-2026-4008".
  const named = new Set(document.dockets.flatMap((text) => text.toUpperCase().match(/[A-Z0-9_]+(?:-[A-Z0-9_]+)+/g) ?? []));
  return dockets.find((docket) => named.has(docket.id));
}

/** Tells a correction or a longer comment period from the rule itself, which the document type does not. */
function describeKind({ kind, action }: RuleDocument): string {
  const text = action.toLowerCase();
  const rule = kind === 'proposed' ? 'proposed rule' : 'final rule';
  if (/withdraw/.test(text)) return `notice that withdraws a ${rule}`;
  if (/correct/.test(text)) return `correction to a ${rule}`;
  if (kind === 'proposed') {
    if (/(?:extension|extend|reopen)/.test(text)) return 'notice that gives more time to comment on a proposed rule';
    return /advanced? notice/.test(text) ? 'early notice of a rule that the agency may propose' : rule;
  }
  if (/delay|postpone/.test(text)) return 'notice that delays a final rule';
  if (/interim/.test(text)) return 'interim final rule, which can take effect before public comments are weighed,';
  if (/direct final/.test(text)) return 'direct final rule, which takes effect unless someone objects,';
  return /temporary/.test(text) ? 'temporary final rule' : rule;
}

export function summarizeRuleDocument(document: RuleDocument, today: string): string {
  const { agency, date, effective, commentsClose } = document;
  const kind = describeKind(document);
  const from = agency ? ` from the ${agency.replace(/^the\s+/i, '')}` : '';
  const comments = !commentsClose
    ? ''
    : commentsClose >= today
      ? `You can comment on it until ${formatUtcShortDate(commentsClose)}.`
      : `Public comments closed on ${formatUtcShortDate(commentsClose)}.`;
  return [
    `This is ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}${from}, published on ${formatUtcShortDate(date)}.`.replace(/,,/g, ','),
    effective ? `Its effective date is ${formatUtcShortDate(effective)}.` : '',
    comments,
  ].filter(Boolean).join(' ');
}

/** What the agency says the document does, from the document itself. */
export function readDocumentPassage({ abstract, url }: RuleDocument): RecordPassage | undefined {
  const text = readPassage(abstract);
  if (text.paragraphs.length === 0) return undefined;
  return {
    id: 'rule-abstract',
    title: 'What the agency says it does',
    credit: 'This is the agency’s own summary, as published in the Federal Register.',
    ...text,
    ...(url ? { more: { label: 'Read the rest in the Federal Register', url } } : {}),
  };
}

/** Opens our page of a rule. Undefined when there is none, as for older rules. */
export function rulePageLink(documentNumber: string, publishedOn: string, title: string): CivicDestination | undefined {
  return hasRulePage(documentNumber, publishedOn)
    ? { kind: 'archetype', archetype: 'federal-rule', key: documentNumber, label: `Open rule: ${truncateText(title, 100)}` }
    : undefined;
}

/** The steps of one rule, such as its proposal, extra comment time and final text. */
export function buildRuleHistoryTable(history: RuleHistoryItem[], current?: RuleDocument): DataTableSection[] {
  const others = history.filter((item) => item.number !== current?.number);
  if (others.length === 0) return [];
  return [
    {
      id: 'rule-documents',
      title: current ? 'Other documents on this rule' : 'Published in the Federal Register',
      subtitle: 'Proposals, final rules and notices that agencies published under the same rule number (RIN), newest first.',
      sourceTable: TABLE,
      coverage: { state: 'complete', count: others.length },
      totalMatches: others.length,
      columns: [
        { key: 'date', label: 'Published', mono: true },
        { key: 'title', label: 'Title' },
        { key: 'action', label: 'Type' },
      ],
      rows: others.map((item, i) => {
        const page = item.kind ? rulePageLink(item.number, item.date, item.title) : undefined;
        return {
          id: `document-${item.number}-${i}`,
          cells: { date: item.date, title: item.title || 'Title not reported', action: item.action },
          ...(page
            ? { cellDestinations: { title: page } }
            : {
                cellHrefs: {
                  title: {
                    url: `https://www.federalregister.gov/d/${encodeURIComponent(item.number)}`,
                    label: `Read “${truncateText(item.title, 60)}” in the Federal Register`,
                    external: true,
                  },
                },
              }),
        };
      }),
    },
  ];
}
