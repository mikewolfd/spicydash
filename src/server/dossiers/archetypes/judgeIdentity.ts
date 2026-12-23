import { asString as s } from '../../../utils/civicPrimitives.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';

/** Prefix for judges known only by their CourtListener number, never by a court-history ID. */
const COURTLISTENER_KEY_PREFIX = 'courtlistener:';

export const courtListenerJudgeKey = (personId: string): string =>
  `${COURTLISTENER_KEY_PREFIX}${personId}`;

export function parseCourtListenerJudgeKey(key: string): string | null {
  return key.trim().toLowerCase().match(/^courtlistener:(\d+)$/)?.[1] ?? null;
}

interface JudgeNameParts {
  first: string;
  middle: string;
  last: string;
  suffix: string;
}

const SUFFIX_WORDS: Record<string, string> = {
  jr: 'jr',
  sr: 'sr',
  ii: '2',
  iii: '3',
  iv: '4',
  '2': '2',
  '3': '3',
  '4': '4',
};

const nameText = (value: unknown): string =>
  s(value)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** CourtListener files some suffixes inside the middle name (" L., Jr."). */
function splitSuffix(text: string): { rest: string; suffix: string } {
  const words = text.split(' ').filter(Boolean);
  const suffix = SUFFIX_WORDS[words[words.length - 1] ?? ''] ?? '';
  if (suffix) words.pop();
  return { rest: words.join(' '), suffix };
}

export function fjcNameParts(judge: RawDossierRow): JudgeNameParts {
  return {
    first: nameText(judge.first_name),
    middle: nameText(judge.middle_name_raw),
    last: nameText(judge.last_name),
    suffix: splitSuffix(nameText(judge.suffix_raw)).suffix,
  };
}

export function courtPersonNameParts(person: RawDossierRow): JudgeNameParts {
  const middle = splitSuffix(nameText(person.name_middle));
  return {
    first: nameText(person.name_first),
    middle: middle.rest,
    last: nameText(person.name_last),
    suffix: splitSuffix(nameText(person.name_suffix)).suffix || middle.suffix,
  };
}

/** The last word of a judge's name without "Jr.", which every name that `couldBeNamed` accepts must share. */
export const lastWordOf = (name: unknown): string => splitSuffix(nameText(name)).rest.split(' ').at(-1) ?? '';

/** Last name and year of birth, which join a court-history judge to a CourtListener row without its ID. */
export function birthKeyOf(lastName: string, birthDate: unknown): string {
  const year = s(birthDate).slice(0, 4);
  return lastName && year ? `${lastName}|${year}` : '';
}

function isSameMiddle(a: string, b: string): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (a.length === 1 && b.startsWith(a)) || (b.length === 1 && a.startsWith(b));
}

/**
 * True when a typed name could mean this person. Parts the reader left out (middle name,
 * Jr.) do not rule anyone out, so callers must treat several hits as a choice.
 */
function couldBeNamed(parts: JudgeNameParts, typedName: string): boolean {
  if (!parts.first || !parts.last) return false;
  const { rest, suffix } = splitSuffix(nameText(typedName));
  if (suffix && suffix !== parts.suffix) return false;
  if (rest === `${parts.first} ${parts.last}`) return true;
  if (!rest.startsWith(`${parts.first} `) || !rest.endsWith(` ${parts.last}`)) return false;
  const middle = rest.slice(parts.first.length + 1, rest.length - parts.last.length - 1);
  return isSameMiddle(middle, parts.middle);
}

/** One row for an official ID, otherwise every judge the typed name could mean. */
export function findFjcJudgeMatches(judges: RawDossierRow[], key: string): RawDossierRow[] {
  const wanted = key.trim();
  if (!wanted) return [];
  const byId = judges.find((j) => s(j.nid) === wanted || s(j.jid_raw) === wanted);
  if (byId) return [byId];
  if (/^\d+$/.test(wanted)) return [];
  return judges.filter((j) => couldBeNamed(fjcNameParts(j), wanted));
}

