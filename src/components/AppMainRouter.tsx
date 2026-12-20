import { lazy, Suspense } from 'react';
import { ArrowLeft } from 'lucide-react';
import { getStableDashboardTitle, isKnownDashboardId } from '../data/dashboardDirectory';
import { getCapitalizedRecordTypeLabel, getRecordTypeLabel } from '../data/recordTypeLabels';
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
import { formatDisplayRecordTitle } from '../utils/dataTypeVisuals';
import {
  type ArchetypeRelState,
  type ExplorerRequest,
} from '../utils/destinationModel';
import type { AppViewState } from '../hooks/useCivicRouter';
import { SearchBar } from './SearchBar';
import { SearchHomeView } from './SearchHomeView';
import { SearchResultsView } from './SearchResultsView';
import { AsyncState } from './ui/AsyncState';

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
const TopicLensView = lazy(() =>
  import('./TopicLensView').then((module) => ({
    default: module.TopicLensView,
  }))
);
const NotFoundView = lazy(() =>
  import('./NotFoundView').then((module) => ({
    default: module.NotFoundView,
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
  activeArchetypeTitle?: string | null;
  onArchetypeTitleChange?: (title: string) => void;
  onUpdateActiveExplorer: (explorer: ExplorerRequest) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard, explorer?: ExplorerRequest) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  onBack: () => void;
  onGoHome?: () => void;
  backLabel: string;
  onOpenCatalogDrawer: (tableName?: string, trailId?: string) => void;
  onOpenArchetypeDrawer: (record: { title: string; ddkTables: DdkTableRef[] }) => void;
  liveDdkIndex: LiveDdkIndex | null;
  liveInsights: InsightDashboard[];
  insightsLoading: boolean;
  insightsSlow?: boolean;
  insightsError: string | null;
  insightsRetryable?: boolean;
  failedInsightCount: number;
  onRetryInsights: () => void;
  activeInsight: InsightDashboard | null;
  activeInsightLoading: boolean;
  activeInsightSlow?: boolean;
  activeInsightError: string | null;
  activeInsightRetryable?: boolean;
  onRetryActiveInsight: () => void;
  activeTopic: TopicLens | null;
  activityFeed: LiveActivityFeedPayload | null;
  activityLoading: boolean;
  activitySlow?: boolean;
  activityError: string | null;
  activityRetryable?: boolean;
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

function resolveInitialArchetypeHeading(
  archetype: EntityArchetypeId,
  key: string,
  activeArchetypeTitle?: string | null
): string {
  if (activeArchetypeTitle && activeArchetypeTitle.trim()) {
    return activeArchetypeTitle.trim();
  }
  const trimmedKey = key.trim();
  if (archetype === 'executive-order' && /^\d+$/.test(trimmedKey)) {
    return `Executive Order ${trimmedKey}`;
  }
  if (
    trimmedKey &&
    !/^(?:org|person|urn|bill|plaw|cfr|usc|fec|ein|cik|npi|ccn|rin):/i.test(trimmedKey) &&
    !/^\d{4,}$/.test(trimmedKey) &&
    !/^[a-f0-9]{12,}$/i.test(trimmedKey)
  ) {
    return formatDisplayRecordTitle(trimmedKey);
  }
  return getCapitalizedRecordTypeLabel(archetype, 1);
}

function renderInsightRoute(props: AppMainRouterProps & { insightId: string; explorer?: ExplorerRequest }) {
  const {
    insightId,
    explorer,
    activeInsight,
    activeInsightLoading,
    activeInsightSlow = false,
    activeInsightError,
    activeInsightRetryable = true,
    onRetryActiveInsight,
    liveInsights,
    liveDdkIndex,
    queryInput,
    onQueryChange,
    onSubmitSearch,
    onOpenInsight,
    onOpenTopic,
    onOpenArchetype,
    onUpdateActiveExplorer,
    onBack,
    onGoHome,
    backLabel,
    onOpenCatalogDrawer,
  } = props;

  if (!isKnownDashboardId(insightId)) {
    return (
      <Suspense
        fallback={
          <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 pb-16">
            <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
              Dashboard not found
            </h1>
          </main>
        }
      >
        <NotFoundView
          heading="Dashboard not found"
          detail={`No research dashboard exists with ID “${insightId}”. Search for a topic or browse the 30 dashboards from the home page.`}
          backLabel={backLabel}
          onBack={onBack}
          onGoHome={onGoHome ?? onBack}
          searchQuery={queryInput}
          onSearchQueryChange={onQueryChange}
          onSubmitSearch={onSubmitSearch}
          onOpenInsight={onOpenInsight}
          onOpenTopic={onOpenTopic}
          onOpenArchetype={onOpenArchetype}
          insights={liveInsights}
        />
      </Suspense>
    );
  }

  const dashboardHeading = getStableDashboardTitle(
    insightId,
    activeInsight?.title ?? liveInsights.find((i) => i.id === insightId)?.title
  );

  // Single persistent h1 stays mounted outside Suspense and outside the loading/loaded switch (N9)
  return (
    <div className="pb-16">
      <div className="border-b border-line bg-subtle">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 self-start text-sm font-medium text-ink-secondary hover:text-link cursor-pointer min-w-0 text-left"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{backLabel}</span>
          </button>

          <div className="w-full sm:max-w-md">
            <SearchBar
              value={queryInput}
              onChange={onQueryChange}
              onSubmit={onSubmitSearch}
              onSelectInsight={onOpenInsight}
              onSelectTopic={onOpenTopic}
              onSelectArchetype={onOpenArchetype}
              insights={liveInsights}
              variant="compact"
              placeholder="Jump to an agency, law, company, committee, or ID…"
            />
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 sm:pt-7">
        <h1 className="font-editorial font-normal text-2xl sm:text-3xl leading-tight tracking-tight text-ink">
          {dashboardHeading}
        </h1>

        {activeInsight ? (
          <Suspense
            fallback={
              <AsyncState kind="loading" subject="this dashboard" variant="cards" rows={3} className="mt-4" />
            }
          >
            <InsightDashboardView
              insight={activeInsight}
              explorer={explorer}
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
              omitShellHeading
            />
          </Suspense>
        ) : activeInsightError && !activeInsightLoading ? (
          <AsyncState
            kind="failed"
            subject="this dashboard"
            title="Could not load this dashboard"
            detail={activeInsightError}
            retryable={activeInsightRetryable}
            onRetry={onRetryActiveInsight}
            retryLabel="Retry dashboard"
            className="mt-4"
          />
        ) : (
          <AsyncState
            kind={activeInsightSlow ? 'slow' : 'loading'}
            subject="this dashboard"
            variant="cards"
            rows={3}
            className="mt-4"
          />
        )}
      </main>
    </div>
  );
}

export function AppMainRouter(props: AppMainRouterProps) {
  const {
    view,
    queryInput,
    onQueryChange,
    onReplaceResultsQuery,
    onUpdateResultsState,
    onUpdateArchetypeRelState,
    onSearchHeadingChange,
    activeArchetypeTitle,
    onArchetypeTitleChange,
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
    insightsSlow = false,
    insightsError,
    insightsRetryable = true,
    failedInsightCount,
    onRetryInsights,
    activeTopic,
    activityFeed,
    activityLoading,
    activitySlow = false,
    activityError,
    activityRetryable = true,
    onRetryActivity,
    homePillar,
    onChangeHomePillar,
    homeShowAllInsights,
    onChangeHomeShowAllInsights,
    homeStream,
    onChangeHomeStream,
    homeShowAllFeed,
    onChangeHomeShowAllFeed,
  } = props;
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
        insightsSlow={insightsSlow}
        insightsError={insightsError}
        insightsRetryable={insightsRetryable}
        failedInsightCount={failedInsightCount}
        onRetryInsights={onRetryInsights}
        activityFeed={activityFeed}
        activityLoading={activityLoading}
        activitySlow={activitySlow}
        activityError={activityError}
        activityRetryable={activityRetryable}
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
    const persistentHeading = resolveInitialArchetypeHeading(
      view.archetype,
      view.key,
      activeArchetypeTitle
    );
    const singularLabel = getRecordTypeLabel(view.archetype, 1);

    // Single persistent h1 stays mounted outside Suspense and outside loading/loaded transitions (N9)
    return (
      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-5 pb-20">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 text-sm font-medium text-ink-secondary hover:text-link rounded-sm cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{backLabel}</span>
          </button>
        </div>

        <h1 className="mt-6 font-editorial font-normal text-2xl sm:text-3xl text-ink leading-tight">
          {persistentHeading}
        </h1>

        <Suspense
          fallback={
            <AsyncState
              kind="loading"
              subject={`this ${singularLabel}`}
              variant="card"
              rows={4}
              className="mt-4"
            />
          }
        >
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
            omitShellHeading
          />
        </Suspense>
      </main>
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

  if (view.kind === 'insight') {
    return renderInsightRoute({ ...props, insightId: view.insightId, explorer: view.explorer });
  }

  if (view.kind === 'topic' && activeTopic) {
    return renderTopicRoute(props, activeTopic);
  }

  if (view.kind === 'topic') {
    return (
      <Suspense
        fallback={
          <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 pb-16">
            <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
              Topic not found
            </h1>
          </main>
        }
      >
        <NotFoundView
          heading="Topic not found"
          detail={`No topic briefing exists with ID “${view.topicId}”. Search for a subject or return home to explore available briefings.`}
          {...notFoundShared}
        />
      </Suspense>
    );
  }

  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 pb-16">
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
            Page not found
          </h1>
        </main>
      }
    >
      <NotFoundView
        heading="Page not found"
        detail={`We could not find a page for “${view.kind === 'not-found' ? view.path : ''}”. Search federal records below or return home.`}
        {...notFoundShared}
      />
    </Suspense>
  );
}

function renderTopicRoute(props: AppMainRouterProps, activeTopic: TopicLens) {
  const {
    queryInput,
    onQueryChange,
    onSubmitSearch,
    onOpenInsight,
    onOpenTopic,
    onOpenArchetype,
    onBack,
    backLabel,
    onOpenCatalogDrawer,
    liveDdkIndex,
    liveInsights,
  } = props;

  return (
    <div className="pb-16">
      <div className="border-b border-line bg-subtle">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 self-start text-sm font-medium text-ink-secondary hover:text-link cursor-pointer min-w-0 text-left"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{backLabel}</span>
          </button>

          <div className="w-full sm:max-w-md">
            <SearchBar
              value={queryInput}
              onChange={onQueryChange}
              onSubmit={onSubmitSearch}
              onSelectInsight={onOpenInsight}
              onSelectTopic={onOpenTopic}
              onSelectArchetype={onOpenArchetype}
              insights={liveInsights}
              variant="compact"
              placeholder="Jump to an agency, law, company, committee, or ID…"
            />
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 sm:pt-7">
        <h1 className="font-editorial font-normal text-2xl sm:text-3xl leading-tight tracking-tight text-ink">
          {activeTopic.name}
        </h1>

        <Suspense
          fallback={
            <AsyncState
              kind="loading"
              subject="this topic briefing"
              variant="cards"
              rows={4}
              className="mt-4"
            />
          }
        >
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
            omitShellHeading
          />
        </Suspense>
      </main>
    </div>
  );
}
