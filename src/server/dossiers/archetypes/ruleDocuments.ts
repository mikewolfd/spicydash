/** Rules as they were published in the Federal Register, by document number and by rule number (RIN). */
import { findDocketNumbers } from '../../../data/docketNumbers.ts';
import type { RuleActionCardDateItem } from '../../../types/entities.ts';
import type { RecordPassage } from '../../../types/entities.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import {
  asString as s,
  formatIsoDate,
  formatUtcShortDate,
  sanitizeExternalUrl,
  truncateText,
} from '../../../utils/civicPrimitives.ts';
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
const MAX_LATER_CFR_ROWS = 40;
const MAX_PHASED_DATES = 6;

const MONTHS: Readonly<Record<string, string>> = {
  january: '01', jan: '01',
  february: '02', feb: '02',
  march: '03', mar: '03',
  april: '04', apr: '04',
  may: '05',
  june: '06', jun: '06',
  july: '07', jul: '07',
  august: '08', aug: '08',
  september: '09', sep: '09', sept: '09',
  october: '10', oct: '10',
  november: '11', nov: '11',
  december: '12', dec: '12',
};

const DATE_TOKEN = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\\.?\\s+\\d{1,2},\\s+\\d{4}';

export type RuleActionKind =
  | 'repeal'
  | 'rescission'
  | 'withdrawal'
  | 'stay'
  | 'delay'
  | 'extension'
  | 'correction'
  | 'ifr';

const ACTION_LABELS: Readonly<Record<RuleActionKind, string>> = {
  repeal: 'Repeal',
  rescission: 'Rescission',
  withdrawal: 'Withdrawal',
  stay: 'Stay or vacatur notice',
  delay: 'Effective-date delay',
  extension: 'Compliance / comment extension',
  correction: 'Correction',
  ifr: 'Interim final rule',
};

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

/** "89 FR 78207" (or "89 FR 78207–78210" when endPage differs). Empty when volume or start page is absent. */
export function formatFrCitation(volume: unknown, startPage: unknown, endPage?: unknown): string {
  const vol = s(volume).trim();
  const start = s(startPage).trim();
  if (!/^\d+$/.test(vol) || !/^\d+$/.test(start)) return '';
  const end = s(endPage).trim();
  return /^\d+$/.test(end) && Number(end) > Number(start)
    ? `${vol} FR ${start}–${end}`
    : `${vol} FR ${start}`;
}

/** Extracts Regulations.gov docket IDs from both `docket_ids` and `regulations_dot_gov_info`. */
export function extractRegulationsDocketIds(dockets: readonly string[], info: unknown): string[] {
  const found = new Set<string>();
  for (const id of dockets.flatMap(findDocketNumbers)) {
    found.add(id.toUpperCase());
  }
  const addFromObject = (obj: Record<string, unknown>) => {
    for (const key of ['docket_id', 'docketId', 'regulations_dot_gov_docket_id']) {
      const value = s(obj[key]).trim();
      for (const id of findDocketNumbers(value)) found.add(id.toUpperCase());
    }
    const docId = s(obj.document_id ?? obj.documentId).trim().toUpperCase();
    const docMatch = docId.match(/^([A-Z0-9]+(?:-[A-Z0-9]+){2,})-\d+$/);
    if (docMatch) found.add(docMatch[1]);
  };
  if (info && typeof info === 'object' && !Array.isArray(info)) {
    addFromObject(info as Record<string, unknown>);
  } else if (typeof info === 'string' && info.trim()) {
    try {
      const parsed: unknown = JSON.parse(info);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        addFromObject(parsed as Record<string, unknown>);
      }
    } catch {
      // Expected: fallback regex handles plain-text docket mentions inside malformed JSON.
      for (const id of findDocketNumbers(info)) found.add(id.toUpperCase());
    }
  }
  return [...found];
}

function parseMonthDayYear(raw: string): string {
  const match = raw.match(/([A-Za-z]+)\.?\s+(\d{1,2}),\s+(\d{4})/);
  if (!match) return '';
  const month = MONTHS[match[1].toLowerCase()];
  if (!month) return '';
  return `${match[3]}-${month}-${match[2].padStart(2, '0')}`;
}

