/**
 * The site's dictionary. `<GlossaryText>` looks up every text it is given here, so a term added to
 * one of the lists in `glossary/` is explained on every page that shows it, with no change to the
 * page. Add an entry when a new acronym or unfamiliar phrase appears in reader copy. Say what it
 * means on this site, in plain words. Terms for how the site itself is built do not belong here.
 */
import type { GlossaryEntry } from '../types/glossary.ts';
import { ACRONYM_TERMS } from './glossary/acronyms.ts';
import { CONNECTION_TERMS } from './glossary/connections.ts';
import { GOVERNMENT_TERMS } from './glossary/government.ts';
import { MONEY_TERMS } from './glossary/money.ts';

export const GLOSSARY_ENTRIES: readonly GlossaryEntry[] = [
  ...ACRONYM_TERMS,
  ...CONNECTION_TERMS,
  ...GOVERNMENT_TERMS,
  ...MONEY_TERMS,
];

const ENTRY_BY_NAME = new Map(GLOSSARY_ENTRIES.map((entry) => [entry.term.toLowerCase(), entry]));

/** The entry with exactly this name, in any capitalization. */
export function lookupGlossaryTerm(term: string): GlossaryEntry | undefined {
  return ENTRY_BY_NAME.get(term.trim().toLowerCase());
}

/**
 * Phrases that contain a glossary token but mean something else. They match
 * first and have no glossary entry, so the token inside them is left alone.
 */
const NOT_GLOSSARY_USES = [
  '\\b(?:JOHN|JANE)\\s+DOE\\b',
  '\\bv\\.?\\s+DOE\\b',
  // A postal state after a city name, as in "Reston, VA".
  '[a-z],\\s+VA\\b',
];

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const asWholeWords = (source: string) => `(?<![\\w-])${source}(?![\\w-])`;

/** Matches words in any capitalization, joined by a space or a hyphen, with an optional plural "s". */
function anyCasePattern(phrase: string): string {
  const letters = [...phrase]
    .map((char) => {
      if (/[a-z]/i.test(char)) return `[${char.toUpperCase()}${char.toLowerCase()}]`;
      return char === ' ' ? '[\\s-]' : escapeRegex(char);
    })
    .join('');
  return asWholeWords(/[a-rt-z]$/i.test(phrase) ? `${letters}[Ss]?` : letters);
}

/** Every way an entry can appear, each with the length that decides which of two overlapping terms wins. */
function patternsOf(entry: GlossaryEntry): { source: string; length: number }[] {
  const own =
    entry.prosePattern ??
    (entry.expansion ? asWholeWords(escapeRegex(entry.term)) : anyCasePattern(entry.term));
  return [
    { source: own, length: entry.term.length },
    ...(entry.forms ?? []).map((form) => ({ source: anyCasePattern(form), length: form.length })),
  ];
}

/** One alternative per entry form, longest first, so "Interim final rule" wins over "Final rule". */
const FORMS = GLOSSARY_ENTRIES.flatMap((entry) =>
  patternsOf(entry).map((pattern) => ({ entry, ...pattern }))
).sort((a, b) => b.length - a.length);

/** Each form is one capture group, so the group that matched says which entry it is. */
const GLOSSARY_REGEX = new RegExp(
  [`(?:${NOT_GLOSSARY_USES.join('|')})`, ...FORMS.map(({ source }) => `(${source})`)].join('|'),
  'g'
);

export interface GlossaryUse {
  entry: GlossaryEntry;
  /** The words as the text has them. */
  token: string;
  index: number;
}

/**
 * First use of each dictionary term in `text`, leaving out acronyms the text already spells out.
 * Of two terms side by side, as in "IRS EIN", only the last counts: it is the one being named, and
 * two would be too close to tap.
 */
export function findGlossaryUses(text: string): GlossaryUse[] {
  const lowerText = text.toLowerCase();
  const isSpelledOut = ({ expansion }: GlossaryEntry, token: string) =>
    expansion !== undefined &&
    token.toLowerCase() !== expansion.toLowerCase() &&
    lowerText.includes(expansion.toLowerCase());

  const uses = [...text.matchAll(GLOSSARY_REGEX)].flatMap((match): GlossaryUse[] => {
    const group = match.findIndex((value, index) => index > 0 && value !== undefined);
    if (group < 0) return [];
    const { entry } = FORMS[group - 1];
    return isSpelledOut(entry, match[0]) ? [] : [{ entry, token: match[0], index: match.index }];
  });

  const found = new Map<GlossaryEntry, GlossaryUse>();
  uses.forEach((use, i) => {
    const isNextToAnother = uses[i + 1]?.index <= use.index + use.token.length + 1;
    if (!isNextToAnother && !found.has(use.entry)) found.set(use.entry, use);
  });
  return [...found.values()];
}
