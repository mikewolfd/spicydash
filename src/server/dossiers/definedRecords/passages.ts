/** Longer texts that a source wrote, prepared for reading on the page of a record. */
import type { RecordPassage } from '../../../types/entities.ts';
import { stripDossierHtml } from '../dossierHelpers.ts';

/** A full stop after an initial or "U.S." does not end a sentence. */
const SENTENCE_END = /(?<!\b[A-Z])(?<!\b(?:No|Mr|Ms|Dr|St|vs|Inc))[.?!]["”’)]?(?=\s+["“(]?[A-Z0-9])/g;

/** Drops the sentence that breaks off, unless it is the only one. */
function endAtSentence(text: string): string {
  const last = [...text.matchAll(SENTENCE_END)].at(-1);
  return last ? text.slice(0, last.index + last[0].length) : text;
}

/** Agencies paste text with the line breaks of a printed page. A line that starts in lower case goes on from the one above. */
function joinWrappedLines(lines: string[]): string[] {
  const joined: string[] = [];
  for (const line of lines) {
    if (joined.length > 0 && /^[a-z]/.test(line) && !/[.?!:;]["”’)]?$/.test(joined.at(-1)!)) joined.push(`${joined.pop()} ${line}`);
    else joined.push(line);
  }
  return joined;
}

/** The paragraphs of a text. Some sources give only its beginning, which ends in three dots. */
export function readPassage(raw: string): Pick<RecordPassage, 'paragraphs' | 'isCut'> {
  // Marks inside a sentence leave no space behind, so "<b>5%</b>." reads "5%.".
  const lines = raw
    .replace(/<br\s*\/?>|<\/(?:p|li|div|h\d)>/gi, '\n')
    .replace(/<\/?(?:a|b|strong|i|em|u|span|su[bp])\b[^>]*>/gi, '')
    .split(/\s*\n\s*/)
    .map(stripDossierHtml)
    // Strip printed dot-leader artifacts ("......", ". . . .") imported from Federal Register text.
    .map((line) => line.replace(/(?:\.\s*){4,}/g, ' ').replace(/\s{2,}/g, ' ').trim())
    .filter(Boolean);
  const paragraphs = joinWrappedLines(lines);
  const isCut = /(?:\.{3}|…)$/.test(paragraphs.at(-1) ?? '');
  if (isCut) paragraphs.push(endAtSentence(paragraphs.pop()!));
  return { paragraphs, isCut };
}