export const JUDGE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;

/**
 * Judges filed under a CourtListener address name such as "john-l-kane-jr", or null when
 * the key is not one. It is checked before names, so a link cannot open a namesake. Two
 * people can share one, and state judges have them too; only federal judges are returned.
 */
export function findJudgesBySlug(
  judges: RawDossierRow[],
  people: RawDossierRow[],
  disclosures: RawDossierRow[],
  key: string
): { fjcMatches: RawDossierRow[]; courtPeople: RawDossierRow[] } | null {
  const wanted = key.trim().toLowerCase();
  if (!JUDGE_SLUG.test(wanted)) return null;
  const owners = people.filter((p) => s(p.slug).toLowerCase() === wanted);
  if (owners.length === 0) return null;
  const fjcIds = new Set(owners.map((p) => s(p.fjc_id)).filter(Boolean));
  const federalFilers = new Set(disclosures.map((d) => s(d.person_id)));
  return {
    fjcMatches: judges.filter((j) => fjcIds.has(s(j.nid)) || fjcIds.has(s(j.jid_raw))),
    courtPeople: owners.filter(
      (p) => !s(p.fjc_id) && !s(p.is_alias_of_id) && federalFilers.has(s(p.person_id))
    ),
  };
}

/**
 * Judges listed only by CourtListener (mostly magistrate and bankruptcy judges). The
 * directory also holds state judges, so a name counts only with a federal disclosure.
 */
export function findCourtPersonMatches(
  people: RawDossierRow[],
  disclosures: RawDossierRow[],
  key: string
): RawDossierRow[] {
  const wanted = key.trim();
  if (!wanted) return [];
  const personId = parseCourtListenerJudgeKey(wanted);
  if (personId) {
    const person = people.find((p) => s(p.person_id) === personId);
    const mainId = s(person?.is_alias_of_id);
    const main = mainId ? people.find((p) => s(p.person_id) === mainId) : undefined;
    return main ? [main] : person ? [person] : [];
  }
  if (/^\d+$/.test(wanted)) return [];
  const federalFilers = new Set(disclosures.map((d) => s(d.person_id)));
  return peopleOnlyInCourtListener(people, wanted).filter((p) => federalFilers.has(s(p.person_id)));
}

/** People whom a typed name could mean and who are not in the court history, state judges included. */
export function peopleOnlyInCourtListener(people: RawDossierRow[], name: string): RawDossierRow[] {
  return people.filter(
    (p) => !s(p.fjc_id) && !s(p.is_alias_of_id) && couldBeNamed(courtPersonNameParts(p), name)
  );
}

/**
 * Joins a court-history judge to CourtListener. The published court-history ID decides.
 * Without one, only a single row with the same full name and birth year will do.
 */
export function findCourtPersonForFjcJudge(
  judge: RawDossierRow,
  people: RawDossierRow[]
): RawDossierRow | undefined {
  const ids = new Set([s(judge.nid), s(judge.jid_raw)].filter(Boolean));
  const linked = people.find((p) => ids.has(s(p.fjc_id)));
  if (linked) return linked;

  const birthYear = s(judge.birth_year_raw).slice(0, 4);
  if (!/^\d{4}$/.test(birthYear)) return undefined;
  const wanted = fjcNameParts(judge);
  const sameNameAndYear = people.filter((p) => {
    if (s(p.fjc_id) || s(p.is_alias_of_id) || s(p.date_dob).slice(0, 4) !== birthYear) return false;
    const parts = courtPersonNameParts(p);
    return (
      parts.first === wanted.first &&
      parts.last === wanted.last &&
      parts.suffix === wanted.suffix &&
      isSameMiddle(parts.middle, wanted.middle)
    );
  });
  return sameNameAndYear.length === 1 ? sameNameAndYear[0] : undefined;
}
