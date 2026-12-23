/**
 * Whether a committee seat is still held. The relationship table ends a seat on the day of the
 * last roster that it read, so a seat on that newest roster looks as if it ended then.
 */
import { asString, formatIsoDate } from '../../utils/civicPrimitives.ts';
import { isServingInCongress, type indexPeople } from '../directory.ts';
import { parseGraphBool } from './parquetLoaders.ts';

type Row = Record<string, unknown>;

const ROSTER_SOURCE = 'congress-legislators:membership';

/** Seats never end by the hundred on one day, except where the roster itself ends. */
const FEWEST_SEATS_ON_ROSTER = 100;

export interface SeatStatus {
  isCurrent: boolean;
  /** Day of the newest roster, when that is the last word on the seat. */
  lastConfirmed?: string;
  /** The day the member left the chamber, when the table has a later end or none. */
  endedOn?: string;
}

const isFromRoster = (row: Row): boolean => JSON.stringify(row.asserted_by ?? '').includes(ROSTER_SOURCE);

/** House codes start with "h" and Senate codes with "s". Joint committees have members of both. */
function chamberOf(committeeCode: string): string | undefined {
  if (/^h/i.test(committeeCode)) return 'House';
  return /^s/i.test(committeeCode) ? 'Senate' : undefined;
}

export function createSeatStatus(
  rows: readonly Row[],
  people: ReturnType<typeof indexPeople>
): (row: Row) => SeatStatus {
  const seatsByLastDay = new Map<string, number>();
  for (const row of rows) {
    if (row.relationship_type !== 'committee_member' || parseGraphBool(row.is_current) || !isFromRoster(row)) continue;
    const day = formatIsoDate(row.valid_through);
    seatsByLastDay.set(day, (seatsByLastDay.get(day) ?? 0) + 1);
  }
  const lastDay = [...seatsByLastDay.keys()].sort().pop() ?? '';
  const newestRoster = (seatsByLastDay.get(lastDay) ?? 0) >= FEWEST_SEATS_ON_ROSTER ? lastDay : '';
  return (row) => {
    const isOpen = parseGraphBool(row.is_current);
    const through = formatIsoDate(row.valid_through);
    const isOnNewestRoster = !isOpen && through !== '' && through === newestRoster && isFromRoster(row);
    if (!isOpen && !isOnNewestRoster) return { isCurrent: false };
    const person =
      people.byId.get(asString(row.subject_entity_id)) ??
      people.byExternal.get(asString(row.subject_identifier).toLowerCase());
    const chamber = chamberOf(asString(row.object_identifier));
    if (person && person.terms.length > 0 && !isServingInCongress(person, chamber)) {
      const left = person.terms.find((term) => (!chamber || term.chamber === chamber) && term.start <= person.asOf);
      return { isCurrent: false, ...(left ? { endedOn: left.end } : {}) };
    }
    return isOpen ? { isCurrent: true } : { isCurrent: true, lastConfirmed: newestRoster };
  };
}
