/**
 * The part of the directory that one record page needs, as published files. The whole directory
 * holds 900,000 organizations and every relationship, which is far too much for a browser. CI
 * writes one entry per record, and the page puts the few entries it needs back together here.
 */
import type { AtlasConceptHit, GraphEdgeRecord, GraphNodeSummary, NotableTwoHopPath } from '../../types/graph.ts';
import { resolveUltimateParent } from '../../utils/graphKernel.ts';
import { committeeIndex, DirectoryNames, type CommitteeEntry, type Name, type Person } from '../directory.ts';
import type { MultiCatalogDataCache, OrgEntityMeta, ParentOrgSummary } from './graphTypes.ts';

/** What the page code reads from the directory. The full directory has all of it too. */
export type RecordDirectory = Pick<
  MultiCatalogDataCache,
  | 'agencies'
  | 'agencyByOrg'
  | 'agencyOrg'
  | 'committeeOrgIdByCode'
  | 'committees'
  | 'congressionalCommittees'
  | 'edgeCountByEntityId'
  | 'edges'
  | 'externalEntityIdMap'
  | 'names'
  | 'orgIdByExternalId'
  | 'orgMetaById'
  | 'parentOrgs'
  | 'people'
  | 'projectedAsOfDate'
  | 'topicSlugFor'
> & {
  atlas: Pick<MultiCatalogDataCache['atlas'], 'exact'>;
  memberIds?: ReadonlySet<string>;
  courtIds?: ReadonlySet<string>;
  csrIndex: Pick<MultiCatalogDataCache['csrIndex'], 'getNodeById' | 'getNotableTwoHopConnections' | 'resolveNode'>;
} & LinkLists;

/** Whole lists that only some pages need, to tell which of their links have a page. */
export interface LinkLists {
  topicNames?: ReadonlyMap<string, string | null>;
  popularActs?: MultiCatalogDataCache['popularActs'];
}

/**
 * What a term's name or official identifier leads to, in lower case: the address of its topic
 * page, or '' when the term only has a page of its own. The subjects of bills are all listed, with
 * null for the thousands of retired ones that are in no official list and so have no page. Any
 * other name that is missing here has to be looked up in the directory.
 */
export type TopicNames = Record<string, string | null>;

/** Small lists that every record page needs whole. */
export interface PublishedDirectoryLists {
  projectedAsOfDate: string;
  agencies: MultiCatalogDataCache['agencies'];
  congressionalCommittees: CommitteeEntry[];
  committeeOrgIds: [code: string, orgId: string][];
  agencyOrgIds: [iri: string, orgId: string][];
  /** Bioguide IDs of the members in the directory, in lower case. Older builds lack it. */
  memberIds?: string[];
  /** Codes of the courts that have connections, such as "cand". A list of lawsuits can name dozens. */
  courtIds?: string[];
  /** Only in older builds. Now a file of its own, because it is over five times the size of the rest. */
  popularActs?: MultiCatalogDataCache['popularActs'];
}

/** A record at the other end of a relationship: enough to name it and to choose its page. */
export interface Neighbor {
  orgKind?: string;
  committeeSystemCode?: string;
  /** Set for a person. */
  role?: string;
  /** Set for a person whose page goes by this number. */
  bioguide?: string;
  degree: number;
}

/** Every listing of one official term, such as a subject or a Treasury account. */
interface PublishedTerm {
  listings: AtlasConceptHit[];
  /** Topic page by the name or resource that a link gives. */
  topicSlugs?: Record<string, string>;
}

/** An organization without its ID, which the entry has, and without the fields that are empty. */
export type PublishedOrg = Partial<Omit<OrgEntityMeta, 'orgId'>>;

const EMPTY_ORG: Omit<OrgEntityMeta, 'orgId'> = {
  canonicalName: '', orgKind: '', parentOrgId: '', secCik: '', uei: '', ein: '', fecCommitteeId: '',
  ldaRegistrantId: '', ldaClientId: '', agencyCode: '', state: '', edgeCount: 0,
};

