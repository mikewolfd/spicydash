/**
 * The words on a live result card. The search service answers with the text it searched, which is
 * made for matching: the title, then a line of fields, then lines of joined-up codes. This keeps
 * what a reader can use.
 */
import { billWithCongress, formatIsoDate } from './civicPrimitives.ts';
import { humanizeSourceSlug, stripInternalIndexArtifacts, stripSearchMarkup } from './searchDisplayHygiene.ts';
import { normalizeSearchText } from './searchMatching.ts';

const MAX_CHARS = 160;
/** A shorter text is a whole field, not a part cut out of a long one. */
const CUT_OUT_CHARS = 100;

/** IDs that only the source tables use, such as "person:215077ee6a05d9d2", "S000148" or "fjc_nos_441". */
const INTERNAL_ID_RE =
  /^(?:urn:\S+|[a-z_]+:[0-9a-f]{12,}|(?=\S*\d)[0-9a-f]{16,}|[A-Z]\d{6}|\d{6,}|(?=\S*\d)[a-z0-9]+(?:_[a-z0-9]+)+|\w+=\S.*|.*;\s*\w+=\S.*)$/;
const BILL_KEY_RE = /^\d{2,3}-(?:hr|s|hjres|sjres|hconres|sconres|hres|sres)-\d+$/;
const DOCKET_RE = /^(?:[A-Z]+-)?\d+(?:-\d+)*[A-Z]?$/;

/** A line of codes for matching, such as "116s151 116105" or "VA 195040". */
const isCodeLine = (line: string): boolean =>
  // The answer can end inside a code, before its first digit: "fjc_idb_".
  /^[a-z]+(?:_[a-z]*)+$/.test(line) ||
  (/\d/.test(line) && line.split(/\s+/).every((word) => /\d/.test(word) || /^[A-Z]{2}$/.test(word) || word.startsWith('urn')));