/** Extracts an explicit comment deadline stated in Federal Register abstract text. */
export function extractCommentCloseFromText(text: string): string {
  const clean = text.replace(/\s+/g, ' ');
  const patterns = [
    new RegExp(`comments?(?:\\s+must\\s+be|\\s+should\\s+be|\\s+are)?\\s+(?:received|submitted|due|postmarked)(?:\\s+no\\s+later\\s+than|\\s+on\\s+or\\s+before|\\s+by)?\\s+(${DATE_TOKEN})`, 'i'),
    new RegExp(`comment\\s+period\\s+(?:closes?|ends?)(?:\\s+on)?\\s+(${DATE_TOKEN})`, 'i'),
    new RegExp(`extended\\s+(?:until|through|to)\\s+(${DATE_TOKEN})`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = clean.match(pattern);
    if (match?.[1]) {
      const iso = parseMonthDayYear(match[1]);
      if (iso) return iso;
    }
  }
  return '';
}

/** Extracts agency docket/file codes such as CMS-1833-F, CMS-5546-P, or CMS-4208-F. */
export function extractRuleFileCode(title: string, abstract: string, dockets: readonly string[]): string {
  for (const text of [dockets.join(' '), title, abstract]) {
    const match = text.match(/\b([A-Z]{2,5}-\d{3,5}-[A-Z0-9]{1,4})\b/);
    if (match) return match[1].toUpperCase();
  }
  return '';
}

/** Extracts explicit effective, applicability, compliance, phase-in, or extension dates from source text. */
export function extractPhasedComplianceDates(abstract: string, effective: string): RuleActionCardDateItem[] {
  const items: RuleActionCardDateItem[] = [];
  const seen = new Set<string>();
  const add = (label: string, date: string, note?: string) => {
    const key = `${label.toLowerCase()}|${date}`;
    if (!date || seen.has(key) || items.length >= MAX_PHASED_DATES) return;
    seen.add(key);
    items.push({ label, date, ...(note ? { note } : {}) });
  };
  if (effective) add('Effective date', effective);
  const clean = abstract.replace(/\s+/g, ' ');
  const specs: readonly [RegExp, string][] = [
    [new RegExp(`applicability\\s+date(?:\\s+is|\\s+of|\\s*:)?\\s+(${DATE_TOKEN})`, 'gi'), 'Applicability date'],
    [new RegExp(`compliance\\s+(?:date|deadline)(?:\\s+(?:is|of|extended\\s+(?:to|until)|delayed\\s+until|for[^.,;]{0,40}))?\\s*[:\\s]\\s*(${DATE_TOKEN})`, 'gi'), 'Compliance date'],
    [new RegExp(`phase[- ]?in(?:\\s+begins|\\s+date|\\s+starts|\\s+by|\\s+on)?\\s+(${DATE_TOKEN})`, 'gi'), 'Phase-in date'],
    [new RegExp(`implementation\\s+date(?:\\s+is|\\s+of|\\s*:)?\\s+(${DATE_TOKEN})`, 'gi'), 'Implementation date'],
    [new RegExp(`delayed\\s+(?:until|to)\\s+(${DATE_TOKEN})`, 'gi'), 'Delayed until'],
    [new RegExp(`extended\\s+(?:until|through|to)\\s+(${DATE_TOKEN})`, 'gi'), 'Extended until'],
  ];
  for (const [pattern, label] of specs) {
    for (const match of clean.matchAll(pattern)) {
      const iso = parseMonthDayYear(match[1]);
      if (iso) add(label, iso);
    }
  }
  return items;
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
    'volume', 'start_page', 'end_page', 'correction_of', 'corrections', 'disposition_notes', 'regulations_dot_gov_info',
  ],
  keysOf: (row) => {
    const number = s(row.document_number).trim();
    return readRuleKind(row.type) && hasRulePage(number, formatIsoDate(row.publication_date)) ? [number] : [];
  },
  shape: {
    columns: [
      'number', 'type', 'date', 'title', 'abstract', 'action', 'effective', 'commentsClose',
      'url', 'rins', 'dockets', 'cfr', 'cfrPages', 'agency',
      'frCitation', 'correctionOf', 'corrections', 'dispositionNotes', 'regsDockets',
    ],
    of: (row) => {
      const dockets = readTextList(row.docket_ids);
      return {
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
        dockets,
        cfr: cfrPartsOf(row),
        // The build knows which parts have a page here (see publish/lookupJoins.ts).
        cfrPages: readTextList(row.known_parts),
        agency: leadAgencyOf(agenciesOf(row))?.name ?? '',
        frCitation: formatFrCitation(row.volume, row.start_page, row.end_page),
        correctionOf: s(row.correction_of).trim(),
        corrections: readTextList(row.corrections),
        dispositionNotes: truncateText(stripDossierHtml(s(row.disposition_notes)), 400),
        regsDockets: extractRegulationsDocketIds(dockets, row.regulations_dot_gov_info),
      };
    },
  },
  rowsPerFile: SOURCE_ROWS_PER_FILE,
};

