/**
 * Who leads each committee now. The relationship table keeps a title from any earlier Congress on
 * a seat that is still held, so a former chair would read as the chair. Titles of current seats
 * therefore come from the public committee roster, and only from there.
 */
import { CONGRESS_ROSTER_URLS } from '../../config/catalogUrls.ts';
import { asString } from '../../utils/civicPrimitives.ts';
import { ddkFetchJson } from '../../utils/ddkFetch.ts';

export interface RosterSeat {
  bioguide?: string;
  title?: string;
}

export type CommitteeRoster = Readonly<Record<string, readonly RosterSeat[]>>;

/** Title of a current member, by committee code and Bioguide ID. */
export type CommitteeTitles = ReadonlyMap<string, string>;

/** Congress has about 40 full committees, and each has a chair. Fewer means a broken download. */
const FEWEST_CHAIRS = 30;

/** "SSCM", "sscm" and "sscm00" are all the Senate Commerce Committee. */
const seatKey = (committeeCode: string, bioguide: string): string =>
  `${committeeCode.trim().toLowerCase().replace(/00$/, '')}:${bioguide.trim().toUpperCase()}`;

/** "Chairman" and "Vice Chairwoman" as "Chair" and "Vice Chair". */
const plainTitle = (title: string): string => title.trim().replace(/chair(?:man|woman|person)\b/gi, (word) => (word[0] === 'C' ? 'Chair' : 'chair'));

export function readCommitteeTitles(roster: CommitteeRoster): CommitteeTitles {
  const titles = new Map<string, string>();
  for (const [code, seats] of Object.entries(roster)) {
    for (const { bioguide, title } of seats) {
      if (bioguide && title) titles.set(seatKey(code, bioguide), plainTitle(title));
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

/** Rejects when the roster can't be read, so that no committee page shows an old chair. */
export async function loadCommitteeTitles(): Promise<CommitteeTitles> {
  const titles = readCommitteeTitles(await ddkFetchJson<CommitteeRoster>(CONGRESS_ROSTER_URLS.committees));
  const chairs = [...titles.values()].filter((title) => title === 'Chair').length;
  if (chairs < FEWEST_CHAIRS) throw new Error(`The committee roster names only ${chairs} chairs`);
  return titles;
}
