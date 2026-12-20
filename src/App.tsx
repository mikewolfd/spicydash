import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { Header } from './components/Header';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppMainRouter } from './components/AppMainRouter';
import { ExternalLink } from './components/ui/ExternalLink';
import { CivicNavigationProvider } from './context/CivicNavigationContext';
import { TOPIC_LENSES } from './data/insightsAndTopics';
import { useCivicAppBootstrap } from './hooks/useCivicAppBootstrap';
import { useCivicRouter } from './hooks/useCivicRouter';
import type { DdkTableRef } from './types/navigation';
import type { PrecomputedTrail } from './types/catalog';
import type { InsightDashboard, TopicLens } from './types/entities';
import { DDK_CATALOG_WEB_URL, DDK_POINTER_URL } from './utils/ddkBridge';
import { buildAppRouteHash, type ParsedAppRoute } from './utils/destinationModel';
import { downloadKeyFigures } from './utils/downloadFile';
import { getTrailsForContext } from './utils/precomputedTrails';

const DdkEtlDrawer = lazy(() =>
  import('./components/DdkEtlDrawer').then((module) => ({
    default: module.DdkEtlDrawer,
  }))
);

interface EtlDrawerState {
  open: boolean;
  tableName?: string;
  trailId?: string;
  record?: { title: string; tables: DdkTableRef[] };
}

interface DrawerContextData {
  title: string;
  tables: DdkTableRef[];
  trails: PrecomputedTrail[];
  onExportCsv?: () => void;
}

function buildAppDrawerContext(params: {
  activeInsight: InsightDashboard | null;
  activeTopic: TopicLens | null;
  view: ParsedAppRoute;
  allPrecomputedTrails: PrecomputedTrail[];
  liveInsights: InsightDashboard[];
  record?: { title: string; tables: DdkTableRef[] };
}): DrawerContextData | null {
  const { activeInsight, activeTopic, view, allPrecomputedTrails, liveInsights, record } = params;
  if (activeInsight) {
    const trails =
      activeInsight.precomputedTrails && activeInsight.precomputedTrails.length > 0
        ? activeInsight.precomputedTrails
        : getTrailsForContext(allPrecomputedTrails, {
            insightId: activeInsight.id,
            tables: activeInsight.ddkTables,
            limit: 2,
          });
    return {
      title: activeInsight.title,
      tables: activeInsight.ddkTables,
      trails,
      onExportCsv: activeInsight.stats.length
        ? () => downloadKeyFigures(activeInsight)
        : undefined,
    };
  }
  if (activeTopic) {
    return {
      title: activeTopic.name,
      tables: Array.from(
        new Map(
          liveInsights
            .filter(
              (i) => i.dataSource === 'live' && activeTopic.insightIds.includes(i.id)
            )
            .flatMap((i) => i.ddkTables)
            .map((table) => [table.tableName, table])
        ).values()
      ),
      trails: [],
    };
  }
  if (view.kind === 'archetype' && record) {
    return {
      ...record,
      trails: getTrailsForContext(allPrecomputedTrails, {
        archetype: view.archetype,
        limit: 2,
      }),
    };
  }
  return null;
}

