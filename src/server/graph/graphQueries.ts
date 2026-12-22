import type {
  CivicDestination,
  EntityArchetypeId,
} from '../../types/navigation.ts';
import type {
  AtlasConceptHit,
  ConflictTriangleItem,
  EntityRelationshipsPageResponse,
  GraphEdgeRecord,
  GraphNeighborhoodAnalysis,
  GraphPathResult,
  LifecycleTimelineItem,
  PopularActLineageItem,
} from '../../types/graph.ts';
import { cleanRoleDetail, normalizeDisplayName } from '../../utils/displayNormalization.ts';
import {
  matchEntityGraphEdges,
  normalizeEntityMatchText,
} from '../../utils/entityGraphMatching.ts';
import { findAgencyRecord } from '../../utils/federalAgencyMatching.ts';
import { formatNominationRecordLabel } from '../../utils/federalAgencyProfile.ts';
import { formatRelationshipLabel } from '../../utils/formatters.ts';
import { extractConflictTriangles } from '../../utils/graphKernel.ts';
import { mergeCompatiblePopularActRows } from '../../utils/popularActsMerge.ts';
import { distinctKeys } from '../dashboardSources.ts';
import {
  directoryDestination,
  profileDestinations,
  uniqueCommitteeByName,
} from './graphIndexBuilders.ts';
import { getMultiCatalogData } from './graphStore.ts';
import type { MultiCatalogDataCache } from './graphTypes.ts';

function isRawOpaqueRelationshipId(val: string): boolean {
  return /^[0-9a-f]{10,}$/i.test(val.trim()) || /^\d{3,}$/.test(val.trim());
}

function humanizeRelationshipEndpointLabel(
  label: string,
  relType: string,
  roleDetail?: string
): string {
  const trimmed = label.trim();
  const nomLabel = formatNominationRecordLabel(trimmed);
  if (nomLabel) return nomLabel;
  if (!isRawOpaqueRelationshipId(trimmed)) return normalizeDisplayName(trimmed);
  if (relType === 'former_official_of') {
    return /^\d+$/.test(trimmed) ? `Former official (LDA #${trimmed})` : 'Former agency official';
  }
  if (relType === 'testified_representing') {
    const cleanRole = cleanRoleDetail(roleDetail);
    if (cleanRole && cleanRole.length <= 48) return `Witness: ${cleanRole}`;
    return `Congressional witness (#${trimmed.slice(0, 6)})`;
  }
  return `Connected record (#${trimmed.slice(0, 6)})`;
}

function resolveCanonicalRelationshipEntity(
  data: MultiCatalogDataCache,
  archetype: EntityArchetypeId,
  key: string
): { canonicalId?: string; entityTitle: string } {
  const lowerKey = key.toLowerCase();
  const normKey = normalizeEntityMatchText(key);

  if (archetype === 'federal-agency' || data.agencyByOrg.has(key)) {
    const agency = data.agencyByOrg.get(key) ?? findAgencyRecord(data.agencies, key);
    if (agency) {
      return { canonicalId: data.agencyOrg.get(agency.resource_iri), entityTitle: agency.name };
    }
  }

  const extId =
    data.orgIdByExternalId.get(lowerKey) ??
    data.orgIdByExternalId.get(`cik:${lowerKey.padStart(10, '0')}`) ??
    data.committeeOrgIdByCode.get(lowerKey);
  const org = data.orgMetaById.get(key) ?? (extId ? data.orgMetaById.get(extId) : undefined);
  if (org) {
    return { canonicalId: org.orgId, entityTitle: org.canonicalName };
  }

  const comm =
    data.committees.lookup(key) ?? uniqueCommitteeByName(data.congressionalCommittees, normKey);
  if (comm) {
    return {
      canonicalId: data.committeeOrgIdByCode.get(comm.system_code.toLowerCase()),
      entityTitle: comm.name,
    };
  }

  const person = data.people.byId.get(lowerKey) ?? data.people.byExternal.get(lowerKey);
  if (person) {
    return { canonicalId: person.id, entityTitle: person.name };
  }

  const xwalk = data.externalEntityIdMap;
  if (xwalk) {
    const xHit =
      (archetype === 'member-of-congress' ? xwalk.get(`bioguide:${lowerKey}`) : undefined) ??
      (archetype === 'federal-judge'
        ? xwalk.get(`fjc:${lowerKey}`) ?? xwalk.get(`courtlistener_person:${lowerKey}`)
        : undefined) ??
      (archetype === 'court'
        ? xwalk.get(`courtlistener_court:${lowerKey}`) ?? xwalk.get(`pacer_pcl_court:${lowerKey}`)
        : undefined) ??
      xwalk.get(`sec:${lowerKey}`) ??
      xwalk.get(`sec:${lowerKey.padStart(10, '0')}`) ??
      xwalk.get(`sam:${lowerKey}`) ??
      xwalk.get(`fec_committee:${lowerKey}`) ??
      xwalk.get(`ein:${lowerKey.replace(/\D/g, '')}`);
    if (xHit) {
      const p = data.people.byId.get(xHit);
      const o = data.orgMetaById.get(xHit);
      return { canonicalId: xHit, entityTitle: p?.name ?? o?.canonicalName ?? key };
    }
  }

  const node = data.csrIndex.resolveNode(key);
  if (node) {
    return { canonicalId: node.id, entityTitle: node.label };
  }

  return { canonicalId: undefined, entityTitle: key };
}

