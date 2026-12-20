import { lazy, Suspense } from 'react';
import { ArrowLeft } from 'lucide-react';
import { isKnownDashboardId } from '../data/dashboardDirectory';
import type {
  DdkTableRef,
  EntityArchetypeId,
  FeedStream,
  InsightPillar,
} from '../types/navigation';
import type { LiveDdkIndex } from '../types/catalog';
import type {
  InsightDashboard,
  LiveActivityFeedPayload,
  TopicLens,
} from '../types/entities';
import {
  type ArchetypeRelState,
  type ExplorerRequest,
} from '../utils/destinationModel';
import type { AppViewState } from '../hooks/useCivicRouter';
import { SearchHomeView } from './SearchHomeView';
import { SearchResultsView } from './SearchResultsView';
import { TopicLensView } from './TopicLensView';
import { NotFoundView } from './NotFoundView';
import { LiveErrorPanel } from './blocks/LiveErrorPanel';
import { Card } from './ui/Card';

const InsightDashboardView = lazy(() =>
  import('./InsightDashboardView').then((module) => ({
    default: module.InsightDashboardView,
  }))
);
const LiveArchetypeView = lazy(() =>
  import('./LiveArchetypeView').then((module) => ({
    default: module.LiveArchetypeView,
  }))
);

export interface AppMainRouterProps {
  view: AppViewState;
  queryInput: string;
  onQueryChange: (val: string) => void;
  onReplaceResultsQuery: (val: string) => void;
  onUpdateResultsState?: (patch: { typeFilter?: string; exact?: boolean; limit?: number }) => void;
  onUpdateArchetypeRelState?: (relState: ArchetypeRelState) => void;
  onSearchHeadingChange?: (heading: string) => void;
  onArchetypeTitleChange?: (title: string) => void;
  onUpdateActiveExplorer: (explorer: ExplorerRequest) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard, explorer?: ExplorerRequest) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  onBack: () => void;
  onGoHome?: () => void;
  backLabel: string;
  onOpenCatalogDrawer: (tableName?: string, trailId?: string) => void;
  onOpenArchetypeDrawer: (record: { title: string; ddkTables: DdkTableRef[] }) => void;
  liveDdkIndex: LiveDdkIndex | null;
  liveInsights: InsightDashboard[];
  insightsLoading: boolean;
  insightsError: string | null;
  failedInsightCount: number;
  onRetryInsights: () => void;
  activeInsight: InsightDashboard | null;
  activeInsightLoading: boolean;
  activeInsightError: string | null;
  onRetryActiveInsight: () => void;
  activeTopic: TopicLens | null;
  activityFeed: LiveActivityFeedPayload | null;
  activityLoading: boolean;
  activityError: string | null;
  onRetryActivity: () => void;
  homePillar: 'all' | InsightPillar;
  onChangeHomePillar: (pillar: 'all' | InsightPillar) => void;
  homeShowAllInsights: boolean;
  onChangeHomeShowAllInsights: (show: boolean) => void;
  homeStream: FeedStream;
  onChangeHomeStream: (stream: FeedStream) => void;
  homeShowAllFeed: boolean;
  onChangeHomeShowAllFeed: (show: boolean) => void;
}

