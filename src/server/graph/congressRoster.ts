/**
 * Who serves in Congress, from the public congress-legislators directory. Our catalog copies its
 * terms from there, but can be months behind, and a new senator would then read as a former one.
 */
import { CONGRESS_ROSTER_URLS } from '../../config/catalogUrls.ts';
import { asString } from '../../utils/civicPrimitives.ts';
import { ddkFetchJson } from '../../utils/ddkFetch.ts';

type Row = Record<string, unknown>;

interface RosterEntry {
  id?: { bioguide?: string };
  name?: { official_full?: string; first?: string; last?: string };
  terms?: Row[];
}

const CHAMBERS: Readonly<Record<string, string>> = { sen: 'senate', rep: 'house' };
/** Congress has 535 voting members. A much shorter list is a broken download. */
const FEWEST_CURRENT_MEMBERS = 500;

/** Member rows with the shape of the catalog's own `members` table. */
export function readRoster(entries: readonly RosterEntry[]): Row[] {
  return entries.flatMap(({ id, name, terms }) => {
    if (!id?.bioguide || !terms?.length) return [];
    return [{
      bioguide_id: id.bioguide,
      name: name?.official_full || [name?.first, name?.last].filter(Boolean).join(' '),
      terms: terms.map((term) => ({
        chamber: CHAMBERS[asString(term.type)] ?? asString(term.type),
        state: term.state,
        district: term.district ?? null,
        party: term.party,
        start: term.start,
        end: term.end,
      })),
    }];
  });
}

/** The catalog's members with the directory's terms, and the members that the catalog lacks. */
export function mergeRoster(members: readonly Row[], roster: readonly Row[]): Row[] {
  const newer = new Map(roster.map((row) => [asString(row.bioguide_id), row]));
  const known = members.map((member) => {
    const id = asString(member.bioguide_id);
    const terms = newer.get(id)?.terms;
    newer.delete(id);
    return terms ? { ...member, terms } : member;
  });
  return [...known, ...newer.values()];
}

/** Rejects when either list can't be read, so that old terms never pass as current ones. */
export async function loadCongressRoster(): Promise<Row[]> {
  const [current, historical] = await Promise.all([
    ddkFetchJson<RosterEntry[]>(CONGRESS_ROSTER_URLS.current),
    ddkFetchJson<RosterEntry[]>(CONGRESS_ROSTER_URLS.historical),
  ]);
  if (current.length < FEWEST_CURRENT_MEMBERS) {
    throw new Error(`The list of current members holds only ${current.length} people`);
  }
  return readRoster([...historical, ...current]);
}
