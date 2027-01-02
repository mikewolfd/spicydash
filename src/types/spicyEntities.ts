import type { Attribution, Provenance } from './recordEvidence.ts';
import type { FileMetaData } from 'hyparquet';

export type EntitiesTab = 'dossier' | 'six-degrees' | 'power-diff';

export type SpicyEntityKind = 'organization' | 'person' | 'government_unit';

export type RelationshipFamily =
  | 'lobbying_fara'
  | 'boards_leadership'
  | 'ownership_control'
  | 'grants_payments'
  | 'sanctions_exclusions'
  | 'revolving_door_hearings';

/** What a connection is about. Finer than a family: each group lies inside one. */
export type RelationshipGroup =
  | 'ownership'
  | 'schedule_r_related'
  | 'epa_facilities'
  | 'staff'
  | 'boards'
  | 'appointments'
  | 'advisory_committees'
  | 'elected'
  | 'government_jobs'
  | 'services'
  | 'campaigns'
  | 'lobbying_domestic'
  | 'fara'
  | 'agency_contacts'
  | 'grants'
  | 'ofac_sanctions'
  | 'enforcement'
  | 'hearings'
  | 'courts'
  | 'education'
  | 'leases';

export interface RelationshipGroupMeta {
  id: RelationshipGroup;
  /** The search file of the release that holds these connections. */
  family: RelationshipFamily;
  /** Heads the list on a page. Reads right from both ends of a connection. */
  title: string;
  /** For a filter or a figure. */
  label: string;
  description: string;
  source: string;
  types: readonly string[];
}

export type ConduitHubClass =
  | 'daf_conduit'
  | 'gov_chamber'
  | 'registered_agent'
  | 'fund_custodian';

export interface RelationshipFamilyMeta {
  id: RelationshipFamily;
  label: string;
  shortLabel: string;
  description: string;
}

export type ControlStatus =
  | 'sole_majority'
  | 'blocking_minority_25'
  | 'cycle_solved_majority'
  | 'dispersed_or_cycle_unresolved';

export type EvidenceGrade = 'E1' | 'E2' | 'E3' | 'E4' | 'E5';

export interface FetchStrictOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  maxBytes: number;
  expectedOrigin: string;
  expectedSha256?: string;
  allowLocalHttp?: boolean;
  label?: string;
}

export interface ClientRequestOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  allowLocalHttp?: boolean;
  maxParquetBytes?: number;
}

export interface PublicationArtifactPin {
  path: string;
  url: string;
  sha256: string;
  bytes: number;
  rows: number;
}

export interface PublicationPartPin extends PublicationArtifactPin {
  partId: string;
  partitionValues: Record<string, string>;
}

export interface PublicationTablePin {
  tableName: string;
  audience: 'publishable';
  rows: number;
  bytes: number;
  partitionKeys: string[];
  parts: PublicationPartPin[];
}

export interface FamilyCsrShardPin {
  family: RelationshipFamily;
  topology: PublicationArtifactPin;
  nodes?: PublicationArtifactPin;
}

export interface ActiveCsrArtifactsPin {
  topology: PublicationArtifactPin;
  nodes: PublicationArtifactPin;
}

export interface CsrSlimArtifactsPin {
  artifact: PublicationArtifactPin;
  nodeIdShardsPrefix?: string;
  /** Optional mapping from 6-bit familyCode to RelationshipFamily name when advertised. */
  familyCodes?: Record<string, RelationshipFamily>;
}

export interface PublicationGraphArtifacts {
  audience: 'publishable';
  topology: PublicationArtifactPin;
  nodes: PublicationArtifactPin;
  active?: ActiveCsrArtifactsPin;
  /** Optional gzip-compressed csr-slim-v1 (CSSM0001, <= 48 MiB RAM) bundle. */
  slim?: CsrSlimArtifactsPin;
  /** Optional live ddk-search-graph-v2 POST /api/graph endpoint URL. */
  graphApiUrl?: string;
  familyShards: Partial<Record<RelationshipFamily, FamilyCsrShardPin>>;
}

export interface DerivedUltimateControllersPin extends PublicationArtifactPin {
  assertionBasis: 'derived';
  methodVersion: string;
}

export interface PublicationDerivedTables {
  audience: 'publishable';
  ultimate_controllers?: DerivedUltimateControllersPin;
}

export interface PublicationPowerDiffPointer {
  audience: 'publishable';
  indexUrl?: string;
  indexSha256?: string;
  latestUrl?: string;
  latestSha256?: string;
  latestBytes?: number;
}

