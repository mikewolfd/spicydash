/**
 * Whether a committee seat is still held. The relationship table ends a seat on the day of the
 * last roster that it read, so a seat on that newest roster looks as if it ended then.
 */
import { asString, formatIsoDate } from '../../utils/civicPrimitives.ts';
import {
  congressionalDay,
  congressOn,
  congressStart,
  isCongressSettling,
  lastDayBeforeCongress,
} from '../../utils/congressCalendar.ts';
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
  /** The day the seat ended, when the table has another end or none. */
  endedOn?: string;
}

const isFromRoster = (row: Row): boolean => JSON.stringify(row.asserted_by ?? '').includes(ROSTER_SOURCE);

/** House codes start with "h" and Senate codes with "s". Joint committees have members of both. */
export function chamberOf(committeeCode: string): string | undefined {
  if (/^h/i.test(committeeCode)) return 'House';
  return /^s/i.test(committeeCode) ? 'Senate' : undefined;
}

/**
 * Each Congress sets its committees anew, over some weeks. Says whether this Congress has set a
 * committee yet: it has seats that began in it, or the chamber has them by the hundred.
 */
function createIsSet(rows: readonly Row[], start: string): (committeeCode: string) => boolean {
  const newSeats = new Map<string, number>();
  const count = (key: string): void => void newSeats.set(key, (newSeats.get(key) ?? 0) + 1);
  for (const row of rows) {
    if (row.relationship_type !== 'committee_member' || formatIsoDate(row.valid_from) < start) continue;
    const code = asString(row.object_identifier).toLowerCase();
    count(code);
    count(chamberOf(code) ?? '');
  }
  return (committeeCode) => {
    const chamber = chamberOf(committeeCode);
    return newSeats.has(committeeCode.toLowerCase()) || (chamber !== undefined && (newSeats.get(chamber) ?? 0) >= FEWEST_SEATS_ON_ROSTER);
  };
}

export function createSeatStatus(
  rows: readonly Row[],
  people: ReturnType<typeof indexPeople>,
  today = congressionalDay()
): (row: Row) => SeatStatus {
  const start = congressStart(congressOn(today));
  const isSet = createIsSet(rows, start);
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
    const committeeCode = asString(row.object_identifier);
    const chamber = chamberOf(committeeCode);
    if (person && person.terms.length > 0 && !isServingInCongress(person, chamber)) {
      const left = person.terms.find((term) => (!chamber || term.chamber === chamber) && term.start <= person.asOf);
      return { isCurrent: false, ...(left ? { endedOn: left.end } : {}) };
    }
    if (isOpen) {
      const from = formatIsoDate(row.valid_from);
      const asOf = formatIsoDate(row.as_of);
      const refreshed = from >= start || (newestRoster !== '' && newestRoster >= start);
      const datedPrior = from !== '' ? from < start : (asOf !== '' && asOf < start);
      if (refreshed || !datedPrior) return { isCurrent: true };
      return isSet(committeeCode) || !isCongressSettling(today)
        ? { isCurrent: false, endedOn: start }
        : { isCurrent: true, lastConfirmed: lastDayBeforeCongress(today) };
    }
    if (newestRoster < start && (isSet(committeeCode) || !isCongressSettling(today))) return { isCurrent: false, endedOn: start };
    return { isCurrent: true, lastConfirmed: newestRoster };
  };
}
