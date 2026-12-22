import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import type { GraphEdgeRecord } from '../../../types/graph.ts';
import { formatCleanDateToken } from '../../../utils/civicLabelFormatters.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatOrgKindLabel } from '../../graph/graphIndexBuilders.ts';
import { dossierCount } from '../dossierHelpers.ts';
import type { ResolvedEntityGraphRecord } from './entityGraphResolver.ts';

const MAX_NAMES = 3;

function joinNames(names: string[], total = names.length): string {
  const shown = names.slice(0, MAX_NAMES);
  const hidden = total - shown.length;
  const parts = hidden > 0 ? [...shown, dossierCount(hidden, 'other', 'others')] : shown;
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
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

function latestDate(edges: GraphEdgeRecord[]): string {
  const latest = edges.reduce((max, e) => ((e.validFrom ?? '') > max ? e.validFrom ?? '' : max), '');
  return formatCleanDateToken(latest);
}

type Sentence = (subject: string) => string;

/** Facts in reading order, without the final stop. Each takes a name for the record itself. */
function collectSentences(resolved: ResolvedEntityGraphRecord): Sentence[] {
  const { relationCounts, parentOrg, person, currentCommitteeSeats } = resolved;
  const total = (type: string, side: 'asSubject' | 'asObject') =>
    relationCounts.get(type)?.[side] ?? 0;
  const names = (type: string, side: 'subject' | 'object') =>
    relatedParties(resolved, type, side).map((p) => p.name);
  const sentences: Sentence[] = [];

  const owners = names('ten_percent_owner_of', 'object');
  if (owners.length > 0) {
    sentences.push((it) => `${joinNames(owners)} reported owning 10% or more of ${it}`);
  }
  const holdings = names('ten_percent_owner_of', 'subject');
  if (holdings.length > 0) {
    sentences.push((it) => `${it} reported owning 10% or more of ${joinNames(holdings)}`);
  }
  if (parentOrg && !parentOrg.isSelfParent) {
    sentences.push(
      (it) => `${it} listed ${normalizeDisplayName(parentOrg.name)} as its ultimate parent organization`
    );
  } else if (parentOrg) {
    sentences.push(
      (it) =>
        `${dossierCount(parentOrg.subsidiaryCount, 'registered organization', 'registered organizations')} listed ${it} as the ultimate parent`
    );
  }
  const seats = total('committee_member', person ? 'asSubject' : 'asObject');
  if (person && currentCommitteeSeats > 0) {
    sentences.push(
      (it) => `${it} serves on ${dossierCount(currentCommitteeSeats, 'committee', 'committees')}`
    );
  } else if (!person && seats > 0) {
    sentences.push(
      (it) => `${it} has ${dossierCount(currentCommitteeSeats, 'current member', 'current members')} on record`
    );
  }
  const judges = names('judge_of', 'object');
  if (judges.length > 0) {
    sentences.push(
      (it) => `${dossierCount(judges.length, 'federal judge is', 'federal judges are')} on record for ${it}`
    );
  }
  const benches = names('judge_of', 'subject');
  if (benches.length > 0) {
    sentences.push((it) => `${it} has been a judge of ${joinNames(benches)}`);
  }
  const testified = resolved.allEdges.filter((e) => e.relationshipType === 'testified_representing');
  if (testified.length > 0) {
    const times = dossierCount(testified.length, 'time', 'times');
    const latest = latestDate(testified);
    const recency = latest ? `, most recently ${latest.length === 4 ? 'in' : 'on'} ${latest}` : '';
    sentences.push((it) =>
      total('testified_representing', 'asObject') > 0
        ? `Witnesses for ${it} testified to Congress ${times}${recency}`
        : `${it} testified to Congress ${times}${recency}, for ${joinNames(names('testified_representing', 'subject'))}`
    );
  }
  const pacs = names('connected_organization', 'object');
  if (pacs.length > 0) {
    sentences.push((it) => `Political committees connected to ${it}: ${joinNames(pacs)}`);
  }
  const sponsors = names('connected_organization', 'subject');
  if (sponsors.length > 0) {
    sentences.push((it) => `${it} is a political committee connected to ${joinNames(sponsors)}`);
  }
  const formerOfficials = names('former_official_of', 'object');
  if (formerOfficials.length > 0) {
    sentences.push(
      (it) =>
        `${dossierCount(formerOfficials.length, 'lobbyist or former official lists', 'lobbyists or former officials list')} past service at ${it}`
    );
  }
  const formerPosts = names('former_official_of', 'subject');
  if (formerPosts.length > 0) {
    sentences.push((it) => `${it} lists past government service at ${joinNames(formerPosts)}`);
  }
  return sentences;
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Names such as "Southern Co." already end a sentence. */
const endSentence = (text: string): string => (text.endsWith('.') ? text : `${text}.`);

function laterMention(resolved: ResolvedEntityGraphRecord): string {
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
      endSentence(index === 0 ? sentence(title) : capitalize(sentence(laterMention(resolved))))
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
        ? `${listing} has ${dossierCount(allEdges.length, 'linked public record', 'linked public records')}.`
        : `${listing} is in the directory. Our records show no ties to other people or organizations yet.`
    );
    if (allEdges.length === 0 && resolvedOrg) {
      facts.push('Registrations under the same name in other federal systems stay separate.');
    }
  }
  if (conflictCount > 0) {
    facts.push(
      `Two sources disagree about ${dossierCount(conflictCount, 'linked record', 'linked records')}.`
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
      label: 'Stakes of 10% or more',
      unit: ['company', 'companies'],
      note: 'Companies this owner reported holding 10% or more of.',
      source: 'SEC ownership reports',
      distinct: true,
    },
    asObject: {
      label: 'Owners of 10% or more',
      unit: ['owner', 'owners'],
      note: 'Owners that reported holding 10% or more.',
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
