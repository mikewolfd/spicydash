/** Numbers of the dockets on Regulations.gov, which look like those of other agencies' own systems. */

export function isFercDocket(value: string): boolean {
  return /^(?:FERC-|(?:RM|ER|EL|CP|RP|AD|PL|EC|P)\d{2}-\d{1,5}(?:-\d{3})?$)/i.test(value.trim());
}

/**
 * Such as EPA-HQ-OW-2022-0128, CMS-2026-0041 and FTC-2025-0005. FDA and the Energy Department put
 * letters after the year (FDA-2019-N-5711, EERE-2019-BT-STD-0036).
 */
export const isRegulationsGovDocket = (value: string): boolean =>
  /^[A-Z]{2,6}(?:-[A-Z0-9]{2,6}){0,3}-\d{4}(?:-[A-Z]{1,4}){0,2}-\d{3,6}$/i.test(value) && !isFercDocket(value);

/** The dockets named in a text such as "Docket No. FAA-2026-4008". */
export function findDocketNumbers(text: string): string[] {
  const found = text.toUpperCase().match(/[A-Z0-9_]+(?:-[A-Z0-9_]+)+/g) ?? [];
  return [...new Set(found.filter(isRegulationsGovDocket))];
}
