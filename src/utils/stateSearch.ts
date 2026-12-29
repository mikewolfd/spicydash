/** Searches by state or district: "Texas", "Ohio senators", "TX-02 representative". */
import { parseDistrictCode } from './districtParser.ts';
import { formatOrdinal } from './civicPrimitives.ts';
import type { RankableSearchMatch, SeatHeld } from './searchRanking.ts';

type LawmakerKind = 'Senate' | 'House' | 'Congress';

export interface StateSearch {
  place: NonNullable<ReturnType<typeof parseDistrictCode>>;
  /** Which lawmakers the query asks for, or null when it names only the place. */
  chamber: LawmakerKind | null;
}

const LAWMAKER_WORDS: readonly (readonly [words: RegExp, kind: LawmakerKind])[] = [
  [/\b(?:u\.?s\.?\s+)?(?:senators?|senate)\b/gi, 'Senate'],
  [/\b(?:u\.?s\.?\s+)?(?:house\s+members?|representatives?|reps?|congress(?:man|men|woman|women|person|people))\b\.?/gi, 'House'],
  [/\b(?:lawmakers?|members?\s+of\s+congress|(?:congressional\s+)?delegation)\b/gi, 'Congress'],
];

/** Null when the query is anything other than a place, with or without a word for its lawmakers. */
export function parseStateSearch(rawQuery: string): StateSearch | null {
  let rest = rawQuery;
  let chamber: LawmakerKind | null = null;
  for (const [words, kind] of LAWMAKER_WORDS) {
    const without = rest.replace(words, ' ');
    if (without === rest) continue;
    if (chamber) return null;
    rest = without;
    chamber = kind;
  }
  rest = rest.replace(/^\s*(?:from|for|of|in)\s+/i, '').replace(/\s+(?:from|for|of|in)\s*$/i, '').trim();
  // "in", "or" and "ok" are words as well as state codes.
  if (!chamber && rest.length <= 2) return null;
  const place = parseDistrictCode(rest);
  return place ? { place, chamber } : null;
}

interface StateMatches {
  /** Shown before the other results. */
  first: RankableSearchMatch[];
  /** Shown after them. */
  then: RankableSearchMatch[];
}

function describeHeldSeat({ chamber, district, fromEndedCongress }: SeatHeld, stateName: string): string {
  if (fromEndedCongress) {
    const congress = `${formatOrdinal(fromEndedCongress)} Congress`;
    if (chamber === 'Senate') return `Senator from ${stateName} in the ${congress}`;
    return district
      ? `Represented the ${formatOrdinal(district)} district of ${stateName} in the ${congress}`
      : `Represented ${stateName} in the ${congress}`;
  }
  if (chamber === 'Senate') return `Senator from ${stateName}`;
  return district ? `Represents the ${formatOrdinal(district)} district of ${stateName}` : `Represents ${stateName}`;
}

/** The place, and the people who hold its seats in Congress now. */
export function matchState(
  { place, chamber }: StateSearch,
  people: readonly RankableSearchMatch[]
): StateMatches {
  const { stateAbbr, stateName, districtNum, districtPadded } = place;
  const lawmakers = people
    .flatMap((person) => {
      const seat = person.rank?.seat;
      if (!seat || seat.state !== stateAbbr) return [];
      return [{ match: { ...person, matchReason: describeHeldSeat(seat, stateName) }, seat }];
    })
    .sort((a, b) => (a.seat.district ?? 0) - (b.seat.district ?? 0) || a.match.title.localeCompare(b.match.title));
  const senators = lawmakers.filter(({ seat }) => seat.chamber === 'Senate').map(({ match }) => match);
  const representatives = lawmakers
    .filter(({ seat }) => seat.chamber === 'House' && (districtNum === null || seat.district === districtNum))
    .map(({ match }) => match);
  const placePage: RankableSearchMatch = {
    key: districtPadded ? `${stateAbbr}-${districtPadded}` : stateAbbr,
    archetype: 'place-district',
    archetypeLabel: districtPadded ? 'Congressional district' : 'State',
    engineGroup: 'geography',
    title: place.displayLabel,
    subtitle: 'Population, elections and federal buildings',
    catalog: 'spicygov',
    matchReason: 'Place',
  };
  if (chamber === 'Senate') return { first: [...senators, placePage], then: [] };
  if (chamber === 'House') return { first: [...representatives, placePage], then: [] };
  if (chamber === 'Congress') return { first: [...senators, ...representatives, placePage], then: [] };
  return districtNum === null
    ? { first: [placePage, ...senators], then: representatives }
    : { first: [placePage, ...representatives], then: senators };
}