export interface SiteShardsConfig {
  schemaVersion: string;
  audience?: 'publishable';
  releaseId?: string;
  baseUrl: string;
  prefix: string;
  connectionsPrefix: string;
  namesPrefix: string;
  connectionBuckets: number;
  manifestPath?: string;
}

export type EntityShardsMode = 'auto' | 'remote' | 'local';

export interface EntityShardsLocalConfig {
  mode: 'local';
  schemaVersion?: string;
  releaseId?: string;
}

export interface EntityShardsRemoteConfig {
  mode: 'remote';
  schemaVersion: string;
  baseUrl: string;
  releaseId?: string;
  connectionsPrefix: string;
  namesPrefix: string;
  connectionBuckets: number;
}

export type EntityShardsConfig = EntityShardsLocalConfig | EntityShardsRemoteConfig;

export interface PublicationV2Manifest {
  coverageLedger?: { url: string; sha256: string };
  attrGroups?: Record<string, string[]>;
  schemaVersion: 'spicyentities.publication.v2';
  releaseId: string;
  lockSha256: string;
  publishedAt: string;
  origin: string;
  baseUrl: string;
  statutoryNotice: string;
  privacyAudit: { passed: true; [key: string]: unknown };
  tables: Record<string, PublicationTablePin>;
  searchEntities?: PublicationTablePin;
  graphArtifacts?: PublicationGraphArtifacts;
  derivedTables?: PublicationDerivedTables;
  powerDiff?: PublicationPowerDiffPointer;
  siteShards?: SiteShardsConfig;
}

export interface DecodedParquetResult {
  metadata: FileMetaData;
  keyValueMetadata: Record<string, string>;
  rows: Record<string, unknown>[];
}

export interface DecodedBoundedParquetResult extends DecodedParquetResult {
  bytesRead: number;
}

export interface BoundedRangeReadOptions extends ClientRequestOptions {
  columns?: string[];
  label?: string;
  rowStart?: number;
  rowEnd?: number;
  maxRangeBudgetBytes?: number;
}

export interface EvidenceReceipt {
  rawLocator: string;
  /** Set when the locator is the key of a table row, which says nothing to a reader. */
  isTableRow?: true;
  sourceTag: string;
  label: string;
  href?: string;
  assertedBy?: string | null;
  episodeOrdinal?: number | null;
  validFrom?: string | null;
  validThrough?: string | null;
  endKind?: string | null;
  datePrecision?: string | null;
  dateBasis?: string | null;
  observedAt?: string | null;
}

export interface DerivedUltimateController {
  subjectEntityId: string;
  ultimateControllerEntityId: string | null;
  ultimateControllerName: string | null;
  assertionBasis: 'derived';
  methodVersion: string;
  alphaThreshold: number;
  integratedOwnershipShare: number;
  controlStatus: ControlStatus;
  hopCount: number;
  crossedCycleScc: boolean;
  weightsNormalized: boolean;
  conduitEntityIds: string[];
  conduitNames: Record<string, string>;
  supportingRelationshipKeys: string[];
  asOf: string | null;
  audience: 'publishable';
}

export interface DossierJudgement {
  judgementId: string;
  entityKind: string;
  leftSourceSystem: string;
  leftSourceIdentifier: string;
  rightSourceSystem: string;
  rightSourceIdentifier: string;
  evidenceGrade: EvidenceGrade;
  methodVersion: string;
  rationale: string | null;
  actor: string | null;
  createdAt: string | null;
}

export interface DossierLifecycleEvent {
  eventId: string;
  eventKind: string;
  effectiveOn: string | null;
  relatedEntityId: string | null;
  relatedEntityName: string | null;
  evidence: string | null;
  receipt: EvidenceReceipt | null;
}

export interface DossierLabel {
  label: string;
  kind: string | null;
  tenure: number | null;
  validFrom: string | null;
  validThrough: string | null;
}

export interface CrosswalkChip {
  system: string;
  label: string;
  value: string;
  href?: string;
  isPrimary?: boolean;
  validFrom?: string | null;
  validThrough?: string | null;
  evidenceGrade?: EvidenceGrade;
  methodVersion?: string | null;
  rationale?: string | null;
}

export interface DossierRelationship {
  direction: 'outgoing' | 'incoming';
  relationshipType: string;
  family: RelationshipFamily | 'other';
  counterpartyId: string;
  counterpartyName: string;
  counterpartyKind: SpicyEntityKind;
  roleDetail: string | null;
  validFrom: string | null;
  validThrough: string | null;
  isCurrent: boolean;
  assumedOpen: boolean;
  conflict: boolean;
  assertedBy: string | null;
  episodeCount: number | null;
  datePrecision: string | null;
}

