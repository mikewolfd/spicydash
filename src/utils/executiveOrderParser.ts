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

const EO_RELATION_PRIORITY: Record<ExecutiveOrderReferenceItem['relation'], number> = {
  'Revoked by': 6,
  Revokes: 6,
  'Revoked in part by': 5,
  'Revokes in part': 5,
  'Suspended by': 5,
  Suspends: 5,
  'Superseded by': 4,
  Supersedes: 4,
  'Amended by': 3,
  Amends: 3,
  'See also': 1,
  Cites: 0,
};

const DISPOSITION_VERB_PATTERNS: Array<{
  re: RegExp;
  relation: ExecutiveOrderReferenceItem['relation'];
}> = [
  { re: /\b(?:revoked|rescinded)\s+in\s+part\s+by\b/gi, relation: 'Revoked in part by' },
  { re: /\b(?:revokes|revoked|rescinds|rescinded|revoking)\s+in\s+part\b/gi, relation: 'Revokes in part' },
  { re: /\b(?:revoked|revokes|revoking|rescinded|rescinds|rescinding)\s+by\b/gi, relation: 'Revoked by' },
  { re: /\bsuspended\s+by\b/gi, relation: 'Suspended by' },
  { re: /\b(?:suspends|suspended|suspending)\b/gi, relation: 'Suspends' },
  { re: /\b(?:superseded|supersedes|superseding|replaced|replaces|replacing)\s+by\b/gi, relation: 'Superseded by' },
  { re: /\b(?:amended|amends|amending|modified|modifies|modifying)\s+by\b/gi, relation: 'Amended by' },
  { re: /\b(?:revoked|revokes|revoking|rescinded|rescinds|rescinding)\b(?!\s+by\b)/gi, relation: 'Revokes' },
  { re: /\b(?:superseded|supersedes|superseding|replaced|replaces|replacing)\b(?!\s+by\b)/gi, relation: 'Supersedes' },
  { re: /\b(?:amended|amends|amending|modified|modifies|modifying)\b(?!\s+by\b)/gi, relation: 'Amends' },
  { re: /\bsee\s+also\s*:/gi, relation: 'See also' },
  { re: /\bsee\s*:/gi, relation: 'See also' },
];

