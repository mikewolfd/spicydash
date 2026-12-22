import { asString as s } from '../utils/civicPrimitives.ts';

export interface HouseSeat {
  /** Postal code, such as "NY". */
  state: string;
  /** District number, or 0 for a state's or territory's only seat. */
  district: number;
  /** "NY-6". One seat has one key, however the source writes it ("NY-06", "NMI" and "0"). */
  key: string;
}

/**
 * The House seat of a state and district as filed, or null when the source names no seat.
 * A missing district is not the same as a single statewide seat, which is filed as 0.
 */
export function parseHouseSeat(rawState: unknown, rawDistrict: unknown): HouseSeat | null {
  const letters = s(rawState).toUpperCase().replace(/[^A-Z]/g, '');
  const state = letters === 'NMI' ? 'MP' : letters;
  const district = s(rawDistrict).match(/^(\d+)(?:st|nd|rd|th)?$/i)?.[1];
  if (state.length !== 2 || district === undefined) return null;
  return { state, district: Number(district), key: `${state}-${Number(district)}` };
}

/** "NY-6", "AK at large", or the state with a note when the district is missing. */
export function describeHouseSeat(rawState: unknown, rawDistrict: unknown): string {
  const seat = parseHouseSeat(rawState, rawDistrict);
  if (!seat) return [s(rawState), 'district not reported'].filter(Boolean).join(', ');
  return seat.district > 0 ? seat.key : `${seat.state} at large`;
}
