export type ExplorerRequest = {
  query: string;
  filter: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  page?: number;
  tab?: string;
};

/**
 * Single discriminated destination model shared across charts, tables, search,
 * suggestions, profiles, and the activity feed.
 */
export type CivicDestination =
  | {
      kind: 'archetype';
      archetype: EntityArchetypeId;
      key: string;
      label?: string;
    }
  | {
      kind: 'dashboard';
      insightId: string;
      label?: string;
      explorer?: Partial<ExplorerRequest>;
    }
  | {
      kind: 'topic';
      topicId: string;
      label?: string;
    }
  | {
      kind: 'external';
      url: string;
      publisher: string;
      label: string;
      /** True for generic source directories/browsers that must stay separate from record titles */
      isGenericBrowse?: boolean;
    }
  | {
      kind: 'jump';
      sectionId: string;
      label?: string;
      filterRole?: string;
    }
  | {
      kind: 'search';
      query: string;
      label?: string;
    }
  | {
      kind: 'none';
    };

export type BranchKey = 'legislative' | 'executive' | 'judicial' | 'money';

export type BranchFilter = 'all' | BranchKey;

export type RecordKind =
  | 'Lawmaker'
  | 'Judge'
  | 'Lobbyist'
  | 'Bill'
  | 'Fiscal Outlook'
  | 'Federal Agency'
  | 'Federal Rule'
  | 'Court Case'
  | 'Organization'
  | 'Committee'
  | 'Place / District';

export type EntityTemplate =
  | 'person'
  | 'organization'
  | 'bill'
  | 'agency'
  | 'rule'
  | 'court_case'
  | 'committee'
  | 'place';

export type FeedStream =
  | 'all'
  | 'legislation'
  | 'rulemaking'
  | 'courts'
  | 'money'
  | 'oversight';

export interface KeyStat {
  label: string;
  value: string;
  plainNote: string;
  stafferNote: string;
  targetSectionId?: string;
  filterRole?: string;
  unit?: string;
  scopeNote?: string;
}

export interface MoneyItem {
  label: string;
  amountUsd: number;
  valueLabel?: string;
  sharePct: number;
  hideSharePct?: boolean;
  shareLabel?: string;
  sourceLabel: string;
  filingRef: string;
  destination?: CivicDestination;
}

export interface ScorecardItem {
  group: string;
  topic: string;
  score: number;
  maxScore: number;
  cycle: string;
  plainNote: string;
  stafferMethodology: string;
}

export interface OpenCommentInfo {
  docketId: string;
  documentId?: string;
  rin?: string;
  closesDate: string;
  commentCount: number;
  regulationsUrl: string;
  existingCommentsUrl?: string;
}

export interface TimelineEvent {
  id: string;
  date: string;
  branch: BranchKey;
  stream?: Exclude<FeedStream, 'all'>;
  title: string;
  outcome: string;
  tone: 'positive' | 'negative' | 'caution' | 'neutral';
  plainDetail: string;
  stafferCitation: string;
  ddkTable: string;
  openComment?: OpenCommentInfo;
}

export interface CrossBranchLink {
  targetId: string;
  branch: BranchKey;
  role: string;
  plainWhy: string;
  stafferJoinKey: string;
}

export interface DdkTableRef {
  /** Manifest location for a released file outside the federation relationship graph. */
  parquetUrl?: string;
  tableName: string;
  plainRole: string;
  filterHint?: string;
  /** Only for predicates generated from source-backed fields with quoted literals. */
  whereSql?: string;
}

export interface LifecycleStage {
  label: string;
  date?: string;
  detail?: string;
  status: 'complete' | 'current' | 'upcoming';
}