function findLastVerbInText(text: string): ExecutiveOrderReferenceItem['relation'] | null {
  let bestPos = -1;
  let bestLen = -1;
  let bestRel: ExecutiveOrderReferenceItem['relation'] | null = null;
  for (const { re, relation } of DISPOSITION_VERB_PATTERNS) {
    re.lastIndex = 0;
    let vm: RegExpExecArray | null;
    while ((vm = re.exec(text)) !== null) {
      const end = vm.index + vm[0].length;
      if (end > bestPos || (end === bestPos && vm[0].length > bestLen)) {
        bestPos = end;
        bestLen = vm[0].length;
        bestRel = relation;
      }
    }
  }
  return bestRel;
}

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
  const cleanSelf = selfEoNumber.trim();
  const eoRefMap = new Map<string, ExecutiveOrderReferenceItem>();
  const eoFromDisposition = new Set<string>();
  const eoRe = /\b(?:Executive\s+Order|E\.?O\.?)\s*(?:No\.?\s*)?(\d{4,5})\b/gi;

  const upsertEoRef = (
    num: string,
    relation: ExecutiveOrderReferenceItem['relation'],
    snippet: string,
    fromDisposition: boolean
  ) => {
    const existing = eoRefMap.get(num);
    if (!existing) {
      eoRefMap.set(num, { eoNumber: num, relation, context: snippet });
      if (fromDisposition) eoFromDisposition.add(num);
      return;
    }
    const existingDisp = eoFromDisposition.has(num);
    if (existingDisp && !fromDisposition) return;
    if (fromDisposition && !existingDisp) {
      eoRefMap.set(num, { eoNumber: num, relation, context: snippet });
      eoFromDisposition.add(num);
      return;
    }
    if (EO_RELATION_PRIORITY[relation] > EO_RELATION_PRIORITY[existing.relation]) {
      eoRefMap.set(num, { eoNumber: num, relation, context: snippet });
    }
  };

  const dispText = (dispositionNotes ?? '').replace(/\s+/g, ' ').trim();
  if (dispText) {
    const labelHeaderRe =
      /(?:^|[\s.;])((?:revoked|rescinded)\s+in\s+part\s+by|(?:revokes|revoked|rescinds|rescinded)\s+in\s+part|(?:revoked|rescinded)\s+by|suspended\s+by|(?:superseded|replaced)\s+by|(?:amended|modified)\s+by|revokes|rescinds|suspends|supersedes|replaces|amends|modifies|see\s+also|see)\s*:/gi;
    const headers: Array<{
      index: number;
      end: number;
      relation: ExecutiveOrderReferenceItem['relation'];
    }> = [];
    let hm: RegExpExecArray | null;
    while ((hm = labelHeaderRe.exec(dispText)) !== null) {
      const verb = findLastVerbInText(hm[1] + ':') ?? 'Cites';
      headers.push({
        index: hm.index,
        end: hm.index + hm[0].length,
        relation: verb,
      });
    }

    if (headers.length > 0) {
      for (let i = 0; i < headers.length; i++) {
        const segStart = headers[i].end;
        const segEnd = i + 1 < headers.length ? headers[i + 1].index : dispText.length;
        const segment = dispText.slice(segStart, segEnd);
        const rel = headers[i].relation;
        eoRe.lastIndex = 0;
        let dm: RegExpExecArray | null;
        while ((dm = eoRe.exec(segment)) !== null) {
          const num = dm[1];
          if (num === cleanSelf) continue;
          const absStart = Math.max(0, segStart + dm.index - 55);
          const absEnd = Math.min(dispText.length, segStart + dm.index + dm[0].length + 55);
          const snippet = dispText.slice(absStart, absEnd).trim();
          upsertEoRef(num, rel, snippet, true);
        }
      }
      // Capture any leading EO reference appearing before the first explicit colon header.
      const prefixSeg = dispText.slice(0, headers[0].index);
      if (prefixSeg.trim()) {
        const prefixVerb = findLastVerbInText(prefixSeg) ?? 'Cites';
        eoRe.lastIndex = 0;
        let dm: RegExpExecArray | null;
        while ((dm = eoRe.exec(prefixSeg)) !== null) {
          const num = dm[1];
          if (num === cleanSelf) continue;
          upsertEoRef(num, prefixVerb, prefixSeg.trim().slice(0, 140), true);
        }
      }
    } else {
      // Unheaded disposition notes: carry active verb across semicolon-separated lists
      // and reset only at real sentence boundaries.
      let activeVerb: ExecutiveOrderReferenceItem['relation'] = 'Cites';
      let cursor = 0;
      eoRe.lastIndex = 0;
      let dm: RegExpExecArray | null;
      while ((dm = eoRe.exec(dispText)) !== null) {
        const num = dm[1];
        const between = dispText.slice(cursor, dm.index);
        if (/\.\s+/.test(between) && !/\b(?:e\.o|no|sec|u\.s\.c)\.\s*$/i.test(between)) {
          activeVerb = 'Cites';
        }
        const verbInBetween = findLastVerbInText(between);
        if (verbInBetween) activeVerb = verbInBetween;
        cursor = dm.index + dm[0].length;
        if (num === cleanSelf) continue;
        const absStart = Math.max(0, dm.index - 65);
        const absEnd = Math.min(dispText.length, dm.index + dm[0].length + 65);
        upsertEoRef(num, activeVerb, dispText.slice(absStart, absEnd).trim(), true);
      }
    }
  }

  const body = bodyText ?? '';
  let activeBodyVerb: ExecutiveOrderReferenceItem['relation'] = 'Cites';
  let bodyCursor = 0;
  eoRe.lastIndex = 0;
  let eoMatch: RegExpExecArray | null;
  while ((eoMatch = eoRe.exec(body)) !== null) {
    const num = eoMatch[1];
    const windowStart = Math.max(0, eoMatch.index - 70);
    const windowEnd = Math.min(body.length, eoMatch.index + eoMatch[0].length + 70);
    const snippet = body.slice(windowStart, windowEnd).replace(/\s+/g, ' ').trim();
    const between = body.slice(bodyCursor, eoMatch.index);
    const resetBoundary = /\n\s*\n|\.(?!\s*(?:[A-Z]\.|S\.C\.|O\.|L\.|No\.))(?:\s|$)/.test(between);
    if (resetBoundary) {
      activeBodyVerb = 'Cites';
    }
    const rawBefore = body.slice(windowStart, eoMatch.index);
    const clauseBreak = Math.max(rawBefore.lastIndexOf('.'), rawBefore.lastIndexOf('\n'));
    const clauseText = clauseBreak >= 0 ? rawBefore.slice(clauseBreak + 1) : rawBefore;
    const verbHere = findLastVerbInText(clauseText);
    if (verbHere) {
      activeBodyVerb = verbHere;
    } else if (rawBefore.includes(';') && activeBodyVerb !== 'Cites') {
      // Carry active verb forward across semicolon-separated EO list items in the same sentence.
    } else if (resetBoundary) {
      activeBodyVerb = 'Cites';
    }
    bodyCursor = eoMatch.index + eoMatch[0].length;
    if (num === cleanSelf) continue;
    upsertEoRef(num, activeBodyVerb, snippet, false);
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
