import type { CivicDestination } from '../../../types/navigation.ts';
import type { Person } from '../../directory.ts';
import type { MultiCatalogDataCache } from '../../graph/graphTypes.ts';

type Chamber = 'House' | 'Senate';

interface MemberResolveContext {
  state?: string;
  district?: string;
  date?: string;
}

export interface MemberLookup {
  resolveMember: (rawName: string, context?: MemberResolveContext) => CivicDestination | undefined;
}

interface SeatHolder {
  start: string;
  end: string;
  bioguide: string;
  /** First and last name as separate lowercase words, without titles or suffixes. */
  words: string[];
}

const TITLE_OR_SUFFIX = new Set([
  'hon', 'mr', 'mrs', 'ms', 'dr', 'rep', 'sen', 'representative', 'senator', 'jr', 'sr', 'ii', 'iii', 'iv',
]);

/** "Hon. Mark Dr Green" -> ["mark", "green"]. Hyphenated surnames stay one word. */
function memberNameWords(raw: string): string[] {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f.’']/g, '')
    .toLowerCase()
    .split(/[^a-z-]+/)
    .filter((word) => word && !TITLE_OR_SUFFIX.has(word));
}

function surname(words: string[]): string {
  return words[words.length - 1] ?? '';
}

function seatDistrict(district: string | number | null | undefined): string {
  const text = String(district ?? '').trim().toUpperCase();
  if (text === 'AL') return '0';
  return /^\d+$/.test(text) ? String(Number(text)) : text;
}

function indexSeats(people: Iterable<Person>, chamber: Chamber): Map<string, SeatHolder[]> {
  const seats = new Map<string, SeatHolder[]>();
  for (const person of people) {
    if (!person.bioguide) continue;
    for (const term of person.terms) {
      if (term.chamber.toLowerCase() !== chamber.toLowerCase()) continue;
      // Senators' reports do not give a state, so all senators share one list.
      const seat = chamber === 'House' ? `${term.state}|${seatDistrict(term.district)}` : '';
      const holders = seats.get(seat) ?? [];
      holders.push({ start: term.start, end: term.end, bioguide: person.bioguide, words: memberNameWords(person.name) });
      seats.set(seat, holders);
    }
  }
  return seats;
}

/**
 * Links a filer to a member by who held the seat on the filing date, not by name alone.
 * House: the state and district must match, and the filed name must hold the seat holder's
 * surname. Senate: the surname must match a senator serving that day; when two senators share
 * it, the first name decides. No date, no seat or more than one match gives no link.
 */
export function createMemberSeatLookup(
  multi: { people: Pick<MultiCatalogDataCache['people'], 'byId'> },
  chamber: Chamber
): MemberLookup {
  const seats = indexSeats(multi.people.byId.values(), chamber);
  return {
    resolveMember: (rawName, context) => {
      const date = context?.date?.slice(0, 10);
      if (!date || (chamber === 'House' && !context?.state)) return undefined;
      const seat = chamber === 'House' ? `${context?.state}|${seatDistrict(context?.district)}` : '';
      const filed = memberNameWords(rawName);
      const serving = (seats.get(seat) ?? []).filter((h) => h.start <= date && date <= h.end);
      let matches = serving.filter((h) =>
        chamber === 'House' ? filed.includes(surname(h.words)) : surname(filed) === surname(h.words)
      );
      if (new Set(matches.map((h) => h.bioguide)).size > 1) {
        matches = matches.filter((h) => h.words[0] === filed[0]);
      }
      const ids = new Set(matches.map((h) => h.bioguide));
      if (ids.size !== 1) return undefined;
      const [key] = ids;
      return { kind: 'archetype', archetype: 'member-of-congress', key };
    },
  };
}
