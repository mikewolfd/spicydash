import { lazy, Suspense } from 'react';
import { ABOUT_PAGES } from '../data/aboutPages';
import { getCanonicalDashboardSlug } from '../data/dashboardCatalog';
import { getDashboardGroupForEntry, getStableDashboardTitle, isKnownDashboardId } from '../data/dashboardDirectory';
import { getCapitalizedRecordTypeLabel, getRecordTypeLabel } from '../data/recordTypeLabels';
import { aiIntroOfDashboard, aiQuestionsOfDashboard } from '../utils/aiQuestions';
import { sisterLinkOfDashboard } from '../utils/sisterLinks';
import { ENTITIES_PAGE_NAME, REPORT_PAGE_TITLE } from '../data/siteName';
import { getSourceGuide } from '../data/sourceRegistry';
import type { CivicAppData } from '../hooks/useCivicAppBootstrap';
import type { AppViewState, useCivicRouter } from '../hooks/useCivicRouter';
import type { InsightDashboard, TopicLens } from '../types/entities';
import type { DdkTableRef } from '../types/navigation';
import { getDashboardNextQuestions } from '../utils/dashboardNextQuestions';
import { recordTypeHref } from '../utils/destinationModel';
import type { DrawerChartSql } from '../utils/drawerSnippetBuilder';
import { PageLoadingShell, PageToolbar, type PageSearchProps } from './PageToolbar';
import { SearchHomeView } from './SearchHomeView';
import { SisterSiteNote } from './SisterSites';
import { AsyncState } from './ui/AsyncState';
import { Breadcrumb } from './ui/Breadcrumb';
import { RecordHeading } from './ui/RecordHeading';
import { NextQuestions } from './ui/NextQuestions';

const SearchResultsView = lazy(() =>
  import('./SearchResultsView').then((module) => ({ default: module.SearchResultsView }))
);
const InsightDashboardView = lazy(() =>
  import('./InsightDashboardView').then((module) => ({ default: module.InsightDashboardView }))
);
const LiveArchetypeView = lazy(() =>
  import('./LiveArchetypeView').then((module) => ({ default: module.LiveArchetypeView }))
);
const TopicLensView = lazy(() =>
  import('./TopicLensView').then((module) => ({ default: module.TopicLensView }))
);
const DashboardsIndexView = lazy(() =>
  import('./DashboardsIndexView').then((module) => ({ default: module.DashboardsIndexView }))
);
const EntitiesExplorerView = lazy(() =>
  import('./entities/EntitiesExplorerView').then((module) => ({
    default: module.EntitiesExplorerView,
  }))
);
const TopicsIndexView = lazy(() =>
  import('./TopicsIndexView').then((module) => ({ default: module.TopicsIndexView }))
);
const ActivityPageView = lazy(() =>
  import('./ActivityPageView').then((module) => ({ default: module.ActivityPageView }))
);
const AboutView = lazy(() =>
  import('./AboutView').then((module) => ({ default: module.AboutView }))
);
const ReportView = lazy(() =>
  import('./report/ReportView').then((module) => ({ default: module.ReportView }))
);
const AiGuideView = lazy(() =>
  import('./about/AiGuideView').then((module) => ({ default: module.AiGuideView }))
);
const MoreHelpView = lazy(() =>
  import('./about/MoreHelpView').then((module) => ({ default: module.MoreHelpView }))
);
const GlossaryView = lazy(() =>
  import('./GlossaryView').then((module) => ({ default: module.GlossaryView }))
);
const SourcesIndexView = lazy(() =>
  import('./sources/SourcesIndexView').then((module) => ({ default: module.SourcesIndexView }))
);
const SourceDetailView = lazy(() =>
  import('./sources/SourceDetailView').then((module) => ({ default: module.SourceDetailView }))
);
const RecordTypeView = lazy(() =>
  import('./records/RecordTypeView').then((module) => ({ default: module.RecordTypeView }))
);
const NotFoundView = lazy(() =>
  import('./NotFoundView').then((module) => ({ default: module.NotFoundView }))
);
const WatchlistView = lazy(() =>
  import('./watchlists/WatchlistView').then((module) => ({ default: module.WatchlistView }))
);

