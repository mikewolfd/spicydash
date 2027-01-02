import { SITE_NAME } from '../../../data/siteName.ts';
import { endSentence } from '../../../utils/readerText.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import type { GraphEdgeRecord } from '../../../types/graph.ts';
import { formatReadableDate } from '../../../utils/homepageFormatting.ts';
import { capitalize, formatOrdinal } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatOrgKindLabel } from '../../graph/graphIndexBuilders.ts';
import { countOf, joinNames } from '../../../utils/joinNames.ts';
import type { ResolvedEntityGraphRecord } from './entityGraphResolver.ts';

const MAX_NAMES = 3;

/** The first few names as prose, then how many more there are. */
function nameAFew(names: string[]): string {
  const hidden = names.length - MAX_NAMES;
  return joinNames(hidden > 0 ? [...names.slice(0, MAX_NAMES), countOf(hidden, 'other')] : names);
}

/** Words that start the names of unrelated firms. */
const COMMON_FIRST_WORDS = new Set(['the', 'american', 'bank', 'capital', 'first', 'general', 'global', 'international', 'national', 'new', 'united', 'western']);
const FEWEST_IN_FAMILY = 3;

/** The most common first word of organizations' names, such as "Elliott", when several share one. */
export function sharedFirstWord(parties: readonly { id: string; name: string }[]): { word: string; count: number } | undefined {
  const counts = new Map<string, { word: string; count: number }>();
  for (const { id, name } of parties) {
    const word = id.startsWith('person:') ? '' : (normalizeDisplayName(name).match(/^[\p{L}\p{N}&'’-]{3,}/u)?.[0] ?? '');
    const key = word.toLowerCase();
    if (!key || COMMON_FIRST_WORDS.has(key)) continue;
    counts.set(key, { word, count: (counts.get(key)?.count ?? 0) + 1 });
  }
  const [most] = [...counts.values()].sort((a, b) => b.count - a.count);
  return most && most.count >= FEWEST_IN_FAMILY ? most : undefined;
}

/** Funds of one manager file separately. Counting them as separate owners would mislead. */
function nameOwners(owners: { id: string; name: string }[]): string {
  const family = owners.length > MAX_NAMES ? sharedFirstWord(owners) : undefined;
  if (!family) return nameAFew(owners.map(({ name }) => name));
  const rest = owners.length - family.count;
  return joinNames([`${family.count} owners whose names start with “${family.word}”`, ...(rest > 0 ? [countOf(rest, 'other')] : [])]);
}

/** The records on the far side of one relationship, each listed once. */
export function relatedParties(
  resolved: ResolvedEntityGraphRecord,
  relationshipType: string,
  side: 'subject' | 'object'
): { id: string; name: string }[] {
  const selfId = resolved.canonicalEntityId;
  const parties = new Map<string, string>();
  for (const edge of resolved.allEdges) {
    if (edge.relationshipType !== relationshipType) continue;
    const isSubject = edge.subjectId === selfId;
    if (isSubject !== (side === 'subject')) continue;
    const id = isSubject ? edge.objectId : edge.subjectId;
    if (!parties.has(id)) parties.set(id, isSubject ? edge.objectLabel : edge.subjectLabel);
  }
  return [...parties].map(([id, name]) => ({ id, name }));
}

function latestRelationshipDate(edges: GraphEdgeRecord[]): string {
  const latest = edges.reduce((max, e) => {
    const candidate = e.validThrough || e.validFrom || '';
    return /^\d{4}-\d{2}-\d{2}$/.test(candidate) && candidate > max ? candidate : max;
  }, '');
  return latest ? formatReadableDate(latest) : '';
}

type Sentence = (subject: string) => string;

/** Facts in reading order, without the final stop. Each takes a name for the record itself. */
function collectSentences(resolved: ResolvedEntityGraphRecord): Sentence[] {
  const { relationCounts, parentOrg, person, currentCommitteeSeats, seatsFromCongress, seatsPartial } = resolved;
  const oldCongress = seatsFromCongress ? `in the ${formatOrdinal(seatsFromCongress)} Congress` : '';
  const total = (type: string, side: 'asSubject' | 'asObject') =>
    relationCounts.get(type)?.[side] ?? 0;
  const names = (type: string, side: 'subject' | 'object') =>
    relatedParties(resolved, type, side).map((p) => p.name);
  const sentences: Sentence[] = [];

  const owners = relatedParties(resolved, 'ten_percent_owner_of', 'object');
  if (owners.length > 0) {
    sentences.push((it) => `${nameOwners(owners)} reported owning more than 10% of ${it}`);
  }
  const holdings = names('ten_percent_owner_of', 'subject');
  if (holdings.length > 0) {
    sentences.push((it) => `${it} reported owning more than 10% of ${nameAFew(holdings)}`);
  }
  if (parentOrg && !parentOrg.isSelfParent) {
    sentences.push(
      (it) => `${it} listed ${normalizeDisplayName(parentOrg.name)} as its ultimate parent organization`
    );
  } else if (parentOrg) {
    sentences.push(
      (it) =>
        `${countOf(parentOrg.subsidiaryCount, 'registered organization', 'registered organizations')} listed ${it} as the ultimate parent`
    );
  }
  const seats = total('committee_member', person ? 'asSubject' : 'asObject');
  if (person && currentCommitteeSeats > 0) {
    sentences.push(
      (it) => oldCongress
        ? seatsPartial
          ? `${it} has ${countOf(currentCommitteeSeats, 'committee assignment', 'committee assignments')} on record (some still from the ${formatOrdinal(seatsFromCongress!)} Congress)`
          : `${it} served on ${countOf(currentCommitteeSeats, 'committee', 'committees')} ${oldCongress}`
        : `${it} serves on ${countOf(currentCommitteeSeats, 'committee', 'committees')}`
    );
  } else if (!person && seats > 0) {
    sentences.push(
      (it) => oldCongress
        ? seatsPartial
          ? `${it} has ${countOf(currentCommitteeSeats, 'member', 'members')} on record (some still from the ${formatOrdinal(seatsFromCongress!)} Congress)`
          : `${it} had ${countOf(currentCommitteeSeats, 'member', 'members')} ${oldCongress}`
        : `${it} has ${countOf(currentCommitteeSeats, 'current member', 'current members')} on record`
    );
  }
  const judges = names('judge_of', 'object');
  if (judges.length > 0) {
    sentences.push(
      (it) => `${countOf(judges.length, 'federal judge is', 'federal judges are')} on record for ${it}`
    );
  }
  const benches = names('judge_of', 'subject');
  if (benches.length > 0) {
    sentences.push((it) => `${it} has been a judge of ${nameAFew(benches)}`);
  }
  const testified = resolved.allEdges.filter(
    (e) =>
      e.relationshipType === 'testified_representing' ||
      e.relationshipType === 'listed_affiliation_at_hearing'
  );
  if (testified.length > 0) {
    const primaryTestified = resolved.allEdges.filter((e) => e.relationshipType === 'testified_representing');
    const recencySource = testified;
    const displayCount = primaryTestified.length > 0 ? primaryTestified.length : testified.length;
    const once = displayCount === 1;
    const times = once ? 'once' : countOf(displayCount, 'time', 'times');
    const latest = latestRelationshipDate(recencySource);
    const recency = latest ? `${once ? '' : ', most recently'} ${latest.length === 4 ? 'in' : 'on'} ${latest}` : '';
    const represented = [
      ...names('testified_representing', 'subject'),
      ...names('listed_affiliation_at_hearing', 'subject'),
    ];
    const uniqueRepresented = [...new Set(represented)];
    sentences.push((it) =>
      total('testified_representing', 'asObject') > 0 || total('listed_affiliation_at_hearing', 'asObject') > 0
        ? `Witnesses for ${it} testified to Congress ${times}${recency}`
        : uniqueRepresented.length > 0
          ? `${it} testified to Congress ${times}${recency}, for ${nameAFew(uniqueRepresented)}`
          : `${it} testified to Congress ${times}${recency}`
    );
  }
  const pacs = names('connected_organization', 'object');
  if (pacs.length > 0) {
    sentences.push((it) => `Political committees connected to ${it}: ${nameAFew(pacs)}`);
  }
  const sponsors = names('connected_organization', 'subject');
  if (sponsors.length > 0) {
    sentences.push((it) => `${it} is a political committee connected to ${nameAFew(sponsors)}`);
  }
  const formerOfficials = names('former_official_of', 'object');
  if (formerOfficials.length > 0) {
    sentences.push(
      (it) =>
        `${countOf(formerOfficials.length, 'lobbyist or former official lists', 'lobbyists or former officials list')} past service at ${it}`
    );
  }
  const formerPosts = names('former_official_of', 'subject');
  if (formerPosts.length > 0) {
    sentences.push((it) => `${it} lists past government service at ${nameAFew(formerPosts)}`);
  }
  return sentences;
}

function subjectAgain(resolved: ResolvedEntityGraphRecord): string {
  if (resolved.person) return 'this person';
  if (resolved.exactCommittee) return 'the committee';
  return resolved.resolvedOrg?.orgKind === 'court' ? 'the court' : 'the organization';
}

/** Opens with what the records say about this person or organization, not with row counts. */
export function describeEntity(resolved: ResolvedEntityGraphRecord): string {
  const { resolvedOrg, exactCommittee, person, allEdges, conflictCount } = resolved;
  // A nomination page is about its nominee.
  const title = normalizeDisplayName(person?.name ?? resolved.displayTitle);
  const facts = collectSentences(resolved)
    .slice(0, 3)
    .map((sentence, index) =>
      endSentence(index === 0 ? sentence(title) : capitalize(sentence(subjectAgain(resolved))))
    );

  if (facts.length === 0) {
    const kind = resolvedOrg
      ? formatOrgKindLabel(resolvedOrg.orgKind)
      : exactCommittee
        ? `${exactCommittee.is_current ? 'Active' : 'Historical'} congressional committee`
        : '';
    const listing = `${title}${kind ? ` (${kind})` : ''}`;
    facts.push(
      allEdges.length > 0
        ? `${listing} has ${countOf(allEdges.length, 'main connection', 'main connections')} to other people or organizations on record.`
        : `${listing} is in a public registry. No other record on ${SITE_NAME} names it.`
    );
    if (allEdges.length === 0 && resolvedOrg) {
      facts.push('Registrations under the same name in other federal systems stay separate.');
    }
  }
  if (conflictCount > 0) {
    facts.push(
      `Two sources disagree about ${countOf(conflictCount, 'fact', 'facts')} here.`
    );
  }
  return facts.join(' ');
}

interface DirectionalStatText {
  label: string;
  unit: [singular: string, plural: string];
  note: string;
  source: string;
  /** Count people, companies or committees instead of rows. */
  distinct?: boolean;
}

/** The same relationship reads differently from each end, so each end has its own words. */
const DIRECTIONAL_STATS: Record<
  string,
  { asSubject: DirectionalStatText; asObject: DirectionalStatText }
> = {
  former_official_of: {
    asSubject: {
      label: 'Past government posts',
      unit: ['record', 'records'],
      note: 'Government service this person listed in lobbying disclosures.',
      source: 'Lobbying disclosures',
    },
    asObject: {
      label: 'Former officials',
      unit: ['record', 'records'],
      note: 'Former staff or officials listing prior service here.',
      source: 'Lobbying and former-official disclosures',
    },
  },
  testified_representing: {
    asSubject: {
      label: 'Congressional testimony',
      unit: ['appearance', 'appearances'],
      note: 'Hearings where this witness spoke for an organization.',
      source: 'Hearing witness lists',
    },
    asObject: {
      label: 'Congressional testimony',
      unit: ['appearance', 'appearances'],
      note: 'Witness appearances representing this organization.',
      source: 'Hearing witness lists',
    },
  },
  ten_percent_owner_of: {
    asSubject: {
      label: 'Stakes of more than 10%',
      unit: ['company', 'companies'],
      note: 'Companies this owner reported holding more than 10% of.',
      source: 'SEC ownership reports',
      distinct: true,
    },
    asObject: {
      label: 'Owners of more than 10%',
      unit: ['owner', 'owners'],
      note: 'Owners that reported holding more than 10%. Funds of one manager can each count as an owner.',
      source: 'SEC ownership reports',
      distinct: true,
    },
  },
  connected_organization: {
    asSubject: {
      label: 'Connected organizations',
      unit: ['organization', 'organizations'],
      note: 'Organizations this political committee named as connected.',
      source: 'FEC registrations',
      distinct: true,
    },
    asObject: {
      label: 'Connected PACs',
      unit: ['committee', 'committees'],
      note: 'Political committees that name this organization as connected.',
      source: 'FEC registrations',
      distinct: true,
    },
  },
};

export function buildDirectionalStats(
  resolved: ResolvedEntityGraphRecord,
  asOfPhrase: string
): LiveArchetypeDossier['stats'] {
  return Object.entries(DIRECTIONAL_STATS).flatMap(([type, texts]) =>
    (['asObject', 'asSubject'] as const).flatMap((side) => {
      const rows = resolved.relationCounts.get(type)?.[side] ?? 0;
      if (rows === 0) return [];
      const text = texts[side];
      const value = text.distinct
        ? relatedParties(resolved, type, side === 'asSubject' ? 'subject' : 'object').length
        : rows;
      return [
        {
          label: text.label,
          value: value.toLocaleString('en-US'),
          unit: value === 1 ? text.unit[0] : text.unit[1],
          scopeNote: [text.source, asOfPhrase].filter(Boolean).join(' · '),
          targetSectionId: 'profile-relationships',
          filterRole: type,
          plainNote: text.note,
          stafferNote: `${type} edges, record as ${side === 'asSubject' ? 'subject' : 'object'}.`,
        },
      ];
    })
  );
}
