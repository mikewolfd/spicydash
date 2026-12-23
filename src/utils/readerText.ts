import { formatReadableDate } from './homepageFormatting.ts';
import { US_STATE_BY_ABBR } from './districtParser.ts';

/**
 * Words for sentences that readers see. Every opening sentence, finding and note passes through
 * `readerProse`, so that a date or an amount reads the same way wherever it was written.
 * Table cells keep their short forms.
 */

const MONEY_WORDS: Record<string, string> = { M: 'million', B: 'billion', T: 'trillion' };

/** "$7.01T" becomes "$7.01 trillion" and "$44.6K" becomes "$44,600". */
export function spellOutMoney(text: string): string {
  return text.replace(/\$(\d[\d,]*(?:\.\d+)?)([KMBT])\b/g, (_, digits: string, unit: string) => {
    if (unit !== 'K') return `$${digits} ${MONEY_WORDS[unit]}`;
    const dollars = Math.round(Number(digits.replace(/,/g, '')) * 1000);
    return `$${dollars.toLocaleString('en-US')}`;
  });
}

/** "held 2026-02-24" becomes "held Feb 24, 2026". IDs and addresses that hold a date are left alone. */
export function spellOutDates(text: string): string {
  return text.replace(/(?<![\w/-])(?:17|18|19|20)\d{2}-\d{2}-\d{2}(?![\w/-])/g, (iso) => formatReadableDate(iso));
}

/** Adds the final stop, unless a name such as "Eli Lilly & Co." already ends in one. */
export function endSentence(text: string): string {
  return /[.!?…]["”’)]?$/.test(text) ? text : `${text}.`;
}

/** One pass over a finished sentence or paragraph: dates and amounts in words, no doubled stops. */
export function readerProse(text: string): string {
  return spellOutDates(spellOutMoney(text)).replace(/(?<!\.)\.\.(?!\.)/g, '.');
}

const PARTY_NOUNS: Record<string, string> = { D: 'Democrat', R: 'Republican', I: 'independent', ID: 'independent' };

interface MemberByline {
  /** "Rep. Jodey C. Arrington" */
  name: string;
  /** "a Texas Republican", or nothing when the source gives no party or state. */
  description: string | null;
}

/** Reads the form Congress.gov prints: "Rep. Arrington, Jodey C. [R-TX-19]". Null for any other text. */
export function parseMemberByline(raw: string): MemberByline | null {
  const match = raw.trim().match(/^(Rep\.|Sen\.|Del\.|Resident Commissioner|Res\. Comm\.)\s+([^,[\]]+),\s*([^[\]]+?)\s*\[([A-Z]+)-([A-Z]{2})(?:-[^\]]*)?\]$/);
  if (!match) return null;
  const [, title, last, rest, party, state] = match;
  const [first, ...suffix] = rest.split(/,\s*/);
  const stateName = US_STATE_BY_ABBR[state]?.name;
  const noun = PARTY_NOUNS[party];
  const article = stateName && /^[AEIO]/.test(stateName) ? 'an' : 'a';
  return {
    name: `${title} ${first} ${last}${suffix.length > 0 ? `, ${suffix.join(', ')}` : ''}`,
    description: stateName && noun ? `${article} ${stateName} ${noun}` : null,
  };
}

/** "Rep. Jodey C. Arrington, a Texas Republican". Text in another form passes through unchanged. */
export function readableMember(raw: string): string {
  const member = parseMemberByline(raw);
  if (!member) return raw.trim();
  return member.description ? `${member.name}, ${member.description}` : member.name;
}