/** Every document under a rule number, newest first as in the source. */
export const RULE_HISTORY: LookupTable = {
  table: TABLE,
  keyColumn: 'regulation_id_numbers',
  columns: ['regulation_id_numbers', 'document_number', 'type', 'publication_date', 'title', 'action', 'agencies', 'volume', 'start_page'],
  keysOf: (row) => readTextList(row.regulation_id_numbers),
  shape: {
    columns: ['number', 'type', 'date', 'title', 'action', 'agency', 'frCitation'],
    of: (row) => ({
      number: s(row.document_number).trim(),
      type: s(row.type).trim(),
      date: formatIsoDate(row.publication_date),
      title: truncateText(s(row.title), TITLE_LENGTH),
      action: truncateText(s(row.action), 100),
      agency: leadAgencyOf(agenciesOf(row))?.name ?? '',
      frCitation: formatFrCitation(row.volume, row.start_page),
    }),
  },
  rowsPerFile: SOURCE_ROWS_PER_FILE,
  mostRowsPerKey: SHARED_NUMBER_DOCUMENTS,
  onlyFromLookup: true,
};

/** Reuses the existing published CFR-part index (`cfrPart.ts`) to surface cross-RIN later actions. */
export const CFR_PART_HISTORY_READ: LookupTable = {
  table: 'federal_register_cfr_references',
  keyColumn: 'part',
  columns: ['key', 'number', 'date', 'name', 'kind'],
  onlyFromLookup: true,
};

export interface RuleHistoryItem {
  number: string;
  kind: RuleKind | null;
  date: string;
  title: string;
  action: string;
  agency: string;
  frCitation?: string;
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
  correctionOf?: string;
  corrections?: string[];
  dispositionNotes?: string;
  regsDockets?: string[];
}

const readItem = (row: RawDossierRow): RuleHistoryItem => ({
  number: s(row.number),
  kind: readRuleKind(row.type),
  date: s(row.date),
  title: s(row.title),
  action: s(row.action).replace(/\.$/, '') || s(row.type),
  agency: s(row.agency),
  ...(s(row.frCitation) ? { frCitation: s(row.frCitation) } : {}),
});

export function readRuleDocument(rows: RawDossierRow[], number: string): RuleDocument | undefined {
  const row = rows.find((r) => s(r.number).toUpperCase() === number.toUpperCase());
  const item = row && readItem(row);
  if (!row || !item?.kind) return undefined;
  const dockets = readTextList(row.dockets);
  const regsDockets = readTextList(row.regsDockets);
  return {
    ...item,
    kind: item.kind,
    abstract: s(row.abstract),
    effective: s(row.effective),
    commentsClose: s(row.commentsClose),
    url: sanitizeExternalUrl(s(row.url)) ?? '',
    rins: readTextList(row.rins),
    dockets,
    cfr: readTextList(row.cfr),
    cfrPages: readTextList(row.cfrPages),
    ...(s(row.correctionOf) ? { correctionOf: s(row.correctionOf) } : {}),
    corrections: readTextList(row.corrections),
    ...(s(row.dispositionNotes) ? { dispositionNotes: s(row.dispositionNotes) } : {}),
    regsDockets: regsDockets.length > 0 ? regsDockets : extractRegulationsDocketIds(dockets, undefined),
  };
}

/** Undefined when the number stands for many unrelated rules. */
export function readRuleHistory(rows: RawDossierRow[]): RuleHistoryItem[] | undefined {
  if (rows.length >= SHARED_NUMBER_DOCUMENTS) return undefined;
  return rows.map(readItem).sort((a, b) => b.date.localeCompare(a.date));
}

