import { useMemo, type RefObject } from 'react';
import { Code2, RotateCcw } from 'lucide-react';
import {
  DASHBOARD_CATALOG_26,
  DASHBOARD_GROUPS,
  DASHBOARD_GROUP_BY_ID,
  getDashboardCatalogEntry,
  type DashboardGroupId,
} from '../../data/dashboardCatalog';
import { useUrlWidgetParam } from '../../hooks/useUrlWidgetParams';
import type { InsightPillar } from '../../types/navigation';
import type { InsightDashboard } from '../../types/entities';
import { buildProposeDashboardGithubUrl } from '../../utils/aiPromptBuilder';
import { AsyncState } from '../ui/AsyncState';
import { Button } from '../ui/Button';
import { ControlRow, SelectField } from '../ui/ControlRow';
import { ExternalLink } from '../ui/ExternalLink';
import { FilterChip } from '../ui/FilterChip';
import { Notice } from '../ui/Notice';
import { HomeDashboardCard } from './HomeDashboardCard';

const PROPOSE_DASHBOARD_URL = buildProposeDashboardGithubUrl();
const GROUP_URL_PARAM = 'tb_home_group';

interface HomeDashboardsSectionProps {
  insights: InsightDashboard[];
  insightsLoading: boolean;
  insightsSlow?: boolean;
  insightsError: string | null;
  insightsRetryable?: boolean;
  failedInsightCount: number;
  onRetryInsights: () => void;
  /** @deprecated Not read. The group filter keeps its own place in the URL. */
  activePillar?: 'all' | InsightPillar;
  /** @deprecated Not read. */
  onChangePillar?: (pillar: 'all' | InsightPillar) => void;
  showAllInsights: boolean;
  onChangeShowAllInsights: (show: boolean) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenAiDialog: () => void;
  aiTriggerRef: RefObject<HTMLButtonElement | null>;
}

function resolveGroupForInsight(insight: InsightDashboard): DashboardGroupId | null {
  const entry = getDashboardCatalogEntry(insight.id);
  return entry?.groupId ?? null;
}

function buildFallbackCardInsight(entry: (typeof DASHBOARD_CATALOG_26)[number]): InsightDashboard {
  return {
    id: entry.slug,
    taskId: entry.slug,
    pillar: 'fiscal',
    kicker: DASHBOARD_GROUP_BY_ID.get(entry.groupId)?.shortTitle ?? 'Dashboard',
    accentClass: 'text-ink-secondary',
    title: entry.title,
    cardHeadline: entry.title,
    cardSummary: entry.cardSummary,
    cardStats: [],
    updatedDate: '',
    plainSummary: entry.cardSummary,
    whyItMatters: '',
    takeaways: [],
    stafferBrief: '',
    stats: [],
    comparisonChart: {
      id: `${entry.slug}-chart`,
      title: entry.title,
      subtitle: entry.cardSummary,
      primarySeriesName: 'Value',
      unit: 'count',
      points: [],
    },
    tables: [],
    relatedRecordIds: [],
    ddkTables: [],
    searchKeywords: [...entry.searchKeywords],
    dataSource: 'directory',
  };
}

function HomeDashboardsGroupFilter({
  activeGroup,
  groupCounts,
  dashboardCountLabel,
  onSelectGroup,
  onReset,
}: {
  activeGroup: 'all' | DashboardGroupId;
  groupCounts: Record<string, number>;
  dashboardCountLabel: string;
  onSelectGroup: (group: 'all' | DashboardGroupId) => void;
  onReset: () => void;
}) {
  return (
    <div className="mb-5">
      <ControlRow className="sm:hidden">
        <label
          htmlFor="dashboard-group-select"
          className="text-xs font-semibold text-ink-secondary shrink-0"
        >
          Group
        </label>
        <SelectField
          id="dashboard-group-select"
          value={activeGroup}
          onChange={(e) => {
            const next = e.target.value as 'all' | DashboardGroupId;
            if (next === 'all') onReset();
            else onSelectGroup(next);
          }}
          className="flex-1 min-w-0"
        >
          <option value="all">All groups ({groupCounts.all})</option>
          {DASHBOARD_GROUPS.map((group) => (
            <option key={group.id} value={group.id}>
              {group.title} ({groupCounts[group.id] ?? 0})
            </option>
          ))}
        </SelectField>
        {activeGroup !== 'all' && (
          <Button variant="secondary" onClick={onReset}>
            Reset
          </Button>
        )}
      </ControlRow>

      <div className="hidden sm:flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 lg:gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Filter dashboards by group"
            className="flex flex-wrap items-center gap-1.5"
          >
            <FilterChip
              label="All"
              selected={activeGroup === 'all'}
              onClick={onReset}
            />
            {DASHBOARD_GROUPS.map((group) => (
              <FilterChip
                key={group.id}
                label={group.shortTitle}
                selected={activeGroup === group.id}
                onClick={() => onSelectGroup(group.id)}
              />
            ))}
          </div>
          {activeGroup !== 'all' && (
            <Button
              variant="ghost"
              size="compact"
              onClick={onReset}
              className="ml-1"
            >
              Reset
            </Button>
          )}
        </div>
        <span
          data-testid="home-dashboard-count"
          className="min-w-0 text-xs text-ink-muted tabular-nums whitespace-nowrap"
        >
          {dashboardCountLabel}
        </span>
      </div>
    </div>
  );
}

