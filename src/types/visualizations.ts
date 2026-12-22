import type { CoverageState } from './coverage.ts';
import type {
  BranchKey,
  CivicDestination,
  FeedStream,
  OfficialIdType,
} from './navigation.ts';

export interface KeyStat {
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
  coverage?: CoverageState;
}

/** The rows behind a chart bar, as the dashboard's record table selects them. */
export interface ChartExplorerFilter {
  tab?: string;
  filter?: string;
  query?: string;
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
  /** Leave out when the record table can't list the rows this bar counts. */
  explorerFilter?: ChartExplorerFilter;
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
