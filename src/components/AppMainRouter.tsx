import { lazy, Suspense } from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  getDashboardCatalogEntry,
  getDashboardGroupForEntry,
  getStableDashboardTitle,
  isKnownDashboardId,
} from '../data/dashboardDirectory';
import { getCapitalizedRecordTypeLabel, getRecordTypeLabel } from '../data/recordTypeLabels';
import type {
  DdkTableRef,
  EntityArchetypeId,
  FeedStream,
  InsightPillar,
} from '../types/navigation';
import type { LiveDdkIndex } from '../types/catalog';
import type {
  CrsTopicsIndexPayload,
  InsightDashboard,
  LiveActivityFeedPayload,
  NextQuestionLink,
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
import { Breadcrumb } from './ui/Breadcrumb';
import { NextQuestions } from './ui/NextQuestions';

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
const DashboardsIndexView = lazy(() =>
  import('./DashboardsIndexView').then((module) => ({
    default: module.DashboardsIndexView,
  }))
);
const TopicsIndexView = lazy(() =>
  import('./TopicsIndexView').then((module) => ({
    default: module.TopicsIndexView,
  }))
);
const ActivityPageView = lazy(() =>
  import('./ActivityPageView').then((module) => ({
    default: module.ActivityPageView,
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
  topicsIndex?: CrsTopicsIndexPayload | null;
  topics?: TopicLens[];
  topicsLoading?: boolean;
  topicsError?: string | null;
  onRetryTopics?: () => void;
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
    topics = [],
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
      <Suspense fallback={renderFallbackShell('Dashboard not found', onGoHome ?? onBack)}>
        <NotFoundView
          heading="Dashboard not found"
          detail={`No research dashboard exists with ID “${insightId}”. Search for a topic or browse the 26 dashboards from the Dashboards index.`}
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
          topics={topics}
        />
      </Suspense>
    );
  }

  const catalogEntry = getDashboardCatalogEntry(insightId);
  const group = getDashboardGroupForEntry(insightId);
  const effectiveExplorer =
    !explorer?.filter && catalogEntry?.defaultTab
      ? { query: explorer?.query ?? '', filter: catalogEntry.defaultTab }
      : explorer;
  const dashboardHeading =
    catalogEntry?.title ??
    getStableDashboardTitle(
      insightId,
      activeInsight?.title ?? liveInsights.find((i) => i.id === insightId)?.title
    );
  const dashboardNextQuestions: NextQuestionLink[] = (catalogEntry?.relatedSlugs ?? [])
    .slice(0, 3)
    .map((slug) => getDashboardCatalogEntry(slug))
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
    .map((entry) => ({
      question: entry.title,
      href: `#/dashboard/${encodeURIComponent(entry.slug)}`,
      hint: entry.cardSummary,
    }));
  if (dashboardNextQuestions.length < 2) {
    dashboardNextQuestions.push({
      question: 'Which policy areas have the most bills this Congress?',
      href: '#/topics',
      hint: 'Browse all 32 official CRS policy areas.',
    });
  }

  const breadcrumbItems = [
    { label: 'Home', href: '#/', onClick: onGoHome ?? onBack },
    { label: 'Dashboards', href: '#/dashboards' },
    ...(group
      ? [{ label: group.title, href: `#/dashboards` }]
      : []),
    { label: dashboardHeading },
  ];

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
              topics={topics}
              variant="compact"
              placeholder="Jump to an agency, law, company, committee, or ID…"
            />
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 sm:pt-7">
        <Breadcrumb items={breadcrumbItems} className="mb-2" />
        <h1 className="font-editorial font-normal text-2xl sm:text-3xl leading-tight tracking-tight text-ink">
          {dashboardHeading}
        </h1>

        <div className="min-h-screen">
        {activeInsight ? (
          <Suspense
            fallback={
              <AsyncState kind="loading" subject="this dashboard" variant="cards" rows={3} className="mt-4" />
            }
          >
            <InsightDashboardView
              insight={activeInsight}
              explorer={effectiveExplorer}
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
        </div>

        <NextQuestions questions={dashboardNextQuestions} className="mt-10" />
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
    topicsIndex = null,
    topics = [],
    topicsLoading = false,
    topicsError = null,
    onRetryTopics = () => undefined,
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
        topicsIndex={topicsIndex}
        topicsLoading={topicsLoading}
        topics={topics}
      />
    );
  }

  if (view.kind === 'dashboards' || view.kind === 'topics' || view.kind === 'activity') {
    return renderSecondaryIndexRoute(props, goHomeHandler);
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
        onGoHome={goHomeHandler}
        insights={liveInsights}
        topics={topics}
      />
    );
  }

  if (view.kind === 'archetype') {
    return renderArchetypeRoute(props, view, goHomeHandler);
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
    topics,
  };

  if (view.kind === 'insight') {
    return renderInsightRoute({ ...props, insightId: view.insightId, explorer: view.explorer });
  }

  if (view.kind === 'topic') {
    return (
      <Suspense
        fallback={
          <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 pb-16">
            <Breadcrumb
              items={[
                { label: 'Home', href: '#/', onClick: goHomeHandler },
                { label: 'Topics', href: '#/topics' },
                { label: activeTopic?.name ?? view.topicId },
              ]}
              className="mb-2"
            />
            <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
              {activeTopic?.name ?? 'Policy area'}
            </h1>
            <AsyncState kind="loading" subject="this policy area" variant="cards" rows={4} className="mt-4" />
          </main>
        }
      >
        <TopicLensView
          topicId={view.topicId}
          topic={activeTopic}
          queryInput={queryInput}
          onQueryChange={onQueryChange}
          onSubmitSearch={onSubmitSearch}
          onBack={onBack}
          onGoHome={goHomeHandler}
          backLabel={backLabel}
          onOpenInsight={onOpenInsight}
          onOpenTopic={onOpenTopic}
          onOpenArchetype={onOpenArchetype}
          insights={liveInsights}
          topics={topics}
        />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={renderFallbackShell('Page not found', goHomeHandler)}>
      <NotFoundView
        heading="Page not found"
        detail={`We could not find a page for “${view.kind === 'not-found' ? view.path : ''}”. Search federal records below or return home.`}
        {...notFoundShared}
      />
    </Suspense>
  );
}

function renderSecondaryIndexRoute(props: AppMainRouterProps, goHomeHandler: () => void) {
  const {
    view,
    queryInput,
    onQueryChange,
    onSubmitSearch,
    onOpenInsight,
    onOpenTopic,
    onOpenArchetype,
    liveInsights,
    topicsIndex = null,
    topics = [],
    topicsLoading = false,
    topicsError = null,
    onRetryTopics = () => undefined,
    activityFeed,
    activityLoading,
    activitySlow = false,
    activityError,
    activityRetryable = true,
    onRetryActivity,
    homeStream,
    onChangeHomeStream,
  } = props;

  if (view.kind === 'dashboards') {
    return (
      <Suspense
        fallback={
          <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 pb-16">
            <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
              Dashboards
            </h1>
            <AsyncState kind="loading" subject="dashboards" variant="cards" rows={4} className="mt-4" />
          </main>
        }
      >
        <DashboardsIndexView
          queryInput={queryInput}
          onQueryChange={onQueryChange}
          onSubmitSearch={onSubmitSearch}
          onGoHome={goHomeHandler}
          onOpenInsight={onOpenInsight}
          onOpenTopic={onOpenTopic}
          onOpenArchetype={onOpenArchetype}
          insights={liveInsights}
          topics={topics}
        />
      </Suspense>
    );
  }

  if (view.kind === 'topics') {
    return (
      <Suspense
        fallback={
          <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 pb-16">
            <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
              Topics
            </h1>
            <AsyncState kind="loading" subject="policy areas" variant="cards" rows={4} className="mt-4" />
          </main>
        }
      >
        <TopicsIndexView
          queryInput={queryInput}
          onQueryChange={onQueryChange}
          onSubmitSearch={onSubmitSearch}
          onGoHome={goHomeHandler}
          onOpenInsight={onOpenInsight}
          onOpenTopic={onOpenTopic}
          onOpenArchetype={onOpenArchetype}
          insights={liveInsights}
          topicsIndex={topicsIndex}
          topicsLoading={topicsLoading}
          topicsError={topicsError}
          onRetryTopics={onRetryTopics}
          topics={topics}
        />
      </Suspense>
    );
  }

  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 pb-16">
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
            Recent activity
          </h1>
          <AsyncState kind="loading" subject="recent federal activity" variant="rows" rows={5} className="mt-4" />
        </main>
      }
    >
      <ActivityPageView
        queryInput={queryInput}
        onQueryChange={onQueryChange}
        onSubmitSearch={onSubmitSearch}
        onGoHome={goHomeHandler}
        onOpenInsight={onOpenInsight}
        onOpenTopic={onOpenTopic}
        onOpenArchetype={onOpenArchetype}
        insights={liveInsights}
        topics={topics}
        activityFeed={activityFeed}
        activityLoading={activityLoading}
        activitySlow={activitySlow}
        activityError={activityError}
        activityRetryable={activityRetryable}
        onRetryActivity={onRetryActivity}
        activeStream={homeStream}
        onChangeStream={onChangeHomeStream}
      />
    </Suspense>
  );
}