export function HomeDashboardsSection({
  insights,
  insightsLoading,
  insightsSlow = false,
  insightsError,
  insightsRetryable = true,
  failedInsightCount,
  onRetryInsights,
  showAllInsights,
  onChangeShowAllInsights,
  onOpenInsight,
  onOpenAiDialog,
  aiTriggerRef,
}: HomeDashboardsSectionProps) {
  const [groupParam, setActiveGroup] = useUrlWidgetParam(GROUP_URL_PARAM, 'all');
  const activeGroupDef = DASHBOARD_GROUPS.find((group) => group.id === groupParam);
  const activeGroup: 'all' | DashboardGroupId = activeGroupDef?.id ?? 'all';

  const catalogBySlug = useMemo(() => {
    const insightsByKey = new Map<string, InsightDashboard>();
    for (const ins of insights) {
      insightsByKey.set(ins.id, ins);
      const entry = getDashboardCatalogEntry(ins.id);
      if (entry && !insightsByKey.has(entry.slug)) {
        insightsByKey.set(entry.slug, ins);
      }
    }
    return insightsByKey;
  }, [insights]);

  const orderedEntries = useMemo(() => {
    if (activeGroup === 'all') return DASHBOARD_CATALOG_26;
    return DASHBOARD_CATALOG_26.filter((entry) => entry.groupId === activeGroup);
  }, [activeGroup]);

  const featuredFirst = useMemo(() => {
    if (activeGroup !== 'all') return orderedEntries;
    const featured = orderedEntries.filter((e) => e.featured);
    const rest = orderedEntries.filter((e) => !e.featured);
    return [...featured, ...rest];
  }, [activeGroup, orderedEntries]);

  const visibleEntries =
    activeGroup === 'all' && !showAllInsights
      ? featuredFirst.slice(0, 6)
      : featuredFirst;

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = { all: DASHBOARD_CATALOG_26.length };
    for (const g of DASHBOARD_GROUPS) counts[g.id] = g.dashboardSlugs.length;
    return counts;
  }, []);

  const dashboardCountLabel = useMemo(() => {
    if (activeGroup !== 'all') {
      return `${featuredFirst.length} ${featuredFirst.length === 1 ? 'dashboard' : 'dashboards'}`;
    }
    return visibleEntries.length < DASHBOARD_CATALOG_26.length
      ? `${visibleEntries.length} of ${DASHBOARD_CATALOG_26.length} dashboards`
      : `${DASHBOARD_CATALOG_26.length} dashboards`;
  }, [activeGroup, featuredFirst.length, visibleEntries.length]);

  const resetToAll = () => {
    setActiveGroup('all');
    onChangeShowAllInsights(false);
  };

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
            {activeGroupDef
              ? activeGroupDef.summary
              : `Browse ${DASHBOARD_CATALOG_26.length} dashboards organized into ${DASHBOARD_GROUPS.length} subject groups.`}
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
          <ExternalLink
            href={PROPOSE_DASHBOARD_URL}
            variant="plain"
            title="Opens a public GitHub issue draft in mikewolfd/spicygov"
            className="inline-flex w-full sm:w-auto min-h-11 sm:min-h-0 sm:h-9 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle whitespace-nowrap"
          >
            <span>Propose a dashboard</span>
            <span className="font-normal text-ink-muted">(GitHub)</span>
          </ExternalLink>
        </ControlRow>
      </div>

      <HomeDashboardsGroupFilter
        activeGroup={activeGroup}
        groupCounts={groupCounts}
        dashboardCountLabel={dashboardCountLabel}
        onSelectGroup={setActiveGroup}
        onReset={resetToAll}
      />

      {failedInsightCount > 0 && insights.length > 0 && (
        <div className="mb-5">
          <Notice
            tone="err"
            action={
              <Button variant="secondary" size="compact" onClick={onRetryInsights}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </Button>
            }
          >
            {failedInsightCount} {failedInsightCount === 1 ? 'dashboard' : 'dashboards'} could not be loaded right now.
          </Notice>
        </div>
      )}

      {insightsLoading && insights.length === 0 ? (
        <AsyncState
          kind={insightsSlow ? 'slow' : 'loading'}
          subject="dashboards"
          variant="cards"
          rows={6}
        />
      ) : insightsError && insights.length === 0 ? (
        <AsyncState
          kind="failed"
          subject="dashboards"
          title="Dashboards are temporarily unavailable"
          detail={insightsError}
          retryable={insightsRetryable}
          onRetry={onRetryInsights}
          retryLabel="Retry dashboards"
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {visibleEntries.map((entry) => {
            const matched =
              catalogBySlug.get(entry.slug) ??
              catalogBySlug.get(entry.primaryLegacyId);
            const cardInsight = matched
              ? {
                  ...matched,
                  id: entry.slug,
                  title: entry.title,
                  cardSummary: entry.cardSummary,
                }
              : buildFallbackCardInsight(entry);
            const resolvedGroupId = resolveGroupForInsight(cardInsight) ?? entry.groupId;
            return (
              <HomeDashboardCard
                key={entry.slug}
                insight={cardInsight}
                groupLabel={DASHBOARD_GROUP_BY_ID.get(resolvedGroupId)?.shortTitle}
                onOpenInsight={onOpenInsight}
              />
            );
          })}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-4">
        {activeGroup === 'all' && featuredFirst.length > 6 && (
          <Button
            variant="secondary"
            onClick={() => onChangeShowAllInsights(!showAllInsights)}
          >
            {showAllInsights
              ? 'Show 6 featured dashboards'
              : `Show all ${featuredFirst.length} dashboards`}
          </Button>
        )}
        <a
          href="#/dashboards"
          className="inline-flex min-h-11 sm:min-h-9 items-center text-sm font-semibold text-link hover:underline underline-offset-2"
        >
          Browse all {DASHBOARD_CATALOG_26.length} dashboards by group →
        </a>
      </div>
    </section>
  );
}
