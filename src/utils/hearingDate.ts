import { asOptionalNumber, formatIsoDate } from './civicPrimitives.ts';

/** True for a year inside the Congress, or the January in which it hands over to the next one. */
function fallsInCongress(iso: string, congress: number): boolean {
  const firstYear = 1787 + congress * 2;
  const year = Number(iso.slice(0, 4));
  return year === firstYear || year === firstYear + 1 || (year === firstYear + 2 && iso.slice(5, 7) === '01');
}

/**
 * The day a hearing took place, or an empty string when the date on record can't be right.
 * GovInfo dates some budget hearings Sep 30, the last day of the fiscal year named on the cover,
 * and a few by a year outside their Congress.
 */
export function readHearingDate(rawDate: unknown, congress: unknown): string {
  const iso = formatIsoDate(rawDate);
  if (!iso || iso.endsWith('-09-30')) return '';
  const number = asOptionalNumber(congress);
  return number === null || fallsInCongress(iso, number) ? iso : '';
}
