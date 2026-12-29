import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { EntityArchetypeId } from '../../../types/navigation.ts';
import type {
  GraphEdgeRecord,
  GraphNodeSummary,
} from '../../../types/graph.ts';
import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import { edgesOfRecord } from '../../../utils/edgeLookup.ts';
import { congressOn, congressStart } from '../../../utils/congressCalendar.ts';
import { normalizeEntityMatchText } from '../../../utils/entityGraphMatching.ts';
import { formatNominationRecordLabel } from '../../../utils/federalAgencyProfile.ts';
import {
  personSummary,
  personType,
  type CommitteeEntry,
} from '../../directory.ts';
import {
  archetypeForOrgKind,
  formatOrgKindLabel,
  uniqueCommitteeByName,
} from '../../graph/graphIndexBuilders.ts';
import type { OrgEntityMeta, ParentOrgSummary } from '../../graph/graphTypes.ts';
import { findParentOrg, type RecordDirectory } from '../../graph/recordDirectory.ts';
import type { CandidateMatch } from '../dossierContext.ts';
import { resolveExactEntityId } from '../exactEntityIds.ts';

const MAX_EDGES_SHOWN = 250;

/** DirectoryNames scores a published name at 100 and a published alternate name at 95. */
const PUBLISHED_NAME_SCORE = 95;

const PEOPLE_ARCHETYPES: ReadonlySet<EntityArchetypeId> = new Set([
  'member-of-congress',
  'federal-judge',
  'executive-official',
  'lobbyist-witness',
  'corporate-insider',
]);

type IndexedPersonRecord = NonNullable<
  ReturnType<RecordDirectory['people']['byId']['get']>
>;

/** Counts of one relationship type, by which side of it this record is on. */
export interface DirectionalCount {
  asSubject: number;
  asObject: number;
}

export function findSeatsCongress(
  edges: readonly GraphEdgeRecord[],
  today?: string
): {
  seatsFromCongress?: number;
  seatsPartial?: boolean;
} {
  const congress = congressOn(today);
  const start = congressStart(congress);
  const seats = edges.filter((edge) => edge.relationshipType === 'committee_member' && edge.isCurrent);
  const oldCount = seats.filter(({ lastConfirmed }) => Boolean(lastConfirmed && lastConfirmed < start)).length;
  if (oldCount === 0) return {};
  return { seatsFromCongress: congress - 1, seatsPartial: oldCount < seats.length };
}

export interface ResolvedEntityGraphRecord {
  key: string;
  resolvedOrg: OrgEntityMeta | undefined;
  exactCommittee: CommitteeEntry | undefined;
  committeeOrg: string | undefined;
  person: IndexedPersonRecord | undefined;
  canonicalEntityId: string | undefined;
  /** Several directory records publish the requested name, so none was chosen. */
  nameCandidates: CandidateMatch[];
  /** Every relationship of this record, current and most recent first. */
  allEdges: GraphEdgeRecord[];
  matchedEdges: GraphEdgeRecord[];
  relationCounts: Map<string, DirectionalCount>;
  currentCommitteeSeats: number;
  /** Set when some or all of those seats are from the last Congress. */
  seatsFromCongress?: number;
  /** True when new-Congress seats sit alongside un-updated prior-Congress seats. */
  seatsPartial?: boolean;
  parentOrg: ParentOrgSummary | undefined;
  conflictCount: number;
  nominationTitle: string | null;
  displayTitle: string;
  resolvedGraphNode: GraphNodeSummary | null;
  isUnresolvedEntity: boolean;
}

const isOfficialIdLike = (key: string): boolean =>
  /^(?:org|person|urn):/i.test(key) || !/[a-z]/i.test(key);

/** Every directory record of the requested kind that publishes exactly this name. */
export function findEntitiesByPublishedName(
  data: RecordDirectory,
  archetype: EntityArchetypeId,
  key: string
): CandidateMatch[] {
  if (isOfficialIdLike(key.trim())) return [];
  const wantsPerson = PEOPLE_ARCHETYPES.has(archetype);
  const matches: CandidateMatch[] = [];
  for (const [id, hit] of data.names.search(key)) {
    // Below this score a hit is a partial match or a guessed nickname.
    if (hit.score < PUBLISHED_NAME_SCORE) continue;
    const person = wantsPerson ? data.people.byId.get(id) : undefined;
    if (person) {
      matches.push({
        key: id,
        archetype: personType(person).archetype,
        name: normalizeDisplayName(person.name),
        detail: personSummary(person),
      });
      continue;
    }
    const org = wantsPerson ? undefined : data.orgMetaById.get(id);
    if (!org || archetypeForOrgKind(org.orgKind, data.agencyByOrg.has(id)) !== archetype) continue;
    matches.push({
      key: id,
      name: normalizeDisplayName(org.canonicalName),
      detail: [
        formatOrgKindLabel(org.orgKind),
        org.state,
        org.edgeCount > 0
          ? `${org.edgeCount.toLocaleString('en-US')}+ connections`
          : '',
      ]
        .filter(Boolean)
        .join(' · '),
    });
  }
  return matches.sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
}

interface ResolvedIdentity {
  org?: OrgEntityMeta;
  committee?: CommitteeEntry;
  committeeOrg?: string;
  person?: IndexedPersonRecord;
  /** An ID that has relationships but no directory entry of its own. */
  graphId?: string;
}