export function paginateEntityRelationships(params: {
  rawAllEdges: GraphEdgeRecord[];
  canonicalId?: string;
  key: string;
  entityTitle: string;
  q?: string;
  role?: string;
  page?: number;
  pageSize?: number;
  degreeOf: (id: string) => number;
}): Omit<EntityRelationshipsPageResponse, 'destinations'> {
  const pageSize = Math.max(5, Math.min(100, params.pageSize ?? 25));

  const sortedAll = [...params.rawAllEdges].sort((a, b) => {
    const aOpaque =
      (isRawOpaqueRelationshipId(a.subjectLabel) ? 1 : 0) +
      (isRawOpaqueRelationshipId(a.objectLabel) ? 1 : 0);
    const bOpaque =
      (isRawOpaqueRelationshipId(b.subjectLabel) ? 1 : 0) +
      (isRawOpaqueRelationshipId(b.objectLabel) ? 1 : 0);
    if (aOpaque !== bOpaque) return aOpaque - bOpaque;

    const curDiff = Number(Boolean(b.isCurrent)) - Number(Boolean(a.isCurrent));
    if (curDiff !== 0) return curDiff;

    const dateDiff = (b.validFrom || b.validThrough || '').localeCompare(
      a.validFrom || a.validThrough || ''
    );
    if (dateDiff !== 0) return dateDiff;

    const aOther = a.subjectId === params.canonicalId ? a.objectId : a.subjectId;
    const bOther = b.subjectId === params.canonicalId ? b.objectId : b.subjectId;
    const degDiff = params.degreeOf(bOther) - params.degreeOf(aOther);
    if (degDiff !== 0) return degDiff;

    return a.subjectLabel.localeCompare(b.subjectLabel);
  });

  const roleCountMap = new Map<string, { role: string; label: string; count: number }>();
  const bumpRole = (role: string, label: string) => {
    const prev = roleCountMap.get(role);
    if (prev) prev.count += 1;
    else roleCountMap.set(role, { role, label, count: 1 });
  };
  const canonicalLower = (params.canonicalId ?? params.key).trim().toLowerCase();
  let conflictTotal = 0;
  for (const e of sortedAll) {
    if (e.conflict) conflictTotal += 1;
    const objectIsSelf = Boolean(canonicalLower) && e.objectId.trim().toLowerCase() === canonicalLower;
    if (e.relationshipType === 'committee_member') {
      if (e.isCurrent) bumpRole('committee_member:current', 'Current membership');
      else bumpRole('committee_member:former', 'Former membership');
    } else if (e.relationshipType === 'ultimate_parent' && objectIsSelf) {
      bumpRole('subsidiary_of', 'Subsidiary');
    } else {
      bumpRole(e.relationshipType, formatRelationshipLabel(e.relationshipType));
    }
  }
  const roleCounts = Array.from(roleCountMap.values()).sort((a, b) => b.count - a.count);
  if (conflictTotal > 0) {
    roleCounts.push({ role: 'conflict', label: 'Source disagreement', count: conflictTotal });
  }

  const roleFilter = (params.role ?? 'all').trim() || 'all';
  const query = (params.q ?? '').trim();
  const qLower = query.toLowerCase();

  let filtered = sortedAll;
  if (roleFilter !== 'all') {
    if (roleFilter === 'conflict') {
      filtered = filtered.filter((e) => e.conflict);
    } else if (roleFilter === 'committee_member:current') {
      filtered = filtered.filter((e) => e.relationshipType === 'committee_member' && e.isCurrent);
    } else if (roleFilter === 'committee_member:former') {
      filtered = filtered.filter((e) => e.relationshipType === 'committee_member' && !e.isCurrent);
    } else if (roleFilter === 'subsidiary_of') {
      filtered = filtered.filter(
        (e) =>
          e.relationshipType === 'subsidiary_of' ||
          (e.relationshipType === 'ultimate_parent' &&
            Boolean(canonicalLower) &&
            e.objectId.trim().toLowerCase() === canonicalLower)
      );
    } else if (roleFilter === 'ultimate_parent') {
      filtered = filtered.filter(
        (e) =>
          e.relationshipType === 'ultimate_parent' &&
          !(Boolean(canonicalLower) && e.objectId.trim().toLowerCase() === canonicalLower)
      );
    } else {
      filtered = filtered.filter((e) => e.relationshipType === roleFilter);
    }
  }

  if (qLower) {
    filtered = filtered.filter((e) => {
      const hay = `${e.subjectLabel} ${e.objectLabel} ${e.roleDetail ?? ''} ${formatRelationshipLabel(e.relationshipType)} ${e.validFrom ?? ''} ${e.validThrough ?? ''}`.toLowerCase();
      return hay.includes(qLower);
    });
  }

  const totalRelationships = sortedAll.length;
  const filteredTotal = filtered.length;
  const totalPages = Math.max(1, Math.ceil(filteredTotal / pageSize));
  const page = Math.max(1, Math.min(totalPages, params.page ?? 1));
  const start = (page - 1) * pageSize;

  const pageEdges = filtered.slice(start, start + pageSize).map((e) => ({
    ...e,
    subjectKind:
      formatNominationRecordLabel(e.subjectId) || formatNominationRecordLabel(e.subjectLabel)
        ? 'nomination'
        : e.subjectKind,
    objectKind:
      formatNominationRecordLabel(e.objectId) || formatNominationRecordLabel(e.objectLabel)
        ? 'nomination'
        : e.objectKind,
    subjectLabel: humanizeRelationshipEndpointLabel(e.subjectLabel, e.relationshipType, e.roleDetail),
    objectLabel: humanizeRelationshipEndpointLabel(e.objectLabel, e.relationshipType, e.roleDetail),
    roleDetail: cleanRoleDetail(e.roleDetail),
  }));

  return {
    key: params.canonicalId || params.key,
    title: normalizeDisplayName(params.entityTitle),
    totalRelationships,
    filteredTotal,
    page,
    pageSize,
    totalPages,
    query,
    roleFilter,
    roleCounts,
    relationships: pageEdges,
  };
}