export function classifyRuleAction(item: Pick<RuleHistoryItem, 'action' | 'title'>): RuleActionKind | null {
  const text = `${item.action} ${item.title}`.toLowerCase();
  if (/\brepeal(?:s|ed|ing)?\b/.test(text)) return 'repeal';
  if (/\brescind(?:s|ed|ing)?\b|\brescission\b/.test(text)) return 'rescission';
  if (/\bwithdraw(?:s|n|ing|al)?\b/.test(text)) return 'withdrawal';
  if (/\bvacat(?:e|ed|es|ing|ur)\b|\bstay(?:ed|s|ing)?\b/.test(text)) return 'stay';
  if (/\bdelay(?:s|ed|ing)?\b|\bpostpon(?:e|ed|es|ing)\b/.test(text)) return 'delay';
  if (/\binterim final\b/.test(text)) return 'ifr';
  if (/\b(?:extension|extend(?:s|ed|ing)?|reopen(?:s|ed|ing)?)\b/.test(text)) return 'extension';
  if (/\bcorrect(?:ion|ing|ed|s)?\b/.test(text)) return 'correction';
  return null;
}

export function ruleActionLabel(kind: RuleActionKind): string {
  return ACTION_LABELS[kind];
}

function isCorrectionNotice(document: RuleDocument): boolean {
  return Boolean(document.correctionOf) || /\bcorrect(?:ion|ing)\b/i.test(`${document.action} ${document.title}`);
}

/**
 * Resolves a rule's comment close date safely:
 * - Guards correction notices (e.g., CIRCIA 2024-12084) so a referenced NPRM publication date
 *   (Apr 4, 2024) is never shown as the comment close date (Jul 3, 2024).
 * - Populates missing IFR close dates (e.g., CMS 2025-21792) from text or open docket metadata.
 */
export function resolveCommentCloseDate(
  document: RuleDocument,
  history: readonly RuleHistoryItem[] = [],
  openDocket?: OpenDocket
): string {
  const raw = document.commentsClose;
  const fromText = extractCommentCloseFromText(`${document.title}. ${document.abstract}`);
  if (!isCorrectionNotice(document)) {
    return raw || fromText || openDocket?.closes || '';
  }
  const priorProposals = history.filter(
    (item) => item.number !== document.number && item.kind === 'proposed' && item.date && item.date <= document.date
  );
  const priorDates = new Set(priorProposals.map((item) => item.date));
  const referencedPublishMatch = document.abstract.match(new RegExp(`published(?:\\s+in\\s+the\\s+Federal\\s+Register)?(?:\\s+on)?\\s+(${DATE_TOKEN})`, 'i'));
  if (referencedPublishMatch?.[1]) {
    const refIso = parseMonthDayYear(referencedPublishMatch[1]);
    if (refIso) priorDates.add(refIso);
  }
  if (fromText && !priorDates.has(fromText)) return fromText;
  if (openDocket?.closes && !priorDates.has(openDocket.closes)) return openDocket.closes;
  if (raw && !priorDates.has(raw) && raw > document.date) return raw;
  return raw && !priorDates.has(raw) ? raw : '';
}

