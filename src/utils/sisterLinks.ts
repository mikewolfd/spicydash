import { SISTER_SITES, type SisterSite } from '../data/sisterSites.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import { US_STATE_BY_ABBR } from './districtParser.ts';

/** One line that sends a reader to the page of a sister site that carries on from this one. */
export interface SisterLink {
  site: SisterSite;
  question: string;
  /** The words that link, before the name of the site. */
  action: string;
  url: string;
}

/** SpicyGov Congress starts in 2019, with the 116th Congress. */
const FIRST_CONGRESS_COVERED = 116;

/** The places checked to have a page there: the states, D.C. and Puerto Rico. */
const PLACES_WITHOUT_PAGE: ReadonlySet<string> = new Set(['AS', 'GU', 'MP', 'VI']);

/** Names of policy topics that are about how people vote. */
const ELECTION_TOPIC = /\b(?:elections?|voting|voters?|ballots?)\b/i;

const ELECTION_DASHBOARDS: ReadonlySet<string> = new Set([
  'lobbying-and-outside-spending',
  'campaign-committees-and-groups',
]);

function electionsLink(path = '', place = 'your state'): SisterLink {
  const site = SISTER_SITES.elections;
  return { site, question: `How were elections run in ${place}?`, action: 'See ballots, voter lists and polling places', url: `${site.url}${path}` };
}

function hearingsLink(path: string): SisterLink {
  const site = SISTER_SITES.congress;
  return { site, question: 'Who else did Congress hear from?', action: 'See hearings, their witnesses and the bills that came next', url: `${site.url}${path}` };
}

function billLink(key: string): SisterLink | undefined {
  const [, congress, type, number] = key.match(/^(\d{3})-([a-z]+)-([1-9]\d*)$/i) ?? [];
  if (!congress || Number(congress) < FIRST_CONGRESS_COVERED) return undefined;
  const site = SISTER_SITES.congress;
  return {
    site,
    question: 'Was there a hearing on this bill?',
    action: 'See which committees took it up and who spoke',
    url: `${site.url}bills/${congress}/${type.toLowerCase()}${number}/`,
  };
}

/** The line for a hearing: its own page there when we know which meeting it was, else that Congress's list. */
function hearingLink(key: string, congressEventId?: string): SisterLink | undefined {
  const congress = key.match(/^CHRG-(\d{3})/i)?.[1];
  if (!congress || Number(congress) < FIRST_CONGRESS_COVERED) return undefined;
  if (!congressEventId) return hearingsLink(`hearings/${congress}/`);
  const site = SISTER_SITES.congress;
  return {
    site,
    question: 'What else is on record for this hearing?',
    action: 'See its witnesses, their documents and its bills',
    url: `${site.url}hearings/${encodeURIComponent(congressEventId)}/`,
  };
}

type RecordFacts = Pick<LiveArchetypeDossier, 'archetype' | 'key' | 'congressEventId'>;

/** The line for a record's page, or nothing where neither site has more on it. */
export function sisterLinkOfRecord({ archetype, key, congressEventId }: RecordFacts): SisterLink | undefined {
  if (archetype === 'bill-diff') return billLink(key);
  if (archetype === 'hearing-video') return hearingLink(key, congressEventId);
  if (archetype === 'place-district') {
    const state = key.slice(0, 2).toUpperCase();
    const name = US_STATE_BY_ABBR[state]?.name;
    if (!name || PLACES_WITHOUT_PAGE.has(state)) return undefined;
    return electionsLink(`places/${state.toLowerCase()}/`, state === 'DC' ? `the ${name}` : name);
  }
  return undefined;
}

export function sisterLinkOfTopic(name: string): SisterLink | undefined {
  return ELECTION_TOPIC.test(name) ? electionsLink() : undefined;
}

export function sisterLinkOfDashboard(slug: string): SisterLink | undefined {
  if (slug === 'hearings-and-witnesses') return hearingsLink('hearings/');
  return ELECTION_DASHBOARDS.has(slug) ? electionsLink() : undefined;
}