export type OfficialIdType =
  | 'rin'
  | 'docket'
  | 'fcc-proceeding'
  | 'usc'
  | 'stat'
  | 'cfr'
  | 'bill'
  | 'plaw'
  | 'gao'
  | 'crs'
  | 'fr'
  | 'eo'
  | 'cik'
  | 'ein'
  | 'fec'
  | 'bioguide'
  | 'govinfo'
  | 'zip'
  | 'npi'
  | 'uei'
  | 'nomination';

export interface DataTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
  mono?: boolean;
  sortable?: boolean;
  /** A long text field that needs a full line in a labeled record. */
  fullWidth?: boolean;
  /** Explicit official identifier type required before composing external URLs for cells in this column */
  officialIdType?: OfficialIdType;
}

export interface InlineCellVisual {
  kind: 'bar' | 'threshold-bar' | 'diverging-bar' | 'stance';
  value?: number;
  max?: number;
  threshold?: number;
  sublabel?: string;
  tone?: 'forest' | 'marigold' | 'teal' | 'crimson' | 'neutral';
  stanceLabel?: string;
}

export interface DataTableRow {
  id: string;
  cells: Record<string, string>;
  cellSubtext?: Record<string, string>;
  cellHrefs?: Record<string, { url: string; label: string; external?: boolean }>;
  cellDestinations?: Record<string, CivicDestination>;
  rowDestination?: CivicDestination;
  sortValues?: Record<string, number | string>;
  inlineVisuals?: Record<string, InlineCellVisual>;
  stafferNote?: string;
  targetRecordId?: string;
}

export interface RankedBarItem {
  id: string;
  label: string;
  sublabel?: string;
  value: number;
  valueLabel: string;
  meta?: string;
  color?: string;
  detail?: string;
  stafferNote?: string;
  targetRecordId?: string;
  destination?: CivicDestination;
}

export interface StackedSplitItem {
  id: string;
  label: string;
  sublabel?: string;
  primaryValue: number;
  secondaryValue: number;
  totalValue: number;
  totalLabel: string;
  primaryPct: number;
  secondaryPct: number;
  primaryText: string;
  secondaryText: string;
  detail?: string;
  stafferNote?: string;
  targetRecordId?: string;
  destination?: CivicDestination;
}

export interface BubblePoint {
  id: string;
  label: string;
  sublabel?: string;
  xValue: number;
  xLabel: string;
  yValue: number;
  yLabel: string;
  sizeValue: number;
  sizeLabel: string;
  groupKey: string;
  groupLabel: string;
  color: string;
  detail?: string;
  stafferNote?: string;
  targetRecordId?: string;
  destination?: CivicDestination;
  sublabelDestination?: CivicDestination;
}

export interface DumbbellDot {
  seriesKey: string;
  value: number;
  label: string;
}

export interface DumbbellItem {
  id: string;
  label: string;
  sublabel?: string;
  dots: DumbbellDot[];
  spreadLabel?: string;
  detail?: string;
  stafferNote?: string;
  targetRecordId?: string;
  destination?: CivicDestination;
}

export interface RangeBarItem {
  id: string;
  label: string;
  sublabel?: string;
  lowValue: number;
  highValue: number;
  rangeLabel: string;
  directionKey: 'purchase' | 'sale' | 'other';
  directionLabel: string;
  color: string;
  dateLabel?: string;
  detail?: string;
  stafferNote?: string;
  targetRecordId?: string;
  destination?: CivicDestination;
}

export interface ThresholdBarItem {
  id: string;
  label: string;
  sublabel?: string;
  value: number;
  valueLabel: string;
  meta?: string;
  badgeText?: string;
  detail?: string;
  stafferNote?: string;
  targetRecordId?: string;
  destination?: CivicDestination;
}

export interface CoverageCardItem {
  id: string;
  title: string;
  primaryMetric: string;
  primaryLabel: string;
  secondaryMetric: string;
  secondaryLabel: string;
  description: string;
  tone?: 'forest' | 'marigold' | 'teal' | 'crimson';
  targetRecordId?: string;
  destination?: CivicDestination;
}