/** The docket where this document takes comments. A rule can have closed while another in its docket is open. */
export function openDocketOfDocument(dockets: OpenDocket[], document: RuleDocument, today: string): OpenDocket | undefined {
  const closeDate = resolveCommentCloseDate(document);
  if (!closeDate || closeDate < today) return undefined;
  const named = new Set([
    ...document.dockets.flatMap((text) => text.toUpperCase().match(/[A-Z0-9_]+(?:-[A-Z0-9_]+)+/g) ?? []),
    ...(document.regsDockets ?? []).map((id) => id.toUpperCase()),
  ]);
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

export function summarizeRuleDocument(
  document: RuleDocument,
  today: string,
  history: readonly RuleHistoryItem[] = [],
  openDocket?: OpenDocket
): string {
  const { agency, date, effective, frCitation } = document;
  const commentsClose = resolveCommentCloseDate(document, history, openDocket);
  const kind = describeKind(document);
  const from = agency ? ` from the ${agency.replace(/^the\s+/i, '')}` : '';
  const cite = frCitation ? ` (${frCitation})` : '';
  const comments = !commentsClose
    ? ''
    : commentsClose >= today
      ? `You can comment on it until ${formatUtcShortDate(commentsClose)}.`
      : `Public comments closed on ${formatUtcShortDate(commentsClose)}.`;
  return [
    `This is ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}${from}, published on ${formatUtcShortDate(date)}${cite}.`.replace(/,,/g, ','),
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
      subtitle: 'Proposals, final rules, and notices that agencies published under the same rule number (RIN), newest first.',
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
          ...(item.frCitation ? { cellSubtext: { date: item.frCitation } } : {}),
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

export interface LaterCfrAction {
  number: string;
  date: string;
  title: string;
  kindLabel: string;
  sameRin: boolean;
  part: string;
  frCitation?: string;
  actionKind: RuleActionKind | null;
}

/** Finds published rules/notices on the same CFR part after the anchor document, across different RINs. */
export function findLaterCfrActions(
  current: RuleDocument | undefined,
  history: readonly RuleHistoryItem[],
  cfrRows: readonly RawDossierRow[]
): LaterCfrAction[] {
  const anchorDate = current?.date || [...history].map((h) => h.date).filter(Boolean).sort()[0] || '';
  if (!anchorDate) return [];
  const sameRinNumbers = new Set(history.map((h) => h.number.toUpperCase()));
  if (current) sameRinNumbers.add(current.number.toUpperCase());
  const byNumber = new Map<string, LaterCfrAction>();

  for (const row of cfrRows) {
    const num = s(row.number).trim();
    const date = formatIsoDate(row.date);
    if (!num || !date || date <= anchorDate || (current && num.toUpperCase() === current.number.toUpperCase())) continue;
    if (byNumber.has(num.toUpperCase())) continue;
    const title = s(row.name).trim() || 'Title not reported';
    const rawKind = s(row.kind).trim();
    const actionKind = classifyRuleAction({ title, action: rawKind });
    const partKey = s(row.key).trim();
    const partLabel = partKey.match(/^(\d+)-cfr-(.+)$/i);
    byNumber.set(num.toUpperCase(), {
      number: num,
      date,
      title,
      kindLabel: actionKind ? ruleActionLabel(actionKind) : rawKind === 'Rule' ? 'Final rule' : rawKind === 'Proposed Rule' ? 'Proposed rule' : rawKind || 'Notice',
      sameRin: sameRinNumbers.has(num.toUpperCase()),
      part: partLabel ? `${partLabel[1]} CFR Part ${partLabel[2].toUpperCase()}` : partKey,
      actionKind,
    });
  }

  for (const item of history) {
    if (!item.date || item.date <= anchorDate || (current && item.number.toUpperCase() === current.number.toUpperCase())) continue;
    const existing = byNumber.get(item.number.toUpperCase());
    if (existing) {
      if (item.frCitation && !existing.frCitation) existing.frCitation = item.frCitation;
      continue;
    }
    const actionKind = classifyRuleAction(item);
    byNumber.set(item.number.toUpperCase(), {
      number: item.number,
      date: item.date,
      title: item.title || 'Title not reported',
      kindLabel: actionKind ? ruleActionLabel(actionKind) : item.action,
      sameRin: true,
      part: current?.cfr[0] ?? 'Same RIN',
      ...(item.frCitation ? { frCitation: item.frCitation } : {}),
      actionKind,
    });
  }

  return [...byNumber.values()]
    .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number))
    .slice(0, MAX_LATER_CFR_ROWS);
}

/** Cross-RIN chain-of-custody table showing later actions on the same CFR part. */
export function buildLaterCfrActionsTable(actions: readonly LaterCfrAction[]): DataTableSection[] {
  if (actions.length === 0) return [];
  return [
    {
      id: 'rule-later-cfr-actions',
      title: 'Later actions on this CFR part',
      subtitle:
        'Published rules and notices affecting the same CFR part after this document — including actions filed under a different RIN. Verify current binding text in eCFR.',
      sourceTable: 'federal_register_cfr_references',
      coverage: { state: 'complete', count: actions.length },
      totalMatches: actions.length,
      scopeNote: 'Historical Federal Register references; check eCFR and court dockets for current binding status.',
      columns: [
        { key: 'date', label: 'Published', mono: true },
        { key: 'title', label: 'Title' },
        { key: 'relation', label: 'Action' },
        { key: 'scope', label: 'RIN match' },
      ],
      rows: actions.map((item) => {
        const page = rulePageLink(item.number, item.date, item.title);
        return {
          id: `later-cfr-${item.number}`,
          cells: {
            date: item.date,
            title: item.title,
            relation: item.kindLabel,
            scope: item.sameRin ? 'Same RIN' : 'Different RIN',
          },
          cellSubtext: {
            date: [item.number, item.frCitation].filter(Boolean).join(' · '),
            ...(item.part ? { scope: item.part } : {}),
          },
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
