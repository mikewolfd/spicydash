/**
 * Who leads each committee now. The relationship table keeps a title from any earlier Congress on
 * a seat that is still held, so a former chair would read as the chair. Titles of current seats
 * therefore come from the public committee roster, and only from there.
 */
import { CONGRESS_ROSTER_URLS } from '../../config/catalogUrls.ts';
import { asString, formatOrdinal } from '../../utils/civicPrimitives.ts';
import { congressOn, congressStart, isCongressSettling } from '../../utils/congressCalendar.ts';
import { ddkFetchJson } from '../../utils/ddkFetch.ts';
import { chamberOf } from './committeeSeats.ts';

type Row = Record<string, unknown>;

export interface RosterSeat {
  bioguide?: string;
  title?: string;
}

export type CommitteeRoster = Readonly<Record<string, readonly RosterSeat[]>>;

/** Title of a current member, by committee code and Bioguide ID. */
export type CommitteeTitles = ReadonlyMap<string, string>;

/** Congress has about 40 full committees, and each has a chair. Fewer means a broken download. */
const FEWEST_CHAIRS = 30;
/** One or two people can leave between updates. More on one day means that the list is from the last Congress. */
const FEWEST_DEPARTED = 3;

/** "SSCM", "sscm" and "sscm00" are all the Senate Commerce Committee. */
const seatKey = (committeeCode: string, bioguide: string): string =>
  `${committeeCode.trim().toLowerCase().replace(/00$/, '')}:${bioguide.trim().toUpperCase()}`;

/** "Chairman" and "Vice Chairwoman" as "Chair" and "Vice Chair". */
const plainTitle = (title: string): string => title.trim().replace(/chair(?:man|woman|person)\b/gi, (word) => (word[0] === 'C' ? 'Chair' : 'chair'));

/** Chambers whose list still seats members who left when the last Congress ended. */
function chambersWithOldList(roster: CommitteeRoster, members: readonly Row[], today: string): Set<string | undefined> {
  const start = congressStart(congressOn(today));
  const departed = new Set(
    members
      .filter(({ terms }) => {
        const ends = ((terms as Row[] | undefined) ?? []).map((term) => asString(term.end));
        return ends.includes(start) && !ends.some((end) => end > start);
      })
      .map(({ bioguide_id }) => asString(bioguide_id))
  );
  const seated = new Map<string | undefined, Set<string>>();
  for (const [code, seats] of Object.entries(roster)) {
    const chamber = chamberOf(code);
    const gone = seated.get(chamber) ?? new Set<string>();
    for (const { bioguide } of seats) if (bioguide && departed.has(bioguide)) gone.add(bioguide);
    seated.set(chamber, gone);
  }
  return new Set([...seated].filter(([, gone]) => gone.size >= FEWEST_DEPARTED).map(([chamber]) => chamber));
}

/** `members` are the rows of the members' list, which tell whether the committee list is out of date. */
export function readCommitteeTitles(roster: CommitteeRoster, members: readonly Row[] = [], today = new Date().toISOString().slice(0, 10)): CommitteeTitles {
  const oldLists = chambersWithOldList(roster, members, today);
  const oldCongress = ` in the ${formatOrdinal(congressOn(today) - 1)} Congress`;
  const titles = new Map<string, string>();
  for (const [code, seats] of Object.entries(roster)) {
    const chamber = chamberOf(code);
    const isOld =
      chamber === undefined
        ? oldLists.has('House') || oldLists.has('Senate') || oldLists.has(undefined)
        : oldLists.has(chamber);
    const suffix = isOld ? oldCongress : '';
    for (const { bioguide, title } of seats) {
      if (bioguide && title) titles.set(seatKey(code, bioguide), plainTitle(title) + suffix);
    }
  }
  return titles;
}

export function currentCommitteeTitle(titles: CommitteeTitles, committeeCode: string, bioguide: string): string | undefined {
  return titles.get(seatKey(committeeCode, bioguide));
}

/** The table's "Title Chair; rank 1" on a seat that has ended, as "Former chair". */
export function formerCommitteeTitle(roleDetail: unknown): string | undefined {
  const title = asString(roleDetail).match(/^Title\s+(?:\(inferred\)\s*)?([^;]+)/i)?.[1].trim();
  return title ? `Former ${plainTitle(title).toLowerCase()}` : undefined;
}

/** Few chairs mean a broken download, except in the weeks when a new Congress is still choosing them. */
export function requireChairs(roster: CommitteeRoster, today: string): CommitteeRoster {
  const chairs = Object.values(roster).flat().filter(({ title }) => title && plainTitle(title) === 'Chair').length;
  if (chairs < FEWEST_CHAIRS && !isCongressSettling(today)) throw new Error(`The committee roster names only ${chairs} chairs`);
  return roster;
}

/** Rejects when the roster can't be read, so that no committee page shows an old chair. */
export async function loadCommitteeRoster(today: string): Promise<CommitteeRoster> {
  return requireChairs(await ddkFetchJson<CommitteeRoster>(CONGRESS_ROSTER_URLS.committees), today);
}