export type TableVisualConfig =
  | {
      kind: 'ranked-bar';
      legend?: { label: string; color: string }[];
      items: RankedBarItem[];
    }
  | {
      kind: 'stacked-split';
      primarySeriesName: string;
      secondarySeriesName: string;
      primaryColor: string;
      secondaryColor: string;
      items: StackedSplitItem[];
    }
  | {
      kind: 'bubble-scatter';
      xAxisLabel: string;
      yAxisLabel: string;
      sizeNote: string;
      xUnit: 'count' | 'usd';
      yUnit: 'usd' | 'count';
      xScale?: 'log' | 'linear';
      yScale?: 'log' | 'linear';
      quadrantLabels?: {
        topLeft: string;
        bottomRight: string;
      };
      legend: { key: string; label: string; color: string }[];
      points: BubblePoint[];
    }
  | {
      kind: 'dumbbell';
      min: number;
      max: number;
      unit: string;
      series: { key: string; label: string; color: string }[];
      items: DumbbellItem[];
    }
  | {
      kind: 'range-bar';
      minBound: number;
      maxBound: number;
      ticks: { value: number; label: string }[];
      legend: { key: string; label: string; color: string }[];
      items: RangeBarItem[];
    }
  | {
      kind: 'threshold-bars';
      thresholdValue: number;
      thresholdLabel: string;
      unitLabel: string;
      items: ThresholdBarItem[];
    }
  | {
      kind: 'coverage-grid';
      items: CoverageCardItem[];
    };

export interface DataTableSection {
  id: string;
  title: string;
  subtitle: string;
  columns: DataTableColumn[];
  rows: DataTableRow[];
  sourceTable?: string;
  visual?: TableVisualConfig;
  trailId?: string;
  trailLabel?: string;
  totalMatches?: number;
  sampleSize?: number;
  sourceTotalRows?: number;
  isSampled?: boolean;
  scopeNote?: string;
  fetchFailed?: boolean;
}

export interface ComparisonPoint {
  label: string;
  meta?: string;
  callout?: string;
  primaryValue: number;
  primaryLabel: string;
  secondaryValue?: number;
  secondaryLabel?: string;
  lineValue?: number;
  lineLabel?: string;
  note?: string;
  targetRecordId?: string;
  destination?: CivicDestination;
}

export interface ComparisonChartSection {
  id: string;
  title: string;
  subtitle: string;
  variant?:
    | 'horizontal'
    | 'vertical-grouped'
    | 'bar-line-combo'
    | 'benchmark-bar'
    | 'stacked-composition'
    | 'polarization-dumbbell';
  primarySeriesName: string;
  secondarySeriesName?: string;
  lineSeriesName?: string;
  lineSeriesColor?: string;
  lineAxis?: 'same' | 'right';
  lineUnit?: 'usd' | 'percent' | 'days';
  benchmarkValue?: number;
  benchmarkLabel?: string;
  unit: 'usd' | 'percent' | 'count' | 'days' | 'score';
  points: ComparisonPoint[];
  sourceTable?: string;
}

export interface CivicRecord {
  id: string;
  entityUid: string;
  name: string;
  subtitle: string;
  branch: BranchKey;
  kind: RecordKind;
  template?: EntityTemplate;
  jurisdiction: string;
  updatedDate: string;
  plainSummary: string;
  whyItMatters: string;
  takeaways: string[];
  stafferBrief: string;
  identifiers: { label: string; value: string }[];
  stats: KeyStat[];
  moneySectionTitle: string;
  moneySectionNote: string;
  moneyItems: MoneyItem[];
  scorecardSectionTitle: string;
  scorecards: ScorecardItem[];
  events: TimelineEvent[];
  links: CrossBranchLink[];
  ddkTables: DdkTableRef[];
  searchAliases: string[];
  lifecycle?: {
    title: string;
    subtitle: string;
    stages: LifecycleStage[];
  };
  tables?: DataTableSection[];
  openComment?: OpenCommentInfo;
  zipCodes?: string[];
  topics?: string[];
}