export default function App() {
  const [etlDrawer, setEtlDrawer] = useState<EtlDrawerState>({ open: false });
  const closeDrawer = useCallback(() => setEtlDrawer({ open: false }), []);

  const topicsById = useMemo(
    () => new Map(TOPIC_LENSES.map((t) => [t.id, t])),
    []
  );

  const [activeInsightIdForFetch, setActiveInsightIdForFetch] = useState<string | null>(null);
  const bootstrap = useCivicAppBootstrap(activeInsightIdForFetch, etlDrawer.open);

  const router = useCivicRouter({
    insightsById: bootstrap.insightsById,
    topicsById,
    onCloseDrawer: closeDrawer,
    onResetInsightRetry: bootstrap.resetActiveInsightRetry,
  });

  const nextActiveInsightId =
    router.view.kind === 'insight' && bootstrap.insightsById.has(router.view.insightId)
      ? router.view.insightId
      : null;
  if (nextActiveInsightId !== activeInsightIdForFetch) {
    setActiveInsightIdForFetch(nextActiveInsightId);
  }

  const activeInsight =
    router.view.kind === 'insight'
      ? (() => {
          const found = bootstrap.insightsById.get(router.view.insightId) ?? null;
          return found && found.dataSource === 'live' ? found : null;
        })()
      : null;

  const activeTopic =
    router.view.kind === 'topic'
      ? topicsById.get(router.view.topicId) ?? null
      : null;

  const drawerContext = useMemo(
    () =>
      buildAppDrawerContext({
        activeInsight,
        activeTopic,
        view: router.view,
        allPrecomputedTrails: bootstrap.allPrecomputedTrails,
        liveInsights: bootstrap.liveInsights,
        record: etlDrawer.record,
      }),
    [
      activeInsight,
      activeTopic,
      router.view,
      bootstrap.allPrecomputedTrails,
      bootstrap.liveInsights,
      etlDrawer.record,
    ]
  );

  return (
    <CivicNavigationProvider actions={router.navActions}>
      <div className="min-h-screen flex flex-col bg-paper text-ink">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:border focus:border-line focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-link focus:underline"
          onClick={(e) => {
            e.preventDefault();
            router.mainRef.current?.focus();
          }}
        >
          Skip to content
        </a>
        <Header
          activeSection={
            router.view.kind === 'insight'
              ? 'dashboards'
              : router.view.kind === 'home'
                ? router.homeFocusSection ?? 'home'
                : 'other'
          }
          onGoHome={router.handleGoHome}
          onGoToSection={router.handleGoToSection}
        />

        <div
          ref={router.mainRef}
          id="main-content"
          tabIndex={-1}
          className="flex-1 min-h-screen focus:outline-none"
        >
          <ErrorBoundary
            resetKey={buildAppRouteHash(router.view)}
            onReset={router.handleGoHome}
          >
            <AppMainRouter
              view={router.view}
              queryInput={router.queryInput}
              onQueryChange={router.setQueryInput}
              onReplaceResultsQuery={router.replaceResultsQuery}
              onUpdateResultsState={router.updateResultsState}
              onUpdateArchetypeRelState={router.updateArchetypeRelState}
              onSearchHeadingChange={router.setSearchHeading}
              activeArchetypeTitle={router.activeArchetypeTitle}
              onArchetypeTitleChange={router.setActiveArchetypeTitle}
              onUpdateActiveExplorer={router.updateActiveExplorer}
              onSubmitSearch={router.handleSubmitSearch}
              onOpenInsight={router.handleOpenInsight}
              onOpenTopic={router.handleOpenTopic}
              onOpenArchetype={router.handleOpenArchetype}
              onBack={router.handleBack}
              onGoHome={router.handleGoHome}
              backLabel={router.backLabel}
              onOpenCatalogDrawer={(tableName, trailId) =>
                setEtlDrawer({ open: true, tableName, trailId })
              }
              onOpenArchetypeDrawer={({ title, ddkTables }) =>
                setEtlDrawer({
                  open: true,
                  tableName: ddkTables[0]?.tableName,
                  record: { title, tables: ddkTables },
                })
              }
              liveDdkIndex={bootstrap.liveDdkIndex}
              liveInsights={bootstrap.liveInsights}
              insightsLoading={bootstrap.insightsLoading}
              insightsSlow={bootstrap.insightsSlow}
              insightsError={bootstrap.insightsError}
              insightsRetryable={bootstrap.insightsRetryable}
              failedInsightCount={bootstrap.failedInsightCount}
              onRetryInsights={bootstrap.retryInsights}
              activeInsight={activeInsight}
              activeInsightLoading={bootstrap.activeInsightLoading}
              activeInsightSlow={bootstrap.activeInsightSlow}
              activeInsightError={bootstrap.activeInsightError}
              activeInsightRetryable={bootstrap.activeInsightRetryable}
              onRetryActiveInsight={bootstrap.retryActiveInsight}
              activeTopic={activeTopic}
              activityFeed={bootstrap.activityFeed}
              activityLoading={bootstrap.activityLoading}
              activitySlow={bootstrap.activitySlow}
              activityError={bootstrap.activityError}
              activityRetryable={bootstrap.activityRetryable}
              onRetryActivity={bootstrap.retryActivity}
              homePillar={router.homePillar}
              onChangeHomePillar={router.setHomePillar}
              homeShowAllInsights={router.homeShowAllInsights}
              onChangeHomeShowAllInsights={router.setHomeShowAllInsights}
              homeStream={router.homeStream}
              onChangeHomeStream={router.setHomeStream}
              homeShowAllFeed={router.homeShowAllFeed}
              onChangeHomeShowAllFeed={router.setHomeShowAllFeed}
            />
          </ErrorBoundary>
        </div>

        <footer className="border-t border-line bg-paper">
          <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-4 sm:px-6 py-6 text-xs text-ink-secondary">
            <div className="flex items-center gap-1.5">
              <span aria-hidden="true" className="text-link">
                ✳
              </span>
              <span>
                <strong className="font-semibold text-ink">CivicLedger</strong>.
                Public federal records search and research dashboards.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <ExternalLink href={DDK_CATALOG_WEB_URL} className="text-xs font-semibold">
                Data catalog
              </ExternalLink>
              {bootstrap.liveDdkIndex?.catalogDdkUrl ? (
                <ExternalLink
                  href={bootstrap.liveDdkIndex.catalogDdkUrl}
                  title={`SpicyGov catalog.ddk.json (release ${bootstrap.liveDdkIndex.releaseShortId})`}
                  className="text-xs font-medium text-ink-secondary"
                >
                  Catalog JSON
                </ExternalLink>
              ) : (
                <ExternalLink
                  href={DDK_POINTER_URL}
                  className="text-xs font-medium text-ink-secondary"
                >
                  Release pointer
                </ExternalLink>
              )}
            </div>
          </div>
        </footer>

        {etlDrawer.open && drawerContext && (
          <ErrorBoundary
            resetKey={`${etlDrawer.tableName ?? ''}:${etlDrawer.trailId ?? ''}`}
            title="Could not open the source data drawer"
            onReset={closeDrawer}
          >
            <Suspense
              fallback={
                <p role="status" className="p-6 text-sm text-ink-secondary">
                  Loading source tables…
                </p>
              }
            >
              <DdkEtlDrawer
                title={drawerContext.title}
                tables={drawerContext.tables}
                initialTableName={etlDrawer.tableName}
                initialTrailId={etlDrawer.trailId}
                precomputedTrails={drawerContext.trails}
                liveDdkIndex={bootstrap.liveDdkIndex}
                liveCatalogGraph={bootstrap.liveCatalogGraph}
                catalogGraphLoading={bootstrap.catalogGraphLoading}
                federationGraph={bootstrap.federationGraph}
                federationLoading={bootstrap.federationLoading}
                onExportCsv={drawerContext.onExportCsv}
                onClose={closeDrawer}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </CivicNavigationProvider>
  );
}