/** Most of the directory is organizations with a name and one number, so their empty fields add up to megabytes. */
export function packOrg(org: OrgEntityMeta): PublishedOrg {
  return Object.fromEntries(Object.entries(org).filter(([field, value]) => field !== 'orgId' && value));
}

/** The official numbers in an organization's own fields, written the way `externalIds` lists them. */
export function numbersOf({ secCik, fecCommitteeId, uei, ein }: OrgEntityMeta): string[] {
  const [cik, committee, sam] = [secCik, fecCommitteeId, uei].map((number) => number.toLowerCase());
  return [
    ...(cik ? [`:cik:${cik}`, `:${cik}`, ...new Set([`sec:${cik}`, `sec:${cik.padStart(10, '0')}`])] : []),
    ...(committee ? [`:${committee}`, `fec_committee:${committee}`] : []),
    ...(sam ? [`:${sam}`, `sam:${sam}`] : []),
    ...(ein ? [`ein:${ein.replace(/\D/g, '')}`] : []),
  ];
}

export interface DirectoryEntry {
  id: string;
  org?: PublishedOrg;
  person?: Person;
  names?: Name[];
  /** Official numbers that `org` does not already give, as "system:value". */
  externalIds?: string[];
  node?: GraphNodeSummary;
  edges?: GraphEdgeRecord[];
  /** Set instead of `edges` when the list is long. */
  edgesFile?: string;
  neighbors?: Record<string, Neighbor>;
  paths?: NotableTwoHopPath[];
  parent?: ParentOrgSummary;
  term?: PublishedTerm;
}

/** Records with more relationships than this get a separate file for them. */
export const MAX_EDGES_IN_ENTRY = 60;
export const PATHS_PER_RECORD = 6;

function stubPerson(id: string, name: string, role: string, bioguide = ''): Person {
  return { id, name, role, bioguide, candidate: '', asOf: '', terms: [], names: [] };
}

function stubOrg(id: string, name: string, { orgKind = '', committeeSystemCode, degree }: Neighbor): OrgEntityMeta {
  return { ...EMPTY_ORG, orgId: id, canonicalName: name, orgKind, committeeSystemCode, edgeCount: degree };
}