export type InsightPillar =
  | 'fiscal'
  | 'money'
  | 'ethics'
  | 'legislation'
  | 'rulemaking'
  | 'healthcare'
  | 'reference'
  | 'courts';

export type RollupMode = 'legal' | 'parent';

export type EntityArchetypeId =
  | 'member-of-congress'
  | 'federal-judge'
  | 'executive-official'
  | 'lobbyist-witness'
  | 'corporate-insider'
  | 'healthcare-provider'
  | 'corporate-family'
  | 'nonprofit-527'
  | 'pac-committee'
  | 'hospital-research'
  | 'federal-agency'
  | 'foreign-principal'
  | 'congressional-committee'
  | 'popular-act'
  | 'usc-section'
  | 'bill-diff'
  | 'federal-rule'
  | 'executive-order'
  | 'court-case'
  | 'hearing-video'
  | 'atlas-concept'
  | 'place-district';

export type ArchetypeEngineGroup =
  | 'people'
  | 'organizations'
  | 'legal-policy'
  | 'geography';

export type GraphEngineId =
  | 'path-finder'
  | 'parent-rollup'
  | 'money-loop'
  | 'living-law'
  | 'conflict-triangles'
  | 'vocabulary-bridge'
  | 'lifecycle-timeline'
  | 'anomaly-radar';

export interface InsightDashboard {
  id: string;
  taskId: string;
  pillar?: InsightPillar;
  servingTable?: string;
  kicker: string;
  accentClass: string;
  title: string;
  cardHeadline: string;
  cardSummary: string;
  cardStats: { label: string; value: string; tone?: 'default' | 'alert' }[];
  stackedPreview?: { label: string; pct: number; color: string }[];
  updatedDate: string;
  plainSummary: string;
  whyItMatters: string;
  takeaways: string[];
  stafferBrief: string;
  stats: KeyStat[];
  comparisonChart: ComparisonChartSection;
  moneySectionTitle?: string;
  moneySectionNote?: string;
  moneyItems?: MoneyItem[];
  tables: DataTableSection[];
  scorecardSectionTitle?: string;
  scorecards?: ScorecardItem[];
  relatedRecordIds: string[];
  ddkTables: DdkTableRef[];
  searchKeywords: string[];
  dataSource?: 'live' | 'fallback' | 'directory';
  releaseId?: string;
  precomputedTrails?: PrecomputedTrail[];
}

export interface TopicLens {
  id: string;
  name: string;
  subtitle: string;
  keywords: string[];
  insightIds: string[];
}

export interface SearchHit {
  record: CivicRecord;
  score: number;
  matchedIn: string[];
}

export interface LiveDdkTableInfo {
  tableName: string;
  rowCount: number;
  sizeBytes: number;
  fileCount: number;
  parquetUrl: string;
  icebergMetadataUrl?: string;
  snapshotId?: string;
}

export interface LiveDdkIndex {
  releaseId: string;
  releaseShortId: string;
  tableCount: number;
  totalRows: number;
  totalFiles: number;
  catalogDdkUrl?: string;
  byTableName: Record<string, LiveDdkTableInfo>;
}

export interface CatalogRelationship {
  id: string;
  sourceTable: string;
  sourceFields: string[];
  targetTable: string;
  targetFields: string[];
  resolution: string;
  meaning: string;
}

export interface CatalogConceptRef {
  concept: string;
  shortName: string;
  kind: 'identifier' | 'attribute';
  description: string;
  tables: string[];
}

export interface LiveCatalogGraph {
  relationshipCount: number;
  conceptCount: number;
  relationships: CatalogRelationship[];
  concepts: CatalogConceptRef[];
}

