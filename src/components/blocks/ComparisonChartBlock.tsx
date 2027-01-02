import { useState } from 'react';
import type { ExplorerRequest } from '../../types/navigation';
import type { ComparisonChartSection } from '../../types/visualizations';
import type { DrawerChartSql } from '../../utils/drawerSnippetBuilder';
import { formatSourceAttributionLine } from '../../utils/homepageFormatting';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { FilterChip } from '../ui/FilterChip';
import { SectionHeader } from '../ui/SectionHeader';
import { BarLineComboChart } from './charts/BarLineComboChart';
import { GaoBacklogChart } from './charts/GaoBacklogChart';
import { HorizontalComparisonChart } from './charts/HorizontalComparisonChart';
import { PolarizationDumbbellChart } from './charts/PolarizationDumbbellChart';
import { StackedCompositionChart } from './charts/StackedCompositionChart';
import { GlossaryText } from '../ui/TermDef';

interface ComparisonChartBlockProps {
  chart: ComparisonChartSection;
  dataDateLabel?: string;
  fallbackSourceTable?: string;
  onOpenRecordId?: (recordId: string) => void;
  onOpenCatalogTable?: (tableName: string, chartSql?: DrawerChartSql) => void;
  /** Applies an exact filter that the server attached to a bar. */
  onExploreFilter?: (filter: Partial<ExplorerRequest>) => void;
}

export function ComparisonChartBlock({
  chart,
  dataDateLabel,
  fallbackSourceTable,
  onOpenRecordId,
  onOpenCatalogTable,
  onExploreFilter,
}: ComparisonChartBlockProps) {
  const [mode, setMode] = useState<'count' | 'percent'>('count');
  const usePercent = Boolean(chart.percentToggle && mode === 'percent');
  const displayChart: ComparisonChartSection = usePercent
    ? {
        ...chart,
        primarySeriesName: chart.percentToggle!.percentSeriesName,
        unit: 'percent',
        points: chart.points.map((pt) => ({
          ...pt,
          primaryValue: pt.percentValue ?? pt.primaryValue,
          primaryLabel: pt.percentLabel ?? pt.primaryLabel,
        })),
      }
    : chart;
  const isDumbbell = displayChart.variant === 'polarization-dumbbell';
  const isCombo =
    displayChart.variant === 'bar-line-combo' || displayChart.variant === 'vertical-grouped';
  const hasAlternate = displayChart.points.some((pt) => pt.isAlternateSource);
  const attribution =
    displayChart.sourceAttribution ??
    formatSourceAttributionLine({
      sourceTable: displayChart.sourceTable,
      fallbackSourceTable,
      dataDateLabel,
    });

  return (
    <Card>
      <SectionHeader
        title={displayChart.title}
        subtitle={displayChart.subtitle}
        action={
          displayChart.sourceTable && onOpenCatalogTable ? (
            <Button
              variant="ghost"
              size="compact"
              onClick={() =>
                onOpenCatalogTable(
                  displayChart.sourceTable!,
                  displayChart.reproduceSql?.trim()
                    ? {
                        title: displayChart.title,
                        sql: displayChart.reproduceSql,
                        note: displayChart.sqlNote,
                      }
                    : undefined
                )
              }
            >
              <span>View source data →</span>
            </Button>
          ) : undefined
        }
      />

      {chart.percentToggle && (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Display scale">
          <FilterChip
            label={chart.percentToggle.countLabel}
            selected={mode === 'count'}
            onClick={() => setMode('count')}
          />
          <FilterChip
            label={chart.percentToggle.percentLabel}
            selected={mode === 'percent'}
            onClick={() => setMode('percent')}
          />
        </div>
      )}

      {displayChart.variant !== 'gao-backlog' && (
        <div className="mt-4 flex flex-wrap items-center gap-4 font-sans text-xs text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <svg width="10" height="10" aria-hidden="true" className="shrink-0">
              {isDumbbell ? (
                <circle cx="5" cy="5" r="4" fill="var(--color-chart-1)" />
              ) : (
                <rect width="10" height="10" rx="2" fill="var(--color-chart-1)" />
              )}
            </svg>
            <span><GlossaryText text={displayChart.primarySeriesName} as="label" /></span>
          </span>
          {displayChart.secondarySeriesName && (
            <span className="inline-flex items-center gap-1.5">
              <svg width="10" height="10" aria-hidden="true" className="shrink-0">
                {isDumbbell ? (
                  <circle cx="5" cy="5" r="4" fill="var(--color-chart-2)" />
                ) : (
                  <rect width="10" height="10" rx="2" fill="var(--color-chart-2)" />
                )}
              </svg>
              <span><GlossaryText text={displayChart.secondarySeriesName} as="label" /></span>
            </span>
          )}
          {displayChart.lineSeriesName && (
            <span className="inline-flex items-center gap-1.5">
              <svg width="18" height="10" aria-hidden="true" className="shrink-0">
                <line
                  x1="0"
                  y1="5"
                  x2="18"
                  y2="5"
                  stroke={displayChart.lineSeriesColor ?? 'var(--color-chart-4)'}
                  strokeWidth="2"
                  strokeDasharray="4 2"
                />
                <circle
                  cx="9"
                  cy="5"
                  r="3"
                  fill="var(--color-card)"
                  stroke={displayChart.lineSeriesColor ?? 'var(--color-chart-4)'}
                  strokeWidth="1.75"
                />
              </svg>
              <span><GlossaryText text={displayChart.lineSeriesName} as="label" /></span>
            </span>
          )}
          {hasAlternate && displayChart.alternateSourceLabel && (
            <span className="inline-flex items-center gap-1.5">
              <svg width="12" height="12" aria-hidden="true" className="shrink-0">
                <rect
                  x="1"
                  y="1"
                  width="10"
                  height="10"
                  rx="2"
                  fill="var(--color-subtle)"
                  stroke="var(--color-chart-1)"
                  strokeWidth="1.25"
                  strokeDasharray="3 1.5"
                />
              </svg>
              <span>{displayChart.alternateSourceLabel}</span>
            </span>
          )}
        </div>
      )}

      {displayChart.variant === 'gao-backlog' ? (
        <GaoBacklogChart points={displayChart.points} onExploreFilter={onExploreFilter} />
      ) : isCombo ? (
        <BarLineComboChart chart={displayChart} onOpenRecordId={onOpenRecordId} />
      ) : displayChart.variant === 'stacked-composition' ? (
        <StackedCompositionChart chart={displayChart} />
      ) : isDumbbell ? (
        <PolarizationDumbbellChart chart={displayChart} />
      ) : (
        <HorizontalComparisonChart chart={displayChart} onExploreFilter={onExploreFilter} />
      )}

      {attribution && (
        <p className="mt-3 pt-2.5 border-t border-line-subtle font-sans text-xs text-ink-muted">
          {attribution}
        </p>
      )}
    </Card>
  );
}
