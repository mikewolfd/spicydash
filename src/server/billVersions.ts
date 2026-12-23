import { formatBillVersionCode } from '../utils/civicLabelFormatters.ts';

/** Amendments as a chamber passed them: engrossed (EAS, EAH) and ordered printed (AS, AH). */
const AMENDMENT_VERSION_RE = /^(?:engrossed-amendment-|(?:ea|a)[hs]\d*$)/;

/**
 * True for an amendment document, which is not the text of the whole bill. A comparison with
 * one counts nearly every section as added or removed, so it is no measure of real edits.
 */
export function isAmendmentDocument(versionCode: string): boolean {
  return AMENDMENT_VERSION_RE.test(versionCode.trim().toLowerCase());
}

/** "Engrossed amendment (Senate), no. 2" for the code EAS2: a second document of that stage. */
export function billVersionLabel(versionCode: string): string {
  const numbered = versionCode.trim().match(/^([a-z]{2,4})(\d+)$/i);
  return numbered
    ? `${formatBillVersionCode(numbered[1])}, no. ${numbered[2]}`
    : formatBillVersionCode(versionCode);
}

