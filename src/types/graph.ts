import type { PublicationV2Manifest, SixDegreesSearchResult } from './spicyEntities.ts';
import type { CivicDestination } from './navigation.ts';

export type PostCode = 'PAS' | 'PA' | 'NA' | 'SC';

export interface GraphEdgeRecord {
  key: string;
  relationshipType: string;
  subjectId: string;
  subjectLabel: string;
  subjectKind: string;
  objectId: string;
  objectLabel: string;
  objectKind: string;
  roleDetail?: string;
  /** How the government's list of appointees says the post is filled. Only PAS posts go to the Senate. */
  postCode?: PostCode;
  validFrom?: string;
  validThrough?: string;
  /** A planned end that has not come yet, such as the end of a term. Never shown as an end. */
  scheduledEnd?: string;
  /** How exact the dates are in the source, such as 'exact_day' or 'year'. */
  datePrecision?: string;
  /** Set when the newest list that the source read still had this role: the day of that list. */
  lastConfirmed?: string;
  isCurrent?: boolean;
  conflict: boolean;
  sourceCatalog: string;
}

export interface GraphNodeSummary {
  id: string;
  label: string;
  kind: string;
  degree: number;
}

export interface NotableTwoHopPath {
  id: string;
  via: GraphNodeSummary;
  target: GraphNodeSummary;
  firstEdge: GraphEdgeRecord;
  secondEdge: GraphEdgeRecord;
  hasConflict: boolean;
  score: number;
  summary: string;
}

export type NetworkClusterId =
  | 'revolving_door'
  | 'cross_sector'
  | 'ownership_governance'
  | 'political_network'
  | 'testimony';

export interface NetworkBridgeEvidence {
  id: string;
  label: string;
  kind: string;
  degree: number;
  relToAnchor: string;
  relToTarget: string;
  /** What the target is to the bridge, for a label beside the target's name. */
  targetToBridge?: string;
  roleDetail?: string;
  conflict: boolean;
}

export interface WeightedNetworkLink {
  target: GraphNodeSummary;
  clusterId: NetworkClusterId;
  clusterLabel: string;
  sharedBridgeCount: number;
  /** Adamic-Adar structural tie weight: sum(1 / log2(deg(bridge) + 1)) */
  adamicAdarScore: number;
  /** 1..100 normalized strength relative to the strongest corridor for this entity */
  relativeStrength: number;
  /** True when target also has a direct 1-hop edge with the anchor (closed 3-node triangle) */
  isClosedTriangle: boolean;
  /** True when bridges cross distinct civic domains (e.g. former official + testimony/ownership) */
  crossDomain: boolean;
  hasConflict: boolean;
  bridges: NetworkBridgeEvidence[];
}

export interface KeystoneBridgeItem {
  node: GraphNodeSummary;
  roleAtAnchor: string;
  outsideReachCount: number;
  brokerageScore: number;
  crossDomain: boolean;
  hasConflict: boolean;
  topConnections: {
    id: string;
    label: string;
    kind: string;
    relationshipLabel: string;
  }[];
}

export interface NetworkClusterSummary {
  id: NetworkClusterId;
  label: string;
  description: string;
  count: number;
  totalSharedBridges: number;
}

export interface GraphNeighborhoodAnalysis {
  found: boolean;
  anchor: GraphNodeSummary;
  narrativeHighlight: string;
  summary: {
    directConnections: number;
    weightedPartnersCount: number;
    multiBridgePartnersCount: number;
    closedTrianglesCount: number;
    keystoneCount: number;
    scannedNeighbors: number;
    skippedSuperHubs: number;
    hubDegreeThreshold: number;
  };
  clusters: NetworkClusterSummary[];
  strongestLinks: WeightedNetworkLink[];
  keystoneBridges: KeystoneBridgeItem[];
  /** Checked link for each named node, by node ID. A node with no entry is plain text. */
  destinations?: Record<string, CivicDestination>;
}

export interface TraceOptions {
  minHops: 1 | 2;
  asOfYear?: number;
  signal?: AbortSignal;
}

export interface GraphPathResult {
  receipts?: SixDegreesSearchResult;
  /** Only published paths have a release whose original filings can be opened. */
  manifest?: PublicationV2Manifest;
  fromId: string;
  fromLabel: string;
  toId: string;
  toLabel: string;
  found: boolean;
  hopCount: number;
  edges: GraphEdgeRecord[];
  note: string;
  /** Checked link for each node on the path, by node ID. */
  destinations?: Record<string, CivicDestination>;
}

export interface ConflictTriangleItem {
  subjectDestination?: CivicDestination;
  objectDestination?: CivicDestination;
  id: string;
  conflictKind:
    | 'relationship-conflict'
    | 'revolving-door'
    | 'ownership-interlock'
    | 'panel-recusal';
  officialId: string;
  subjectName: string;
  organizationId: string;
  objectName: string;
  relationshipType: string;
  roleDetail: string;
  jurisdictionOrBody: string;
  sourceCatalog: string;
  asOf: string;
}

export interface AtlasConceptHit {
  resource: string;
  label: string;
  scheme: string;
  schemeShortName: string;
  definition?: string;
  codes: string[];
  related: {
    crossVocabulary: boolean;
    predicate: string;
    targetLabel: string;
    targetScheme: string;
    targetResource: string;
  }[];
}

export interface LifecycleTimelineItem {
  entityDestination?: CivicDestination;
  relatedDestination?: CivicDestination;
  id: string;
  date: string;
  entityId: string;
  entityName: string;
  entityKind: string;
  eventKind: string;
  relatedId?: string;
  relatedName?: string;
  evidence: string;
  sourceNote?: string;
  sourceCatalog: 'spicyentities' | 'refspec';
}

export interface PopularActLineageItem {
  name: string;
  table3Key: string;
  uscTitle: string;
  uscSection: string;
  statutesAtLarge: string;
  releasePoint: string;
  seeAlso?: string;
  relatedInsightId: string;
}

export interface EntityRelationshipsPageResponse {
  key: string;
  title: string;
  totalRelationships: number;
  filteredTotal: number;
  /** People and organizations among the matching records. */
  connectionTotal?: number;
  /** Position of this page's first and last record among the matching ones. */
  firstRecord?: number;
  lastRecord?: number;
  page: number;
  pageSize: number;
  totalPages: number;
  query: string;
  roleFilter: string;
  roleCounts: { role: string; label: string; count: number }[];
  relationships: GraphEdgeRecord[];
  destinations: Record<string, CivicDestination>;
}