export interface DossierOwnershipEdge {
  entityId: string;
  canonicalName: string;
  relationshipType: string;
  validFrom: string | null;
  validThrough: string | null;
  isCurrent: boolean;
  assumedOpen: boolean;
  conflict: boolean;
  assertedBy?: string | null;
  episodeCount: number | null;
  datePrecision: string | null;
  /** In words, such as the share owned. */
  roleDetail: string | null;
  direction: 'outgoing' | 'incoming';
}

/** The lists of a page other than owners and companies owned. A type without a group is in "other". */
export type RelationshipList = RelationshipGroup | 'other';

export type DossierList = 'parents' | 'subsidiaries' | RelationshipList;

export interface EntityDossier {
  credits?: Attribution[];
  found: boolean;
  requestedEntityId: string;
  resolvedEntityId: string;
  entityKind: SpicyEntityKind;
  isTier2Ref: boolean;
  canonicalName: string;
  resolution: {
    status: 'canonical' | 'redirected' | 'split' | 'not_found';
    redirectedFrom: string[];
    redirectReason: string | null;
    splitSuccessors: string[];
  };
  crosswalk: CrosswalkChip[];
  lifecycleEvents: DossierLifecycleEvent[];
  ownershipTree: {
    parents: DossierOwnershipEdge[];
    subsidiaries: DossierOwnershipEdge[];
  };
  derivedUltimateController: DerivedUltimateController | null;
  /** Only the lists that hold something. */
  relationships: Partial<Record<RelationshipList, DossierRelationship[]>>;
  /** How many connections each list has in all. A list shows only the first ones of each kind. */
  totals: Partial<Record<DossierList, number>>;
  /** Connections of each list that the page leaves out, because they ended or may have ended. */
  hidden: Partial<Record<DossierList, number>>;
  /** Subset of hidden connections that reported no end date (as distinct from ended records). */
  undated?: Partial<Record<DossierList, number>>;
  /** Subset of hidden connections with a confirmed past end date or inactive standing. */
  ended?: Partial<Record<DossierList, number>>;
  /** True when the same company appeared as both owner and subsidiary in the same period, even if hidden. */
  hasDisputedOwnership?: boolean;
  /** The release that the connections come from, when it is not the one that the rest comes from. */
  connectionsReleaseId: string | null;
  /** What did not load. */
  warnings: string[];
  provenance: {
    releaseId: string;
    lockSha256: string;
    publishedAt: string;
    statutoryNotice: string;
  };
}

export interface LoadDossierOptions extends ClientRequestOptions {
  includeAssumedOpen?: boolean;
  includeHistorical?: boolean;
}

export interface PowerDiffIndexEntry {
  prevReleaseId: string;
  currReleaseId: string;
  diffId?: string;
  publishedAt?: string;
  url: string;
  sha256?: string;
  bytes?: number;
}

export interface PowerDiffIndex {
  schemaVersion: string;
  entries: PowerDiffIndexEntry[];
}

export interface PowerDiffEntitySummary {
  entity_id: string;
  entity_kind?: string;
  canonical_name: string;
  role_or_kind?: string | null;
}

export interface PowerDiffEdgeChange {
  change_kind: 'added' | 'ended' | 'reopened' | 'newly_conflicted' | string;
  relationship_key: string;
  relationship_type: string;
  subject: PowerDiffEntitySummary;
  object: PowerDiffEntitySummary;
  valid_from?: string | null;
  valid_through?: string | null;
  is_current?: boolean;
  assumed_open?: boolean;
  conflict?: boolean;
  asserted_by?: string | null;
  locators: string[];
}

export interface PowerDiffRedirectItem {
  superseded_id: string;
  current_id: string;
  canonical_name?: string;
  reason?: string | null;
  since?: string | null;
  locators?: string[];
}

export interface PowerDiffSplitItem {
  entity_id: string;
  superseded_id: string;
  entity_kind?: string;
  split_successors: string[];
  successor_ids: string[];
  canonical_name?: string;
  reason?: string | null;
  locators?: string[];
}