export interface CatalogStatusSummary {
  id: 'spicygov' | 'spicyentities' | 'refspec' | 'congressional-tech' | 'spicyregs';
  title: string;
  releaseShortId: string;
  tableCount: number;
  totalRows?: number;
  status: 'live' | 'fallback';
}

export interface FederationCondition {
  field: string;
  equals: string;
}

export interface FederationCatalogSummary {
  id: string;
  title: string;
  url: string;
  nodeCount: number;
  crossCatalogBridgeCount: number;
}

export interface FederationNodeSummary {
  index: number;
  key: string;
  catalogId: string;
  catalogTitle: string;
  alias: string;
  datasetTitle: string;
  location: string;
  byteSize?: number;
}

export interface FederationEdgeSummary {
  id: string;
  origin: 'catalog' | 'federation';
  nulls: 'skip' | 'reject' | 'match';
  sourceNode: number;
  targetNode: number;
  sourceKey: string;
  targetKey: string;
  sourceCatalogId: string;
  targetCatalogId: string;
  sourceAlias: string;
  targetAlias: string;
  sourceFields: string[];
  targetFields: string[];
  sourceWhen: FederationCondition[];
  targetWhen: FederationCondition[];
  isCrossCatalog: boolean;
}

export interface FederationGraphPayload {
  releaseId: string;
  releaseShortId: string;
  schemaVersion: string;
  graphUrl: string;
  routesSqlUrl?: string;
  traverseSqlUrl?: string;
  exampleDescription?: string;
  catalogs: FederationCatalogSummary[];
  nodeCount: number;
  edgeCount: number;
  crossCatalogBridgeCount: number;
  nodes: FederationNodeSummary[];
  edges: FederationEdgeSummary[];
}

export interface FederationRouteHop {
  edgeId: string;
  direction: 'forward' | 'reverse';
  origin: 'catalog' | 'federation';
  isCrossCatalog: boolean;
  nulls: 'skip' | 'reject' | 'match';
  fromKey: string;
  fromCatalogId: string;
  fromCatalogTitle: string;
  fromAlias: string;
  fromTitle: string;
  fromLocation: string;
  fromFields: string[];
  toKey: string;
  toCatalogId: string;
  toCatalogTitle: string;
  toAlias: string;
  toTitle: string;
  toLocation: string;
  toFields: string[];
  fromWhen: FederationCondition[];
  toWhen: FederationCondition[];
}

export interface FederationRoutePayload {
  found: boolean;
  fromKey: string;
  toKey: string;
  hopCount: number;
  catalogsTouched: string[];
  hops: FederationRouteHop[];
  duckdbSql: string;
  pythonPolars: string;
  cliCommand: string;
  note: string;
}

export interface LiveSearchMatch {
  key: string;
  archetype: EntityArchetypeId;
  archetypeLabel: string;
  engineGroup: ArchetypeEngineGroup;
  title: string;
  subtitle: string;
  catalog: 'spicygov' | 'spicyentities' | 'refspec' | 'congressional-tech' | 'spicyregs' | 'curated';
  identifierMatched?: string;
  conflictFlag?: boolean;
  curatedRecordId?: string;
  externalUrl?: string;
  externalLabel?: string;
}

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
  validFrom?: string;
  validThrough?: string;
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
}

export interface ExecutiveOrderSection {
  number: string;
  heading: string;
  paragraphs: string[];
}

export interface ExecutiveOrderReferenceItem {
  eoNumber: string;
  relation: 'Amends' | 'Revokes' | 'Supersedes' | 'Cites';
  context: string;
}

export interface ExecutiveOrderDocumentContent {
  preamble: string;
  sections: ExecutiveOrderSection[];
  wordCount: number;
  frCitation?: string;
  pageCount?: number;
  dispositionNotes?: string;
  eoNotes?: string;
  effectiveOn?: string;
  mentionedAgencies: { name: string; key: string }[];
  referencedOrders: ExecutiveOrderReferenceItem[];
  citedStatutes: string[];
}

