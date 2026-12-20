import type { TableVisualConfig } from '../../types/visualizations';
import { BubbleScatterVisual } from './visualizers/BubbleScatterVisual';
import { CoverageGridVisual } from './visualizers/CoverageGridVisual';
import { DumbbellVisual } from './visualizers/DumbbellVisual';
import { RangeBarVisual } from './visualizers/RangeBarVisual';
import { RankedBarVisual } from './visualizers/RankedBarVisual';
import { StackedSplitVisual } from './visualizers/StackedSplitVisual';
import { ThresholdBarsVisual } from './visualizers/ThresholdBarsVisual';

interface TableVisualizerProps {
  title?: string;
  visual: TableVisualConfig;
  onOpenRecordId?: (recordId: string) => void;
}

export function TableVisualizer({
  title,
  visual,
  onOpenRecordId,
}: TableVisualizerProps) {
  switch (visual.kind) {
    case 'ranked-bar':
      return <RankedBarVisual title={title} legend={visual.legend} items={visual.items} />;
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
    case 'range-bar':
      return (
        <RangeBarVisual
          title={title}
          minBound={visual.minBound}
          maxBound={visual.maxBound}
          ticks={visual.ticks}
          legend={visual.legend}
          items={visual.items}
        />
      );
    case 'threshold-bars':
      return (
        <ThresholdBarsVisual
          title={title}
          thresholdValue={visual.thresholdValue}
          thresholdLabel={visual.thresholdLabel}
          unitLabel={visual.unitLabel}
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
  }
}
