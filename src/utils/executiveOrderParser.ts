import type {
  ExecutiveOrderDocumentContent,
  ExecutiveOrderReferenceItem,
  ExecutiveOrderSection,
} from '../types/entities.ts';

export interface ParsedExecutiveOrderMeta {
  frCitation?: string;
  pageCount?: number;
  dispositionNotes?: string;
  eoNotes?: string;
  effectiveOn?: string;
  topics: string[];
}

export interface KnownAgencyLookupItem {
  name: string;
  shortName?: string;
  resourceIri: string;
}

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
    // Ignore malformed optional EO metadata JSON and return empty topics
    return { topics: [] };
  }
}

function cleanMetadataNote(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const cleaned = v
    .replace(/\s+/g, ' ')
    .replace(/\s*—\s*/g, ': ')
    .trim();
  return cleaned || undefined;
}

function normalizeProse(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s*—\s*/g, ', ')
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

  // Trim trailing Federal Register filing boilerplate ([FR Doc. ...] / Billing code ...)
  const frTailIdx = body.search(/\[FR Doc\.|Billing code \d/i);
  if (frTailIdx > 0) {
    body = body.slice(0, frTailIdx);
  }

  // Strip Federal Register signature graphic placeholders (e.g. "Trump.EPS", "Biden.EPS", "OBAMA.EPS")
  body = body.replace(
    /(?:^|\n)\s*[A-Za-z0-9_.-]+\.(?:eps|tif|tiff|png|jpg|gif)\s*(?=\n|$)/gi,
    '\n'
  );

  const cleanFull = normalizeProse(body);
  const wordCount = cleanFull
    ? cleanFull.split(/\s+/).filter(Boolean).length
    : 0;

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
  const summarySource =
    firstPara.endsWith(':') && firstPara.length >= 60
      ? firstPara
      : sections[0]?.paragraphs.join(' ') || preamble || cleanFull;
  const leadSummary = extractCompleteSentenceSummary(summarySource, 480);

  return { preamble, sections, wordCount, leadSummary };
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
  if (clean.length <= maxChars) {
    return clean.endsWith(':') ? `${clean.slice(0, -1)}.` : clean;
  }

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

const CABINET_TITLE_TO_AGENCY: Array<{ pattern: RegExp; agencyName: string }> = [
  { pattern: /\bAttorney General\b/i, agencyName: 'Department of Justice' },
  { pattern: /\bSecretary of State\b/i, agencyName: 'Department of State' },
  {
    pattern: /\bSecretary of the Treasury\b/i,
    agencyName: 'Department of the Treasury',
  },
  {
    pattern: /\bSecretary of Defense\b/i,
    agencyName: 'Department of Defense',
  },
  {
    pattern: /\bSecretary of Homeland Security\b/i,
    agencyName: 'Department of Homeland Security',
  },
  {
    pattern: /\bSecretary of Health and Human Services\b/i,
    agencyName: 'Department of Health and Human Services',
  },
  {
    pattern: /\bSecretary of the Interior\b/i,
    agencyName: 'Department of the Interior',
  },
  {
    pattern: /\bSecretary of Energy\b/i,
    agencyName: 'Department of Energy',
  },
  {
    pattern: /\bSecretary of Commerce\b/i,
    agencyName: 'Department of Commerce',
  },
  {
    pattern: /\bSecretary of Labor\b/i,
    agencyName: 'Department of Labor',
  },
  {
    pattern: /\bSecretary of Transportation\b/i,
    agencyName: 'Department of Transportation',
  },
  {
    pattern: /\bSecretary of Education\b/i,
    agencyName: 'Department of Education',
  },
  {
    pattern: /\bSecretary of Agriculture\b/i,
    agencyName: 'Department of Agriculture',
  },
  {
    pattern: /\bSecretary of Veterans Affairs\b/i,
    agencyName: 'Department of Veterans Affairs',
  },
  {
    pattern: /\bSecretary of Housing and Urban Development\b/i,
    agencyName: 'Department of Housing and Urban Development',
  },
  {
    pattern: /\bDirector of the Office of Management and Budget\b/i,
    agencyName: 'Office of Management and Budget',
  },
  {
    pattern: /\bAdministrator of the Environmental Protection Agency\b/i,
    agencyName: 'Environmental Protection Agency',
  },
  {
    pattern: /\bDirector of National Intelligence\b/i,
    agencyName: 'Office of the Director of National Intelligence',
  },
  {
    pattern: /\bUnited States Trade Representative\b/i,
    agencyName: 'Office of the United States Trade Representative',
  },
];

/**
 * Extract real referenced Executive Orders, statutes/CFR citations, and federal
 * agencies mentioned in this Executive Order's text and disposition notes.
 */
export function extractExecutiveOrderReferences(
  bodyText: string,
  selfEoNumber: string,
  dispositionNotes?: string,
  knownAgencies: KnownAgencyLookupItem[] = []
): Pick<
  ExecutiveOrderDocumentContent,
  'referencedOrders' | 'citedStatutes' | 'mentionedAgencies'
> {
  const combined = [dispositionNotes ?? '', bodyText ?? ''].join('\n');
  const cleanSelf = selfEoNumber.trim();

  // 1. Referenced Executive Orders (excluding self)
  const eoRefMap = new Map<string, ExecutiveOrderReferenceItem>();
  const eoRe = /\b(?:Executive\s+Order|E\.?O\.?)\s*(?:No\.?\s*)?(\d{4,5})\b/gi;
  let eoMatch: RegExpExecArray | null;
  while ((eoMatch = eoRe.exec(combined)) !== null) {
    const num = eoMatch[1];
    if (num === cleanSelf) continue;

    const windowStart = Math.max(0, eoMatch.index - 70);
    const windowEnd = Math.min(combined.length, eoMatch.index + eoMatch[0].length + 70);
    const snippet = combined.slice(windowStart, windowEnd).replace(/\s+/g, ' ').trim();
    const rawBefore = combined.slice(windowStart, eoMatch.index);
    const clauseBreak = Math.max(
      rawBefore.lastIndexOf(';'),
      rawBefore.lastIndexOf('.'),
      rawBefore.lastIndexOf('\n')
    );
    const before = (
      clauseBreak >= 0 ? rawBefore.slice(clauseBreak + 1) : rawBefore
    ).toLowerCase();

    const verbMatches: Array<{
      pos: number;
      relation: ExecutiveOrderReferenceItem['relation'];
    }> = [];
    const findLastVerb = (
      re: RegExp,
      rel: ExecutiveOrderReferenceItem['relation']
    ) => {
      let vm: RegExpExecArray | null;
      while ((vm = re.exec(before)) !== null) {
        verbMatches.push({ pos: vm.index, relation: rel });
      }
    };
    findLastVerb(/\b(?:revok(?:ed|es|ing)|rescind(?:ed|s|ing))\s+by\b/g, 'Revoked by');
    findLastVerb(/\b(?:supersed(?:ed|es|ing)|replac(?:ed|es|ing))\s+by\b/g, 'Superseded by');
    findLastVerb(/\b(?:amend(?:ed|s|ing)|modif(?:ied|ies|ying))\s+by\b/g, 'Amended by');
    findLastVerb(/\b(?:revok(?:ed|es|ing)|rescind(?:ed|s|ing))\b(?!\s+by\b)/g, 'Revokes');
    findLastVerb(/\b(?:supersed(?:ed|es|ing)|replac(?:ed|es|ing))\b(?!\s+by\b)/g, 'Supersedes');
    findLastVerb(/\b(?:amend(?:ed|s|ing)|modif(?:ied|ies|ying))\b(?!\s+by\b)/g, 'Amends');

    let relation: ExecutiveOrderReferenceItem['relation'] = 'Cites';
    if (verbMatches.length > 0) {
      verbMatches.sort((a, b) => b.pos - a.pos);
      relation = verbMatches[0].relation;
    }

    const existing = eoRefMap.get(num);
    if (!existing || (existing.relation === 'Cites' && relation !== 'Cites')) {
      eoRefMap.set(num, {
        eoNumber: num,
        relation,
        context: snippet,
      });
    }
  }

  // 2. Statutory & regulatory citations (U.S.C., Public Laws, CFR parts)
  const statuteSet = new Set<string>();
  const uscRe = /\b(\d{1,2})\s+U\.?S\.?C\.?\s*(?:§+\s*)?(\d+[a-zA-Z0-9-]*)/gi;
  let m: RegExpExecArray | null;
  while ((m = uscRe.exec(bodyText)) !== null) {
    statuteSet.add(`${m[1]} U.S.C. § ${m[2]}`);
  }
  const plRe = /\b(?:Public Law|Pub\.?\s*L\.?)\s*(\d{2,3}-\d{1,4})\b/gi;
  while ((m = plRe.exec(bodyText)) !== null) {
    statuteSet.add(`Public Law ${m[1]}`);
  }
  const cfrRe = /\b(\d{1,2})\s+C\.?F\.?R\.?\s+(?:Part\s+(\d+)|(?:§+\s*)?(\d+\.\d+))/gi;
  while ((m = cfrRe.exec(bodyText)) !== null) {
    if (m[2]) statuteSet.add(`${m[1]} CFR Part ${m[2]}`);
    else if (m[3]) statuteSet.add(`${m[1]} CFR § ${m[3]}`);
  }

  // 3. Mentioned Federal Agencies (matched strictly against RefSpec agency directory + cabinet titles)
  const agencyByLower = new Map<string, KnownAgencyLookupItem>();
  for (const ag of knownAgencies) {
    if (!ag.name || ag.name.length < 6) continue;
    agencyByLower.set(ag.name.toLowerCase(), ag);
  }

  const foundAgencies = new Map<string, { name: string; key: string }>();
  const lowerBody = bodyText.toLowerCase();

  // Check explicit cabinet-official titles (e.g. "Attorney General" -> "Department of Justice")
  for (const { pattern, agencyName } of CABINET_TITLE_TO_AGENCY) {
    if (pattern.test(bodyText)) {
      const reg = agencyByLower.get(agencyName.toLowerCase());
      foundAgencies.set(agencyName.toLowerCase(), {
        name: reg?.name ?? agencyName,
        key: reg?.resourceIri ?? agencyName,
      });
    }
  }

  // Check exact multi-word RefSpec agency names appearing in the order text
  const IGNORED_GENERIC_AGENCIES = new Set([
    'executive office of the president',
    'the president',
    'federal register',
    'office of the federal register',
    'white house office',
    'united states',
  ]);

  for (const ag of knownAgencies) {
    const lowerName = ag.name.toLowerCase();
    if (
      ag.name.length < 14 ||
      IGNORED_GENERIC_AGENCIES.has(lowerName) ||
      foundAgencies.has(lowerName)
    ) {
      continue;
    }
    if (!lowerBody.includes(lowerName)) continue;
    // Verify word boundaries to avoid substring accidents
    const escaped = ag.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(bodyText)) {
      foundAgencies.set(lowerName, {
        name: ag.name,
        key: ag.resourceIri || ag.name,
      });
    }
  }

  return {
    referencedOrders: Array.from(eoRefMap.values()),
    citedStatutes: Array.from(statuteSet),
    mentionedAgencies: Array.from(foundAgencies.values()),
  };
}