export async function getEntityRelationshipsPage(params: {
  archetype: EntityArchetypeId;
  key: string;
  q?: string;
  role?: string;
  page?: number;
  pageSize?: number;
}): Promise<EntityRelationshipsPageResponse> {
  const data = await getMultiCatalogData();
  const key = params.key.trim().slice(0, 1024);
  const { canonicalId, entityTitle } = resolveCanonicalRelationshipEntity(data, params.archetype, key);

  const rawAllEdges = canonicalId
    ? data.edges.filter((e) => e.subjectId === canonicalId || e.objectId === canonicalId)
    : matchEntityGraphEdges(data.edges, key, { maxRows: 5000 });

  const pageResult = paginateEntityRelationships({
    rawAllEdges,
    canonicalId,
    key,
    entityTitle,
    q: params.q,
    role: params.role,
    page: params.page,
    pageSize: params.pageSize,
    degreeOf: (id) => data.csrIndex.resolveNode(id)?.degree ?? 0,
  });

  return {
    ...pageResult,
    destinations: profileDestinations(data, pageResult.relationships, []),
  };
}

export async function getGraphSummary() {
  const data = await getMultiCatalogData();
  const relEntries = Object.entries(data.relationshipCounts).sort((a, b) => b[1] - a[1]);

  let demoFrom = {
    id: 'urn:ref:federal-register-agency:145',
    label: 'Environmental Protection Agency',
  };
  let demoTo = {
    id: 'urn:ref:federal-register-agency:180',
    label: 'Federal Energy Regulatory Commission',
  };
  const topNodes = data.csrIndex.searchNodes('', 12);
  for (const candidate of topNodes) {
    const twoHops = data.csrIndex.getNotableTwoHopConnections(candidate.id, 3);
    const readableHit = twoHops.find((p) => p.target.label && p.via.label);
    if (readableHit) {
      demoFrom = { id: candidate.id, label: candidate.label };
      demoTo = { id: readableHit.target.id, label: readableHit.target.label };
      break;
    }
  }

  return {
    catalogs: data.statuses,
    totalEdges: data.edges.length,
    nodeCount: data.csrIndex.nodeCount,
    indexBuildTimeMs: data.csrIndex.buildTimeMs,
    conflictEdgeCount: data.conflictEdgeCount,
    relationshipTypes: relEntries.map(([type, count]) => ({
      type,
      label: formatRelationshipLabel(type),
      count,
    })),
    identifierGrammarCount: data.identifierDefinitions.length,
    agencyCount: data.agencies.length,
    agencyAliasCount: data.agencyAliases.length,
    popularActCount: data.popularActs.length,
    atlasSchemeCount: data.atlasSchemes.length,
    atlasConceptCount: data.atlasConcepts.length,
    atlasRelationCount: data.atlasRelations.length,
    witnessDecisionCount: data.witnessDecisions.length,
    lifecycleEventCount: data.lifecycleEvents.length,
    redirectCount: data.entityRedirects.length,
    demoPathPair: { from: demoFrom, to: demoTo },
  };
}

