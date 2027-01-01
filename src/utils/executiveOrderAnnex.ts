import { SITE_NAME } from '../data/siteName.ts';
import type { ExecutiveOrderSection } from '../types/entities.ts';

/** Where the order itself ends: the Federal Register's filing lines come next. */
const FILING_START_RE = /\[FR Doc\.|Billing code \d/i;

/** Everything after the filing line that is not text of an annex. */
const FILING_LINES: RegExp[] = [
  /\[FR Doc\.[^\]]*\]/gi,
  /^\s*(?:FR Doc\.|Filed \d).*$/gim,
  /Billing code [\w-]+/gi,
  /\[\[Page \d+\]\]/g,
  /^\s*Editorial note:[\s\S]*?(?:\n\s*\n|$(?![\s\S]))/gim,
];

/** Stand-ins for pages printed as pictures: "ED27DE24.258", "[GRAPHIC] [TIFF OMITTED] TD23DE99.003". */
const PICTURE_RE = /(?:\[GRAPHIC\]\s*\[TIFF OMITTED\]\s*)?(?:\b[A-Z]{1,2}\d{2,3}[A-Z]{2}\d{2}\.\d{3}\b|^\s*[A-Z0-9]+\.(?:\d{3}|GRA)\s*$)/gim;

const WRAPPED_LINE_MIN_CHARS = 45;

/** Rejoins lines that old Federal Register text wraps at a fixed width; short lines are list entries. */
function readParagraphs(text: string): string[] {
  return text.split(/\n\s*\n/).flatMap((block) => {
    const lines = block.split('\n').filter((line) => line.trim());
    const isWrapped = lines.length > 1 && lines.every((line) => /^\s{4,}/.test(line));
    const paragraphs: string[] = [];
    let previousLength = 0;
    for (const line of lines) {
      const clean = line.trim().replace(/\s+/g, ' ');
      if (isWrapped && previousLength >= WRAPPED_LINE_MIN_CHARS) {
        paragraphs[paragraphs.length - 1] += ` ${clean}`;
      } else {
        paragraphs.push(clean);
      }
      previousLength = clean.length;
    }
    return paragraphs;
  });
}

/**
 * Cuts the filing lines off the end of an order and keeps an annex printed after them, such as
 * a list of sanctioned people. An annex printed as pictures has no text, so it is named as missing.
 */
export function splitExecutiveOrderAnnex(body: string): {
  order: string;
  annex: ExecutiveOrderSection | null;
} {
  const filingStart = body.search(FILING_START_RE);
  if (filingStart <= 0) return { order: body, annex: null };
  const order = body.slice(0, filingStart);
  let tail = body.slice(filingStart);
  for (const pattern of FILING_LINES) tail = tail.replace(pattern, '\n');
  const text = tail.replace(PICTURE_RE, '\n');
  const hasPictures = text !== tail;

  const paragraphs = readParagraphs(text).filter((line) => /\p{L}{2}/u.test(line));
  if (/^annex$/i.test(paragraphs[0] ?? '')) paragraphs.shift();
  if (paragraphs.length > 0) {
    return {
      order,
      annex: { number: 'annex', label: 'Annex', heading: '', paragraphs, ...(hasPictures ? { missingText: 'part' as const } : {}) },
    };
  }
  if (!hasPictures) return { order, annex: null };
  return {
    order,
    annex: {
      number: 'annex',
      label: 'Annex',
      heading: 'Not shown here',
      missingText: 'all',
      paragraphs: [
        `The Federal Register printed the pages after this order as pictures, so their text is not on ${SITE_NAME}. The official document has them.`,
      ],
    },
  };
}