/** The names in a field stored as a JSON list, or null for any other text. */
function readList(piece: string): string[] | null {
  if (!/^\["/.test(piece)) return null;
  return [...piece.matchAll(/"((?:[^"\\]|\\.)*)"?/g)].map(([, item]) => unescapeJson(item).trim()).filter(Boolean);
}

function unescapeJson(text: string): string {
  try {
    return String(JSON.parse(`"${text}"`));
  } catch {
    // Expected: the text can be cut off inside an escape, and reads well enough as it is.
    return text;
  }
}

const LOBBYING_JSON_RE = /"(?:description|general_issue_code(?:_display)?)":\s*"/;

/** What a part of a stored JSON list says: its descriptions, or else its issue names. */
function readJsonPart(text: string): string {
  const valuesOf = (field: string) =>
    [...text.matchAll(new RegExp(`"?${field}":\\s*"((?:[^"\\\\]|\\\\.)*)`, 'g'))].map(([, value]) => unescapeJson(value).trim());
  // The part can begin inside a description, which may contain escaped quotes.
  const rawTail = /^((?:[^"\\]|\\.)+)"[,}]/.exec(text)?.[1];
  const unescapedTail = rawTail ? unescapeJson(rawTail).trim() : '';
  const tail = unescapedTail.length >= 20 ? unescapedTail : '';
  const descriptions = [...(tail ? [`… ${tail}`] : []), ...valuesOf('description')].filter(Boolean);
  return [...new Set(descriptions.length ? descriptions : valuesOf('general_issue_code_display'))].join(' · ');
}

/** Lines without the title and the codes, joined back as separate fields. */
function readableLines(raw: string, title: string): string {
  const lines = raw
    .split('\n')
    .map((line) => stripSearchMarkup(line).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const [first = ''] = lines;
  const lowerTitle = title.toLowerCase();
  const lowerFirst = first.toLowerCase();
  const isTitle = lowerFirst !== '' && (lowerTitle.endsWith(lowerFirst) || lowerTitle.startsWith(lowerFirst));
  return lines.filter((line, i) => (i === 0 ? !isTitle : !isCodeLine(line))).join(' · ');
}

/** The fields of a text that say something the title and the fields before them do not. */
function newFields(text: string, title: string): string[] {
  const said = new Set(normalizeSearchText(title).split(' '));
  const pieces = text.split(' · ').map((piece) => piece.trim()).filter(Boolean);
  return pieces.flatMap((piece) => {
    if (INTERNAL_ID_RE.test(piece)) return [];
    // An ID in small letters, before the same ID as it is printed.
    if (piece !== piece.toUpperCase() && pieces.includes(piece.toUpperCase())) return [];
    const list = readList(piece);
    const cleaned = list ? '' : stripInternalIndexArtifacts(piece);
    if (!list && !cleaned) return [];
    const humanized = list
      ? list.join(', ')
      : BILL_KEY_RE.test(cleaned)
        ? billWithCongress(cleaned)
        : /^[a-z]+(?:_[a-z]+)+$/.test(cleaned)
          ? humanizeSourceSlug(cleaned).replace(/^([A-Z][a-z]+)( [A-Z][a-z]+)+$/, (full) => full.toLowerCase())
          : humanizeSourceSlug(cleaned);
    if (!humanized) return [];
    const words = normalizeSearchText(humanized).split(' ').filter(Boolean);
    if (words.length === 0 || words.every((word) => said.has(word))) return [];
    words.forEach((word) => said.add(word));
    return [humanized];
  });
}

const cap = (text: string): string => (text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS - 3).trimEnd()}…` : text);

/** The line under a live result's title. */
export function liveCardSubtitle(raw: string, title: string, label: string, dateText: string): string {
  const trimmedDate = dateText.trim();
  const date = /^\d{4}(?:-\d{2})?$/.test(trimmedDate) ? trimmedDate : formatIsoDate(trimmedDate, trimmedDate);
  const flat = raw.replace(/\s+/g, ' ').trim();
  const jsonText = LOBBYING_JSON_RE.test(flat) ? readJsonPart(flat) : '';
  let text: string;
  if (jsonText) {
    text = stripInternalIndexArtifacts(jsonText);
  } else {
    text = newFields(readableLines(raw, title), title).join(' · ');
    // A part cut out of a long text can begin inside a word.
    if (text && raw.length > CUT_OUT_CHARS && /^[a-z]/.test(raw) && raw.startsWith(text.slice(0, 20))) {
      const remainder = text.replace(/^\S+\s+/, '').trim();
      text = remainder ? `… ${remainder}` : '';
    }
  }
  const capped = cap(text.replace(/^[a-z]/, (letter) => letter.toUpperCase()));
  if (capped && date && !capped.includes(date)) return `${date} · ${capped}`;
  return capped || date || label;
}

/**
 * FCC filings have a number for a title. This names the docket instead, which says what the filing
 * is about, and keeps the number in the line under it.
 */
export function fccFilingText(raw: string, number: string): { title: string; text: string } {
  const pieces = readableLines(raw, number).split(' · ').map((piece) => piece.trim()).filter(Boolean);
  const lists = pieces.map(readList);
  const dockets = lists.find((list) => list?.length && list.every((item) => DOCKET_RE.test(item))) ?? [];
  const isComment = pieces.at(-1) === 'COMMENT';
  const rest = pieces.filter((piece, i) => lists[i] !== dockets && !/^[A-Z][A-Z /-]+$/.test(piece));
  const kind = isComment ? 'Comment to the FCC' : 'FCC filing';
  const more = dockets.length > 1 ? ` and ${dockets.length - 1} more` : '';
  return {
    title: dockets.length ? `${kind} on docket ${dockets[0]}${more}` : `${kind} ${number}`,
    text: [...rest, ...(dockets.length ? [`Filing ${number}`] : [])].join(' · '),
  };
}