export async function queryGraphPath(
  rawFrom: string,
  rawTo: string,
  maxHops = 4
): Promise<GraphPathResult> {
  const data = await getMultiCatalogData();
  const fromQuery = rawFrom.trim().slice(0, 120);
  const toQuery = rawTo.trim().slice(0, 120);

  if (!fromQuery || !toQuery) {
    return {
      fromId: fromQuery,
      fromLabel: fromQuery,
      toId: toQuery,
      toLabel: toQuery,
      found: false,
      hopCount: 0,
      edges: [],
      note: 'Enter two people or organizations to check how they connect.',
    };
  }

  return data.csrIndex.findBidirectionalShortestPath(fromQuery, toQuery, maxHops);
}

export async function queryGraphNeighborhood(
  rawKey: string,
  maxLinks = 12,
  maxKeystones = 6
): Promise<GraphNeighborhoodAnalysis> {
  const data = await getMultiCatalogData();
  const key = rawKey.trim().slice(0, 160);
  if (!key) {
    return data.csrIndex.analyzeNeighborhood('', { maxLinks, maxKeystones });
  }
  return data.csrIndex.analyzeNeighborhood(key, { maxLinks, maxKeystones });
}

export async function queryConflictTriangles(
  kindFilter = 'all',
  limit = 40
): Promise<{ totalConflicts: number; items: ConflictTriangleItem[] }> {
  const data = await getMultiCatalogData();
  const safeLimit = Math.max(1, Math.min(80, limit));
  const items = extractConflictTriangles(data.edges, safeLimit, kindFilter);
  return {
    totalConflicts: data.conflictEdgeCount,
    items: items.map((item) => ({
      ...item,
      subjectDestination: directoryDestination(data, item.officialId),
      objectDestination: directoryDestination(data, item.organizationId),
    })),
  };
}

export async function queryLivingLawLineage(
  rawQuery: string,
  limit = 30
): Promise<{ totalPopularActs: number; items: PopularActLineageItem[] }> {
  const data = await getMultiCatalogData();
  const q = rawQuery.trim().toLowerCase().slice(0, 100);
  const safeLimit = Math.max(1, Math.min(60, limit));

  const matchedRaw = q
    ? data.popularActs.filter(
        (a) =>
          a.name_key.includes(q) ||
          a.name.toLowerCase().includes(q) ||
          a.usc_title === q ||
          (a.usc_title && `${a.usc_title} u.s.c. ${a.usc_section}`.includes(q))
      )
    : data.popularActs;

  const mergedMatched = mergeCompatiblePopularActRows(matchedRaw).sort((a, b) => {
    const exactA = q && (a.name_key === q || a.name.toLowerCase() === q) ? 8 : 0;
    const exactB = q && (b.name_key === q || b.name.toLowerCase() === q) ? 8 : 0;
    const prefixA = q && a.name_key.startsWith(q) ? 3 : 0;
    const prefixB = q && b.name_key.startsWith(q) ? 3 : 0;
    const scoreA =
      exactA +
      prefixA +
      (a.usc_title ? 2 : 0) +
      (a.usc_section ? 1 : 0) +
      (a.statutes_at_large_volume ? 1 : 0) +
      (a.table3_key ? 1 : 0);
    const scoreB =
      exactB +
      prefixB +
      (b.usc_title ? 2 : 0) +
      (b.usc_section ? 1 : 0) +
      (b.statutes_at_large_volume ? 1 : 0) +
      (b.table3_key ? 1 : 0);
    return scoreB - scoreA;
  });

  return {
    totalPopularActs: data.popularActs.length,
    items: mergedMatched.slice(0, safeLimit).map((a) => ({
      name: a.name,
      table3Key: a.table3_key || '',
      uscTitle: a.usc_title || '',
      uscSection: a.usc_section || '',
      statutesAtLarge: a.statutes_at_large_volume
        ? `${a.statutes_at_large_volume} Stat. ${a.statutes_at_large_page}`
        : '',
      releasePoint: a.release_point || '',
      cfrHint: a.usc_title
        ? `CFR Authority Index (Title ${a.usc_title})`
        : a.see_also
          ? `See: ${a.see_also}`
          : 'Federal statutory cross-reference',
      seeAlso: a.see_also || undefined,
      relatedInsightId: 'popular-acts-and-us-code',
    })),
  };
}