const DEFAULT_RESULTS_LIMIT = 18;

export type CivicRouter = ReturnType<typeof useCivicRouter>;

export interface AppMainRouterProps {
  router: CivicRouter;
  data: CivicAppData;
  activeInsight: InsightDashboard | null;
  activeTopic: TopicLens | null;
  onOpenCatalogDrawer: (tableName?: string, trailId?: string, chartSql?: DrawerChartSql) => void;
  onOpenArchetypeDrawer: (record: { title: string; ddkTables: DdkTableRef[] }) => void;
}

type RouteProps<K extends AppViewState['kind']> = AppMainRouterProps & {
  view: Extract<AppViewState, { kind: K }>;
  search: PageSearchProps;
};

/** Shows the page for the current view. Each page takes its state from `view`, never from another page's. */
export function AppMainRouter(props: AppMainRouterProps) {
  const { router, data, activeTopic } = props;
  const { view } = router;
  const search: PageSearchProps = {
    queryInput: router.queryInput,
    onQueryChange: router.setQueryInput,
    onSubmitSearch: router.handleSubmitSearch,
    onOpenInsight: router.handleOpenInsight,
    onOpenTopic: router.handleOpenTopic,
    onOpenArchetype: router.handleOpenArchetype,
    insights: data.liveInsights,
    topics: data.topicList,
  };

  switch (view.kind) {
    case 'home':
      return <HomeRoute {...props} view={view} search={search} />;
    case 'dashboards':
      return (
        <Suspense
          fallback={
            <PageLoadingShell title="Dashboards" subject="dashboards" onGoHome={router.handleGoHome} />
          }
        >
          <DashboardsIndexView
            {...search}
            onGoHome={router.handleGoHome}
            selectedGroupId={view.groupId}
            onSelectGroup={router.setDashboardGroup}
            liveDdkIndex={data.liveDdkIndex}
          />
        </Suspense>
      );
    case 'entities':
      return (
        <Suspense
          fallback={
            <PageLoadingShell title={ENTITIES_PAGE_NAME} subject="connections" onGoHome={router.handleGoHome} />
          }
        >
          <EntitiesExplorerView
            {...search}
            tab={view.tab}
            entityId={view.entityId}
            initialQuery={view.query}
            src={view.src}
            dst={view.dst}
            onGoHome={router.handleGoHome}
            onNavigateEntities={router.handleNavigateEntities}
            onTitleResolved={router.setPageTitle}
          />
        </Suspense>
      );
    case 'topics':
      return (
        <Suspense
          fallback={
            <PageLoadingShell title="Topics" subject="policy areas" onGoHome={router.handleGoHome} />
          }
        >
          <TopicsIndexView
            {...search}
            onGoHome={router.handleGoHome}
            topicsIndex={data.topics.data}
            topicsLoading={data.topics.loading}
            topicsError={data.topics.error}
            onRetryTopics={data.topics.retry}
          />
        </Suspense>
      );
    case 'activity':
      return (
        <Suspense
          fallback={
            <PageLoadingShell
              title="Recent activity"
              subject="recent federal activity"
              onGoHome={router.handleGoHome}
            />
          }
        >
          <ActivityPageView
            {...search}
            onGoHome={router.handleGoHome}
            activityFeed={data.activity.data}
            activityLoading={data.activity.loading}
            activitySlow={data.activity.slow}
            activityError={data.activity.error}
            activityRetryable={data.activity.retryable}
            onRetryActivity={data.activity.retry}
            activeStream={view.stream ?? 'all'}
            onChangeStream={router.setActivityStream}
          />
        </Suspense>
      );
    case 'results':
      return (
        <Suspense fallback={
          <PageLoadingShell title="Search public records" subject="search results" onGoHome={router.handleGoHome} />
        }>
          <SearchResultsView
            query={router.queryInput}
            submitted={router.submittedQuery === router.queryInput.trim()}
            typeFilter={view.typeFilter ?? 'all'}
            onChangeTypeFilter={(typeFilter) => router.updateResultsState({ typeFilter })}
            exactOnly={Boolean(view.exact)}
            onChangeExactOnly={(exact) => router.updateResultsState({ exact })}
            limit={view.limit ?? DEFAULT_RESULTS_LIMIT}
            onChangeLimit={(limit) => router.updateResultsState({ limit })}
            onQueryChange={router.replaceResultsQuery}
            onSubmitSearch={router.handleSubmitSearch}
            onOpenInsight={router.handleOpenInsight}
            onOpenTopic={router.handleOpenTopic}
            onOpenArchetype={router.handleOpenArchetype}
            onReset={() => router.replaceResultsQuery('')}
            onGoHome={router.handleGoHome}
            insights={data.liveInsights}
            topics={data.topicList}
          />
        </Suspense>
      );
    case 'insight':
      return <DashboardRoute {...props} view={view} search={search} />;
    case 'topic':
      return (
        <Suspense
          fallback={
            <PageLoadingShell
              title={activeTopic?.name ?? 'Policy topic'}
              subject="this policy area"
              onGoHome={router.handleGoHome}
              parent={{ label: 'Topics', href: '#/topics' }}
            />
          }
        >
          <TopicLensView
            {...search}
            topicId={view.topicId}
            topic={activeTopic}
            onBack={router.handleBack}
            onGoHome={router.handleGoHome}
            backLabel={router.backLabel}
            onTitleResolved={router.setPageTitle}
          />
        </Suspense>
      );
    case 'about':
      return (
        <Suspense
          fallback={
            <PageLoadingShell
              title={view.page ? ABOUT_PAGES[view.page].title : 'About'}
              subject="this page"
              onGoHome={router.handleGoHome}
              parent={view.page && { label: 'About', href: '#/about' }}
            />
          }
        >
          {view.page === 'use-ai' ? (
            <AiGuideView {...search} onGoHome={router.handleGoHome} />
          ) : view.page === 'more-help' ? (
            <MoreHelpView {...search} onGoHome={router.handleGoHome} />
          ) : (
            <AboutView {...search} onGoHome={router.handleGoHome} liveDdkIndex={data.liveDdkIndex} />
          )}
        </Suspense>
      );
    case 'glossary':
      return (
        <Suspense
          fallback={
            <PageLoadingShell title="Glossary" subject="the glossary" onGoHome={router.handleGoHome} />
          }
        >
          <GlossaryView {...search} onGoHome={router.handleGoHome} />
        </Suspense>
      );
    case 'report':
      return (
        <Suspense
          fallback={
            <PageLoadingShell title={REPORT_PAGE_TITLE} subject="the form" onGoHome={router.handleGoHome} />
          }
        >
          <ReportView
            key={`${view.idea ?? false}:${view.from ?? ''}`}
            {...search}
            from={view.from}
            idea={view.idea}
            onGoHome={router.handleGoHome}
          />
        </Suspense>
      );
    case 'sources':
      return (
        <Suspense
          fallback={
            <PageLoadingShell title="Sources" subject="sources" onGoHome={router.handleGoHome} />
          }
        >
          <SourcesIndexView {...search} onGoHome={router.handleGoHome} />
        </Suspense>
      );
    case 'source':
      return <SourceRoute {...props} view={view} search={search} />;
    case 'watch':
      return (
        <Suspense
          fallback={
            <PageLoadingShell title="Watchlist" subject="this watchlist" onGoHome={router.handleGoHome} />
          }
        >
          <WatchlistView
            {...search}
            watchKind={view.watchKind}
            slug={view.slug}
            onGoHome={router.handleGoHome}
            onBack={router.handleBack}
            backLabel={router.backLabel}
          />
        </Suspense>
      );
    case 'records':
      return (
        <Suspense
          fallback={
            <PageLoadingShell
              title={getCapitalizedRecordTypeLabel(view.archetype, 2)}
              subject={getRecordTypeLabel(view.archetype, 2)}
              onGoHome={router.handleGoHome}
            />
          }
        >
          <RecordTypeView key={view.archetype} {...search} archetype={view.archetype} onGoHome={router.handleGoHome} />
        </Suspense>
      );
    case 'archetype':
      return <RecordRoute {...props} view={view} search={search} />;
    case 'not-found':
      return (
        <MissingPage
          router={router}
          search={search}
          heading="Page not found"
          detail="There is no page at this address. It may have been mistyped or moved."
          missingName={view.path}
        />
      );
  }
}

