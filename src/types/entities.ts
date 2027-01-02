import type { Attribution } from './recordEvidence.ts';
import type { CoverageState } from './coverage.ts';
import type { AgencyHistory } from './agencyHistory.ts';
import type { NameAnswer } from './nameLookup.ts';
import type { PrecomputedTrail } from './catalog.ts';
import type { GraphEdgeRecord } from './graph.ts';
import type {
  ArchetypeEngineGroup,
  BranchKey,
  CivicDestination,
  DdkTableRef,
  EntityArchetypeId,
  ExplorerRequest,
  FeedStream,
  InsightPillar,
  RollupMode,
  StaleDataNotice,
} from './navigation.ts';
import type {
  ComparisonChartSection,
  DataTableColumn,
  DataTableRow,
  DataTableSection,
  KeyStat,
  LifecycleStage,
  RuleTiming,
  CourtCoalitions,
  MoneyItem,
  ScorecardItem,
} from './visualizations.ts';

/** Minimal record reference handed to the optional record-selection callbacks. */
export interface CivicRecord {
  id: string;
  name: string;
}

export type DashboardSample = Extract<CoverageState, { state: 'partial_sample' }> & {
  tableName: string;
  title: string;
};

export interface InsightDashboard {
  id: string;
  pillar?: InsightPillar;
  kicker: string;
  accentClass: string;
  title: string;
  cardHeadline: string;
  cardSummary: string;
  cardStats: { label: string; value: string; tone?: 'default' | 'alert' }[];
  stackedPreview?: { label: string; pct: number; color: string }[];
  updatedDate: string;
  plainSummary: string;
  /** Findings and limits that the headline, key figures and chart of the page do not show. */
  takeaways: string[];
  stafferBrief: string;
  stats: KeyStat[];
  comparisonChart: ComparisonChartSection;
  /** Charts of the other sources on a merged page, shown after the page chart. */
  supportingCharts?: ComparisonChartSection[];
  /** Displayed above any finding computed with an explicitly requested file preview. */
  sampleCoverage?: DashboardSample[];
  reviewNote?: string;
  ruleTiming?: RuleTiming;
  courtCoalitions?: CourtCoalitions;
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
  /** True only for optional staged dashboards whose upstream tables are not yet published in this release. */
  pending?: boolean;
  releaseId?: string;
  precomputedTrails?: PrecomputedTrail[];
}

export interface TopicLens {
  id: string;
  name: string;
  subtitle: string;
  keywords: string[];
}

