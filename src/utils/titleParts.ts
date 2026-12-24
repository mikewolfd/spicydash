import { truncateText } from './civicPrimitives.ts';

/** Titles up to this length stay in one piece. */
const WHOLE_TITLE_LENGTH = 100;
/** "Medicare and Medicaid Programs" alone doesn't say what a rule is about, so a short start takes in the next part. */
const MIN_HEADING_LENGTH = 40;

export interface TitlePart {
  text: string;
  /** The words between the part before and this one. The page doesn't show them, but they belong to the title. */
  joint: string;
}

/** Splits at semicolons outside brackets, except where the next words only continue the part before. */
function splitAtSemicolons(title: string): TitlePart[] {
  const parts: TitlePart[] = [];
  let depth = 0;
  let start = 0;
  let joint = '';
  for (let i = 0; i < title.length; i++) {
    if (title[i] === '(') depth++;
    else if (title[i] === ')') depth = Math.max(0, depth - 1);
    else if (title[i] === ';' && depth === 0) {
      const next = title.slice(i).match(/^;\s+(?:and\s+)?(?=[^a-z\s])/);
      if (!next) continue;
      parts.push({ text: title.slice(start, i), joint });
      joint = next[0];
      start = i + joint.length;
      i = start - 1;
    }
  }
  parts.push({ text: title.slice(start), joint });
  return parts;
}

/**
 * A long official title often lists several subjects between semicolons. The first part heads the
 * page and the others are listed under it. Every word stays: joining the parts gives the title back.
 */
export function splitLongTitle(title: string): { heading: string; others: TitlePart[] } {
  if (title.length <= WHOLE_TITLE_LENGTH) return { heading: title, others: [] };
  const [first, ...others] = splitAtSemicolons(title);
  let heading = first.text;
  while (heading.length < MIN_HEADING_LENGTH && others.length > 0) {
    const next = others.shift()!;
    heading += next.joint + next.text;
  }
  return { heading, others };
}

/** A title with no semicolon to split at is cut here where it stands for its page. */
const SHORT_TITLE_LENGTH = 180;

/** How a title reads in a link or a list, where the page it opens gives every word. */
export function shortenTitle(title: string): { text: string; more: number } {
  const { heading, others } = splitLongTitle(title);
  // Some lists hold only the start of a title, so its parts can't be counted.
  if (others.length > 0 && title.endsWith('…')) return { text: `${heading}…`, more: 0 };
  return { text: truncateText(heading, SHORT_TITLE_LENGTH), more: others.length };
}
