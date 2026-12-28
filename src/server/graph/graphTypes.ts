import type { Attribution } from '../../types/recordEvidence.ts';
import type {
  CatalogStatusSummary,
  FederationGraphPayload,
} from '../../types/catalog.ts';
import type { GraphEdgeRecord } from '../../types/graph.ts';
import type { CsrGraphIndex } from '../../utils/csrGraphIndex.ts';
import type { createAtlas } from '../../utils/graphKernel.ts';
import type {
  CommitteeEntry,
  committeeIndex,
  DirectoryNames,
  indexPeople,
} from '../directory.ts';

export interface RefspecIdentifierRow {
  name: string;
  concept: string;
  description: string;
  pattern: string | null;
  multiplicity: string;
  /** Values that the definition gives as examples. */
  examples: string[];
}

export interface RefspecAgencyRow {
  resource_iri: string;
  fr_id: string;
  slug: string;
  name: string;
  short_name: string;
  parent: string;
  regulations_gov_codes: string[];
  current_successors: string[];
}

export interface RefspecAliasRow {
  alias_id: string;
  name_key: string;
  fr_resource: string;
  fr_publisher_name: string;
  fr_relation: string;
  reasoning: string;
}

export interface RefspecSuccessorRow {
  original: string;
  successor: string;
}

export interface RefspecAgencyEventRow {
  event_id: string;
  effective_date: string;
  date_basis: string;
  originals: string[];
  result: string;
  /** The laws, orders and notices behind the change, the main one first. */
  records: { citation: string; url: string }[];
}

export interface RefspecPopularActRow {
  name: string;
  name_key: string;
  content_type?: string;
  table3_key: string;
  usc_title: string;
  usc_section: string;
  see_also?: string;
  see_also_key?: string;
  release_point: string;
  statutes_at_large_volume: string;
  statutes_at_large_page: string;
}

export interface RefspecAtlasSchemeRow {
  scheme: string;
  name: string;
}

export interface RefspecAtlasConceptRow {
  resource: string;
  pref_label: string;
  definition: string;
  scheme: string;
  notations_json: string;
}

export interface RefspecAtlasRelationRow {
  statement_id: string;
  subject: string;
  predicate: string;
  object: string;
}

export interface WitnessDecisionRow {
  decision_event_id: string;
  as_of: string;
  decision: string;
  rule: string;
  witness_key: string;
  witness_key_current: string;
  lda_lobbyist_id: string;
  occasion: string;
  chamber: string;
  witness_name?: string;
  witness_org?: string;
  witness_position?: string;
  witness_package_id?: string;
}

export interface LifecycleEventRow {
  event_id: string;
  entity_id: string;
  entity_kind: string;
  event_kind: string;
  effective_on: string;
  related_entity_id: string;
  evidence: string;
}

export interface EntityRedirectRow {
  superseded_id: string;
  entity_kind: string;
  current_id: string;
  reason: string;
  since: string;
}

export interface CongressionalChannelRow {
  handle: string;
  channel_id: string;
  system_code: string;
  committee_label: string;
  role: string;
  title: string;
}

export interface OrgEntityMeta {
  credits?: Attribution[];
  orgId: string;
  canonicalName: string;
  orgKind: string;
  parentOrgId: string;
  secCik: string;
  uei: string;
  ein: string;
  fecCommitteeId: string;
  ldaRegistrantId: string;
  ldaClientId: string;
  agencyCode: string;
  state: string;
  edgeCount: number;
  committeeSystemCode?: string;
}

export interface ParentOrgSummary {
  id: string;
  name: string;
  subsidiaryCount: number;
  isSelfParent?: boolean;
}

export interface GaoReportMeta {
  reportId: string;
  reportNumber: string;
  title: string;
  publishedDate: string;
  url: string;
}