export interface LiveArchetypeDossier {
  destinations?: Record<string, CivicDestination>;
  key: string;
  archetype: EntityArchetypeId;
  archetypeLabel: string;
  engineGroup: ArchetypeEngineGroup;
  title: string;
  subtitle: string;
  catalogSources: string[];
  servingTable: string;
  rollupMode: RollupMode;
  supportsParentRollup: boolean;
  parentOrg?: { id: string; name: string; subsidiaryCount: number };
  conflictCount: number;
  plainSummary: string;
  whyItMatters: string;
  identifiersHeading?: string;
  identifiers: { label: string; value: string; system?: string; href?: string }[];
  externalLinks?: { label: string; url: string }[];
  documentContent?: ExecutiveOrderDocumentContent;
  stats: KeyStat[];
  lineageStages?: LifecycleStage[];
  relationships: GraphEdgeRecord[];
  tables: DataTableSection[];
  ddkTables: DdkTableRef[];
  relatedCuratedRecordId?: string;
  precomputedTrails?: PrecomputedTrail[];
  /** True when this record exists as a node in the pre-compiled CSR relationship graph */
  inConnectionGraph?: boolean;
  /** Resolved canonical graph node ID when inConnectionGraph is true */
  graphNodeId?: string;
  /** Pre-ranked hub-filtered 2-hop notable connections for this entity */
  notableTwoHopPaths?: NotableTwoHopPath[];
  /** True when no verified record matched the requested key (never falls back to another entity) */
  notFound?: boolean;
  /** Intentional search term offered when a requested profile key was not found */
  suggestedSearchQuery?: string;
  /** Present when one or more upstream catalog tables failed to refresh and cached data is shown */
  staleData?: StaleDataNotice;
}

export interface StaleDataNotice {
  stale: true;
  asOf: string;
  sources: string[];
}

export interface PrecomputedTrailMetric {
  label: string;
  value: string;
}

export interface PrecomputedTrailMatch {
  label: string;
  detail: string;
  colKey?: string;
  targetRecordId?: string;
  targetArchetype?: EntityArchetypeId;
  targetKey?: string;
}

export interface PrecomputedTrailEntityRecipe {
  id: string;
  title: string;
  description: string;
  sql: string;
}

export interface PrecomputedTrail {
  id: string;
  title: string;
  question: string;
  plainSteps: string[];
  fromDataset: string;
  toDataset: string;
  insightIds: string[];
  archetypes: EntityArchetypeId[];
  hopCount: number;
  catalogCount: number;
  catalogsTouched: string[];
  hops: FederationRouteHop[];
  headlineMetrics: PrecomputedTrailMetric[];
  topMatches: PrecomputedTrailMatch[];
  duckdbTraverseSql: string;
  duckdbRecursiveCteSql: string;
  pythonPolars: string;
  cliCommand: string;
  entityRecipes?: PrecomputedTrailEntityRecipe[];
  source: 'live' | 'bundle' | 'baseline';
  releaseId: string;
  computedAt: string;
}

export interface PrecomputedTrailsBundle {
  releaseId: string;
  releaseShortId: string;
  computedAt: string;
  source: 'live' | 'bundle' | 'baseline';
  graphUrl?: string;
  routesSqlUrl?: string;
  trails: PrecomputedTrail[];
}

export interface GraphPathResult {
  fromId: string;
  fromLabel: string;
  toId: string;
  toLabel: string;
  found: boolean;
  hopCount: number;
  edges: GraphEdgeRecord[];
  note: string;
}

export interface ConflictTriangleItem {
  subjectDestination?: CivicDestination;
  objectDestination?: CivicDestination;
  id: string;
  conflictKind: 'relationship-conflict' | 'revolving-door' | 'ownership-interlock' | 'panel-recusal';
  officialId: string;
  officialName: string;
  organizationId: string;
  organizationName: string;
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
  related: { crossVocabulary: boolean; predicate: string; targetLabel: string; targetScheme: string; targetResource: string }[];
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
  sourceCatalog: 'spicyentities' | 'refspec';
}

