import type { ChartExplorerFilter, ComparisonChartSection } from '../../types/visualizations';
import { formatSourceAttributionLine } from '../../utils/homepageFormatting';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { SectionHeader } from '../ui/SectionHeader';
import { BarLineComboChart } from './charts/BarLineComboChart';
import { BenchmarkBarChart } from './charts/BenchmarkBarChart';
import { HorizontalComparisonChart } from './charts/HorizontalComparisonChart';
import { PolarizationDumbbellChart } from './charts/PolarizationDumbbellChart';
import { StackedCompositionChart } from './charts/StackedCompositionChart';

interface ComparisonChartBlockProps {
  chart: ComparisonChartSection;
  dataDateLabel?: string;
  fallbackSourceTable?: string;
  onOpenRecordId?: (recordId: string) => void;
  onOpenCatalogTable?: (tableName: string) => void;
  onFilterSelect?: (target: ChartExplorerFilter) => void;
}

export function ComparisonChartBlock({
  chart,
  dataDateLabel,
  fallbackSourceTable,
  onOpenRecordId,
  onOpenCatalogTable,
  onFilterSelect,
}: ComparisonChartBlockProps) {
  const isDumbbell = chart.variant === 'polarization-dumbbell';
  const isBenchmark = chart.variant === 'benchmark-bar';
  const isCombo =
    chart.variant === 'bar-line-combo' || chart.variant === 'vertical-grouped';
  const attribution = formatSourceAttributionLine({
    sourceTable: chart.sourceTable,
    fallbackSourceTable,
    dataDateLabel,
  });

  return (
    <Card>
      <SectionHeader
        title={chart.title}
        subtitle={chart.subtitle}
        action={
          chart.sourceTable && onOpenCatalogTable ? (
            <Button
              variant="ghost"
              size="compact"
              onClick={() => onOpenCatalogTable(chart.sourceTable!)}
            >
              <span>View source data →</span>
            </Button>
          ) : undefined
        }
      />

      <div className="mt-4 flex flex-wrap items-center gap-4 font-sans text-xs text-ink-secondary">
        {isBenchmark ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-err-solid" aria-hidden="true" />
              <span>Exceeds benchmark</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-warn-line" aria-hidden="true" />
              <span>Near benchmark</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-accent" aria-hidden="true" />
              <span>Below benchmark</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-3 w-0 border-l-2 border-dashed border-err-line"
                aria-hidden="true"
              />
              <span>
                {chart.benchmarkLabel ?? chart.secondarySeriesName ?? '90-day benchmark'}
              </span>
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <svg width="10" height="10" aria-hidden="true" className="shrink-0">
                {isDumbbell ? (
                  <circle cx="5" cy="5" r="4" fill="var(--color-chart-1)" />
                ) : (
                  <rect width="10" height="10" rx="2" fill="var(--color-chart-1)" />
                )}
              </svg>
              <span>{chart.primarySeriesName}</span>
            </span>
            {chart.secondarySeriesName && (
              <span className="inline-flex items-center gap-1.5">
                <svg width="10" height="10" aria-hidden="true" className="shrink-0">
                  {isDumbbell ? (
                    <circle cx="5" cy="5" r="4" fill="var(--color-chart-2)" />
                  ) : (
                    <rect width="10" height="10" rx="2" fill="var(--color-chart-2)" />
                  )}
                </svg>
                <span>{chart.secondarySeriesName}</span>
              </span>
            )}
            {chart.lineSeriesName && (
              <span className="inline-flex items-center gap-1.5">
                <svg width="18" height="10" aria-hidden="true" className="shrink-0">
                  <line
                    x1="0"
                    y1="5"
                    x2="18"
                    y2="5"
                    stroke={chart.lineSeriesColor ?? 'var(--color-chart-4)'}
                    strokeWidth="2"
                    strokeDasharray="4 2"
                  />
                  <circle
                    cx="9"
                    cy="5"
                    r="3"
                    fill="var(--color-card)"
                    stroke={chart.lineSeriesColor ?? 'var(--color-chart-4)'}
                    strokeWidth="1.75"
                  />
                </svg>
                <span>{chart.lineSeriesName}</span>
              </span>
            )}
          </>
        )}
      </div>

      {isCombo ? (
        <BarLineComboChart chart={chart} onOpenRecordId={onOpenRecordId} />
      ) : isBenchmark ? (
        <BenchmarkBarChart chart={chart} />
      ) : chart.variant === 'stacked-composition' ? (
        <StackedCompositionChart chart={chart} />
      ) : isDumbbell ? (
        <PolarizationDumbbellChart chart={chart} />
      ) : (
        <HorizontalComparisonChart chart={chart} onFilterSelect={onFilterSelect} />
      )}

      {attribution && (
        <p className="mt-3 pt-2.5 border-t border-line-subtle font-sans text-xs text-ink-muted">
          {attribution}
        </p>
      )}
    </Card>
  );
}
