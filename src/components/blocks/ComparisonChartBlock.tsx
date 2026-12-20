import type { ComparisonChartSection } from '../../types/visualizations';
import { SectionHeader } from '../ui/SectionHeader';
import { BarLineComboChart } from './charts/BarLineComboChart';
import { BenchmarkBarChart } from './charts/BenchmarkBarChart';
import { HorizontalComparisonChart } from './charts/HorizontalComparisonChart';
import { PolarizationDumbbellChart } from './charts/PolarizationDumbbellChart';
import { StackedCompositionChart } from './charts/StackedCompositionChart';

interface ComparisonChartBlockProps {
  chart: ComparisonChartSection;
  onOpenRecordId?: (recordId: string) => void;
  onOpenCatalogTable?: (tableName: string) => void;
  onFilterSelect?: (filterValue: string) => void;
}

export function ComparisonChartBlock({
  chart,
  onOpenRecordId,
  onOpenCatalogTable,
  onFilterSelect,
}: ComparisonChartBlockProps) {
  const lineColor = chart.lineSeriesColor ?? '#b84434';
  const isDumbbell = chart.variant === 'polarization-dumbbell';
  const isBenchmark = chart.variant === 'benchmark-bar';
  const isCombo =
    chart.variant === 'bar-line-combo' || chart.variant === 'vertical-grouped';

  return (
    <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
      <SectionHeader
        title={chart.title}
        subtitle={chart.subtitle}
        action={
          chart.sourceTable && onOpenCatalogTable ? (
            <button
              type="button"
              onClick={() => onOpenCatalogTable(chart.sourceTable!)}
              className="text-xs font-medium text-[#245c3a] hover:underline cursor-pointer whitespace-nowrap self-start"
            >
              Source data →
            </button>
          ) : undefined
        }
      />

      <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[#4f6055]">
        {isBenchmark ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#b84434]" aria-hidden="true" />
              <span>Exceeds benchmark</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#995e0d]" aria-hidden="true" />
              <span>Near benchmark</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#245c3a]" aria-hidden="true" />
              <span>Below benchmark</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-3 w-0 border-l-2 border-dashed border-[#b84434]"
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
              <span
                className={`h-2.5 w-2.5 ${isDumbbell ? 'rounded-full' : 'rounded-xs'} bg-[#245c3a]`}
                aria-hidden="true"
              />
              <span>{chart.primarySeriesName}</span>
            </span>
            {chart.secondarySeriesName && (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`h-2.5 w-2.5 ${isDumbbell ? 'rounded-full' : 'rounded-xs'} bg-[#995e0d]`}
                  aria-hidden="true"
                />
                <span>{chart.secondarySeriesName}</span>
              </span>
            )}
            {chart.lineSeriesName && (
              <span className="inline-flex items-center gap-1.5">
                <span className="relative inline-flex items-center" aria-hidden="true">
                  <span
                    className="block h-0.5 w-4 rounded-full"
                    style={{ backgroundColor: lineColor }}
                  />
                  <span
                    className="absolute left-1/2 -translate-x-1/2 h-2 w-2 rounded-full border-[1.5px] bg-white"
                    style={{ borderColor: lineColor }}
                  />
                </span>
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
    </section>
  );
}