function HomeRoute({ router, data }: RouteProps<'home'>) {
  return (
    <SearchHomeView
      query={router.queryInput}
      onQueryChange={router.setQueryInput}
      onSubmitSearch={router.handleSubmitSearch}
      onOpenInsight={router.handleOpenInsight}
      onOpenTopic={router.handleOpenTopic}
      onOpenArchetype={router.handleOpenArchetype}
      liveDdkIndex={data.liveDdkIndex}
      federationGraph={data.federationGraph}
      insights={data.liveInsights}
      insightsLoading={data.dashboards.loading}
      insightsSlow={data.dashboards.slow}
      insightsError={data.dashboards.error}
      insightsRetryable={data.dashboards.retryable}
      failedInsightCount={data.failedInsightCount}
      onRetryInsights={data.dashboards.retry}
      showAllInsights={router.homeShowAllInsights}
      onChangeShowAllInsights={router.setHomeShowAllInsights}
      topicsIndex={data.topics.data}
      topicsLoading={data.topics.loading}
      topicsError={data.topics.error}
      onRetryTopics={data.topics.retryable ? data.topics.retry : undefined}
      topics={data.topicList}
    />
  );
}

function MissingPage({
  router,
  search,
  heading,
  detail,
  missingName,
}: {
  router: CivicRouter;
  search: PageSearchProps;
  heading: string;
  detail: string;
  missingName: string;
}) {
  return (
    <Suspense
      fallback={
        <PageLoadingShell title={heading} subject="other pages" onGoHome={router.handleGoHome} />
      }
    >
      <NotFoundView
        heading={heading}
        detail={detail}
        missingName={missingName}
        backLabel={router.backLabel}
        onBack={router.handleBack}
        onGoHome={router.handleGoHome}
        searchQuery={search.queryInput}
        onSearchQueryChange={search.onQueryChange}
        onSubmitSearch={search.onSubmitSearch}
        onOpenInsight={search.onOpenInsight}
        onOpenTopic={search.onOpenTopic}
        onOpenArchetype={search.onOpenArchetype}
        insights={search.insights}
        topics={search.topics}
      />
    </Suspense>
  );
}

