/**
 * One page of a record's relationships: filters, order, grouping and names. The browser runs it
 * on the relationships the build published for the record.
 */
import type { EntityRelationshipsPageResponse, GraphEdgeRecord } from '../types/graph.ts';
import type { CivicDestination } from '../types/navigation.ts';
import { cleanRoleDetail, readRoleDetail, normalizeDisplayName } from './displayNormalization.ts';
import { normalizeEntityMatchText, type EntityGraphMatchCandidate } from './entityGraphMatching.ts';
import { formatNominationRecordLabel } from './federalAgencyProfile.ts';
import { formatRelationshipLabel } from './formatters.ts';
import { knownIsoDate } from './recordDates.ts';
import { leaderRank } from './relationshipGrouping.ts';

/** True for an endpoint that the source names only by a number or a hash. */
export function isOpaqueEndpointId(val: string): boolean {
  return /^[0-9a-f]{10,}$/i.test(val.trim()) || /^\d{3,}$/.test(val.trim());
}

/** Plain name for an endpoint the source lists only by number. Never shows the number. */
export function humanizeRelationshipEndpointLabel(
  label: string,
  relType: string,
  roleDetail?: string,
  date?: string
): string {
  const trimmed = label.trim();
  const nomLabel = formatNominationRecordLabel(trimmed);
  if (nomLabel) return nomLabel;
  if (!isOpaqueEndpointId(trimmed)) return normalizeDisplayName(trimmed);
  const recorded = date ? ` (${date})` : '';
  if (relType === 'former_official_of') return `Unnamed former official${recorded}`;
  if (relType === 'testified_representing') {
    const cleanRole = cleanRoleDetail(roleDetail);
    if (cleanRole && cleanRole.length <= 48) return `Unnamed witness: ${cleanRole}`;
    return `Unnamed witness${recorded}`;
  }
  return `Unnamed record${recorded}`;
}

interface RelationshipPageParams {
  rawAllEdges: GraphEdgeRecord[];
  canonicalId?: string;
  key: string;
  entityTitle: string;
  q?: string;
  role?: string;
  page?: number;
  /** People or organizations on one page, each with every record, so nobody is split over two pages. */
  pageSize?: number;
  degreeOf: (id: string) => number;
}

/** Counts added to the shared response type. `relationships` holds each connection's records together. */
export interface RelationshipPageCounts {
  /** People and organizations that match the current filter, on all pages. */
  connectionTotal: number;
  /** Position of this page's first and last record among the matching records. 0 when empty. */
  firstRecord: number;
  lastRecord: number;
}

type EdgeTest = (edge: GraphEdgeRecord) => boolean;

/** The record at the other end of a relationship from the profile. */
function counterpartOf(edge: GraphEdgeRecord, selfId: string): { id: string; label: string } {
  return edge.objectId.trim().toLowerCase() === selfId
    ? { id: edge.subjectId, label: edge.subjectLabel }
    : { id: edge.objectId, label: edge.objectLabel };
}

/** Named, current, recent and well-connected records first. A committee's leaders come before its members. */
function sortRelationships<T extends GraphEdgeRecord>(
  edges: T[],
  selfId: string,
  degreeOf: (id: string) => number
): T[] {
  const unnamedEnds = (e: GraphEdgeRecord) =>
    Number(isOpaqueEndpointId(e.subjectLabel)) + Number(isOpaqueEndpointId(e.objectLabel));
  const dateOf = (e: GraphEdgeRecord) => e.validFrom || e.validThrough || '';
  const rankOf = (e: GraphEdgeRecord) => leaderRank(e, e.objectId.trim().toLowerCase() === selfId);
  return [...edges].sort(
    (a, b) =>
      unnamedEnds(a) - unnamedEnds(b) ||
      Number(Boolean(b.isCurrent)) - Number(Boolean(a.isCurrent)) ||
      rankOf(a) - rankOf(b) ||
      dateOf(b).localeCompare(dateOf(a)) ||
      degreeOf(counterpartOf(b, selfId).id) - degreeOf(counterpartOf(a, selfId).id) ||
      a.subjectLabel.localeCompare(b.subjectLabel)
  );
}

/** Puts all records of one person or organization together, in the order of its first record. */
function groupByConnection<T extends GraphEdgeRecord>(edges: T[], selfId: string): T[][] {
  const groups = new Map<string, T[]>();
  for (const edge of edges) {
    const { id, label } = counterpartOf(edge, selfId);
    const key = id.trim() || `name:${normalizeEntityMatchText(label)}`;
    const group = groups.get(key);
    if (group) group.push(edge);
    else groups.set(key, [edge]);
  }
  return Array.from(groups.values());
}

/**
 * Which role filter a record belongs to, with the filter's label. The label is worded for
 * the record at the other end: a company's page lists "Board director", not "Board seat".
 */
function roleOf(edge: GraphEdgeRecord, selfId: string): { role: string; label: string } {
  if (edge.relationshipType === 'committee_member') {
    return edge.isCurrent
      ? { role: 'committee_member:current', label: 'Current membership' }
      : { role: 'committee_member:former', label: 'Former membership' };
  }
  if (edge.relationshipType === 'ultimate_parent' && edge.objectId.trim().toLowerCase() === selfId) {
    return { role: 'subsidiary_of', label: 'Subsidiary' };
  }
  const side = edge.objectId.trim().toLowerCase() === selfId ? 'object' : 'subject';
  return { role: edge.relationshipType, label: formatRelationshipLabel(edge.relationshipType, side) };
}

