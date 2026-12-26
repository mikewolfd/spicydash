/** Splits the full directory into the small files that record pages read. */
import type { AtlasConceptHit, GraphEdgeRecord } from '../../types/graph.ts';
import { edgesOfRecord } from '../../utils/edgeLookup.ts';
import { directoryFileOf, edgesFileOf, type DirectoryFile } from '../../utils/siteData.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';
import {
  findParentOrg,
  MAX_EDGES_IN_ENTRY,
  numbersOf,
  packOrg,
  PATHS_PER_RECORD,
  termKeys,
  type DirectoryEntry,
  type Neighbor,
  type PublishedDirectoryLists,
} from '../graph/recordDirectory.ts';
import type { SiteFiles } from './siteFiles.ts';

function listsOf(data: MultiCatalogDataCache): PublishedDirectoryLists {
  return {
    projectedAsOfDate: data.projectedAsOfDate,
    agencies: data.agencies,
    congressionalCommittees: data.congressionalCommittees,
    committeeOrgIds: [...data.committeeOrgIdByCode],
    agencyOrgIds: [...data.agencyOrg],
    memberIds: [...data.externalEntityIdMap].flatMap(([externalId, id]) =>
      externalId.startsWith('bioguide:') && data.people.byId.has(id) ? [valueOf(externalId)] : []
    ),
    courtIds: [...data.externalEntityIdMap].flatMap(([externalId, id]) =>
      externalId.startsWith('courtlistener_court:') && (data.orgMetaById.get(id)?.edgeCount ?? 0) > 0 ? [valueOf(externalId)] : []
    ),
  };
}

function neighborsOf(data: MultiCatalogDataCache, id: string): Record<string, Neighbor> {
  const ends = new Set(edgesOfRecord(data.edges, id).flatMap((edge) => [edge.subjectId, edge.objectId]));
  return Object.fromEntries(
    [...ends].map((end): [string, Neighbor] => {
      const org = data.orgMetaById.get(end);
      const person = data.people.byId.get(end);
      return [
        end,
        {
          degree: data.csrIndex.getNodeById(end)?.degree ?? 0,
          role: person?.role,
          bioguide: person?.bioguide || undefined,
          orgKind: org?.orgKind,
          committeeSystemCode: org?.committeeSystemCode || undefined,
        },
      ];
    })
  );
}

function externalIdsByRecord(data: MultiCatalogDataCache): Map<string, string[]> {
  const idsOf = new Map<string, string[]>();
  const add = (id: string, externalId: string) => {
    const known = idsOf.get(id);
    if (known) known.push(externalId);
    else idsOf.set(id, [externalId]);
  };
  for (const [externalId, id] of data.externalEntityIdMap) add(id, externalId);
  for (const [value, id] of data.orgIdByExternalId) add(id, `:${value}`);
  return idsOf;
}

/** Every listing of a term is one entry, found by each of its names and resources. */
function* termEntries(data: MultiCatalogDataCache): Generator<{ entry: DirectoryEntry; values: string[] }> {
  const done = new Set<AtlasConceptHit[]>();
  for (const { resource } of data.atlasConcepts) {
    const listings = data.atlas.exact(resource);
    if (listings.length === 0 || done.has(listings)) continue;
    done.add(listings);
    const names = listings.flatMap((listing) => [listing.label, listing.resource]);
    const topicSlugs = names.flatMap((name) => {
      const slug = data.topicSlugFor(name);
      return slug ? [[name.trim().toLowerCase(), slug]] : [];
    });
    yield {
      entry: {
        id: `term:${listings[0].resource}`,
        term: { listings, ...(topicSlugs.length > 0 ? { topicSlugs: Object.fromEntries(topicSlugs) } : {}) },
      },
      values: termKeys(listings),
    };
  }
}

