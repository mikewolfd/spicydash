import type { TableVisualConfig } from '../../types/visualizations';
import { BubbleScatterVisual } from './visualizers/BubbleScatterVisual';
import { CoverageGridVisual } from './visualizers/CoverageGridVisual';
import { DumbbellVisual } from './visualizers/DumbbellVisual';
import { RankedBarVisual } from './visualizers/RankedBarVisual';
import { StackedSplitVisual } from './visualizers/StackedSplitVisual';

interface TableVisualizerProps {
  title?: string;
  visual: TableVisualConfig;
  onOpenRecordId?: (recordId: string) => void;
}

const DRAWN_KINDS = new Set<TableVisualConfig['kind']>([
  'ranked-bar',
  'stacked-split',
  'bubble-scatter',
  'dumbbell',
  'coverage-grid',
]);

/** Whether a table's chart can be drawn. If not, the table shows its rows instead. */
export function canDrawVisual(visual: TableVisualConfig | undefined): boolean {
  return Boolean(visual && DRAWN_KINDS.has(visual.kind));
}

export function TableVisualizer({
  title,
  visual,
  onOpenRecordId,
}: TableVisualizerProps) {
  switch (visual.kind) {
    case 'ranked-bar':
      return (
        <RankedBarVisual
          title={title}
          legend={visual.legend}
          items={visual.items}
          fullBar={visual.fullBar}
          dividerAfterIndex={visual.dividerAfterIndex}
          dividerLabel={visual.dividerLabel}
          matrix={visual.matrix}
        />
      );
    case 'stacked-split':
      return (
        <StackedSplitVisual
          title={title}
          primarySeriesName={visual.primarySeriesName}
          secondarySeriesName={visual.secondarySeriesName}
          primaryColor={visual.primaryColor}
          secondaryColor={visual.secondaryColor}
          items={visual.items}
        />
      );
    case 'bubble-scatter':
      return (
        <BubbleScatterVisual
          title={title}
          xAxisLabel={visual.xAxisLabel}
          yAxisLabel={visual.yAxisLabel}
          sizeNote={visual.sizeNote}
          xUnit={visual.xUnit}
          yUnit={visual.yUnit}
          quadrantLabels={visual.quadrantLabels}
          legend={visual.legend}
          points={visual.points}
          hideDataTable
        />
      );
    case 'dumbbell':
      return (
        <DumbbellVisual
          title={title}
          min={visual.min}
          max={visual.max}
          unit={visual.unit}
          series={visual.series}
          items={visual.items}
        />
      );
    case 'coverage-grid':
      return (
        <CoverageGridVisual
          items={visual.items}
          onOpenRecordId={onOpenRecordId}
        />
      );
    default:
      return null;
  }
}