const ARCHETYPE_NEXT_QUESTIONS: NextQuestionLink[] = [
  {
    question: 'Which policy areas have the most bills this Congress?',
    href: '#/topics',
    hint: 'Browse all 32 official CRS policy areas.',
  },
  {
    question: 'Browse all 26 research dashboards',
    href: '#/dashboards',
    hint: 'Explore linked agencies, laws, spending, and courts.',
  },
  {
    question: 'What federal rules, orders, or filings happened recently?',
    href: '#/activity',
    hint: 'Scan the latest dated federal activity.',
  },
];

function renderArchetypeRoute(
  props: AppMainRouterProps,
  view: Extract<AppViewState, { kind: 'archetype' }>,
  goHomeHandler: () => void
) {
  const {
    queryInput,
    onQueryChange,
    onUpdateArchetypeRelState,
    activeArchetypeTitle,
    onArchetypeTitleChange,
    onSubmitSearch,
    onOpenInsight,
    onOpenTopic,
    onOpenArchetype,
    onBack,
    backLabel,
    onOpenArchetypeDrawer,
    liveInsights,
    topics = [],
  } = props;
  const persistentHeading = resolveInitialArchetypeHeading(
    view.archetype,
    view.key,
    activeArchetypeTitle
  );
  const singularLabel = getRecordTypeLabel(view.archetype, 1);
  const pluralLabel = getCapitalizedRecordTypeLabel(view.archetype, 2);

  // Single persistent h1 stays mounted outside Suspense and outside loading/loaded transitions (N9)
  return (
    <div className="pb-20">
      <div className="border-b border-line bg-subtle">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 self-start text-sm font-medium text-ink-secondary hover:text-link rounded-sm cursor-pointer"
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
              topics={topics}
              variant="compact"
              placeholder="Jump to an agency, law, company, committee, or ID…"
            />
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6">
        <Breadcrumb
          items={[
            { label: 'Home', href: '#/', onClick: goHomeHandler },
            { label: pluralLabel },
            { label: persistentHeading },
          ]}
          className="mb-2"
        />
        <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink leading-tight">
          {persistentHeading}
        </h1>

        <div className="min-h-screen">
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
        </div>

        <NextQuestions className="mt-10" questions={ARCHETYPE_NEXT_QUESTIONS} />
      </main>
    </div>
  );
}

function renderFallbackShell(title: string, onGoHome: () => void) {
  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 pb-16">
      <Breadcrumb
        items={[{ label: 'Home', href: '#/', onClick: onGoHome }, { label: title }]}
        className="mb-2"
      />
      <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">{title}</h1>
    </main>
  );
}