export interface PowerDiffV1 {
  schema_version: 'spicyentities.power_diff.v1';
  diff_id: string;
  rollup_granularity: string;
  prev_release: {
    release_id: string;
    lock_sha256?: string;
    published_at?: string;
    as_of?: string | null;
  };
  curr_release: {
    release_id: string;
    lock_sha256?: string;
    published_at?: string;
    as_of?: string | null;
  };
  summary: {
    entities_added: number;
    entities_redirected: number;
    entities_split: number;
    edges_added: number;
    edges_ended: number;
    edges_reopened: number;
    edges_newly_conflicted: number;
    leadership_changes: number;
    ownership_changes: number;
    lobbying_changes: number;
    sanctions_exclusions_changes: number;
  };
  entities_added: PowerDiffEntitySummary[];
  entities_redirected: PowerDiffRedirectItem[];
  entities_split: PowerDiffSplitItem[];
  buckets: {
    ownership: PowerDiffEdgeChange[];
    leadership: PowerDiffEdgeChange[];
    lobbying: PowerDiffEdgeChange[];
    sanctions_exclusions: PowerDiffEdgeChange[];
  };
  locators: string[];
  privacy: {
    audience: 'publishable';
    contains_private_individuals: false;
    statutory_notice?: string;
  };
}

export interface DirectoryEntityItem {
  credits?: Attribution[];
  entityId: string;
  canonicalName: string;
  entityKind: SpicyEntityKind;
  isTier2Ref: boolean;
  strictDegree: number;
}

export interface GraphNodeRow {
  node_idx: number;
  entity_id: string;
  entity_kind: number;
  canonical_name: string;
  strict_degree: number;
  link_degree: number;
  hub_class?: string | null;
  out_offset?: number;
  out_degree?: number;
  in_degree?: number;
}

export interface GraphTopologyRow {
  edge_idx: number;
  src_idx: number;
  dst_idx: number;
  rel_type_id: number;
  flags: number;
  valid_from?: string | null;
  valid_through?: string | null;
  episode_count?: number;
}

export interface CsrGraphIndex {
  readonly numNodes: number;
  readonly numDirectedEdges: number;
  readonly adjOffset: Int32Array;
  readonly adjNeighbor: Int32Array;
  readonly adjEdgeIdx: Int32Array;
  readonly adjRelTypeId: Int16Array;
  readonly adjDir: Int8Array;
  readonly adjFlags: Uint8Array;
  readonly strictDegree: Int32Array;
  readonly linkDegree: Int32Array;
  readonly entityKinds: Int8Array;
  readonly hubClasses?: Uint8Array;
  readonly entityIds: readonly string[];
  readonly nodeCredits?: ReadonlyMap<number, Attribution>;
  readonly canonicalNames: readonly string[];
  readonly entityToIdx: ReadonlyMap<string, number>;
  readonly relTypeVocab: readonly string[];
  readonly estimatedBytes: number;
}

export interface BuildCsrOptions {
  strictValidation?: boolean;
  maxRamBytes?: number;
}

export interface SixDegreesOptions {
  minHops?: 1 | 2;
  strictTransit?: boolean;
  asOfYear?: number;
  audienceScope?: string;
  srcEntityId: string;
  dstEntityId: string;
  maxHops?: number;
  includeAssumedOpen?: boolean;
  relationshipFamilies?: readonly RelationshipFamily[];
  /** Narrows the search to these groups. */
  relationshipGroups?: readonly RelationshipGroup[];
  tier1HubCap?: number;
  tier2HubCap?: number;
  maxPaths?: number;
}

export interface PathHop {
  provenance?: Provenance;
  recordId?: string;
  credits?: Attribution[];
  fromEntityId: string;
  fromName: string;
  toEntityId: string;
  toName: string;
  edgeIdx: number;
  relTypeId: number;
  relationshipType: string;
  family: RelationshipFamily | 'other';
  direction: 1 | -1;
  flags: number;
  assumedOpen: boolean;
  hubClass?: ConduitHubClass | null;
  fromHubClass?: ConduitHubClass | null;
  toHubClass?: ConduitHubClass | null;
  /** Optional inline provenance details for Documented path hops. */
  validFrom?: string | null;
  validThrough?: string | null;
  episodeCount?: number | null;
  assertedBy?: string | null;
  datePrecision?: string | null;
}

export interface ShortestPathMatch {
  tier: 1 | 2;
  hops: number;
  pathWeight: number;
  nodeIndices: number[];
  edgeIndices: number[];
  edgeDirs: (1 | -1)[];
  entityIds: string[];
  hopsDetail: PathHop[];
  conduitHopCount?: number;
  conduitClasses?: ConduitHubClass[];
}

