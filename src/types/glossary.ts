/** One explanation in the site's dictionary. */
export interface GlossaryEntry {
  term: string;
  /** What the letters stand for. Left out when the term is already in words. */
  expansion?: string;
  definition: string;
  /**
   * Other ways the term is written. They match in any capitalization, with an optional plural "s".
   * A term without an `expansion` matches the same way; one with an `expansion` only as written.
   */
  forms?: string[];
  /**
   * Regex source for how the term must appear, when the bare words also have ordinary meanings
   * (527 as a number, DOE as a surname).
   */
  prosePattern?: string;
}