/** Puts published entries back into the shape of the full directory. */
export function assembleDirectory(
  lists: PublishedDirectoryLists,
  entries: readonly DirectoryEntry[],
  linkLists: LinkLists = {}
): RecordDirectory {
  const people: RecordDirectory['people'] = { byId: new Map(), byExternal: new Map() };
  const orgMetaById = new Map<string, OrgEntityMeta>();
  const externalEntityIdMap = new Map<string, string>();
  const orgIdByExternalId = new Map<string, string>();
  const edgeCountByEntityId = new Map<string, number>();
  const nodes = new Map<string, GraphNodeSummary>();
  const paths = new Map<string, NotableTwoHopPath[]>();
  const parentOrgs = new Map<string, ParentOrgSummary>();
  const names = new DirectoryNames();
  const edges = new Map<string, GraphEdgeRecord>();
  const termByKey = new Map<string, PublishedTerm>();

  for (const entry of entries) {
    for (const edge of entry.edges ?? []) {
      edges.set(edge.key, edge);
      for (const [id, label] of [[edge.subjectId, edge.subjectLabel], [edge.objectId, edge.objectLabel]]) {
        const neighbor = entry.neighbors?.[id];
        if (!neighbor) continue;
        nodes.set(id, { id, label, kind: neighbor.role ? 'person' : 'organization', degree: neighbor.degree });
        if (neighbor.role) people.byId.set(id, stubPerson(id, label, neighbor.role, neighbor.bioguide));
        else if (neighbor.orgKind) orgMetaById.set(id, stubOrg(id, label, neighbor));
      }
    }
  }
  // After the stubs, so that a full entry replaces them.
  for (const { id, org: packed, person, externalIds, node, ...entry } of entries) {
    const org = packed && { ...EMPTY_ORG, ...packed, orgId: id };
    if (org) orgMetaById.set(id, org);
    if (person) {
      people.byId.set(id, person);
      for (const code of [person.bioguide, person.candidate]) if (code) people.byExternal.set(code.toLowerCase(), person);
    }
    if (entry.names) names.byId.set(id, entry.names);
    for (const externalId of [...(externalIds ?? []), ...(org ? numbersOf(org) : [])]) {
      const [system, value] = splitExternalId(externalId);
      if (system) externalEntityIdMap.set(externalId, id);
      else orgIdByExternalId.set(value, id);
    }
    if (node) {
      nodes.set(id, node);
      edgeCountByEntityId.set(id, org?.edgeCount ?? node.degree);
    }
    if (entry.term) for (const key of termKeys(entry.term.listings)) termByKey.set(key, entry.term);
    if (entry.paths) paths.set(id, entry.paths);
    if (entry.parent) parentOrgs.set(id, entry.parent);
  }

  const agencyByIri = new Map(lists.agencies.map((agency) => [agency.resource_iri, agency]));
  const agencyByOrg: RecordDirectory['agencyByOrg'] = new Map();
  for (const [iri, orgId] of lists.agencyOrgIds) {
    const agency = agencyByIri.get(iri);
    if (agency) agencyByOrg.set(orgId, agency);
  }
  const committeeOrgIdByCode = new Map(lists.committeeOrgIds);
  const nodeOf = (id: string): GraphNodeSummary | null => nodes.get(id.trim().toLowerCase()) ?? null;
  const termOf = (key: string) => termByKey.get(key.trim().toLowerCase());
  return {
    agencies: lists.agencies,
    agencyByOrg,
    agencyOrg: new Map(lists.agencyOrgIds),
    committeeOrgIdByCode,
    committees: committeeIndex(lists.congressionalCommittees, committeeOrgIdByCode),
    congressionalCommittees: lists.congressionalCommittees,
    edgeCountByEntityId,
    edges: [...edges.values()],
    externalEntityIdMap,
    names,
    orgIdByExternalId,
    orgMetaById,
    parentOrgs,
    people,
    projectedAsOfDate: lists.projectedAsOfDate,
    memberIds: lists.memberIds && new Set(lists.memberIds),
    courtIds: lists.courtIds && new Set(lists.courtIds),
    ...linkLists,
    atlas: { exact: (key) => termOf(key)?.listings ?? [] },
    topicSlugFor: (key) => termOf(key)?.topicSlugs?.[key.trim().toLowerCase()],
    csrIndex: {
      getNodeById: nodeOf,
      resolveNode: nodeOf,
      getNotableTwoHopConnections: (id, limit = PATHS_PER_RECORD) => (paths.get(id) ?? []).slice(0, limit),
    },
  };
}

/** What a link can call a term: its name in any list, or its official identifier. */
export function termKeys(listings: readonly AtlasConceptHit[]): string[] {
  return [...new Set(listings.flatMap(({ label, resource }) => [label.trim().toLowerCase(), resource.toLowerCase()]))];
}

/** "sam:ABC" has a system. A bare number is listed without one, as ":ABC". */
export function splitExternalId(externalId: string): [system: string, value: string] {
  const at = externalId.indexOf(':');
  return [externalId.slice(0, at), externalId.slice(at + 1)];
}

/** The top of a company's ownership chain; undefined for a company that stands alone. */
export function findParentOrg(
  data: Pick<MultiCatalogDataCache, 'edges' | 'parentOrgs'>,
  orgId: string
): ParentOrgSummary | undefined {
  if (data.parentOrgs) return data.parentOrgs.get(orgId);
  const parent = resolveUltimateParent(orgId, data.edges);
  if (parent.subsidiaryIds.length === 0 && parent.parentId === orgId) return undefined;
  return {
    id: parent.parentId,
    name: parent.parentName,
    subsidiaryCount: parent.subsidiaryIds.length,
    isSelfParent: parent.parentId === orgId,
  };
}
