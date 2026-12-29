import type { ListedRecord } from '../../types/recordLists.ts';
import { normalizeSearchText } from '../../utils/searchMatching.ts';

/** Fewer digits than this are a bill, a district or a year. More are an ID, which can be typed with dashes. */
const ID_DIGITS = 5;

/** "CA-07" and "CA 7" are one district. */
const readableWords = (text: string): string[] =>
  normalizeSearchText(text).split(' ').filter(Boolean).map((word) => (/^\d+$/.test(word) ? word.replace(/^0+(?=\d)/, '') : word));

const bareNumber = (text: string): string => text.replace(/\D/g, '').replace(/^0+(?=\d)/, '');

/** Says which records hold every word typed. Undefined when nothing was typed. */
export function recordMatcher(typed: string): ((record: Pick<ListedRecord, 'title' | 'detail' | 'key'>) => boolean) | undefined {
  const words = readableWords(typed);
  if (words.length === 0) return undefined;
  const isNumber = (word: string) => /^\d+$/.test(word);
  const joined = bareNumber(normalizeSearchText(typed).split(' ').filter(isNumber).join(''));
  const typedId = joined.length >= ID_DIGITS ? joined : '';
  return ({ title, detail, key }) => {
    const text = readableWords(`${title} ${detail} ${key}`).join(' ');
    const whole = ` ${text} `;
    // Letters in a key, as in "119-hr-1234", make its digits more than one number.
    const isThisId = typedId !== '' && !/[a-z]/i.test(key) && bareNumber(key) === typedId;
    // "H.R. 1" is one bill, not every bill with a 1 in its number.
    return words.every((word) => (isNumber(word) ? isThisId || whole.includes(` ${word} `) : text.includes(word)));
  };
}