function resolveById(
  data: RecordDirectory,
  archetype: EntityArchetypeId,
  key: string
): ResolvedIdentity {
  const lowerKey = key.toLowerCase();
  const nominee = data.externalEntityIdMap?.get(`senate_nomination:${lowerKey}`);
  const entityId = nominee ?? resolveExactEntityId(data, archetype, key) ?? undefined;
  let org =
    data.orgMetaById.get(key) ??
    data.orgMetaById.get(
      entityId ??
        data.orgIdByExternalId.get(lowerKey) ??
        data.committeeOrgIdByCode.get(lowerKey) ??
        ''
    );
  const committee =
    archetype === 'congressional-committee' || org?.committeeSystemCode
      ? data.committees.lookup(key) ??
        data.committees.lookup(org?.committeeSystemCode ?? '') ??
        uniqueCommitteeByName(data.congressionalCommittees, normalizeEntityMatchText(key))
      : undefined;
  const committeeOrg = committee
    ? data.committeeOrgIdByCode.get(committee.system_code.toLowerCase())
    : undefined;
  if (committeeOrg) org = data.orgMetaById.get(committeeOrg);
  const person =
    data.people.byId.get(lowerKey) ??
    data.people.byExternal.get(lowerKey) ??
    data.people.byId.get(entityId ?? '');
  const graphId = data.csrIndex.getNodeById(key)?.id;
  return { org, committee, committeeOrg, person, graphId };
}

const hasIdentity = (identity: ResolvedIdentity): boolean =>
  Boolean(identity.org || identity.committee || identity.person || identity.graphId);

function labelNominationEndpoints(edge: GraphEdgeRecord): GraphEdgeRecord {
  const isNomination = (id: string, label: string) =>
    Boolean(formatNominationRecordLabel(id) || formatNominationRecordLabel(label));
  return {
    ...edge,
    subjectKind: isNomination(edge.subjectId, edge.subjectLabel) ? 'nomination' : edge.subjectKind,
    objectKind: isNomination(edge.objectId, edge.objectLabel) ? 'nomination' : edge.objectKind,
    subjectLabel: normalizeDisplayName(
      formatNominationRecordLabel(edge.subjectLabel) ?? edge.subjectLabel
    ),
    objectLabel: normalizeDisplayName(
      formatNominationRecordLabel(edge.objectLabel) ?? edge.objectLabel
    ),
    roleDetail: cleanRoleDetail(edge.roleDetail),
  };
}

function countRelations(edges: GraphEdgeRecord[], entityId: string): Map<string, DirectionalCount> {
  const counts = new Map<string, DirectionalCount>();
  for (const edge of edges) {
    const count = counts.get(edge.relationshipType) ?? { asSubject: 0, asObject: 0 };
    if (edge.subjectId === entityId) count.asSubject += 1;
    else count.asObject += 1;
    counts.set(edge.relationshipType, count);
  }
  return counts;
}

/**
 * Finds the one directory record a key stands for: by official ID, or by a published name
 * that a single record carries. A shared name returns the candidates instead of a guess.
 */
export function resolveEntityGraphRecord(
  data: RecordDirectory,
  spec: ArchetypeSpec,
  archetype: EntityArchetypeId,
  key: string
): ResolvedEntityGraphRecord {
  let identity = resolveById(data, archetype, key);
  let nameCandidates: CandidateMatch[] = [];
  if (!hasIdentity(identity)) {
    const named = findEntitiesByPublishedName(data, archetype, key);
    if (named.length === 1) identity = resolveById(data, archetype, named[0].key);
    else nameCandidates = named;
  }

  const { org, committee, committeeOrg, person, graphId } = identity;
  const canonicalEntityId = org?.orgId ?? committeeOrg ?? person?.id ?? graphId;
  const allEdges = canonicalEntityId
    ? edgesOfRecord(data.edges, canonicalEntityId)
        .sort(
          (a, b) =>
            Number(Boolean(b.isCurrent)) - Number(Boolean(a.isCurrent)) ||
            (b.validFrom || '').localeCompare(a.validFrom || '') ||
            a.subjectLabel.localeCompare(b.subjectLabel)
        )
        .map(labelNominationEndpoints)
    : [];
  const matchedEdges = allEdges.slice(0, MAX_EDGES_SHOWN);

  const nominationTitle = formatNominationRecordLabel(key);
  const graphLabel = allEdges
    .map((e) => (e.subjectId === canonicalEntityId ? e.subjectLabel : e.objectLabel))
    .find(Boolean);
  const displayTitle =
    (canonicalEntityId ? nominationTitle : null) ??
    committee?.name ??
    org?.canonicalName ??
    person?.name ??
    graphLabel ??
    key;
  const resolvedGraphNode =
    canonicalEntityId && allEdges.length > 0 ? data.csrIndex.getNodeById(canonicalEntityId) : null;

  return {
    key,
    resolvedOrg: org,
    exactCommittee: committee,
    committeeOrg,
    person,
    canonicalEntityId,
    nameCandidates,
    allEdges,
    matchedEdges,
    relationCounts: canonicalEntityId ? countRelations(allEdges, canonicalEntityId) : new Map(),
    currentCommitteeSeats: allEdges.filter(
      (e) => e.relationshipType === 'committee_member' && e.isCurrent
    ).length,
    ...findSeatsCongress(allEdges),
    parentOrg:
      spec.supportsParentRollup && canonicalEntityId && allEdges.length > 0
        ? findParentOrg(data, canonicalEntityId)
        : undefined,
    conflictCount: allEdges.filter((e) => e.conflict).length,
    nominationTitle,
    displayTitle,
    resolvedGraphNode,
    isUnresolvedEntity: !hasIdentity(identity),
  };
}
