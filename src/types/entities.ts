import type { PrecomputedTrail } from './catalog.ts';
import type { GraphEdgeRecord, NotableTwoHopPath } from './graph.ts';
import type {
  ArchetypeEngineGroup,
  BranchKey,
  CivicDestination,
  DdkTableRef,
  EntityArchetypeId,
  EntityTemplate,
  FeedStream,
  InsightPillar,
  RecordKind,
  RollupMode,
  StaleDataNotice,
} from './navigation.ts';
import type {
  ComparisonChartSection,
  CrossBranchLink,
  DataTableColumn,
  DataTableRow,
  DataTableSection,
  KeyStat,
  LifecycleStage,
  MoneyItem,
  OpenCommentInfo,
  ScorecardItem,
  TimelineEvent,
} from './visualizations.ts';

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
  /** Rankings from the dashboard's other sources, shown after the lead chart. */
  supportingCharts?: ComparisonChartSection[];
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
  /** Plain names of the sources that failed to load, so their part is absent. */
  missingSources?: string[];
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

export interface LiveSearchMatch {
  key: string;
  archetype: EntityArchetypeId;
  archetypeLabel: string;
  engineGroup: ArchetypeEngineGroup;
  title: string;
  subtitle: string;
  catalog:
    | 'spicygov'
    | 'spicyentities'
    | 'refspec'
    | 'congressional-tech'
    | 'spicyregs'
    | 'curated';
  identifierMatched?: string;
  conflictFlag?: boolean;
  curatedRecordId?: string;
  externalUrl?: string;
  externalLabel?: string;
  /** Cross-link to paired law/bill profile (CL-UX-1 Amendment 4). */
  relatedLabel?: string;
  relatedHref?: string;
  /** Neutral explanation when matched via common alias or initials (CL-UX-1 Amendment 2). */
  aliasNote?: string;
  /** Contextual deep-link action when an intent modifier like "contracts" was stripped. */
  intentAction?: { label: string; href: string };
  /** Same-name SAM.gov contractor registrations grouped under a primary institution record. */
  groupedSamRegistrations?: LiveSearchMatch[];
}

export interface SearchCorrectionMeta {
  originalQuery: string;
  correctedQuery: string;
  reason: string;
}

export interface MultiCatalogSearchResponse {
  query: string;
  totalMatches?: number;
  detectedIdentifiers: { name: string; concept: string; description: string }[];
  matches: LiveSearchMatch[];
  correction?: SearchCorrectionMeta;
  guidanceMessage?: string;
  suggestedExamples?: string[];
  aliasNote?: string;
  missingCaseNote?: string;
  intentNote?: { modifier: string; label: string; href: string };
}

export interface ExecutiveOrderSection {
  number: string;
  heading: string;
  paragraphs: string[];
}

export interface ExecutiveOrderReferenceItem {
  eoNumber: string;
  relation:
    | 'Amends'
    | 'Amended by'
    | 'Revokes'
    | 'Revoked by'
    | 'Revokes in part'
    | 'Revoked in part by'
    | 'Suspends'
    | 'Suspended by'
    | 'Supersedes'
    | 'Superseded by'
    | 'See also'
    | 'Cites';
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
  parentOrg?: { id: string; name: string; subsidiaryCount: number; isSelfParent?: boolean };
  asOfDate?: string;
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

/** 'selected' means the rows scanned are not one run of the file. */
export type ExplorerSliceOrder = 'first' | 'last' | 'most_recent' | 'selected';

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
  sliceOrder?: ExplorerSliceOrder;
  scopeNote?: string;
  /** Lookup tables that failed, so the names, dates or links they add are missing. */
  missingDetailTables?: string[];
  columns: DataTableColumn[];
  rows: DataTableRow[];
}

export interface NextQuestionLink {
  question: string;
  href: string;
  hint?: string;
}

export interface CrsTopicSummary {
  slug: string;
  name: string;
  resourceIri: string;
  definition?: string;
  totalBills: number;
  currentCongress: number;
  currentCongressBills: number;
  priorCongress: number;
  priorCongressBills: number;
  congressSpan: string;
  keywords: string[];
}

export interface CrsTopicsIndexPayload {
  releaseId: string;
  releaseShortId: string;
  updatedDate: string;
  currentCongress: number;
  priorCongress: number;
  totalBillsScanned: number;
  totalLabeledInScheme: number;
  topics: CrsTopicSummary[];
  topCurrentCongress: CrsTopicSummary[];
  excludedNonSchemeLabels: { name: string; totalBills: number }[];
}

export interface TopicCongressTrendPoint {
  congress: number;
  label: string;
  billCount: number;
}

export interface TopicRankedActor {
  key: string;
  name: string;
  subtitle?: string;
  count: number;
  archetype: 'congressional-committee' | 'member-of-congress' | 'federal-agency';
}

export interface TopicBriefingPayload {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  plainSummary: string;
  stats: KeyStat[];
  totalBills: number;
  currentCongress: number;
  currentCongressBills: number;
  priorCongress: number;
  priorCongressBills: number;
  congressSpan: string;
  congressTrend: TopicCongressTrendPoint[];
  busiestCommittees: TopicRankedActor[];
  topSponsors: TopicRankedActor[];
  agencies: {
    key: string;
    name: string;
    shortName: string;
    ruleCount: number;
    gaoCount: number;
  }[];
  lobbyingSummary?: {
    totalAmountUsd?: number;
    firmIncomeUsd: number;
    inHouseExpensesUsd: number;
    issueCount: number;
    issueCodes: string[];
  };
  missingNotes: {
    committees?: string;
    sponsors?: string;
    agencies?: string;
    rules?: string;
    lobbying?: string;
    dashboards?: string;
  };
  nextQuestions: NextQuestionLink[];
  pendingRules: DataTableSection;
  recentBills: DataTableSection;
  lobbyingIssues: DataTableSection;
  policyConcepts: {
    label: string;
    scheme: string;
    definition?: string;
    resourceIri?: string;
  }[];
  relatedSubjectTerms: {
    label: string;
    billCount: number;
  }[];
  dashboardLinks: {
    insightId: string;
    slug: string;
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
