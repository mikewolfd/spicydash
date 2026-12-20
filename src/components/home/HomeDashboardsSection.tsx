import { useMemo, type RefObject } from 'react';
import { Code2, ExternalLink, RotateCcw } from 'lucide-react';
import { PILLAR_META, PILLAR_ORDER } from '../../data/archetypeRegistry';
import type { InsightPillar } from '../../types/navigation';
import type { InsightDashboard } from '../../types/entities';
import { buildProposeDashboardGithubUrl } from '../../utils/aiPromptBuilder';
import { getPillarVisual } from '../../utils/dataTypeVisuals';
import { SHORT_TOPIC_LABELS } from '../../utils/homepageFormatting';
import { LiveErrorPanel } from '../blocks/LiveErrorPanel';
import { FilterChip } from '../ui/FilterChip';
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
      <div className="flex sm:hidden items-center gap-2">
        <label
          htmlFor="dashboard-topic-select"
          className="text-xs font-semibold text-[#3a4a40] shrink-0"
        >
          Topic
        </label>
        <select
          id="dashboard-topic-select"
          value={activePillar}
          onChange={(e) => {
            const next = e.target.value as 'all' | InsightPillar;
            onChangePillar(next);
            if (next === 'all') onChangeShowAllInsights(false);
          }}
          className="min-h-[44px] flex-1 min-w-0 rounded-md border border-input-border bg-white px-3 py-2 text-sm font-medium text-[#1a211d] focus:border-[#245c3a] focus:outline-none focus:ring-2 focus:ring-[#245c3a]/20"
        >
          <option value="all">All topics ({pillarCounts.all})</option>
          {PILLAR_ORDER.map((pillarKey) => (
            <option key={pillarKey} value={pillarKey}>
              {SHORT_TOPIC_LABELS[pillarKey]} ({pillarCounts[pillarKey] ?? 0})
            </option>
          ))}
        </select>
        {activePillar !== 'all' && (
          <button
            type="button"
            onClick={resetToAll}
            className="shrink-0 min-h-[44px] rounded-md border border-[#dfe5dc] bg-white px-3 py-2 text-xs font-semibold text-[#245c3a] hover:border-[#245c3a] cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>

      <div className="hidden sm:flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 lg:gap-3">
        <div className="flex flex-wrap items-center gap-1 lg:gap-1.5">
          <div
            role="group"
            aria-label="Filter dashboards by topic"
            className="flex flex-wrap items-center gap-1 lg:gap-1.5"
          >
            <FilterChip
              label="All"
              selected={activePillar === 'all'}
              onClick={resetToAll}
              className="lg:px-3"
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
                  className="px-2 lg:px-3"
                  icon={
                    <PillarIcon
                      className="h-3.5 w-3.5 shrink-0"
                      style={active ? undefined : { color: visual.textHex }}
                      aria-hidden="true"
                    />
                  }
                />
              );
            })}
          </div>
          {activePillar !== 'all' && (
            <button
              type="button"
              onClick={resetToAll}
              className="ml-1 text-xs font-semibold text-[#245c3a] hover:underline rounded-sm px-1.5 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
        {dashboardCountLabel && (
          <span className="min-w-0 font-mono text-xs text-muted tabular-nums">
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
      className="scroll-mt-24 border-t border-[#dfe5dc] pt-8 sm:pt-10"
    >
      <div className="mb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-xl">
          <h2
            id="dashboards-heading"
            className="font-editorial font-normal text-2xl sm:text-3xl text-[#1a211d]"
          >
            Explore dashboards
          </h2>
          <p className="mt-1 text-sm text-[#4f6055]">
            {activePillar === 'all'
              ? 'Live searchable federal dashboards across spending, influence, ethics, legislation, rulemaking, healthcare, and courts.'
              : PILLAR_META[activePillar].description}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            ref={aiTriggerRef}
            type="button"
            onClick={onOpenAiDialog}
            className="inline-flex w-full sm:w-auto min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-md bg-[#245c3a] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1b472c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2 whitespace-nowrap cursor-pointer"
          >
            <Code2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Build with your AI</span>
          </button>
          <a
            href={PROPOSE_DASHBOARD_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Opens a public GitHub issue draft in mikewolfd/spicygov"
            aria-label="Propose a dashboard (opens a public GitHub issue draft)"
            className="inline-flex w-full sm:w-auto min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-md border border-input-border bg-white px-3.5 py-2 text-xs font-semibold text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2 whitespace-nowrap"
          >
            <span>Propose a dashboard</span>
            <span className="font-normal text-[#596a5f]">(GitHub)</span>
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
        </div>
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
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e6cbc6] bg-[#fff9f8] px-4 py-2.5 text-xs text-[#6e2c18]">
          <span>
            {failedInsightCount}{' '}
            {failedInsightCount === 1 ? 'dashboard' : 'dashboards'} could not
            be loaded right now.
          </span>
          <button
            type="button"
            onClick={onRetryInsights}
            className="inline-flex items-center gap-1 font-semibold text-[#245c3a] hover:underline cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {insightsLoading && insights.length === 0 ? (
        <div
          aria-label="Loading dashboards"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={`insight-skeleton-${idx}`}
              className="flex min-h-[196px] flex-col justify-between rounded-xl border border-[#dfe5dc] bg-white p-5 animate-pulse"
            >
              <div>
                <div className="h-3.5 w-20 rounded bg-[#e8ede6]" />
                <div className="mt-3 h-6 w-5/6 rounded bg-[#e8ede6]" />
                <div className="mt-2.5 h-3.5 w-full rounded bg-[#f1f4ef]" />
                <div className="mt-1.5 h-3.5 w-4/5 rounded bg-[#f1f4ef]" />
              </div>
              <div className="mt-4 pt-3 border-t border-[#edf1eb] h-3.5 w-2/3 rounded bg-[#eef2ec]" />
            </div>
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
          <button
            type="button"
            onClick={() => onChangeShowAllInsights(!showAllInsights)}
            className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-4 py-2 text-xs font-semibold text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
          >
            <span>
              {showAllInsights
                ? 'Show 6 featured dashboards'
                : `Show all ${filteredInsights.length} dashboards`}
            </span>
          </button>
        </div>
      )}
    </section>
  );
}
