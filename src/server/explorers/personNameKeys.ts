/**
 * Person-name keys for linking a printed name to a directory record. A name links only
 * when nothing in it disagrees with the record, including middle names and Jr./Sr./III.
 */

const TITLE_WORDS = new Set([
  'hon', 'honorable', 'judge', 'justice', 'magistrate', 'chief', 'sen', 'senator', 'rep',
  'representative', 'mr', 'ms', 'mrs', 'dr',
]);
const GENERATIONS: Record<string, string> = {
  jr: 'jr', junior: 'jr', sr: 'sr', senior: 'sr', ii: 'ii', iii: 'iii', iv: 'iv', v: 'v',
};

export interface PersonNameKey {
  /** First and last word only. */
  firstLast: string;
  middle: string[];
  generation: string;
}

export function parsePersonName(raw: string): PersonNameKey | null {
  const words = raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  while (words.length > 0 && TITLE_WORDS.has(words[0])) words.shift();
  let generation = '';
  // A lone trailing "v" is a suffix only after a first and a last name.
  if (words.length > 2 && GENERATIONS[words[words.length - 1]]) {
    generation = GENERATIONS[words.pop() as string];
  }
  if (words.length < 2) return null;
  return {
    firstLast: `${words[0]} ${words[words.length - 1]}`,
    middle: words.slice(1, -1),
    generation,
  };
}

function sameMiddleNames(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((word, i) => {
    const other = b[i];
    return word === other || ((word.length === 1 || other.length === 1) && word[0] === other[0]);
  });
}

/** Same person as far as the printed name can show: "John D. Bates" fits "John Deacon Bates". */
export function isSameNameWithInitials(a: PersonNameKey, b: PersonNameKey): boolean {
  return a.firstLast === b.firstLast && a.generation === b.generation && sameMiddleNames(a.middle, b.middle);
}

/**
 * Nothing in the printed name disagrees with the record. Either may leave out a middle
 * name, and the printed name may leave out Jr. or Sr., but a printed suffix must match.
 */
export function isCompatibleName(printed: PersonNameKey, record: PersonNameKey): boolean {
  if (printed.firstLast !== record.firstLast) return false;
  if (printed.generation && printed.generation !== record.generation) return false;
  return (
    printed.middle.length === 0 ||
    record.middle.length === 0 ||
    sameMiddleNames(printed.middle, record.middle)
  );
}
