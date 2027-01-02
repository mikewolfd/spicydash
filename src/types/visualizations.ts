import type { ProviderLink } from './providerOwnership.ts';
import type { CoverageState } from './coverage.ts';
import type {
  CivicDestination,
  ExplorerRequest,
  OfficialIdType,
} from './navigation.ts';

export interface KeyStat {
  /** Stable name of the figure. Text and merged dashboards pick figures by it, never by label. */
  key?: string;
  label: string;
  value: string;
  numericValue?: number;
  unitKind?: 'count' | 'usd' | 'percent' | 'date';
  plainNote: string;
  stafferNote: string;
  targetSectionId?: string;
  filterRole?: string;
  unit?: string;
  scopeNote?: string;
  asOfDate?: string;
  periodLabel?: string;
  coverage?: CoverageState;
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
  id?: string;
  group: string;
  topic: string;
  score: number;
  maxScore: number;
  cycle: string;
  plainNote: string;
  stafferMethodology: string;
}

export interface LifecycleStage {
  label: string;
  date?: string;
  detail?: string;
  status: 'complete' | 'current' | 'upcoming';
}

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

export interface DataTableRow {
  providerLink?: ProviderLink;
  id: string;
  cells: Record<string, string>;
  cellSubtext?: Record<string, string>;
  /** `isAction` marks a page the reader came to use, so the value itself is drawn as the link. */
  cellHrefs?: Record<string, { url: string; label: string; external?: boolean; isAction?: boolean }>;
  cellDestinations?: Record<string, CivicDestination>;
  rowDestination?: CivicDestination;
  sortValues?: Record<string, number | string>;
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

export interface CoverageCardItem {
  id: string;
  title: string;
  primaryMetric: string;
  primaryLabel: string;
  secondaryMetric: string;
  secondaryLabel: string;
  description: string;
  targetRecordId?: string;
  destination?: CivicDestination;
}

export type TableVisualConfig =
  | {
      kind: 'ranked-bar';
      legend?: { label: string; color: string }[];
      items: RankedBarItem[];
      /** The value a full-width bar stands for, such as 100 for shares. Defaults to the longest bar. */
      fullBar?: number;
      /** Optional divider inserted after the given 0-based item index when middle items are omitted. */
      dividerAfterIndex?: number;
      dividerLabel?: string;
      /** Optional symmetric pairwise agreement matrix (e.g. 9×9 Supreme Court justices). */
      matrix?: {
        labels: string[];
        cells: (number | null)[][];
        caption: string;
        note?: string;
      };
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
  /** Set when the rows hold what the reader came for, such as links to act on, and the chart is extra. */
  startAsTable?: boolean;
  trailId?: string;
  trailLabel?: string;
  totalMatches?: number;
  /** Where every matching row can be browsed. Set only when that page lists exactly those rows. */
  allRows?: { destination: CivicDestination; text: string };
  sampleSize?: number;
  sourceTotalRows?: number;
  isSampled?: boolean;
  scopeNote?: string;
  /** The day this table's data is from, when it differs from the rest of the page. */
  asOfDate?: string;
  fetchFailed?: boolean;
  coverage?: CoverageState;
  /** Exact DuckDB SQL reproducing this table (consumed by c3-catalog drawerSnippetBuilder). */
  reproduceSql?: string;
  /** Short caveat accompanying reproduceSql (e.g. aggregation_level / vintage guardrails). */
  sqlNote?: string;
}

export interface ComparisonPoint {
  quantiles?: TimeQuantiles;
  backlog?: { congress: boolean; olderShare: number; dated: number; open: number };
  label: string;
  meta?: string;
  callout?: string;
  primaryValue: number;
  primaryLabel: string;
  secondaryValue?: number;
  secondaryLabel?: string;
  lineValue?: number;
  lineLabel?: string;
  /** Marks a bar spliced from a secondary or preliminary source (rendered hatched with a dashed border). */
  isAlternateSource?: boolean;
  /** Optional alternate percentage view value & label when percentToggle is present on the chart. */
  percentValue?: number;
  percentLabel?: string;
  note?: string;
  targetRecordId?: string;
  destination?: CivicDestination;
  /** The dashboard table filter that lists the records behind this bar, and no record of another bar. */
  tableFilter?: Partial<ExplorerRequest>;
}

export interface ComparisonChartSection {
  id: string;
  title: string;
  subtitle: string;
  variant?:
    | 'horizontal'
    | 'vertical-grouped'
    | 'bar-line-combo'
    | 'stacked-composition'
    | 'gao-backlog'
    | 'polarization-dumbbell';
  /** Set on a chart of background figures, which would pass for the dashboard's own records on a card. */
  isBackground?: true;
  /** Said under the card's bars when they count some amounts more than once. */
  overlapNote?: string;
  /** Legend note shown when any point uses `isAlternateSource` (e.g. Treasury MTS splice). */
  alternateSourceLabel?: string;
  /** Explicit multi-source attribution overriding single-table footer formatting. */
  sourceAttribution?: string;
  /** Optional toggle switching bars between raw counts and percentages. */
  percentToggle?: {
    countLabel: string;
    percentLabel: string;
    percentSeriesName: string;
  };
  /** Exact DuckDB SQL reproducing this chart (consumed by c3-catalog drawerSnippetBuilder). */
  reproduceSql?: string;
  /** Short caveat accompanying reproduceSql (e.g. double-counting or vintage guardrails). */
  sqlNote?: string;
  primarySeriesName: string;
  secondarySeriesName?: string;
  lineSeriesName?: string;
  lineSeriesColor?: string;
  lineAxis?: 'same' | 'right';
  lineUnit?: 'usd' | 'percent' | 'days';
  unit: 'usd' | 'percent' | 'count' | 'days' | 'score';
  /** Dollars that a value of 1 stands for when `unit` is 'usd', such as 1e12 for trillions. */
  usdPerUnit?: number;
  points: ComparisonPoint[];
  sourceTable?: string;
}

export interface TimeQuantiles {
  q1: number | null;
  median: number | null;
  q3: number | null;
  p90: number | null;
}

export interface RuleCurve extends TimeQuantiles {
  count: number;
  events: number;
  observedDays: number;
  steps: [day: number, finalizedShare: number][];
}

export interface RuleCohort {
  federal: RuleCurve;
  agencies: (RuleCurve & { code: string; name: string })[];
  withdrawn: number;
  excluded: number;
}

export interface RuleTiming {
  proposed: RuleCohort;
  advance_proposed: RuleCohort;
  reviews: {
    asOf: string;
    concluded: number;
    withdrawn: number;
    pending: number;
    dated: number;
    over90: number;
    over120: number;
    overYear: number;
    overdue: {
      days: number;
      title: string;
      rin: string | null;
      agencyCode: string | null;
      agencyName: string | null;
      stage: string | null;
      receivedDate: string;
      economicallySignificant: boolean | null;
    }[];
  };
}

export interface CourtCoalitions {
  earlier: { decisions: number; sixThree: number };
  recent: { decisions: number; sixThree: number };
  cases: {
    caseId: string;
    caseName: string;
    term: number;
    dateDecision: string;
    usCite: string;
    docket: string;
    majorityJustices: string[];
    dissentJustices: string[];
    coalition: 'bloc' | 'cross' | 'unknown';
    law: 'Constitutional' | 'Statutory' | 'Other';
    issue: string;
  }[];
}
