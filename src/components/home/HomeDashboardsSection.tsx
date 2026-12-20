import { useMemo, type RefObject } from 'react';
import { Code2, ExternalLink, RotateCcw } from 'lucide-react';
import { PILLAR_META, PILLAR_ORDER } from '../../data/archetypeRegistry';
import type { InsightPillar } from '../../types/navigation';
import type { InsightDashboard } from '../../types/entities';
import { buildProposeDashboardGithubUrl } from '../../utils/aiPromptBuilder';
import { getPillarVisual } from '../../utils/dataTypeVisuals';
import { SHORT_TOPIC_LABELS } from '../../utils/homepageFormatting';
import { LiveErrorPanel } from '../blocks/LiveErrorPanel';
import { Button } from '../ui/Button';
import { ControlRow, SelectField } from '../ui/ControlRow';
import { FilterChip } from '../ui/FilterChip';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import { Notice } from '../ui/Notice';
import { HomeDashboardCard } from './HomeDashboardCard';

const PROPOSE_DASHBOARD_URL = buildProposeDashboardGithubUrl();

interface HomeDashboardsSectionProps {
  insights: InsightDashboard[];
  insightsLoading: boolean;
  insightsError: string | null;
  failedInsightCount: number;
  onRetryInsights: () => void;
  activePillar: 'all' | InsightPillar;
  onChangePillar: (pillar: 'all' | InsightPillar) => void;
  showAllInsights: boolean;
  onChangeShowAllInsights: (show: boolean) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenAiDialog: () => void;
  aiTriggerRef: RefObject<HTMLButtonElement | null>;
}

function renderDashboardTopicFilters(params: {
  activePillar: 'all' | InsightPillar;
  pillarCounts: Record<string, number>;
  dashboardCountLabel: string;
  onChangePillar: (pillar: 'all' | InsightPillar) => void;
  onChangeShowAllInsights: (show: boolean) => void;
}) {
  const {
    activePillar,
    pillarCounts,
    dashboardCountLabel,
    onChangePillar,
    onChangeShowAllInsights,
  } = params;
  const resetToAll = () => {
    onChangePillar('all');
    onChangeShowAllInsights(false);
  };

  return (
    <div className="mb-5">
      <ControlRow className="sm:hidden">
        <label
          htmlFor="dashboard-topic-select"
          className="text-xs font-semibold text-ink-secondary shrink-0"
        >
          Topic
        </label>
        <SelectField
          id="dashboard-topic-select"
          value={activePillar}
          onChange={(e) => {
            const next = e.target.value as 'all' | InsightPillar;
            onChangePillar(next);
            if (next === 'all') onChangeShowAllInsights(false);
          }}
          className="flex-1 min-w-0"
        >
          <option value="all">All topics ({pillarCounts.all})</option>
          {PILLAR_ORDER.map((pillarKey) => (
            <option key={pillarKey} value={pillarKey}>
              {SHORT_TOPIC_LABELS[pillarKey]} ({pillarCounts[pillarKey] ?? 0})
            </option>
          ))}
        </SelectField>
        {activePillar !== 'all' && (
          <Button variant="secondary" onClick={resetToAll}>
            Reset
          </Button>
        )}
      </ControlRow>

      <div className="hidden sm:flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 lg:gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Filter dashboards by topic"
            className="flex flex-wrap items-center gap-1.5"
          >
            <FilterChip
              label="All"
              selected={activePillar === 'all'}
              onClick={resetToAll}
            />
            {PILLAR_ORDER.map((pillarKey) => {
              const active = activePillar === pillarKey;
              const visual = getPillarVisual(pillarKey);
              const PillarIcon = visual.Icon;
              return (
                <FilterChip
                  key={pillarKey}
                  label={SHORT_TOPIC_LABELS[pillarKey]}
                  selected={active}
                  onClick={() => onChangePillar(pillarKey)}
                  icon={
                    <PillarIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  }
                />
              );
            })}
          </div>
          {activePillar !== 'all' && (
            <Button
              variant="ghost"
              size="compact"
              onClick={resetToAll}
              className="ml-1"
            >
              Reset
            </Button>
          )}
        </div>
        {dashboardCountLabel && (
          <span className="min-w-0 text-xs text-ink-muted tabular-nums">
            {dashboardCountLabel}
          </span>
        )}
      </div>
    </div>
  );
}