function countRoles(edges: GraphEdgeRecord[], selfId: string): EntityRelationshipsPageResponse['roleCounts'] {
  const counts = new Map<string, { role: string; label: string; count: number }>();
  for (const edge of edges) {
    const { role, label } = roleOf(edge, selfId);
    const known = counts.get(role);
    if (known) {
      known.count += 1;
      // One filter covers both directions, so its label must fit both.
      if (known.label !== label) known.label = formatRelationshipLabel(edge.relationshipType);
    } else counts.set(role, { role, label, count: 1 });
  }
  const roleCounts = Array.from(counts.values()).sort((a, b) => b.count - a.count);
  const disagreements = edges.filter((e) => e.conflict).length;
  if (disagreements > 0) {
    roleCounts.push({ role: 'conflict', label: 'Source disagreement', count: disagreements });
  }
  return roleCounts;
}

function roleTest(roleFilter: string, selfId: string): EdgeTest {
  if (roleFilter === 'all') return () => true;
  if (roleFilter === 'conflict') return (e) => e.conflict;
  // "committee_member" without a suffix covers current and former memberships.
  return (e) => roleOf(e, selfId).role === roleFilter || (roleFilter === 'committee_member' && e.relationshipType === roleFilter);
}

function textTest(query: string): EdgeTest {
  const q = query.toLowerCase();
  return (e) =>
    !q ||
    `${e.subjectLabel} ${e.objectLabel} ${e.roleDetail ?? ''} ${formatRelationshipLabel(e.relationshipType)} ${e.validFrom ?? ''} ${e.validThrough ?? ''}`
      .toLowerCase()
      .includes(q);
}

/** Replaces numbers and codes with plain names before a record is sent to readers. */
export function toReaderEdge(e: GraphEdgeRecord): GraphEdgeRecord {
  const isNomination = (id: string, label: string) =>
    Boolean(formatNominationRecordLabel(id) || formatNominationRecordLabel(label));
  const date = e.validFrom && knownIsoDate(e.validFrom, e.datePrecision ?? 'exact_day');
  const nameOf = (label: string) =>
    humanizeRelationshipEndpointLabel(label, e.relationshipType, e.roleDetail, date);
  return {
    ...e,
    subjectKind: isNomination(e.subjectId, e.subjectLabel) ? 'nomination' : e.subjectKind,
    objectKind: isNomination(e.objectId, e.objectLabel) ? 'nomination' : e.objectKind,
    subjectLabel: nameOf(e.subjectLabel),
    objectLabel: nameOf(e.objectLabel),
    ...readRoleDetail(e.roleDetail),
  };
}

export function paginateEntityRelationships(
  params: RelationshipPageParams
): Omit<EntityRelationshipsPageResponse, 'destinations'> & RelationshipPageCounts {
  const pageSize = Math.max(5, Math.min(100, params.pageSize ?? 25));
  const selfId = (params.canonicalId ?? params.key).trim().toLowerCase();
  const roleFilter = (params.role ?? 'all').trim() || 'all';
  const query = (params.q ?? '').trim();

  const hasRole = roleTest(roleFilter, selfId);
  const hasText = textTest(query);
  const matching = params.rawAllEdges.filter((e) => hasRole(e) && hasText(e));
  const connections = groupByConnection(sortRelationships(matching, selfId, params.degreeOf), selfId);

  const totalPages = Math.max(1, Math.ceil(connections.length / pageSize));
  const page = Math.max(1, Math.min(totalPages, params.page ?? 1));
  const start = (page - 1) * pageSize;
  const pageRecords = connections.slice(start, start + pageSize).flat();
  const recordsBefore = connections.slice(0, start).flat().length;

  return {
    key: params.canonicalId || params.key,
    title: normalizeDisplayName(params.entityTitle),
    totalRelationships: params.rawAllEdges.length,
    filteredTotal: matching.length,
    connectionTotal: connections.length,
    firstRecord: pageRecords.length > 0 ? recordsBefore + 1 : 0,
    lastRecord: recordsBefore + pageRecords.length,
    page,
    pageSize,
    totalPages,
    query,
    roleFilter,
    roleCounts: countRoles(params.rawAllEdges, selfId),
    relationships: pageRecords.map(toReaderEdge),
  };
}

/** Another record that has the requested name, with its page. */
export type RelationshipCandidate = EntityGraphMatchCandidate & { destination: CivicDestination };

/** Everything a record's relationship list needs, for any filter or page. */
export interface EntityRelationshipSet {
  canonicalId?: string;
  entityTitle: string;
  edges: GraphEdgeRecord[];
  /** Number of connected records of each record named in `edges`. */
  degrees: Record<string, number>;
  destinations: Record<string, CivicDestination>;
  /** Different records that share the requested name. No relationships are listed then. */
  candidates?: RelationshipCandidate[];
}

export type RelationshipPage = EntityRelationshipsPageResponse &
  RelationshipPageCounts & { candidates?: RelationshipCandidate[] };

export function pageOfRelationshipSet(
  set: EntityRelationshipSet,
  key: string,
  options: { q?: string; role?: string; page?: number; pageSize?: number }
): RelationshipPage {
  const page = paginateEntityRelationships({
    rawAllEdges: set.edges,
    canonicalId: set.canonicalId,
    key,
    entityTitle: set.entityTitle,
    ...options,
    degreeOf: (id) => set.degrees[id] ?? 0,
  });
  const shown = new Set(page.relationships.flatMap((e) => [e.subjectId, e.objectId]));
  return {
    ...page,
    destinations: Object.fromEntries(
      Object.entries(set.destinations).filter(([id]) => shown.has(id))
    ),
    ...(set.candidates ? { candidates: set.candidates } : {}),
  };
}
