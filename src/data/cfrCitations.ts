/** Citations of the Code of Federal Regulations as page keys: "40 CFR Part 60" and "40 CFR 60.5" are 40-cfr-60. */
const CITATION = /^(\d{1,2})(?:-|\s*)C\.?\s?F\.?\s?R\.?(?:-|\s*)(?:parts?\s*|§+\s*)?(\d+[a-z]{0,2}(?:-\d+)?)(?:\.\d[\w.-]*)?(?:\([a-z0-9]{1,5}\))*$/i;

export const CFR_KEY = /^\d{1,2}-cfr-\d+[a-z]{0,2}(?:-\d+)?$/i;

export const toCfrKey = (title: string, part: string): string => `${title.replace(/^0+/, '')}-cfr-${part.toLowerCase()}`;

export function cfrKeyOf(citation: string): string | undefined {
  const [, title, part] = citation.trim().match(CITATION) ?? [];
  return title && toCfrKey(title, part);
}

/** "40 CFR Part 60". */
export function cfrCitationOf(key: string): string {
  const [, title, part] = key.match(/^(\d{1,2})-cfr-(.+)$/i) ?? [];
  return title ? `${title} CFR Part ${part}` : key;
}