export async function queryAtlasBridge(
  rawQuery: string,
  scheme = 'all',
  limit = 24
): Promise<{
  schemes: { scheme: string; name: string }[];
  totalConcepts: number;
  hits: AtlasConceptHit[];
}> {
  const data = await getMultiCatalogData();
  const safeLimit = Math.max(1, Math.min(50, limit));
  const hits = data.atlas.search(rawQuery.slice(0, 100), scheme, safeLimit);
  return {
    schemes: data.atlasSchemes,
    totalConcepts: data.atlasConcepts.length,
    hits,
  };
}

export async function queryLifecycleTimeline(
  rawQuery = '',
  limit = 35,
  scope: 'agencies' | 'entities' | 'all' = 'all'
): Promise<{
  totalLifecycleEvents: number;
  totalRedirects: number;
  totalAgencyEvents: number;
  items: LifecycleTimelineItem[];
}> {
  const data = await getMultiCatalogData();
  const q = rawQuery.trim().toLowerCase().slice(0, 100);
  const safeLimit = Math.max(1, Math.min(80, limit));

  const agencyNameMap = new Map(data.agencies.map((a) => [a.resource_iri, a.name]));
  const items: LifecycleTimelineItem[] = [];

  const agencyDestination = (key: string): CivicDestination =>
    agencyNameMap.has(key) ? { kind: 'archetype', archetype: 'federal-agency', key } : { kind: 'none' };
  const nameOf = (id: string) =>
    data.orgMetaById.get(id)?.canonicalName ??
    data.inactiveNames.get(id) ??
    data.people.byId.get(id)?.name ??
    id;

  if (scope !== 'entities') {
    data.agencyEvents.forEach((ev, idx) => {
      const resName = agencyNameMap.get(ev.result) ?? ev.result;
      const origLabel = ev.originals.map((o) => agencyNameMap.get(o) ?? o).join(', ');
      if (q && !resName.toLowerCase().includes(q) && !origLabel.toLowerCase().includes(q)) {
        return;
      }
      items.push({
        id: `agency-${ev.event_id || 'ev'}-${idx}`,
        date: ev.effective_date,
        entityId: ev.result,
        entityDestination: agencyDestination(ev.result),
        relatedDestination: ev.originals.length === 1 ? agencyDestination(ev.originals[0]) : undefined,
        entityName: resName,
        entityKind: 'Federal agency',
        eventKind: 'agency_succession',
        relatedId: ev.originals[0],
        relatedName: origLabel,
        evidence: ev.date_basis || 'Federal agency reorganization record',
        sourceCatalog: 'refspec',
      });
    });
  }

  for (const [idx, ev] of (scope === 'agencies' ? [] : data.lifecycleEvents).entries()) {
    const entityName = nameOf(ev.entity_id);
    const relatedName = ev.related_entity_id ? nameOf(ev.related_entity_id) : undefined;
    if (
      q &&
      !entityName.toLowerCase().includes(q) &&
      !relatedName?.toLowerCase().includes(q) &&
      !ev.related_entity_id.toLowerCase().includes(q) &&
      !ev.entity_id.toLowerCase().includes(q) &&
      !ev.event_kind.toLowerCase().includes(q) &&
      !ev.evidence.toLowerCase().includes(q)
    ) {
      continue;
    }
    items.push({
      id: `lifecycle-${ev.event_id || 'ev'}-${idx}`,
      date: ev.effective_on,
      entityId: ev.entity_id,
      entityName,
      relatedName,
      entityDestination: directoryDestination(data, ev.entity_id),
      relatedDestination: directoryDestination(data, ev.related_entity_id),
      entityKind: ev.entity_kind || 'entity',
      eventKind: ev.event_kind || 'lifecycle_event',
      relatedId: ev.related_entity_id || undefined,
      evidence: ev.evidence || 'Public filing status change',
      sourceCatalog: 'spicyentities',
    });
  }

  items.sort((a, b) => b.date.localeCompare(a.date));

  return {
    totalLifecycleEvents: data.lifecycleEvents.length,
    totalRedirects: data.entityRedirects.length,
    totalAgencyEvents: distinctKeys(data.agencyEvents, (event) => event.event_id),
    items: items.slice(0, safeLimit),
  };
}