export interface LiveSearchMatch {
  credits?: Attribution[];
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
    | 'eavs-clc'
    | 'curated';
  /** Normalized kebab-case source dataset slug from live search (used for query-conditioned facets). */
  dataset?: string;
  /** Original primary key columns, including any version omitted from the profile URL. */
  graphKey?: (string | number)[];
  /** Publication day or year, independent of the display subtitle. */
  date?: string;
  /** The live index matched a primary or secondary ID. Scores stay private. */
  liveIdMatch?: boolean;
  /** The number of hidden editions can be smaller than the full group size. */
  groupId?: string;
  groupSize?: number;
  collapsedCount?: number;
  duplicateCount?: number;
  collapsedCountIsLowerBound?: boolean;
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
  /** Why this record matched the search, in one plain sentence. */
  matchReason?: string;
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

/** A policy topic or dashboard page that fits a search. The site knows its title and text. */
export interface SitePageMatch {
  /** Topic slug or dashboard slug. The site leaves out an id it has no page for. */
  id: string;
  /** Listed before the records in the search box, as when a nickname stands for this page. */
  promoted?: boolean;
}

/** What the pages read from search. docs/SEARCH_ENGINE.md explains each field. */
export interface MultiCatalogSearchResponse {
  query: string;
  /** Local matches are ready while additional catalogs are still answering. */
  livePending?: boolean;
  pendingCatalogs?: string[];
  /** The merged list reached its retrieval cap. Earlier rows can still be public outside it. */
  windowFull?: boolean;
  catalogStatus?: Record<string, 'pending' | 'complete' | 'partial' | 'error' | 'timeout' | 'cooldown'>;
  /** At least one requested source could not answer completely. */
  degraded?: boolean;
  /** The source tables the search stopped short in, when those are all that is missing. */
  unfinishedTables?: string[];
  /** Best match first. */
  matches: LiveSearchMatch[];
  /** Best match first. */
  topics: SitePageMatch[];
  /** Best match first. */
  dashboards: SitePageMatch[];
  /** The official ID format that the query is written in, such as a bill number. */
  recognizedFormat?: { label: string; value: string };
  /** What an official code or ID in the search stands for, in one sentence. */
  identifierNote?: string;
  correction?: SearchCorrectionMeta;
  guidanceMessage?: string;
  suggestedExamples?: string[];
  aliasNote?: string;
  /** Explicit partial-match fallback details when a multi-term query dropped terms to avoid a false 0-hit dead end. */
  fallbackNotice?: {
    droppedTerms: string[];
    keptTerms: string[];
    fallbackQuery: string;
  };
  /** What the words stand for, when they are a known name, code or citation. */
  nameAnswers?: NameAnswer[];
  intentNote?: { modifier: string; label: string; href: string };
}

export interface SearchOptions {
  /** Ask for the words as typed, without a spelling correction. */
  exact: boolean;
  /** Group related editions unless the reader asks to see them separately. */
  collapseGroups?: boolean;
  /** Only an explicit submission can start the optional browser encoder. */
  submitted?: boolean;
  signal?: AbortSignal;
  /** Bypass cached responses and failure cooldown after an explicit manual retry. */
  forceRetry?: boolean;
  /** A provisional answer as local and live records arrive. Only the returned answer is final. */
  onLocal?: (response: MultiCatalogSearchResponse) => void;
}

export interface SearchEngine {
  /** Recheck earlier answers after another query reports a withdrawal. */
  isMatchVisible?: (match: LiveSearchMatch) => boolean;
  search(query: string, options: SearchOptions): Promise<MultiCatalogSearchResponse>;
}

export interface ExecutiveOrderSection {
  number: string;
  /** Set for a part that is not a numbered section, such as "Annex". */
  label?: string;
  heading: string;
  paragraphs: string[];
  /** Set when all or part of it was printed as pictures, so our copy lacks that text. */
  missingText?: 'all' | 'part';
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

export interface RecordPassageStatutoryMeta {
  /** Public law through which the text is current, e.g. "119-138". */
  edition?: string;
  /** True when statutory/editorial notes from the U.S. Code XML are omitted. */
  notesOmitted: boolean;
  /** Official section URL for checking notes, effective dates, and sunsets. */
  officialUrl?: string;
  /** Raw text before flat line-splitting so the statutory parser preserves exact hierarchy. */
  rawText: string;
}

export interface RecordPassage {
  id: string;
  title: string;
  /** Who wrote it, as a sentence. */
  credit: string;
  paragraphs: string[];
  /** The source gives only the beginning. */
  isCut: boolean;
  /** Where the whole text is. */
  more?: { label: string; url: string };
  /** Present on U.S. Code statutory text to enable 6-level indentation, outline, and footnote parsing. */
  statutory?: RecordPassageStatutoryMeta;
}

/** One recording of a meeting. `key` names the site and the video, such as `youtube:abc`. */
export interface MeetingVideo {
  key: string;
  title?: string;
  seconds?: number;
  /** Set when it shows only part of the meeting, such as one member's questions. */
  isClip?: boolean;
}

/** Recordings to play on the page of a record. The first one is ready to play. */
export interface RecordVideos {
  id: string;
  title: string;
  subtitle: string;
  sourceTable: string;
  items: { key: string; label: string; detail?: string }[];
}

export interface MemberCampaignSection {
  /** Current-chamber FEC candidate ID (e.g., Senate S8NY00082 rather than prior House H0NY16010). */
  candidateId?: string;
  /** Earlier-office or secondary FEC candidate IDs kept segregated and labeled as prior office. */
  priorCandidateIds?: string[];
  candidateUrl?: string;
  /** True when the only candidate ID on file is for a different chamber/office than the current term. */
  isPriorOffice?: boolean;
  stats: KeyStat[];
  tables: DataTableSection[];
  ddkTables: DdkTableRef[];
}

export interface RulePostureBanner {
  tone: 'warn' | 'err' | 'info';
  heading: string;
  message: string;
  badgeLabel?: string;
  links?: { label: string; destination?: CivicDestination; href?: string }[];
}

export interface RuleActionCardDateItem {
  label: string;
  date: string;
  note?: string;
}

export interface RuleActionCardCommenter {
  organization: string;
  commentId: string;
  postedDate: string;
  url: string;
  state?: string;
}

export interface RuleActionCard {
  rin?: string;
  documentNumber?: string;
  frCitation?: string;
  docketId?: string;
  agencyName?: string;
  postureLabel: string;
  postureTone: 'ok' | 'warn' | 'err' | 'info';
  effectiveDate?: string;
  commentCloseDate?: string;
  commentPeriodOpen?: boolean;
  phasedComplianceDates: RuleActionCardDateItem[];
  ecfrUrl?: string;
  frUrl?: string;
  regulationsUrl?: string;
  craCue?: string;
  totalComments?: number;
  commenters: RuleActionCardCommenter[];
  stateOptions: string[];
  caveat: string;
}

export interface LiveArchetypeDossier {
  credits?: Attribution[];
  /** Set when this record has a topic page, which then shows in its place. */
  topicSlug?: string;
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
  /** What the end of a Congress means for this member or bill, as a full sentence. */
  congressNote?: string;
  whyItMatters: string;
  identifiersHeading?: string;
  /** `destination` is our own page for the value. It wins over `href`, a page on an official site. */
  identifiers: { label: string; value: string; system?: string; href?: string; destination?: CivicDestination }[];
  externalLinks?: { label: string; url: string; primary?: boolean }[];
  /** Mandatory top-of-page legal-posture guardrail and subsequent-action warning on federal rules. */
  legalPostureBanner?: RulePostureBanner;
  /** Shareable Rule-to-State Action Card summarizing compliance dates, docket comments, and posture. */
  ruleActionCard?: RuleActionCard;
  /** What the source says about the record, in its own words. */
  passage?: RecordPassage;
  videos?: RecordVideos;
  /** The number on Congress.gov of the committee meeting that this hearing's transcript records. */
  congressEventId?: string;
  documentContent?: ExecutiveOrderDocumentContent;
  /** Segregated FEC campaign finance data for members of Congress (opt-in tab only). */
  campaignSection?: MemberCampaignSection;
  stats: KeyStat[];
  lineageStages?: LifecycleStage[];
  agencyHistory?: AgencyHistory;
  relationships: GraphEdgeRecord[];
  tables: DataTableSection[];
  ddkTables: DdkTableRef[];
  relatedCuratedRecordId?: string;
  precomputedTrails?: PrecomputedTrail[];
  /** True when this record exists as a node in the pre-compiled CSR relationship graph */
  inConnectionGraph?: boolean;
  /** Resolved canonical graph node ID when inConnectionGraph is true */
  graphNodeId?: string;
  /** ID in the entities data, when `key` is another number and the record may have no node in the graph. */
  entityId?: string;
  /** True when no verified record matched the requested key (never falls back to another entity) */
  notFound?: boolean;
  /** Date of the data release that the page was built from. */
  dataDate?: string;
  /** Catalog tables that failed to load while the page was built. */
  unreadTables?: string[];
  /** Intentional search term offered when a requested profile key was not found */
  suggestedSearchQuery?: string;
  /** Present when one or more upstream catalog tables failed to refresh and cached data is shown */
  staleData?: StaleDataNotice;
}

/**
 * What heads a record's page, shown while the rest is still being read. It has no figures,
 * tables or relationships on purpose: what is not read yet can then never look like "none".
 */
export type RecordOpening = Pick<
  LiveArchetypeDossier,
  'archetype' | 'archetypeLabel' | 'title' | 'subtitle' | 'congressNote' | 'identifiersHeading' | 'identifiers'
>;

/** Takes the opening of a page as soon as it is known. A later, fuller one replaces it. */
export type ShowOpening = (opening: RecordOpening) => void;

/** A member's voting record, which loads after the rest of the profile. */
export interface MemberVotesPayload {
  /** Counts over every vote on file. Empty when there are none. */
  stats: KeyStat[];
  /** Votes by answer. What they leave out of the total is a vote of present or for a named person. */
  positions?: { yes: number; no: number; missed: number };
  table: DataTableSection;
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
  /** The table of that dashboard that holds this record, when it is not the first one. */
  targetExplorer?: Partial<ExplorerRequest>;
  targetArchetype?: EntityArchetypeId;
  targetKey?: string;
  /** Another record that the item is about, such as the bill of a vote. */
  relatedRecord?: { archetype: EntityArchetypeId; key: string; label: string };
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
  /** Opens a topic page instead of a record. */
  topicId?: string;
}

export interface ActivitySourceStatus {
  id: string;
  /** Plain name of the source, for example "Supreme Court decisions". */
  name: string;
  /** `none_recent` means the read worked but nothing falls in the feed's window. */
  state: 'included' | 'none_recent' | 'failed';
  itemCount: number;
  excludedCount: number;
}

export interface LiveActivityFeedPayload {
  /** Unusual connections, read when the feed was built. Not an array when the service gave no usable answer. */
  spikes?: import('./recordEvidence.ts').Finding[] | 'unavailable' | 'refused';
  releaseId: string;
  releaseShortId: string;
  computedAt: string;
  source: 'live';
  items: LiveActivityItem[];
  windowStart?: string;
  windowEnd?: string;
  windowDays?: number;
  excludedOlderCount?: number;
  /** One entry per source, including the ones that contributed nothing. */
  sources?: ActivitySourceStatus[];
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
  /** Rows in the whole table, before any search or filter. */
  listedRows?: number;
  scannedRows?: number;
  sourceTotalRows?: number;
  sliceOrder?: 'first' | 'last' | 'most_recent';
  scopeNote?: string;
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

export interface TopicLink {
  slug: string;
  name: string;
  billCount?: number;
}

export interface TopicRuleItem {
  id: string;
  title: string;
  kind: 'proposed' | 'final';
  date: string;
  /** Last day to comment, when it has not passed. */
  commentsClose?: string;
  agency: string;
  /** The rule in the Federal Register. */
  url: string;
  /** Whether the rule's document number opens a page of its own here. */
  hasPage?: boolean;
}

export interface TopicBillItem {
  id: string;
  code: string;
  title: string;
  status: string;
  date: string;
}

export interface TopicReportItem {
  id: string;
  title: string;
  date: string;
  url: string;
}

export interface TopicAdviceItem {
  id: string;
  text: string;
  agency: string;
  reportTitle: string;
  /** The report the advice comes from. */
  url: string;
  date: string;
  priority: boolean;
}

export interface TopicRulesSection {
  openForComment: TopicRuleItem[];
  /** Rules that took comments on `asOf`, the day the page's file was made. */
  openCount: number;
  asOf?: string;
  latest: TopicRuleItem[];
  proposedPastYear: number;
  finalPastYear: number;
  total: number;
  byYear: { year: number; count: number }[];
}

export interface TopicReportsSection {
  latest: TopicReportItem[];
  total: number;
  pastYear: number;
  openAdvice: TopicAdviceItem[];
  openAdviceCount: number;
}

export interface TopicBriefingPayload {
  id: string;
  slug: string;
  name: string;
  /** An official policy area of Congress, or a narrower subject. */
  kind: 'area' | 'subject';
  /** What the subject covers, when an official list defines it. */
  subtitle: string;
  plainSummary: string;
  stats: KeyStat[];
  parentTopics: TopicLink[];
  relatedTopics: TopicLink[];
  /** Absent when there are none or they could not be read; `missingNotes` says which. */
  rules?: TopicRulesSection;
  reports?: TopicReportsSection;
  newLaws: TopicBillItem[];
  newLawCount: number;
  movingBills: TopicBillItem[];
  totalBills: number;
  currentCongress: number;
  currentCongressBills: number;
  priorCongress: number;
  priorCongressBills: number;
  congressSpan: string;
  congressTrend: TopicCongressTrendPoint[];
  busiestCommittees: TopicRankedActor[];
  topSponsors: TopicRankedActor[];
  /** Agencies whose recent rules carry this subject. */
  agencies: { key: string; name: string; ruleCount: number }[];
  lobbyingSummary?: {
    firmIncomeUsd: number;
    inHouseExpensesUsd: number;
    /** The dates that the reports cover: "2025". */
    period: string;
    issueCount: number;
    issueCodes: string[];
    issueNames: string[];
  };
  /** Opens every bill on this subject, where a list can be filtered to it. */
  allBillsHref?: string;
  /** What the page leaves out although records exist, such as rules without a subject tag. */
  limits: { rules?: string; bills?: string };
  missingNotes: {
    rules?: string;
    reports?: string;
    bills?: string;
    committees?: string;
    sponsors?: string;
    agencies?: string;
    lobbying?: string;
  };
  nextQuestions: NextQuestionLink[];
  /** Full lists under "Show the data"; empty ones are left out. */
  tables: DataTableSection[];
  dashboardLinks: {
    insightId: string;
    slug: string;
    title: string;
    summary: string;
    explorer?: { query?: string; filter?: string; tab?: string };
  }[];
  ddkTables: DdkTableRef[];
  releaseId: string;
  updatedDate: string;
}