export interface MultiCatalogDataCache {
  loadedAt: number;
  statuses: CatalogStatusSummary[];
  federationGraph: FederationGraphPayload | null;
  refspecRelease: string;
  entitiesRelease: string;
  refspecUpdatedDate: string;
  entitiesUpdatedDate: string;
  projectedAsOfDate: string;
  witnessAsOfDate: string;
  identifierDefinitions: RefspecIdentifierRow[];
  identifierDefinitionsUrl: string;
  agencies: RefspecAgencyRow[];
  agencyAliases: RefspecAliasRow[];
  agencySuccessors: RefspecSuccessorRow[];
  agencyEvents: RefspecAgencyEventRow[];
  popularActs: RefspecPopularActRow[];
  atlasSchemes: RefspecAtlasSchemeRow[];
  atlas: ReturnType<typeof createAtlas>;
  /** The topic page for a term's name or official identifier, when it has one. */
  topicSlugFor: (nameOrResource: string) => string | undefined;
  atlasConcepts: RefspecAtlasConceptRow[];
  atlasRelations: RefspecAtlasRelationRow[];
  edges: GraphEdgeRecord[];
  /** Directors and officers in SEC filings, which are not in `edges` or the graph. */
  boardEdges: GraphEdgeRecord[];
  csrIndex: CsrGraphIndex;
  /** People who testified, but whose link to an organization is too doubtful to show. */
  unlinkedWitnessIds?: string[];
  relationshipCounts: Record<string, number>;
  conflictEdgeCount: number;
  witnessDecisions: WitnessDecisionRow[];
  lifecycleEvents: LifecycleEventRow[];
  entityRedirects: EntityRedirectRow[];
  congressionalCommittees: CommitteeEntry[];
  committees: ReturnType<typeof committeeIndex>;
  congressionalChannels: CongressionalChannelRow[];
  congressionalRecordingCount: number;
  people: ReturnType<typeof indexPeople>;
  names: DirectoryNames;
  agencyOrg: Map<string, string>;
  agencyByOrg: Map<string, RefspecAgencyRow>;
  orgMetaById: Map<string, OrgEntityMeta>;
  inactiveNames: Map<string, string>;
  orgIdByExternalId: Map<string, string>;
  externalEntityIdMap: Map<string, string>;
  committeeOrgIdByCode: Map<string, string>;
  edgeCountByEntityId: Map<string, number>;
  /** Top parent of each organization, worked out ahead when `edges` holds only some relationships. */
  parentOrgs?: ReadonlyMap<string, ParentOrgSummary>;
  /** Identifies the source releases this copy was built from. */
  releaseSignature?: string;
  /** Optional catalogs that could not be read for this copy. */
  unavailableCatalogs?: string[];
  /** True while the newest refresh has failed and this older copy is served. */
  stale?: boolean;
  /** When this copy was last confirmed as up to date (ISO), set while `stale`. */
  staleAsOf?: string | null;
}

export interface ExecutiveOrderArchiveRow {
  eoNumber: string;
  documentNumber: string;
  signingDate: string;
  publicationDate: string;
  title: string;
  president: string;
  bodyText: string;
  rawMetadataJson: string;
  htmlUrl: string;
  pdfUrl?: string;
  /** Later Federal Register documents that correct or reprint this order. */
  corrections?: { documentNumber: string; publicationDate: string; htmlUrl: string; pdfUrl?: string }[];
}

export interface AgencyOiraReviewRow {
  rin: string;
  agencyCode: string;
  agencyName: string;
  title: string;
  stage: string;
  status: string;
  receivedDate: string;
  econSignificant: boolean;
}

export interface AgencyGaoRecRow {
  recId: string;
  reportId: string;
  recNumber: string;
  pubNum: string;
  title: string;
  recommendation: string;
  date: string;
  agency: string;
  status: string;
  listedOpen: boolean;
  statusAsOf: string;
  priority: string;
  url: string;
}

export interface AgencyFccFilingRow {
  submissionId: string;
  docket: string;
  filer: string;
  bureau: string;
  date: string;
  submissionType: string;
}

export interface AgencyActivitySlices {
  oiraRules: AgencyOiraReviewRow[];
  oiraAgencyPairs: { rin: string; agencyCode: string; agencyName: string }[] | null;
  oiraSampleSize: number;
  oiraTableTotalRows: number;
  oiraFailed: boolean;
  gaoRecs: AgencyGaoRecRow[];
  gaoReportsByNumber: Map<string, GaoReportMeta>;
  gaoSampleSize: number;
  gaoTableTotalRows: number;
  gaoIsExact: boolean;
  gaoFailed: boolean;
  fccFilings: AgencyFccFilingRow[];
  fccProceedingCounts: Map<string, number>;
  fccReleaseTotalRows: number;
  fccSampleSize: number;
  fccFailed: boolean;
  stale: boolean;
  staleAsOf: string | null;
}

export interface StaleFallbackSlot<T> {
  value: T;
  loadedAt: string;
}

export interface StaleLoadOutcome<T> {
  data: T;
  failed: boolean;
  stale: boolean;
  asOf: string | null;
}