export function HomeDashboardsSection({
  insights,
  insightsLoading,
  insightsError,
  failedInsightCount,
  onRetryInsights,
  activePillar,
  onChangePillar,
  showAllInsights,
  onChangeShowAllInsights,
  onOpenInsight,
  onOpenAiDialog,
  aiTriggerRef,
}: HomeDashboardsSectionProps) {
  const pillarCounts = useMemo(() => {
    const counts: Record<string, number> = { all: insights.length };
    for (const p of PILLAR_ORDER) counts[p] = 0;
    for (const ins of insights) {
      if (ins.pillar) counts[ins.pillar] = (counts[ins.pillar] ?? 0) + 1;
    }
    return counts;
  }, [insights]);

  const filteredInsights = useMemo(() => {
    if (activePillar === 'all') return insights;
    return insights.filter((ins) => ins.pillar === activePillar);
  }, [insights, activePillar]);

  const visibleInsights =
    activePillar === 'all' && !showAllInsights
      ? filteredInsights.slice(0, 6)
      : filteredInsights;

  const dashboardCountLabel = useMemo(() => {
    if (insightsLoading && insights.length === 0) return 'Loading...';
    if (insights.length === 0) return '';
    if (activePillar !== 'all') {
      return `${filteredInsights.length} ${
        filteredInsights.length === 1 ? 'dashboard' : 'dashboards'
      }`;
    }
    return visibleInsights.length < insights.length
      ? `${visibleInsights.length} of ${insights.length} dashboards`
      : `${insights.length} dashboards`;
  }, [
    insightsLoading,
    insights.length,
    activePillar,
    filteredInsights.length,
    visibleInsights.length,
  ]);

  return (
    <section
      id="explore-dashboards"
      aria-labelledby="dashboards-heading"
      className="scroll-mt-24 border-t border-line pt-8 sm:pt-10"
    >
      <div className="mb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-xl">
          <h2
            id="dashboards-heading"
            className="font-editorial font-normal text-2xl sm:text-3xl text-ink"
          >
            Explore dashboards
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            {activePillar === 'all'
              ? 'Live searchable federal dashboards across spending, influence, ethics, legislation, rulemaking, healthcare, and courts.'
              : PILLAR_META[activePillar].description}
          </p>
        </div>
        <ControlRow className="w-full sm:w-auto shrink-0">
          <Button
            ref={aiTriggerRef}
            variant="secondary"
            onClick={onOpenAiDialog}
            className="w-full sm:w-auto"
          >
            <Code2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Build with your AI</span>
          </Button>
          <a
            href={PROPOSE_DASHBOARD_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Opens a public GitHub issue draft in mikewolfd/spicygov"
            aria-label="Propose a dashboard (opens a public GitHub issue draft)"
            className="inline-flex w-full sm:w-auto min-h-11 sm:min-h-0 sm:h-9 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle whitespace-nowrap"
          >
            <span>Propose a dashboard</span>
            <span className="font-normal text-ink-muted">(GitHub)</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </ControlRow>
      </div>

      {insights.length > 0 &&
        renderDashboardTopicFilters({
          activePillar,
          pillarCounts,
          dashboardCountLabel,
          onChangePillar,
          onChangeShowAllInsights,
        })}

      {failedInsightCount > 0 && insights.length > 0 && (
        <div className="mb-5">
          <Notice
            tone="err"
            action={
              <Button
                variant="secondary"
                size="compact"
                onClick={onRetryInsights}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </Button>
            }
          >
            {failedInsightCount}{' '}
            {failedInsightCount === 1 ? 'dashboard' : 'dashboards'} could not
            be loaded right now.
          </Notice>
        </div>
      )}

      {insightsLoading && insights.length === 0 ? (
        <div
          aria-label="Loading dashboards"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <LoadingSkeleton
              key={`insight-skeleton-${idx}`}
              label="Loading dashboard summary"
              rows={3}
            />
          ))}
        </div>
      ) : insightsError && insights.length === 0 ? (
        <LiveErrorPanel
          title="Dashboards are temporarily unavailable"
          detail={insightsError}
          onRetry={onRetryInsights}
          retryLabel="Retry dashboards"
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {visibleInsights.map((insight) => (
            <HomeDashboardCard
              key={insight.id}
              insight={insight}
              onOpenInsight={onOpenInsight}
            />
          ))}
        </div>
      )}

      {activePillar === 'all' && filteredInsights.length > 6 && (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            onClick={() => onChangeShowAllInsights(!showAllInsights)}
          >
            {showAllInsights
              ? 'Show 6 featured dashboards'
              : `Show all ${filteredInsights.length} dashboards`}
          </Button>
        </div>
      )}
    </section>
  );
}
