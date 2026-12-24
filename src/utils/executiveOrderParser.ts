import type { ExecutiveOrderSection } from '../types/entities.ts';
import { splitExecutiveOrderAnnex } from './executiveOrderAnnex.ts';

export interface ParsedExecutiveOrderMeta {
  frCitation?: string;
  pageCount?: number;
  dispositionNotes?: string;
  eoNotes?: string;
  effectiveOn?: string;
  topics: string[];
}

export {
  extractExecutiveOrderReferences,
  splitExecutiveOrderReferences,
  type KnownAgencyLookupItem,
} from './executiveOrderReferences.ts';

/**
 * Safely parse Federal Register raw_metadata_json from executive_order_observations.
 */
export function parseExecutiveOrderMetadata(
  rawMetadataJson: unknown
): ParsedExecutiveOrderMeta {
  if (
    typeof rawMetadataJson !== 'string' ||
    !rawMetadataJson.trim().startsWith('{')
  ) {
    return { topics: [] };
  }

  try {
    const parsed = JSON.parse(rawMetadataJson) as Record<string, unknown>;
    const volume =
      typeof parsed.volume === 'number' || typeof parsed.volume === 'string'
        ? String(parsed.volume).trim()
        : '';
    const startPage =
      typeof parsed.start_page === 'number' ||
      typeof parsed.start_page === 'string'
        ? Number(parsed.start_page)
        : NaN;
    const endPage =
      typeof parsed.end_page === 'number' || typeof parsed.end_page === 'string'
        ? Number(parsed.end_page)
        : NaN;

    const frCitation =
      volume && Number.isFinite(startPage) && startPage > 0
        ? `${volume} FR ${startPage}`
        : undefined;
    const pageCount =
      Number.isFinite(startPage) &&
      Number.isFinite(endPage) &&
      endPage >= startPage
        ? endPage - startPage + 1
        : undefined;

    const dispositionNotes = cleanMetadataNote(parsed.disposition_notes);
    const eoNotes = cleanMetadataNote(parsed.executive_order_notes);
    const effectiveOn =
      typeof parsed.effective_on === 'string' && parsed.effective_on.trim()
        ? parsed.effective_on.trim().slice(0, 10)
        : undefined;

    const topics = Array.isArray(parsed.topics)
      ? parsed.topics
          .map((t) => (typeof t === 'string' ? t.trim() : ''))
          .filter(Boolean)
          .slice(0, 10)
      : [];

    return {
      frCitation,
      pageCount,
      dispositionNotes,
      eoNotes,
      effectiveOn,
      topics,
    };
  } catch {
    // Expected: ignore malformed optional EO metadata JSON and return empty topics
    return { topics: [] };
  }
}

function cleanMetadataNote(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const cleaned = v.replace(/\s+/g, ' ').trim();
  return cleaned || undefined;
}

/** Tidies spacing only. The words and punctuation are the official text and stay as published. */
function normalizeProse(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\bSection\s+(\d+)\s+\./g, 'Section $1.')
    .replace(/\bSec\.\s+(\d+)\s+\./g, 'Sec. $1.')
    .trim();
}

/**
 * Splits raw Federal Register Executive Order body_text into a clean preamble
 * and structured Section 1 / Section 2 / ... items with paragraph breaks.
 */