export interface SixDegreesSearchResult {
  truncated?: boolean;
  /** Only a live reply can attest to its release and its own transit checks. */
  liveGraph?: {
    policyEnforced: boolean;
    releaseId?: string;
    releaseSha256?: string;
  };
  srcEntityId: string;
  dstEntityId: string;
  found: boolean;
  tierUsed: 1 | 2 | null;
  hubCapUsed: number | null;
  tier1HubCap: number;
  tier2HubCap: number;
  /** Absent when the service did not report a verified count. */
  hubNodesSkipped?: number;
  conduitNodesSkipped?: number;
  hubCapExplanation: string;
  mode: 'strict_links' | 'links_with_assumed_open';
  relationshipFamilies: RelationshipFamily[];
  elapsedMs: number;
  paths: ShortestPathMatch[];
}

export interface NodeSearchHit {
  entityId: string;
  canonicalName: string;
  entityKind: SpicyEntityKind;
  isTier2Ref: boolean;
  strictDegree: number;
  linkDegree: number;
}

export interface EgoNetworkOptions {
  entityId: string;
  includeAssumedOpen?: boolean;
  relationshipFamilies?: readonly RelationshipFamily[];
  /** Narrows the search to these groups. */
  relationshipGroups?: readonly RelationshipGroup[];
  maxNeighborsPerCluster?: number;
  maxSharedPeers?: number;
  hubCap?: number;
  maxConnectorsForShared?: number;
  maxTwoHopVisits?: number;
}

export interface EgoNeighborItem {
  entityId: string;
  canonicalName: string;
  entityKind: SpicyEntityKind;
  isTier2Ref: boolean;
  relationshipTypes: string[];
  relationshipDirections?: Partial<Record<string, 'outgoing' | 'incoming' | 'both'>>;
  groups: RelationshipList[];
  direction: 'outgoing' | 'incoming' | 'both';
  degree: number;
  assumedOpenOnly: boolean;
}

export interface EgoGroupCluster {
  group: RelationshipList;
  totalCount: number;
  neighbors: EgoNeighborItem[];
}

export interface SharedConnectorSummary {
  entityId: string;
  canonicalName: string;
  degree: number;
}

export interface SharedNeighborPeer {
  entityId: string;
  canonicalName: string;
  entityKind: SpicyEntityKind;
  isTier2Ref: boolean;
  sharedCount: number;
  adamicAdarScore: number;
  isDirectNeighbor: boolean;
  degree: number;
  sharedConnectors: SharedConnectorSummary[];
  sharedGroups: RelationshipList[];
}

export interface EgoNetworkResult {
  found: boolean;
  centerEntityId: string;
  centerName: string;
  centerKind: SpicyEntityKind;
  totalDirectNeighbors: number;
  hubCap: number;
  hubNeighborsSkippedForShared: number;
  sharedPeersTruncated: boolean;
  mode: 'strict_links' | 'links_with_assumed_open';
  relationshipFamilies: RelationshipFamily[];
  elapsedMs: number;
  clusters: EgoGroupCluster[];
  sharedPeers: SharedNeighborPeer[];
}

export type EntitiesWorkerRequest =
  | {
      type: 'load-manifest-shard';
      requestId: string;
      shardKey: string;
      manifest: PublicationV2Manifest;
      family: RelationshipFamily | 'all';
    }
  | {
      type: 'load-buffers';
      requestId: string;
      shardKey: string;
      nodesBuffer: ArrayBuffer;
      topologyBuffer: ArrayBuffer;
    }
  | {
      type: 'search-paths';
      requestId: string;
      shardKey: string;
      options: SixDegreesOptions;
    }
  | {
      type: 'ego-network';
      requestId: string;
      shardKey: string;
      options: EgoNetworkOptions;
    }
  | {
      type: 'search-nodes';
      requestId: string;
      shardKey: string;
      query: string;
      limit?: number;
    }
  | {
      type: 'evict-shard';
      requestId: string;
      shardKey: string;
    };

export type EntitiesWorkerResponse =
  | {
      type: 'shard-ready';
      requestId: string;
      shardKey: string;
      numNodes: number;
      numEdges: number;
      estimatedBytes: number;
    }
  | {
      type: 'paths-result';
      requestId: string;
      shardKey: string;
      result: SixDegreesSearchResult;
    }
  | {
      type: 'ego-network-result';
      requestId: string;
      shardKey: string;
      result: EgoNetworkResult;
    }
  | {
      type: 'nodes-result';
      requestId: string;
      shardKey: string;
      hits: NodeSearchHit[];
    }
  | {
      type: 'evicted';
      requestId: string;
      shardKey: string;
    }
  | {
      type: 'error';
      requestId: string;
      message: string;
    };