export interface PopularActLineageItem {
  name: string;
  table3Key: string;
  uscTitle: string;
  uscSection: string;
  statutesAtLarge: string;
  releasePoint: string;
  cfrHint: string;
  seeAlso?: string;
  relatedInsightId: string;
}

export interface LiveActivityItem {
  id: string;
  date: string;
  branch: BranchKey;
  stream: Exclude<FeedStream, 'all'>;
  title: string;
  entityName: string;
  entitySubtitle: string;
  outcome: string;
  tone: 'positive' | 'negative' | 'caution' | 'neutral';
  plainDetail: string;
  stafferCitation: string;
  ddkTable: string;
  targetInsightId?: string;
  targetArchetype?: EntityArchetypeId;
  targetKey?: string;
  /** Direct substantiated official record URL (never a generic directory browser) */
  externalUrl?: string;
  externalLabel?: string;
  /** Explicit generic source browser kept visually and semantically separate from record links */
  sourceBrowse?: {
    url: string;
    publisher: string;
    label: string;
  };
}

export interface LiveStarterChip {
  label: string;
  query: string;
  archetype?: EntityArchetypeId;
  entityKey?: string;
}

export interface LiveActivityFeedPayload {
  releaseId: string;
  releaseShortId: string;
  computedAt: string;
  source: 'live';
  items: LiveActivityItem[];
  windowStart?: string;
  windowEnd?: string;
  windowDays?: number;
  excludedOlderCount?: number;
  sampledScopeNote?: string;
}

export interface DashboardExplorerTab {
  id: string;
  label: string;
  description?: string;
  sourceTable?: string;
}

export interface DashboardExplorerFilterOption {
  value: string;
  label: string;
  count?: number;
}

export interface DashboardExploreResponse {
  insightId: string;
  title: string;
  subtitle: string;
  searchPlaceholder: string;
  sourceTable: string;
  tabs?: DashboardExplorerTab[];
  activeTab: string;
  filterLabel?: string;
  filterOptions?: DashboardExplorerFilterOption[];
  activeFilter: string;
  query: string;
  sort?: string;
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
  totalRows: number;
  totalPages: number;
  scannedRows?: number;
  sourceTotalRows?: number;
  scopeNote?: string;
  columns: DataTableColumn[];
  rows: DataTableRow[];
}

export interface TopicBriefingPayload {
  id: string;
  name: string;
  subtitle: string;
  plainSummary: string;
  stats: KeyStat[];
  agencies: {
    key: string;
    name: string;
    shortName: string;
    ruleCount: number;
    gaoCount: number;
  }[];
  pendingRules: DataTableSection;
  recentBills: DataTableSection;
  lobbyingIssues: DataTableSection;
  policyConcepts: {
    label: string;
    scheme: string;
    definition?: string;
  }[];
  dashboardLinks: {
    insightId: string;
    title: string;
    summary: string;
    kicker: string;
    filterHint: string;
    explorer?: { query?: string; filter?: string; tab?: string };
  }[];
  ddkTables: DdkTableRef[];
  releaseId: string;
  updatedDate: string;
}

export interface EntityRelationshipsPageResponse {
  key: string;
  title: string;
  totalRelationships: number;
  filteredTotal: number;
  page: number;
  pageSize: number;
  totalPages: number;
  query: string;
  roleFilter: string;
  roleCounts: { role: string; label: string; count: number }[];
  relationships: GraphEdgeRecord[];
  destinations: Record<string, CivicDestination>;
}

export interface CatalogTablePreviewResponse {
  tableName: string;
  rowCount: number;
  columns: string[];
  rows: Record<string, string>[];
  parquetUrl?: string;
}
