/**
 * The SEC's public lists of its court cases, its own proceedings and its trading suspensions. The
 * lists have names, dates and links only, so nothing here says how a case ended.
 */
import type { DataTableColumn } from '../types/visualizations.ts';
import { asString as s, formatIsoDate } from '../utils/civicPrimitives.ts';
import { NOT_REPORTED } from './reportedText.ts';

export const SEC_ENFORCEMENT_TABLE = 'sec_enforcement_actions';

export const SEC_ENFORCEMENT_COLUMNS = [
  'kind',
  'release_number',
  'file_number',
  'release_date',
  'respondents',
  'release_url',
  'related_documents_json',
];

/** The SEC's three lists, by the value of `kind`, as readers see them. */
export const SEC_ACTION_KINDS = {
  litigation_release: 'Court case',
  administrative_proceeding: 'SEC proceeding',
  trading_suspension: 'Trading suspension',
} as const;

export type SecActionKind = keyof typeof SEC_ACTION_KINDS;

/** Said wherever names from these lists are shown. */
export const SEC_NAMING_NOTE =
  'Being named is not proof of wrongdoing, and the SEC’s lists do not say how a case ended. Two people or companies can share a name.';

export interface SecAction {
  id: string;
  kind: SecActionKind;
  /** ISO date of the release. */
  date: string;
  /** Everyone the SEC names, as it writes them. "et al." stands for others it leaves out. */
  named: string;
  release: string;
  fileNumber: string;
  url: string;
  /** The first document listed beside the release, which is most often the SEC's complaint. */
  document?: { label: string; url: string };
}

/** Lists of suspensions often put the end of a company's name before the label, as in "Inc.  Order". */
function describeDocument(label: string): string {
  if (/complaint/i.test(label)) return 'SEC complaint';
  if (/\border\b/i.test(label)) return 'Order';
  return label || 'Related document';
}

function firstDocument(json: unknown): SecAction['document'] {
  const [first] = JSON.parse(s(json) || '[]') as { label: string; url: string }[];
  return first && { label: describeDocument(first.label.trim()), url: first.url };
}

/** Newest first. */
export const readSecActions = (rows: readonly Record<string, unknown>[]): SecAction[] =>
  rows.map(readSecAction).sort((a, b) => b.date.localeCompare(a.date) || b.release.localeCompare(a.release));

function readSecAction(row: Record<string, unknown>): SecAction {
  const url = s(row.release_url);
  return {
    id: url,
    kind: s(row.kind) as SecActionKind,
    date: formatIsoDate(row.release_date),
    named: s(row.respondents),
    release: s(row.release_number),
    fileNumber: s(row.file_number),
    url,
    document: firstDocument(row.related_documents_json),
  };
}

/** The columns of `describeSecAction`. */
export const SEC_ACTION_TABLE_COLUMNS: DataTableColumn[] = [
  { key: 'date', label: 'Date', mono: true },
  { key: 'named', label: 'Who the SEC names' },
  { key: 'kind', label: 'Kind' },
  { key: 'release', label: 'SEC release', mono: true },
  { key: 'document', label: 'Document' },
];

/** The cells and links that the dashboard and a company's page show in the same words. */
export function describeSecAction(action: SecAction) {
  const { document } = action;
  return {
    cells: {
      date: action.date || NOT_REPORTED,
      named: action.named,
      kind: SEC_ACTION_KINDS[action.kind],
      release: action.release || 'Open the release',
      document: document?.label ?? 'None listed',
    },
    cellHrefs: {
      release: { url: action.url, label: 'Open the release at the SEC', external: true },
      ...(document ? { document: { url: document.url, label: 'Open the document at the SEC', external: true } } : {}),
    },
  };
}

const FORM = String.raw`(?:inc|incorporated|corp|corporation|co|company|ltd|limited|l\.?l\.?c|l\.?l\.?p|l\.?p|plc|n\.?a|n\.?v|s\.?a|a\.?g)\b\.?`;
const ENDS_IN_FORM = new RegExp(`[\\s,]${FORM}$`, 'i');
const NAME_ENDING = `(?:${FORM}|jr\\b|sr\\b|ii\\b|iii\\b|iv\\b|cpa\\b|esq\\b|m\\.?d\\b|p\\.?[ac]\\b)`;
/** A comma that separates two names, and not a name from "Inc." or "Jr.". */
const COMMA = new RegExp(`\\s*;\\s*(?:and\\s*)?|,\\s*(?:and\\b\\s*|and(?=[A-Z]))?(?!\\s*${NAME_ENDING})`, 'i');
/** "Acme Inc. and ..." and "Jane R. Doe and ..." are two names. "Bed Bath and Beyond Inc." is one. */
const AND = new RegExp(`(?<=[\\s,]${FORM}|\\b[A-Z]\\. \\S+) and `, 'i');
/** Some suspensions list companies without commas: "Acme Corp. Next Fuel, Inc.". */
const NO_COMMA = new RegExp(`(?<=\\b(?:Inc|Corp|Ltd)\\.) (?=[A-Z])(?!${NAME_ENDING})`);
const OTHER_NAME = /\s*\(?\b(?:[adfnk]\/[nkb]\/a|formerly(?: known as| d\/b\/a)?|now known as)\b:?\s*/i;

/**
 * The companies among the names of one release. It would rather miss a company than name the
 * wrong one, so a name counts only if it ends in a legal form, such as "Inc." or "LLC".
 */
export function companiesNamed(respondents: string): string[] {
  const found = new Set<string>();
  for (const withOtherNames of respondents.replace(/,?\s*\bet al\b\.?/gi, '').split(OTHER_NAME)) {
    const plain = withOtherNames.replace(/\([^)]*\)|[()]/g, ' ').replace(/\s+/g, ' ').trim();
    let start = '';
    for (const part of plain.split(COMMA)) {
      const piece = part.trim();
      // One word alone is the start of a name with a comma, as in "Cadaret, Grant & Co., Inc.".
      if (piece && !piece.includes(' ')) {
        start += `${piece}, `;
        continue;
      }
      for (const names of `${start}${piece}`.split(AND)) {
        for (const name of names.split(NO_COMMA)) if (ENDS_IN_FORM.test(name.trim())) found.add(name.trim());
      }
      start = '';
    }
  }
  return [...found];
}