export function parseExecutiveOrderSections(rawBodyText: string): {
  preamble: string;
  sections: ExecutiveOrderSection[];
  wordCount: number;
  leadSummary: string;
} {
  if (!rawBodyText || !rawBodyText.trim()) {
    return { preamble: '', sections: [], wordCount: 0, leadSummary: '' };
  }

  let body = rawBodyText.replace(/\r\n/g, '\n');

  // Trim repetitive Federal Register header ("Title 3— The President / Executive Order N of Date / Title")
  const authorityIdx = body.search(
    /\b(?:By the authority vested in me as President|Section\s+1\s*\.|Sec\.\s*1\s*\.)/i
  );
  if (authorityIdx > 0 && authorityIdx < 420) {
    body = body.slice(authorityIdx);
  }

  const { order, annex } = splitExecutiveOrderAnnex(body);
  body = order;

  // Strip Federal Register signature graphic placeholders (e.g. "Trump.EPS", "Biden.EPS", "OBAMA.EPS")
  body = body.replace(
    /(?:^|\n)\s*[A-Za-z0-9_.-]+\.(?:eps|tif|tiff|png|jpg|gif)\s*(?=\n|$)/gi,
    '\n'
  );

  const cleanFull = normalizeProse(body);
  // The note that stands in for a missing annex is ours, not text of the order.
  const annexText = annex && annex.missingText !== 'all' ? annex.paragraphs : [];
  const wordCount = [cleanFull, ...annexText]
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;

  // Match "Section 1." or "Sec. 1." markers at line starts or sentence boundaries
  const sectionMarkerRe = /(?:^|\n|\s)(?:Section|Sec\.)\s+(\d+)\s*\.\s*/gi;
  const markers: {
    index: number;
    endIndex: number;
    num: string;
  }[] = [];

  let match: RegExpExecArray | null;
  while ((match = sectionMarkerRe.exec(body)) !== null) {
    const num = match[1];
    // Avoid false positives like "under section 1. of title 3" by checking that
    // section numbers generally increase (1, 2, 3...) and start cleanly
    const prevNum = markers.length > 0 ? Number(markers[markers.length - 1].num) : 0;
    const curNum = Number(num);
    if (
      (markers.length === 0 && curNum === 1) ||
      (markers.length > 0 && curNum === prevNum + 1)
    ) {
      markers.push({
        index: match.index,
        endIndex: match.index + match[0].length,
        num,
      });
    }
  }

  let preamble = '';
  const sections: ExecutiveOrderSection[] = [];

  if (markers.length === 0) {
    const paragraphs = splitParagraphs(body);
    preamble = paragraphs[0] ?? '';
    if (paragraphs.length > 1) {
      sections.push({
        number: '1',
        heading: 'Order text',
        paragraphs: paragraphs.slice(1),
      });
    }
  } else {
    preamble = normalizeProse(body.slice(0, markers[0].index));

    for (let i = 0; i < markers.length; i++) {
      const start = markers[i].endIndex;
      const end = i + 1 < markers.length ? markers[i + 1].index : body.length;
      const chunk = body.slice(start, end).trim();
      if (!chunk) continue;

      // Extract short section heading (e.g. "Purpose." or "Definitions." or "General Provisions.")
      const headingMatch = chunk.match(
        /^([A-Z][A-Za-z0-9 ,&/'()-]{1,78}?)\.\s+([\s\S]*)$/
      );
      let heading = `Section ${markers[i].num}`;
      let rest = chunk;
      if (headingMatch && headingMatch[1].split(/\s+/).length <= 10) {
        heading = headingMatch[1].replace(/\s+/g, ' ').trim();
        rest = headingMatch[2].trim();
      }

      const paragraphs = splitParagraphs(rest);
      sections.push({
        number: markers[i].num,
        heading,
        paragraphs: paragraphs.length > 0 ? paragraphs : [normalizeProse(rest)],
      });
    }
  }

  // Build a complete-sentence lead summary from Section 1 (or preamble) without mid-word truncation
  const firstPara = sections[0]?.paragraphs[0] ?? '';
  const says = findOperativeSentence(sections);
  const summarySource = says ||
    (firstPara.endsWith(':') && firstPara.length >= 60
      ? firstPara
      : sections[0]?.paragraphs.join(' ') || preamble || cleanFull);
  const leadSummary = extractCompleteSentenceSummary(summarySource, 480);

  return { preamble, sections: annex ? [...sections, annex] : sections, wordCount, leadSummary };
}

/** Many orders open with an argument. This finds the sentence that says what the order does. */
function findOperativeSentence(sections: ExecutiveOrderSection[]): string {
  const text = sections.slice(0, 3).flatMap((section) => section.paragraphs.slice(0, 6)).join(' ');
  const start = text.search(/(?<=^|[.;:]\s+)(?:This order (?:\w+ly )?(?!shall|is not|may|does not)\w+s\b|It is (?:therefore |hereby )?the policy of )/);
  return start >= 0 ? text.slice(start) : '';
}

function splitParagraphs(raw: string): string[] {
  // Split on blank lines, newlines, or explicit subsection markers like "(a) ", "(b) "
  const lines = raw
    .replace(/\r\n/g, '\n')
    .replace(/\s+(?=\([a-z]\)\s+[A-Z])/g, '\n')
    .split(/\n+/)
    .map((p) => normalizeProse(p))
    .filter((p) => p.length > 0);

  return lines;
}

export function extractCompleteSentenceSummary(
  text: string,
  maxChars = 480
): string {
  const clean = normalizeProse(text);
  if (!clean) return '';
  if (clean.length <= maxChars) return clean.endsWith(':') ? `${clean.slice(0, -1)}…` : clean;

  // Split into sentences while avoiding breaks on "U.S.C.", "Sec.", "No.", "Dr.", "v."
  const sentenceEnds: number[] = [];
  const re = /[.!?](?:\s+|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean)) !== null) {
    const before = clean.slice(Math.max(0, m.index - 8), m.index + 1);
    if (/(?:U\.S\.C\.|U\.S\.|Sec\.|No\.|St\.|Stat\.|v\.|E\.O\.)$/i.test(before)) {
      continue;
    }
    sentenceEnds.push(m.index + 1);
  }

  let best = '';
  for (const endIdx of sentenceEnds) {
    if (endIdx <= maxChars) {
      best = clean.slice(0, endIdx).trim();
    } else if (!best && endIdx <= maxChars + 140) {
      best = clean.slice(0, endIdx).trim();
      break;
    } else {
      break;
    }
  }

  if (best && best.length >= 60) return best;

  // Word-boundary fallback if the first sentence is unusually long
  const cut = clean.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