export function AppMainRouter({
  view,
  queryInput,
  onQueryChange,
  onReplaceResultsQuery,
  onUpdateResultsState,
  onUpdateArchetypeRelState,
  onSearchHeadingChange,
  onArchetypeTitleChange,
  onUpdateActiveExplorer,
  onSubmitSearch,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  onBack,
  onGoHome,
  backLabel,
  onOpenCatalogDrawer,
  onOpenArchetypeDrawer,
  liveDdkIndex,
  liveInsights,
  insightsLoading,
  insightsError,
  failedInsightCount,
  onRetryInsights,
  activeInsight,
  activeInsightLoading,
  activeInsightError,
  onRetryActiveInsight,
  activeTopic,
  activityFeed,
  activityLoading,
  activityError,
  onRetryActivity,
  homePillar,
  onChangeHomePillar,
  homeShowAllInsights,
  onChangeHomeShowAllInsights,
  homeStream,
  onChangeHomeStream,
  homeShowAllFeed,
  onChangeHomeShowAllFeed,
}: AppMainRouterProps) {
  const goHomeHandler = onGoHome ?? onBack;

  if (view.kind === 'home') {
    return (
      <SearchHomeView
        query={queryInput}
        onQueryChange={onQueryChange}
        onSubmitSearch={onSubmitSearch}
        onOpenInsight={onOpenInsight}
        onOpenTopic={onOpenTopic}
        onOpenArchetype={onOpenArchetype}
        liveDdkIndex={liveDdkIndex}
        insights={liveInsights}
        insightsLoading={insightsLoading}
        insightsError={insightsError}
        failedInsightCount={failedInsightCount}
        onRetryInsights={onRetryInsights}
        activityFeed={activityFeed}
        activityLoading={activityLoading}
        activityError={activityError}
        onRetryActivity={onRetryActivity}
        activePillar={homePillar}
        onChangePillar={onChangeHomePillar}
        showAllInsights={homeShowAllInsights}
        onChangeShowAllInsights={onChangeHomeShowAllInsights}
        activeStream={homeStream}
        onChangeStream={onChangeHomeStream}
        showAllFeed={homeShowAllFeed}
        onChangeShowAllFeed={onChangeHomeShowAllFeed}
      />
    );
  }

  if (view.kind === 'results') {
    return (
      <SearchResultsView
        query={queryInput}
        typeFilter={view.typeFilter ?? 'all'}
        onChangeTypeFilter={
          onUpdateResultsState
            ? (typeFilter) => onUpdateResultsState({ typeFilter })
            : undefined
        }
        exactOnly={Boolean(view.exact)}
        onChangeExactOnly={
          onUpdateResultsState
            ? (exact) => onUpdateResultsState({ exact })
            : undefined
        }
        limit={view.limit ?? 18}
        onChangeLimit={
          onUpdateResultsState
            ? (limit) => onUpdateResultsState({ limit })
            : undefined
        }
        onHeadingChange={onSearchHeadingChange}
        onQueryChange={onReplaceResultsQuery}
        onSubmitSearch={onSubmitSearch}
        onOpenInsight={onOpenInsight}
        onOpenTopic={onOpenTopic}
        onOpenArchetype={onOpenArchetype}
        onReset={() => onReplaceResultsQuery('')}
        insights={liveInsights}
      />
    );
  }

  if (view.kind === 'archetype') {
    return (
      <Suspense fallback={<p role="status" className="p-6 text-sm text-ink-secondary">Loading record…</p>}>
        <LiveArchetypeView
          key={`${view.archetype}:${view.key}`}
          archetype={view.archetype}
          entityKey={view.key}
          relState={view.relState}
          onRelStateChange={onUpdateArchetypeRelState}
          onTitleResolved={onArchetypeTitleChange}
          onBack={onBack}
          onGoHome={goHomeHandler}
          backLabel={backLabel}
          searchQuery={queryInput}
          onSearchQueryChange={onQueryChange}
          onSubmitSearch={onSubmitSearch}
          onOpenInsight={onOpenInsight}
          onOpenTopic={onOpenTopic}
          onOpenArchetype={onOpenArchetype}
          onOpenCatalogDrawer={onOpenArchetypeDrawer}
          insights={liveInsights}
        />
      </Suspense>
    );
  }

  const notFoundShared = {
    backLabel,
    onBack,
    onGoHome: goHomeHandler,
    searchQuery: queryInput,
    onSearchQueryChange: onQueryChange,
    onSubmitSearch,
    onOpenInsight,
    onOpenTopic,
    onOpenArchetype,
    insights: liveInsights,
  };

  if (view.kind === 'insight' && !isKnownDashboardId(view.insightId)) {
    return (
      <NotFoundView
        heading="Dashboard not found"
        detail={`No research dashboard exists with ID “${view.insightId}”. Search for a topic or browse the 30 dashboards from the home page.`}
        {...notFoundShared}
      />
    );
  }

  if (view.kind === 'insight' && activeInsight) {
    return (
      <Suspense fallback={<p role="status" className="p-6 text-sm text-ink-secondary">Loading dashboard…</p>}>
        <InsightDashboardView
          insight={activeInsight}
          explorer={view.explorer}
          onExplore={onUpdateActiveExplorer}
          searchQuery={queryInput}
          onSearchQueryChange={onQueryChange}
          onSubmitSearch={onSubmitSearch}
          onOpenInsight={onOpenInsight}
          onOpenTopic={onOpenTopic}
          onOpenArchetype={onOpenArchetype}
          onBack={onBack}
          backLabel={backLabel}
          onOpenCatalogDrawer={onOpenCatalogDrawer}
          liveDdkIndex={liveDdkIndex}
          allInsights={liveInsights}
        />
      </Suspense>
    );
  }

  if (view.kind === 'insight') {
    return (
      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-8 pb-20">
        <button
          type="button"
          onClick={onBack}
          className="mb-6 inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 text-sm font-medium text-ink-secondary hover:text-link cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
        {activeInsightLoading ? (
          <Card as="section" className="p-8 text-center">
            <p className="font-editorial text-2xl text-ink">Loading dashboard…</p>
            <p className="mt-1.5 text-sm text-ink-secondary">
              Querying public DDK Parquet tables for source federal records.
            </p>
          </Card>
        ) : (
          <LiveErrorPanel
            title="Could not load this dashboard"
            detail={activeInsightError ?? 'The public DDK catalog did not return this dashboard.'}
            onRetry={onRetryActiveInsight}
            retryLabel="Retry dashboard"
          />
        )}
      </main>
    );
  }

  if (view.kind === 'topic' && activeTopic) {
    return (
      <TopicLensView
        topic={activeTopic}
        searchQuery={queryInput}
        onSearchQueryChange={onQueryChange}
        onSubmitSearch={onSubmitSearch}
        onOpenInsight={onOpenInsight}
        onOpenTopic={onOpenTopic}
        onOpenArchetype={onOpenArchetype}
        onBack={onBack}
        backLabel={backLabel}
        onOpenCatalogDrawer={(tableName) => onOpenCatalogDrawer(tableName)}
        liveDdkIndex={liveDdkIndex}
        insights={liveInsights}
      />
    );
  }

  if (view.kind === 'topic') {
    return (
      <NotFoundView
        heading="Topic not found"
        detail={`No topic briefing exists with ID “${view.topicId}”. Search for a subject or return home to explore available briefings.`}
        {...notFoundShared}
      />
    );
  }

  return (
    <NotFoundView
      heading="Page not found"
      detail={`We could not find a page for “${view.kind === 'not-found' ? view.path : ''}”. Search federal records below or return home.`}
      {...notFoundShared}
    />
  );
}
