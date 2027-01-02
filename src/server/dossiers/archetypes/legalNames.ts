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

/** Statutory/GSE and verified former-name equivalence groups for lobbying & corporate dossier lookups. */
const STATUTORY_ALIAS_GROUPS: readonly (readonly string[])[] = [
  ['fannie mae', 'federal national mortgage association', 'fnma'],
  ['freddie mac', 'federal home loan mortgage corporation', 'fhlmc'],
  ['netchoice', 'net choice'],
];

/** Canonical normalized alias equivalents (including the input itself). */
export function equivalentLegalNames(normalizedName: string): string[] {
  const stem = nameWithoutLegalForm(normalizedName);
  const group = STATUTORY_ALIAS_GROUPS.find(
    (entries) => entries.includes(normalizedName) || entries.includes(stem)
  );
  if (!group) return [normalizedName];
  return [...new Set([normalizedName, ...group])];
}

/** Statutory conservatorship context shown on GSE profiles (Fannie Mae / Freddie Mac). */
export function gseConservatorshipNotice(name: string): string | null {
  const norm = normalizeLegalName(name);
  const stem = nameWithoutLegalForm(norm);
  if (['fannie mae', 'federal national mortgage association', 'fnma'].includes(stem)) {
    return 'Under Federal Housing Finance Agency (FHFA) conservatorship since September 6, 2008, with a Treasury Senior Preferred Stock Purchase Agreement (PSPA).';
  }
  if (['freddie mac', 'federal home loan mortgage corporation', 'fhlmc'].includes(stem)) {
    return 'Under Federal Housing Finance Agency (FHFA) conservatorship since September 6, 2008, with a Treasury Senior Preferred Stock Purchase Agreement (PSPA).';
  }
  return null;
}