function SourceRoute({ router, view, search }: RouteProps<'source'>) {
  const guide = getSourceGuide(view.sourceId);
  if (!guide) {
    return (
      <MissingPage
        router={router}
        search={search}
        heading="Source not found"
        detail="We have no page for this source. The Sources page lists every source that has one."
        missingName={view.sourceId}
      />
    );
  }
  return (
    <Suspense
      fallback={
        <PageLoadingShell
          title={guide.name}
          subject="this source"
          onGoHome={router.handleGoHome}
          parent={{ label: 'Sources', href: '#/sources' }}
        />
      }
    >
      <SourceDetailView
        {...search}
        guide={guide}
        onBack={router.handleBack}
        onGoHome={router.handleGoHome}
        backLabel={router.backLabel}
      />
    </Suspense>
  );
}

function DashboardRoute({
  router,
  data,
  view,
  search,
  activeInsight,
  onOpenCatalogDrawer,
}: RouteProps<'insight'>) {
  const { insightId, explorer } = view;
  if (!isKnownDashboardId(insightId)) {
    return (
      <MissingPage
        router={router}
        search={search}
        heading="Dashboard not found"
        detail="We could not find this dashboard. It may have been renamed or joined with another one."
        missingName={insightId}
      />
    );
  }

  const group = getDashboardGroupForEntry(insightId);
  const heading = getStableDashboardTitle(insightId);

  // Single persistent h1 stays mounted outside Suspense and outside the loading/loaded switch (N9)
  return (
    <div className="pb-16">
      <PageToolbar search={search} back={{ label: router.backLabel, onBack: router.handleBack }} />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 sm:pt-7">
        <Breadcrumb
          items={[
            { label: 'Home', href: '#/', onClick: router.handleGoHome },
            { label: 'Dashboards', href: '#/dashboards' },
            ...(group
              ? [{ label: group.title, href: `#/dashboards?group=${encodeURIComponent(group.id)}` }]
              : []),
            { label: heading },
          ]}
          className="mb-2"
        />
        <h1 className="font-editorial font-normal text-2xl sm:text-3xl leading-tight tracking-tight text-ink">
          {heading}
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
                staleData={data.dashboardStaleData}
                missingParts={data.dashboardMissingParts}
                explorer={explorer}
                onExplore={router.updateActiveExplorer}
                onSubmitSearch={search.onSubmitSearch}
                onOpenCatalogDrawer={onOpenCatalogDrawer}
                liveDdkIndex={data.liveDdkIndex}
              />
            </Suspense>
          ) : data.activeInsightError ? (
            <AsyncState
              kind="failed"
              subject="this dashboard"
              title="Could not load this dashboard"
              detail={data.activeInsightError}
              retryable={data.activeInsightRetryable}
              onRetry={data.retryActiveInsight}
              retryLabel="Retry dashboard"
              className="mt-4"
            />
          ) : (
            <AsyncState
              kind={data.activeInsightSlow ? 'slow' : 'loading'}
              subject="this dashboard"
              variant="cards"
              rows={3}
              className="mt-4"
            />
          )}
        </div>

        <NextQuestions askAi={aiQuestionsOfDashboard(insightId)} askAiIntro={aiIntroOfDashboard(insightId)} questions={getDashboardNextQuestions(insightId)} className="mt-10" />
        <SisterSiteNote link={sisterLinkOfDashboard(getCanonicalDashboardSlug(insightId))} className="mt-6" />
      </main>
    </div>
  );
}

