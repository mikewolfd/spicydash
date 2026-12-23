/** Company names as written in different official records, made comparable. */

const WRITTEN_OUT: Record<string, string> = {
  co: 'company',
  corp: 'corporation',
  inc: 'incorporated',
  ltd: 'limited',
  us: 'united states',
};

const LEGAL_FORM_ENDINGS = new Set([
  'and', 'company', 'corporation', 'incorporated', 'limited', 'llc', 'llp', 'lp', 'plc', 'sa', 'nv', 'ag',
]);

/** The SEC marks some names with a state or "new", as in "Example Corp /DE/". */
const SEC_NAME_MARK = /\s+\/[a-z]{2,3}\/?\s*$/i;

/**
 * Writes a legal name one way ("The Boeing Co." and "Boeing Company" agree) without
 * dropping any word, so "Premier Holdings" and "Premier Inc." stay different.
 */
export function normalizeLegalName(raw: string): string {
  const words = raw
    .replace(SEC_NAME_MARK, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    // "U.S." and "US", "L.L.C." and "LLC".
    .replace(/\b[a-z](?: [a-z]\b)+/g, (letters) => letters.replace(/ /g, ''))
    .split(' ');
  if (words[0] === 'the') words.shift();
  return words.map((word) => WRITTEN_OUT[word] ?? word).join(' ');
}

/** "eli lilly" from "eli lilly and company". A name made only of such words stays whole. */
export function nameWithoutLegalForm(normalizedName: string): string {
  const words = normalizedName.split(' ');
  let end = words.length;
  while (end > 1 && LEGAL_FORM_ENDINGS.has(words[end - 1])) end--;
  return words.slice(0, end).join(' ');
}
