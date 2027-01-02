/**
 * Structured parser for U.S. Code OLRC section text. Turns flat or concatenated XML text into a
 * 6-level statutory hierarchy with explicit heading detection and inline footnote markers.
 */

export type StatutoryToken =
  | { kind: 'text'; value: string }
  | { kind: 'footnote'; marker: string };

export interface StatutoryNode {
  id: string;
  marker?: string;
  /** 0 = (a) subsection, 1 = (1) paragraph, 2 = (A) subparagraph, 3 = (i) clause, 4 = (I) subclause, 5 = (aa) item. */
  level: 0 | 1 | 2 | 3 | 4 | 5;
  heading?: string;
  body?: StatutoryToken[];
  /** True when this node is a bare heading line whose text applies to the following lines at the same level. */
  isHeadingOnly?: boolean;
}

export interface ParsedStatute {
  nodes: StatutoryNode[];
  outline: { id: string; marker: string; label: string }[];
  footnotes: string[];
  wordCount: number;
}

/** Statutes shorter than this threshold render completely without collapsing on desktop or mobile. */
export const FULL_STATUTE_WORD_THRESHOLD = 500;

const LOWER_ROMAN = new Set([
  'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv',
]);
const UPPER_ROMAN = new Set([
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV',
]);
const AMBIGUOUS_LOWER_ROMAN = new Set(['i', 'v', 'x']);
const AMBIGUOUS_UPPER_ROMAN = new Set(['I', 'V', 'X']);
const SURNAME_PREFIX_RE = /(?:^|\s)(?:Mc|Mac|De|La|Le|Du|Di|Van|St)$/;
const MARKER_LINE_RE = /^\(([a-z]{1,2}|[A-Z]{1,2}|\d{1,3}|[ivxlcdm]{1,5}|[IVXLCDM]{1,5})\)(?:\s+(.*))?$/;
const STATUTORY_ABBREV_END_RE = /\b(?:etc|e\.g|i\.e|U\.S\.C|U\.S|Pub|Stat|No|Sec|Jr|Sr|Inc|vs)\.$/;
const SENTENCE_END_PUNCT_RE = /[;:—–,]$/;
const SENTENCE_BODY_START_RE = /^(?:[a-z$0-9“"‘']|The term\b|Such term\b|Except as\b|For purposes of\b|In the case of\b|Subject to\b|Nothing in\b|Notwithstanding\b|There is\b|There are\b|There shall\b|No person\b|Any person\b|Whenever\b|It shall\b|If\b|Where\b|Upon\b|With respect to\b|Under\b)/;

/**
 * Splits glued marker boundaries such as `shall—(1)` and `etc.(A)` while preserving inline
 * statutory citations (`paragraph (1)`, `subsection (c)(1)`, `section 6051(a)`).
 */
export function splitStatutoryBoundaries(raw: string): string[] {
  const normalized = raw
    .replace(/\r\n?/g, '\n')
    // Split before a statutory marker glued to preceding prose/punctuation, while keeping
    // compound citations (`(c)(1)`) and section citations (`6051(a)`, `1395f(b)`, `1395ww(d)(5)`, `199A(b)`) intact.
    .replace(
      /(?<=[a-z.,;:—–”’])(?<!\d[a-zA-Z])(?<!\d[a-zA-Z]{2})(?=\((?:[a-z]{1,2}|[A-Z]{1,2}|\d{1,3}|[ivxlcdm]{1,5}|[IVXLCDM]{1,5})\)(?:\s|[A-Z]))/g,
      '\n'
    );
  return normalized
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Splits a single marker line where OLRC XML joined a heading directly to body text with no space,
 * e.g. `(i) In generalIf—` -> heading `"In general"`, body `"If—"`.
 */
export function splitHeadingAndBody(afterMarker: string): { heading?: string; body?: string } {
  const text = afterMarker.trim();
  if (!text) return {};

  const joinRe = /([a-z”’])([A-Z][a-z]+(?:[\s—–,.;:]|$))/g;
  for (const match of text.matchAll(joinRe)) {
    const idx = match.index;
    if (idx === undefined) continue;
    const before = text.slice(0, idx + 1);
    const tail = text.slice(idx + 1);
    if (SURNAME_PREFIX_RE.test(before)) continue;
    if (before.length <= 140 && /^[A-Z]/.test(before) && !SENTENCE_END_PUNCT_RE.test(before)) {
      if (!/[.!?]$/.test(before) || STATUTORY_ABBREV_END_RE.test(before)) {
        return { heading: before.trim(), body: tail.trim() };
      }
    }
  }

  if (isStatutoryHeading(text)) {
    return { heading: text };
  }
  return { body: text };
}

/** True only for real statutory captions, never for chapeau clauses or short body sentences. */
export function isStatutoryHeading(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 140) return false;
  if (!/^[A-Z]/.test(trimmed)) return false;
  if (SENTENCE_END_PUNCT_RE.test(trimmed)) return false;
  if (/[.!?]$/.test(trimmed) && !STATUTORY_ABBREV_END_RE.test(trimmed)) return false;
  if (SENTENCE_BODY_START_RE.test(trimmed)) return false;
  // Headings name a concept rather than stating an operative command with finite verbs.
  if (/\b(?:shall|must|may not|is hereby|are hereby|means,)\b/i.test(trimmed)) return false;
  return true;
}

const OLRC_FOOTNOTE_RE =
  /(?<=\)|[A-Za-z”’])\s+([1-9])(?=\s+(?:has|have|had|is|are|was|were|shall|may|must|will|can|could|should|would|does|do|did|in|of|to|for|with|by|at|on|or|and|as|from|that|which|who|be|not|no|after|before|under|within|pursuant)\b|[.,;:])/g;
const REF_BEFORE_FOOTNOTE_RE =
  /(?:paragraph|subparagraph|subsection|section|clause|subclause|item|Act|Code|title|chapter)\s+(?:\([0-9A-Za-z]+\)|\d+[A-Za-z]?)\s*$/i;

/**
 * Extracts orphan OLRC inline footnote numerals (e.g. `violation of paragraph (1) 1 has occurred`)
 * without touching legitimate numbers (`section 1`, `1 year`, `$1`, `paragraph (1) of`).
 */
export function tokenizeInlineFootnotes(
  text: string,
  seenFootnotes: Set<string>
): StatutoryToken[] {
  const tokens: StatutoryToken[] = [];
  let cursor = 0;
  for (const match of text.matchAll(OLRC_FOOTNOTE_RE)) {
    const start = match.index;
    if (start === undefined) continue;
    const prefix = text.slice(0, start);
    // Require a preceding parenthetical citation or statutory noun reference to avoid numeric prose false positives.
    const precededByParenRef = /\([0-9A-Za-z]+\)$/.test(prefix);
    const precededByNamedRef = REF_BEFORE_FOOTNOTE_RE.test(prefix);
    if (!precededByParenRef && !precededByNamedRef) continue;
    const marker = match[1];
    const spaceOffset = match[0].indexOf(marker);
    const markerStart = start + spaceOffset;
    if (markerStart > cursor) {
      tokens.push({ kind: 'text', value: text.slice(cursor, markerStart).replace(/\s+$/, '') });
    }
    tokens.push({ kind: 'footnote', marker });
    seenFootnotes.add(marker);
    cursor = markerStart + marker.length;
  }
  if (cursor < text.length) {
    tokens.push({ kind: 'text', value: text.slice(cursor) });
  }
  return tokens.length > 0 ? tokens : [{ kind: 'text', value: text }];
}

function classifyMarkerLevel(
  marker: string,
  currentLevel: 0 | 1 | 2 | 3 | 4 | 5 | null,
  lastTopLetter: string | null,
  sawLowerRoman: boolean,
  sawUpperRoman: boolean
): 0 | 1 | 2 | 3 | 4 | 5 {
  if (/^\d+$/.test(marker)) return 1;
  if (LOWER_ROMAN.has(marker)) {
    if (marker.length > 1) return 3;
    if (AMBIGUOUS_LOWER_ROMAN.has(marker)) {
      const nextTop = lastTopLetter ? String.fromCharCode(lastTopLetter.charCodeAt(0) + 1) : '';
      if (marker === nextTop && currentLevel !== null && currentLevel <= 1 && !sawLowerRoman) {
        return 0;
      }
      return currentLevel !== null && (currentLevel >= 2 || sawLowerRoman) ? 3 : 0;
    }
  }
  if (UPPER_ROMAN.has(marker)) {
    if (marker.length > 1) return 4;
    if (AMBIGUOUS_UPPER_ROMAN.has(marker)) {
      return currentLevel !== null && (currentLevel >= 3 || sawUpperRoman) ? 4 : 2;
    }
  }
  if (/^[a-z]$/.test(marker)) return 0;
  if (/^[A-Z]$/.test(marker)) return 2;
  if (/^[a-z]{2}$/.test(marker)) return 5;
  return currentLevel ?? 0;
}

/** Parses OLRC statutory text into a structured, indented list with outline and footnote markers. */
export function parseStatutoryText(raw: string): ParsedStatute {
  const lines = splitStatutoryBoundaries(raw);
  const nodes: StatutoryNode[] = [];
  const outline: ParsedStatute['outline'] = [];
  const seenFootnotes = new Set<string>();
  const seenIds = new Set<string>();

  let currentLevel: 0 | 1 | 2 | 3 | 4 | 5 | null = null;
  let lastTopLetter: string | null = null;
  let sawLowerRoman = false;
  let sawUpperRoman = false;
  const activeChain: string[] = [];

  const uniqueId = (base: string): string => {
    const clean = base.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'part';
    let candidate = `usc-${clean}`;
    let n = 2;
    while (seenIds.has(candidate)) {
      candidate = `usc-${clean}-${n}`;
      n += 1;
    }
    seenIds.add(candidate);
    return candidate;
  };

  for (const line of lines) {
    const match = line.match(MARKER_LINE_RE);
    if (!match) {
      const level = currentLevel ?? 0;
      const body = tokenizeInlineFootnotes(line, seenFootnotes);
      nodes.push({
        id: uniqueId([...activeChain, 'p'].join('-')),
        level,
        body,
      });
      continue;
    }

    const marker = match[1];
    const rest = (match[2] ?? '').trim();
    const level = classifyMarkerLevel(marker, currentLevel, lastTopLetter, sawLowerRoman, sawUpperRoman);
    if (level === 0) {
      lastTopLetter = marker;
      sawLowerRoman = false;
      sawUpperRoman = false;
    } else if (level <= 2) {
      sawLowerRoman = false;
      sawUpperRoman = false;
    } else if (level === 3) {
      sawLowerRoman = true;
      sawUpperRoman = false;
    } else if (level === 4) {
      sawUpperRoman = true;
    }
    currentLevel = level;
    activeChain.length = level;
    activeChain[level] = marker;

    const id = uniqueId(activeChain.filter(Boolean).join('-'));
    const { heading, body } = splitHeadingAndBody(rest);
    nodes.push({
      id,
      marker: `(${marker})`,
      level,
      ...(heading ? { heading } : {}),
      ...(body ? { body: tokenizeInlineFootnotes(body, seenFootnotes) } : {}),
      isHeadingOnly: Boolean(heading && !body),
    });

    if (level === 0) {
      outline.push({
        id,
        marker: `(${marker})`,
        label: heading ? `(${marker}) ${heading}` : `(${marker})`,
      });
    }
  }

  const wordCount = lines.reduce((sum, line) => sum + (line ? line.split(/\s+/).length : 0), 0);
  const footnotes = [...seenFootnotes].sort((a, b) => Number(a) - Number(b));
  return { nodes, outline, footnotes, wordCount };
}

/** Counts words inside a single statutory node for non-mid-sentence truncation. */
export function countNodeWords(node: StatutoryNode): number {
  const parts: string[] = [];
  if (node.marker) parts.push(node.marker);
  if (node.heading) parts.push(node.heading);
  if (node.body) {
    for (const token of node.body) {
      if (token.kind === 'text') parts.push(token.value);
    }
  }
  const text = parts.join(' ').trim();
  return text ? text.split(/\s+/).length : 0;
}