function RecordRoute({ router, view, search, onOpenArchetypeDrawer }: RouteProps<'archetype'>) {
  const singularLabel = getRecordTypeLabel(view.archetype, 1);
  const heading = router.pageTitle?.trim() || getCapitalizedRecordTypeLabel(view.archetype, 1);

  // Single persistent h1 stays mounted outside Suspense and outside loading/loaded transitions (N9)
  return (
    <div className="pb-20">
      <PageToolbar search={search} back={{ label: router.backLabel, onBack: router.handleBack }} />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6">
        <Breadcrumb
          items={[
            { label: 'Home', href: '#/', onClick: router.handleGoHome },
            { label: getCapitalizedRecordTypeLabel(view.archetype, 2), href: recordTypeHref(view.archetype) },
            { label: heading },
          ]}
          className="mb-2"
        />
        <RecordHeading title={heading} />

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
              onRelStateChange={router.updateArchetypeRelState}
              onTitleResolved={router.setPageTitle}
              onBack={router.handleBack}
              onGoHome={router.handleGoHome}
              backLabel={router.backLabel}
              searchQuery={search.queryInput}
              onSearchQueryChange={search.onQueryChange}
              onSubmitSearch={search.onSubmitSearch}
              onOpenInsight={search.onOpenInsight}
              onOpenTopic={search.onOpenTopic}
              onOpenArchetype={search.onOpenArchetype}
              onOpenCatalogDrawer={onOpenArchetypeDrawer}
              insights={search.insights}
              topics={search.topics}
              omitShellHeading
            />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