/** On a committee's own page, each member's party and state follow the role. */
export function describeCommitteeMembers(
  edges: readonly GraphEdgeRecord[],
  people: MultiCatalogDataCache['people']['byId']
): GraphEdgeRecord[] {
  return edges.map((edge) => {
    const seat = edge.relationshipType === 'committee_member' ? people.get(edge.subjectId)?.terms[0] : undefined;
    const partyAndState = [seat?.party, seat?.state].filter(Boolean).join(', ');
    if (!partyAndState) return edge;
    return { ...edge, roleDetail: [edge.roleDetail, partyAndState].filter(Boolean).join(' · ') };
  });
}

function recordEntry(
  data: MultiCatalogDataCache,
  id: string,
  externalIds: string[] | undefined,
  longLists: Map<string, GraphEdgeRecord[]>
): DirectoryEntry {
  const org = data.orgMetaById.get(id);
  const ownNumbers = new Set(org ? numbersOf(org) : []);
  const otherIds = externalIds?.filter((externalId) => !ownNumbers.has(externalId));
  const entry: DirectoryEntry = {
    id,
    org: org && packOrg(org),
    person: data.people.byId.get(id),
    names: data.names.byId.get(id),
    externalIds: otherIds?.length ? otherIds : undefined,
  };
  const node = data.csrIndex.getNodeById(id);
  if (!node) return entry;
  const found = edgesOfRecord(data.edges, id);
  const edges = org?.committeeSystemCode ? describeCommitteeMembers(found, data.people.byId) : found;
  entry.node = node;
  entry.neighbors = neighborsOf(data, id);
  entry.paths = data.csrIndex.getNotableTwoHopConnections(id, PATHS_PER_RECORD);
  entry.parent = findParentOrg(data, id);
  if (edges.length > MAX_EDGES_IN_ENTRY) {
    entry.edgesFile = edgesFileOf(id);
    longLists.set(entry.edgesFile, edges);
  } else {
    entry.edges = edges;
  }
  return entry;
}

/** The value without its system: links give "0000320193", not "sec:0000320193". */
const valueOf = (externalId: string): string => externalId.slice(externalId.indexOf(':') + 1);

export async function buildDirectoryFiles(data: MultiCatalogDataCache, files: SiteFiles): Promise<void> {
  await files.addPage('directory-lists', listsOf(data));
  await files.addPage('popular-acts', data.popularActs);
  const externalIds = externalIdsByRecord(data);
  const recordsByFile = new Map<string, string[]>();
  const idsByFile = new Map<string, Map<string, Set<string>>>();
  const addValue = (value: string, id: string) => {
    const file = directoryFileOf(value);
    const values = idsByFile.get(file) ?? new Map<string, Set<string>>();
    idsByFile.set(file, values);
    values.set(value, (values.get(value) ?? new Set()).add(id));
  };

  const ids = new Set([...data.orgMetaById.keys(), ...data.people.byId.keys(), ...data.edgeCountByEntityId.keys()]);
  for (const id of ids) {
    const file = directoryFileOf(id);
    const known = recordsByFile.get(file);
    if (known) known.push(id);
    else recordsByFile.set(file, [id]);
    for (const externalId of externalIds.get(id) ?? []) addValue(valueOf(externalId), id);
  }
  const termsByFile = new Map<string, DirectoryEntry[]>();
  for (const { entry, values } of termEntries(data)) {
    const file = directoryFileOf(entry.id);
    termsByFile.set(file, [...(termsByFile.get(file) ?? []), entry]);
    for (const value of values) addValue(value, entry.id);
  }

  const longLists = new Map<string, GraphEdgeRecord[]>();
  for (const file of new Set([...recordsByFile.keys(), ...idsByFile.keys(), ...termsByFile.keys()])) {
    const content: DirectoryFile<DirectoryEntry> = {
      entries: Object.fromEntries([
        ...(recordsByFile.get(file) ?? []).map((id) => [id, recordEntry(data, id, externalIds.get(id), longLists)]),
        ...(termsByFile.get(file) ?? []).map((entry) => [entry.id, entry]),
      ]),
      ids: Object.fromEntries(Array.from(idsByFile.get(file) ?? [], ([value, found]) => [value, [...found]])),
    };
    await files.addPage(file, content);
  }
  for (const [name, edges] of longLists) await files.addPage(name, edges);
}
